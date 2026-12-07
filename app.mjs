import {LINKS, JOINTS, visible, measure, RepTracker, cues, PHASES, feetMeasure} from "./mechanics.mjs";

const byId=id=>document.getElementById(id);
const video=byId("video"), canvas=byId("overlay"), stage=video.parentElement;
const ctx=canvas.getContext("2d");
const tracker=new RepTracker();
let detector, stream, frame, timer, busy=false, generation=0, active=false, picked=null;
let lastFrame=-1, lastTick=0, lastMessage=0;
let selectedPhase="load",mode="full",latestFeet=null,feetTime=0,feetHistory=[],manual=null;
const set=(id,value)=>{const target=byId(id);if(target.textContent!==value)target.textContent=value;};
const asset="https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21";
const model="https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

async function getDetector() {
  const {FilesetResolver,PoseLandmarker}=await import(asset+"/vision_bundle.mjs");
  const files=await FilesetResolver.forVisionTasks(asset+"/wasm");
  const options={baseOptions:{modelAssetPath:model,delegate:"GPU"},runningMode:"VIDEO",
    numPoses:1,minPoseDetectionConfidence:.60,minPosePresenceConfidence:.60,minTrackingConfidence:.55};
  try {return await PoseLandmarker.createFromOptions(files,options);}
  catch {options.baseOptions.delegate="CPU";return PoseLandmarker.createFromOptions(files,options);}
}
function updateControls() {
  byId("start").disabled=active||busy;
  byId("stop").disabled=!active&&!busy;
  byId("hand").disabled=active||busy;
  byId("view").disabled=active||busy;
  byId("view-label").hidden=mode==="feet";
  byId("capture-feet").hidden=mode!=="feet";
  byId("mark-feet").hidden=mode!=="feet";
  byId("mark-feet").disabled=!active;
  byId("capture-feet").disabled=!active||!latestFeet;
  for(const button of document.querySelectorAll("[data-mode]"))button.disabled=active||busy;
  byId("set").parentElement.hidden=mode==="feet";
  byId("phase-help").hidden=mode==="feet";
  byId("empty").hidden=active;
  byId("live").hidden=!active;
  stage.classList.toggle("running",active);
}
function halt(message="Camera stopped. Your completed reps are still available.") {
  generation++;
  cancelAnimationFrame(frame);
  clearTimeout(timer);
  stream?.getTracks().forEach(t=>t.stop());
  stream=undefined;video.srcObject=null;active=false;busy=false;
  latestFeet=null;tracker.reset();ctx.clearRect(0,0,canvas.width,canvas.height);
  updateControls();set("status",message);
}
async function start() {
  if(active||busy) return;
  if(!navigator.mediaDevices?.getUserMedia) {
    set("status","Open this app over HTTPS or localhost to use the camera.");return;
  }
  const run=++generation;
  busy=true;updateControls();set("status","Waiting for camera permission…");
  try {
    const incoming=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:mode==="feet"?"environment":"user"},width:{ideal:640},height:{ideal:480}}});
    if(run!==generation){incoming.getTracks().forEach(t=>t.stop());return;}
    stream=incoming;
    video.srcObject=stream;
    video.play().catch(()=>{});
    set("status","Loading the pose model…");
    const pose=detector||await getDetector();
    if(run!==generation){if(pose!==detector)pose.close();return;}
    detector=pose;
    for(const track of stream.getVideoTracks()) track.addEventListener("ended",()=>halt("Camera disconnected."),{once:true});
    active=true;busy=false;lastFrame=-1;lastTick=0;tracker.reset();updateControls();
    set("status",mode==="feet"?"Place both feet inside the overhead frame.":mode==="upper"?"Frame from hips to raised fingertips.":"Get your full body into frame, then set for the shot.");
    frame=requestAnimationFrame(loop);
  } catch(error) {
    if(run!==generation)return;
    const messages={NotAllowedError:"Camera permission was declined. Allow camera access in your browser and retry.",
      NotFoundError:"No camera was found. Connect a camera and retry.",
      NotReadableError:"The camera is busy or unavailable. Close other camera apps and retry."};
    halt(messages[error.name]||"Could not load pose tracking. Check your connection and browser, then retry.");
    console.error(error);
  }
}
function draw(points,hand) {
  if(canvas.width!==video.videoWidth||canvas.height!==video.videoHeight) {
    canvas.width=video.videoWidth;canvas.height=video.videoHeight;
  }
  ctx.clearRect(0,0,canvas.width,canvas.height);
  if(!points)return;
  const arm=JOINTS[hand];
  const highlighted=new Set([arm.s,arm.e,arm.w,arm.p,arm.t]);
  ctx.lineCap="round";
  for(const [a,b] of LINKS) {
    if(!visible(points[a],.48)||!visible(points[b],.48))continue;
    ctx.lineWidth=Math.max(3,canvas.width*.004);
    ctx.strokeStyle=highlighted.has(a)&&highlighted.has(b)?"#ffab6c":"#a1ded0";
    ctx.beginPath();ctx.moveTo(points[a].x*canvas.width,points[a].y*canvas.height);
    ctx.lineTo(points[b].x*canvas.width,points[b].y*canvas.height);ctx.stroke();
  }
  for(const id of new Set(LINKS.flat())) {
    const point=points[id];if(!visible(point,.48))continue;
    ctx.fillStyle=highlighted.has(id)?"#ffab6c":"#eafcf6";
    ctx.beginPath();ctx.arc(point.x*canvas.width,point.y*canvas.height,Math.max(3,canvas.width*.0047),0,Math.PI*2);ctx.fill();
  }
}
function loop(t) {
  if(!active)return;
  try {
    if(video.readyState>=2&&video.currentTime!==lastFrame&&t-lastTick>=58) {
      lastFrame=video.currentTime;lastTick=t;
      const hand=byId("hand").value, view=byId("view").value;
      const points=detector.detectForVideo(video,t).landmarks[0];
      draw(points,hand);
      if(mode==="feet") {
        latestFeet=points&&feetMeasure(points,video.videoWidth/video.videoHeight);
        feetTime=t;
        byId("capture-feet").disabled=!latestFeet;
        drawFeetGuide();
        set("signal",latestFeet?"STANCE IN FRAME":"REFRAME FEET");
        set("status",latestFeet?"Hold both heels and toes steady, then capture your stance.":"Point the camera down so it can see both heels and toes.");
      }
      const sample=mode!=="feet"&&points&&measure(points,hand,view,video.videoWidth/video.videoHeight,mode);
      const result=mode!=="feet"?tracker.update(sample,t):null;
      if(result) {
        Object.assign(result,{view,hand});
        picked=result;selectedPhase="load";renderReport();set("feedback","Rep "+result.id+" captured. Review a cue before your next shot.");
      }
      if(mode!=="feet"&&t-lastMessage>230) {
        lastMessage=t;
        set("signal",sample?tracker.phase.toUpperCase():"REFRAME");
        set("phase-help",sample?{
          set:tracker.setFrame?"Standing set captured. Bend into your shot.":"Stand upright with hands low for a moment.",
          load:mode==="upper"?"Bring your shooting hand into position.":"Your knees are bending into the shot.",
          extend:mode==="upper"?"Your shooting arm is extending.":"Your legs and shooting arm are rising.",
          hold:"Keep your shooting hand up to finish the rep."
        }[tracker.phase]:mode==="upper"?"Keep your hips, shoulder and raised fingertips in frame.":"Step back until your shoes and shooting arm are visible.");
        set("status",sample?"Tracking · shooting arm in orange.":mode==="upper"?"Keep your shooting shoulder, wrist and hip clearly visible.":"Keep your shooting arm and shoes clearly visible.");
        for(const id of PHASES)byId(id).classList.toggle("active",!!sample&&tracker.phase===id);
      }
    }
    timer=setTimeout(()=>{frame=requestAnimationFrame(loop);},48);
  } catch(error){console.error(error);halt("Pose tracking stopped unexpectedly. Retry the camera session.");}
}
const phaseText={
  set:["Standing set","Your upright reference just before the bend. Use it to check your base and compare where your feet finish."],
  load:["Bottom of the load","The frame with the deepest shooting-side knee bend. The hip, knee, and ankle show how you lower into the shot."],
  extend:["Upward extension","The first tracked frame where your shooting arm reaches high as your legs rise. It marks body motion, which can be measured in a dry shot."],
  hold:["Held finish","The last reliable frame with your shooting arm up. Use it to inspect hand position and compare the start and finish."]
};
const names={elbow:"Elbow",knee:"Knee",hip:"Hip",ankle:"Ankle",wrist:"Wrist"};
const numeric=(v,units,digits=0)=>Number.isFinite(v)?Number(v).toFixed(digits)+units:"Unavailable";
const degrees=v=>numeric(v,"°");
const ratio=v=>numeric(v,"×",2);
function chart(rep) {
  const plot=byId("trace"),pen=plot.getContext("2d"),w=plot.width,h=plot.height;
  pen.fillStyle="#101719";pen.fillRect(0,0,w,h);
  const max=Math.max(1,rep.trace.at(-1).ms);
  const x=ms=>47+ms/max*(w-68),y=deg=>h-31-deg/180*(h-49);
  pen.font="13px system-ui";pen.fillStyle="#bdc5c6";pen.strokeStyle="#3b444a";
  for(const deg of [0,60,120,180]){
    pen.fillText(deg+"°",8,y(deg)+4);pen.beginPath();pen.moveTo(x(0),y(deg));pen.lineTo(x(max),y(deg));pen.stroke();
  }
  pen.fillText("0 s",x(0),h-10);pen.fillText((max/1000).toFixed(2)+" s",w-54,h-10);
  const keys=byId("series").value.split(",");
  for(const [i,key] of keys.entries()) {
    pen.strokeStyle=i?"#a1ded0":"#ffab6c";pen.lineWidth=3;pen.beginPath();
    let connected=false;
    for(const point of rep.trace) {
      if(point[key]===null){connected=false;continue;}
      if(connected)pen.lineTo(x(point.ms),y(point[key]));else pen.moveTo(x(point.ms),y(point[key]));
      connected=true;
    }
    pen.stroke();
  }
  const unavailable=keys.filter(k=>!rep.trace.some(p=>p[k]!==null)).map(k=>names[k]);
  set("legend","Orange · "+names[keys[0]]+"  /  Mint · "+names[keys[1]]+(unavailable.length?" · No reliable samples for "+unavailable.join(", "):""));
}
function drawSnapshot(frame,hand) {
  const c=byId("snapshot"),pen=c.getContext("2d"),w=c.width,h=c.height;
  pen.fillStyle="#101719";pen.fillRect(0,0,w,h);
  if(!frame.points)return;
  const width=Math.min(w-36,(h-24)*frame.aspect),height=width/frame.aspect,left=(w-width)/2,top=(h-height)/2;
  const xy=id=>[left+frame.points[id][0]*width,top+frame.points[id][1]*height];
  const show=id=>frame.points[id]&&frame.points[id][2]>=.59;
  const j=JOINTS[hand];
  const marker={ [j.e]:["Elbow",frame.elbow], [j.w]:["Wrist",frame.wristAngle], [j.h]:["Hip",frame.hipAngle],
    [j.k]:["Knee",frame.knee], [j.a]:["Ankle",frame.ankle]};
  for(const [a,b] of LINKS) {
    if(!show(a)||!show(b))continue;
    pen.strokeStyle=Object.values(j).includes(a)&&Object.values(j).includes(b)?"#ffab6c":"#a1ded0";
    pen.lineWidth=3;pen.lineCap="round";pen.beginPath();pen.moveTo(...xy(a));pen.lineTo(...xy(b));pen.stroke();
  }
  pen.font="12px system-ui";
  const labels=Object.entries(marker).filter(([id])=>show(id)).sort((a,b)=>xy(a[0])[1]-xy(b[0])[1]);
  let lastY=17;
  labels.forEach(([id,[title,value]],i)=>{
    const [x,y]=xy(id);const row=clampDisplay(y,lastY+17,h-12-(labels.length-i-1)*17);lastY=row;
    pen.fillStyle="#ffab6c";pen.beginPath();pen.arc(x,y,4,0,Math.PI*2);pen.fill();
    pen.strokeStyle="#777571";pen.lineWidth=1;pen.beginPath();pen.moveTo(x,y);pen.lineTo(w-111,row-4);pen.stroke();
    pen.fillStyle="#f6f3e9";pen.fillText(title+" "+(degrees(value)==="Unavailable"?"—":degrees(value)),w-105,row);
  });
}
const clampDisplay=(v,min,max)=>Math.max(min,Math.min(max,v));
function renderPhase() {
  const rep=picked,frame=rep.frames[selectedPhase],phases=byId("phase-tabs");
  phases.replaceChildren();
  for(const phase of PHASES) {
    const button=document.createElement("button");button.textContent=phase[0].toUpperCase()+phase.slice(1);
    button.setAttribute("aria-pressed",String(phase===selectedPhase));
    button.onclick=()=>{selectedPhase=phase;renderPhase();phases.querySelector("[aria-pressed=true]").focus();};
    phases.append(button);
  }
  set("phase-step","PHASE "+(PHASES.indexOf(selectedPhase)+1)+" OF 4");
  set("phase-title",phaseText[selectedPhase][0]);
  const upperText={set:"An upright hips-up pose with the shooting hand low.",load:"The shooting hand comes up while your elbow is still bent.",extend:"The first high, extended shooting-arm frame.",hold:"Your last tracked high finish. Inspect the wrist and guide-hand position."};
  set("phase-description",rep.mode==="upper"?upperText[selectedPhase]:phaseText[selectedPhase][1]);
  set("snapshot-note","Shooting side in orange · captured landmark snapshot · "+Math.round(frame.quality*100)+"% average core landmark visibility");
  drawSnapshot(frame,rep.hand);
  const metrics=[
    ["Shooting knee",degrees(frame.knee),"Angle between thigh and shin."],
    ["Shooting hip",degrees(frame.hipAngle),"Angle between torso and thigh."],
    ["Shooting ankle",degrees(frame.ankle),"Angle between shin and the line toward the toe."],
    ["Shooting elbow",degrees(frame.elbow),"Angle between upper arm and forearm."],
    ["Wrist position",degrees(frame.wristAngle),"Forearm-to-index angle. It needs a clear fingertip view."]
  ].filter(([label])=>rep.mode!=="upper"||!["Shooting knee","Shooting hip","Shooting ankle"].includes(label));
  if(rep.view==="front"&&rep.mode==="full")metrics.push(
    ["Other knee",degrees(frame.otherKnee),"Compare left and right at the bottom of the load."],
    ["Stance width",ratio(frame.stance),"Foot spacing relative to shoulder width."],
    ["Wrist–elbow offset",ratio(frame.elbowOffset),"Horizontal offset relative to shoulder width. Smaller means closer in this view."]);
  else if(rep.view==="side"&&rep.mode==="full")metrics.push(["Torso lean",degrees(frame.torsoLean),"How far the shoulder-to-hip line tips from vertical."]);
  if(selectedPhase==="extend"){
    if(rep.mode==="full")metrics.push(["Knee opened",degrees(rep.kneeRise),"Change from deepest bend to the upward extension frame."],
      ["Hip opened",degrees(rep.hipRise),"Change from deepest bend to upward extension."]);
    metrics.push(["Time to extend",numeric(rep.riseMs/1000," s",2),rep.mode==="upper"?"Time from arm load to high extension. Compare rhythm within your own reps.":"Time from the bottom of the bend to high extension. Compare rhythm within your own reps."]);
  }
  if(selectedPhase==="hold"){
    metrics.push(["Finish held",numeric(rep.holdMs/1000,(rep.holdCapped?"+":"")+" s",2),"Time your tracked shooting hand and arm stayed up. Captured for up to about 1.2 seconds."],
      ["Wrist angle change",degrees(rep.wristChange),"Change from extension to finish. Negative means the measured angle became more bent. A camera-plane proxy for the flick."],
      ["Guide-hand gap",ratio(frame.guideGap),"Distance between wrists, measured in torso lengths. Use the pose to see whether the guide hand stays close."],
      ["Guide-hand drop",ratio(frame.guideDrop),"Vertical gap in torso lengths. Positive means the guide wrist is below the shooting wrist."]);
    if(rep.view==="front"&&rep.mode==="full")metrics.push(["Foot shift",ratio(rep.drift),"Sideways movement of the feet’s midpoint from set to finish, in shoulder widths."]);
  }
  const root=byId("metrics");root.replaceChildren();
  for(const [label,value,hint] of metrics) {
    const item=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd"),p=document.createElement("p");
    dt.textContent=label;dd.textContent=value;p.textContent=hint;item.append(dt,dd,p);root.append(item);
  }
}
function renderReport() {
  const list=byId("reps");list.replaceChildren();
  byId("results").hidden=!picked;
  byId("export").disabled=!picked;byId("reset").disabled=!picked;
  if(!picked)return;
  for(const rep of tracker.reps) {
    const button=document.createElement("button");button.textContent="Rep "+rep.id+" · "+(rep.mode==="upper"?"hips-up":"full")+" · "+rep.view;
    button.setAttribute("aria-pressed",String(rep===picked));
    button.onclick=()=>{picked=rep;renderReport();list.querySelector("[aria-pressed=true]")?.focus();};
    list.append(button);
  }
  renderPhase();
  const ul=byId("cues");ul.replaceChildren();
  function note(title,description) {
    const li=document.createElement("li"),strong=document.createElement("strong");
    strong.textContent=title+". ";li.append(strong,description);ul.append(li);
  }
  for(const [title,description] of cues(picked))note(title,description);
  const prior=tracker.reps.filter(p=>p.id<picked.id&&p.view===picked.view&&p.hand===picked.hand&&p.mode===picked.mode).at(-1);
  if(prior)note("Compared with rep "+prior.id,
    "Your finish lasted "+(picked.holdMs/1000).toFixed(2)+" s versus "+(prior.holdMs/1000).toFixed(2)+" s from the same view and hand.");
  chart(picked);
}
byId("series").onchange=()=>{if(picked)chart(picked);};
byId("start").onclick=start;
byId("stop").onclick=()=>halt();
byId("reset").onclick=()=>{tracker.reps.length=0;tracker.reset();picked=null;renderReport();set("feedback","Session cleared. Capture a new rep to start a report.");};
byId("mirror").onchange=()=>stage.classList.toggle("mirrored",byId("mirror").checked);
byId("mirror").onchange();
function guide() {
  const side=byId("view").value==="side";
  const message=mode==="feet"?"Aim the camera down at both feet. Align the top of the preview toward your basket or practice target. Use an overhead view as straight down as possible.":
    mode==="upper"?(side?"Turn your shooting side toward the camera and frame from the hip to above your raised hand.":"Face the camera and frame from hips to above your fingertips."):(side?
  "Turn your shooting side toward the camera. Keep your shooting shoulder, wrist, hip, knee and shoe in view.":
  "Face the camera at waist to chest height. Leave space above your raised shooting hand and below your shoes.");
  set("guide",message);
}
byId("view").onchange=guide;
for(const button of document.querySelectorAll("[data-mode]"))button.onclick=()=>{
  mode=button.dataset.mode;
  for(const control of document.querySelectorAll("[data-mode]"))control.setAttribute("aria-pressed",String(control===button));
  byId("mirror").disabled=mode==="feet";
  byId("mirror").checked=mode!=="feet";byId("mirror").onchange();
  set("frame-title",mode==="feet"?"Frame both feet":"Step into frame");
  set("frame-subtitle",mode==="feet"?"Camera required · aim straight down":
    mode==="upper"?"Camera required · hips to raised fingertips":"Camera required · head to shoes visible");
  updateControls();guide();
  set("phase-help","Stand upright with hands low for a moment before your rep.");
  if(!picked)set("feedback",mode==="upper"?"Start with your hands low, bring your shooting hand up, extend and hold. Your report appears after the first complete rep.":mode==="feet"?"Switch to a shot drill to capture reps. Feet-only measurements appear in the stance report.":"Bend your knees, rise into the shot, and hold your finish. After the first complete rep, a report appears here.");
  set("status",mode==="feet"?"Set up an overhead view, then enable the camera.":"Choose your camera angle and enable the camera.");
};
function drawFeetGuide(){
  const x=canvas.width/2,y=canvas.height*.14;
  ctx.strokeStyle="#ffab6c";ctx.lineWidth=3;
  ctx.beginPath();ctx.moveTo(x,y+canvas.height*.18);ctx.lineTo(x,y);
  ctx.lineTo(x-12,y+12);ctx.moveTo(x,y);ctx.lineTo(x+12,y+12);ctx.stroke();
}
function downloadJson(payload,name) {
  const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:"application/json"}));
  const link=document.createElement("a");link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
byId("capture-feet").onclick=()=>{
  if(!latestFeet||performance.now()-feetTime>250)return;
  manual=null;renderFeet(latestFeet,"pose landmarks");
};
function renderFeet(f,source){
  set("mark-instructions","");
  feetHistory.push({...f,source,rep:feetHistory.length+1});
  byId("feet-report").hidden=false;
  const p=byId("feet-plot"),g=p.getContext("2d");
  const w=p.width,h=p.height,scaledWidth=Math.min(w-32,(h-35)*f.aspect),scaledHeight=scaledWidth/f.aspect;
  const xy=point=>[(w-scaledWidth)/2+point[0]*scaledWidth,20+point[1]*scaledHeight];
  g.fillStyle="#101719";g.fillRect(0,0,w,h);g.font="14px system-ui";g.fillStyle="#ffab6c";
  g.fillText("↑ TARGET",w/2-33,23);g.strokeStyle="#657175";g.setLineDash([4,4]);g.beginPath();g.moveTo(w/2,29);g.lineTo(w/2,h-12);g.stroke();g.setLineDash([]);
  for(const [side,foot] of Object.entries(f.feet)){
    const [x,y]=xy(foot.heel),[a,b]=xy(foot.toe);
    g.strokeStyle=side==="left"?"#a1ded0":"#ffab6c";g.lineWidth=4;
    g.beginPath();g.moveTo(x,y);g.lineTo(a,b);g.stroke();g.fillStyle=g.strokeStyle;
    g.beginPath();g.arc(a,b,6,0,Math.PI*2);g.fill();g.fillText(side,x+7,y+10);
  }
  const root=byId("feet-metrics");root.replaceChildren();
  const values=[["Left foot",degrees(f.feet.left.angle)],["Right foot",degrees(f.feet.right.angle)],["Angle between feet",degrees(f.spread)],["Sideways heel gap",ratio(f.stance)],["Right heel forward",ratio(f.stagger)]];
  for(const [title,value] of values){
    const d=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd");
    dt.textContent=title;dd.textContent=value;d.append(dt,dd);root.append(d);
  }
  set("feet-cue","Snapshot "+feetHistory.length+" · "+source+" · Angles are relative to the target arrow. Negative points left on screen. Heel gaps are measured in foot lengths.");
  set("status","Stance captured. See the snapshot below.");
}
const markingOrder=[["Left heel",29],["Left toe",31],["Right heel",30],["Right toe",32]];
byId("mark-feet").onclick=()=>{
  if(video.readyState<2)return;
  const canvas=byId("feet-plot"),w=canvas.width,h=canvas.height,aspect=video.videoWidth/video.videoHeight;
  const width=Math.min(w,h*aspect),height=width/aspect,x=(w-width)/2,y=(h-height)/2;
  const pen=canvas.getContext("2d");pen.fillStyle="#101719";pen.fillRect(0,0,w,h);pen.drawImage(video,x,y,width,height);
  manual={x,y,width,height,aspect,points:[],marked:0};
  byId("feet-report").hidden=false;byId("feet-report").scrollIntoView({block:"start"});
  set("mark-instructions","Tap your left heel. The top of the frame is the target direction.");
};
byId("feet-plot").onclick=event=>{
  if(!manual)return;
  const plot=byId("feet-plot"),r=plot.getBoundingClientRect(),a=manual;
  const x=(event.clientX-r.left)*plot.width/r.width,y=(event.clientY-r.top)*plot.height/r.height;
  const sx=(x-a.x)/a.width,sy=(y-a.y)/a.height;
  if(sx<.015||sx>.985||sy<.015||sy>.985)return;
  const [,id]=markingOrder[a.marked++];
  a.points[id]={x:sx,y:sy,visibility:1};
  const pen=plot.getContext("2d");pen.fillStyle="#ffab6c";pen.beginPath();pen.arc(x,y,5,0,2*Math.PI);pen.fill();
  if(a.marked<4){set("mark-instructions","Tap your "+markingOrder[a.marked][0].toLowerCase()+".");return;}
  manual=null;
  const finished=feetMeasure(a.points,a.aspect);
  if(finished)renderFeet(finished,"manually marked");
  else set("mark-instructions","The heel and toe marks were too close. Freeze another frame and try again.");
};
byId("export-feet").onclick=()=>downloadJson({target:"top of camera frame",shots:feetHistory},"shotform-stance.json");
byId("export").onclick=()=>{
  const output=new Blob([JSON.stringify({schema:2,units:{angles:"degrees",time:"milliseconds",stanceAndOffset:"shoulder widths",guideHand:"torso lengths"},reps:tracker.reps.map(rep=>({...rep,frames:Object.fromEntries(Object.entries(rep.frames).map(([key,{points,...numbers}])=>[key,numbers]))}))},null,2)],{type:"application/json"});
  const url=URL.createObjectURL(output),link=document.createElement("a");
  link.href=url;link.download="shotform-session.json";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
window.addEventListener("pagehide",()=>{if(stream)halt();});
