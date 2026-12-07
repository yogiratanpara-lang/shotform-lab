import {LINKS, JOINTS, visible, measure, RepTracker, cues} from "./mechanics.mjs";

const byId=id=>document.getElementById(id);
const video=byId("video"), canvas=byId("overlay"), stage=video.parentElement;
const ctx=canvas.getContext("2d");
const tracker=new RepTracker();
let detector, stream, frame, timer, busy=false, generation=0, active=false, picked=null;
let lastFrame=-1, lastTick=0, lastMessage=0;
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
  tracker.reset();ctx.clearRect(0,0,canvas.width,canvas.height);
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
    const incoming=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:"user",width:{ideal:640},height:{ideal:480}}});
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
    set("status","Get your full body into frame, then set for the shot.");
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
      const sample=points&&measure(points,hand,view,video.videoWidth/video.videoHeight);
      draw(points,hand);
      const result=tracker.update(sample,t);
      if(result) {
        Object.assign(result,{view,hand});
        picked=result;renderReport();set("feedback","Rep "+result.id+" captured. Review a cue before your next shot.");
      }
      if(t-lastMessage>230) {
        lastMessage=t;
        set("signal",sample?{ready:"SET",load:"LOAD",follow:"EXTEND & HOLD"}[tracker.phase]:"REFRAME");
        set("status",sample?"Tracking · shooting arm in orange.":"Keep your shooting arm and shoes clearly visible.");
        for(const id of ["ready","load","follow"])byId(id).classList.toggle("active",!!sample&&tracker.phase===id);
      }
    }
    timer=setTimeout(()=>{frame=requestAnimationFrame(loop);},48);
  } catch(error){console.error(error);halt("Pose tracking stopped unexpectedly. Retry the camera session.");}
}
function chart(rep) {
  const plot=byId("trace"), pen=plot.getContext("2d"), w=plot.width,h=plot.height;
  pen.fillStyle="#101719";pen.fillRect(0,0,w,h);
  const max=Math.max(1,rep.trace.at(-1).ms);
  const x=ms=>47+ms/max*(w-68),y=deg=>h-31-deg/180*(h-49);
  pen.font="13px system-ui";pen.fillStyle="#bdc5c6";pen.strokeStyle="#3b444a";
  for(const deg of [0,60,120,180]) {
    pen.fillText(deg+"°",8,y(deg)+4);pen.beginPath();pen.moveTo(x(0),y(deg));pen.lineTo(x(max),y(deg));pen.stroke();
  }
  pen.fillText("0 s",x(0),h-10);pen.fillText((max/1000).toFixed(2)+" s",w-54,h-10);
  for(const [key,color] of [["elbow","#ffab6c"],["knee","#a1ded0"]]) {
    pen.strokeStyle=color;pen.lineWidth=3;pen.beginPath();
    rep.trace.forEach((point,i)=>i?pen.lineTo(x(point.ms),y(point[key])):pen.moveTo(x(point.ms),y(point[key])));
    pen.stroke();
  }
}
function renderReport() {
  const list=byId("reps");list.replaceChildren();
  byId("results").hidden=!picked;
  byId("export").disabled=!picked;byId("reset").disabled=!picked;
  if(!picked)return;
  for(const rep of tracker.reps) {
    const button=document.createElement("button");
    button.textContent="Rep "+rep.id;
    button.setAttribute("aria-pressed",String(rep===picked));
    button.onclick=()=>{picked=rep;renderReport();list.querySelector("[aria-pressed=true]")?.focus();};
    list.append(button);
  }
  const rep=picked,m=byId("metrics");m.replaceChildren();
  const metrics=[["Deepest knee angle",rep.knee+"°"],["Peak elbow angle",rep.elbow+"°"],
    ["High finish observed",(rep.hold/1000).toFixed(2)+" s"],["Load to extension",(rep.duration/1000).toFixed(2)+" s"]];
  if(rep.stance!==null)metrics.push(["Stance / shoulder width",rep.stance.toFixed(2)+"×"]);
  if(rep.align!==null)metrics.push(["Wrist–elbow offset",rep.align.toFixed(2)+"×"]);
  if(rep.drift!==null&&rep.view==="front")metrics.push(["Foot midpoint drift",rep.drift.toFixed(2)+"×"]);
  metrics.push(["Tracking signal",Math.round(rep.quality*100)+"%"]);
  for(const [label,value] of metrics) {
    const item=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd");
    dt.textContent=label;dd.textContent=value;item.append(dt,dd);m.append(item);
  }
  const ul=byId("cues");ul.replaceChildren();
  for(const [title,note] of cues(rep,rep.view)) {
    const li=document.createElement("li"),strong=document.createElement("strong");
    strong.textContent=title+". ";li.append(strong,note);ul.append(li);
  }
  const previous=tracker.reps.find(p=>p.id===rep.id-1&&p.view===rep.view&&p.hand===rep.hand);
  if(previous) {
    const li=document.createElement("li");
    li.textContent="Previous comparable rep held its finish for "+(previous.hold/1000).toFixed(2)+" s.";
    ul.append(li);
  }
  chart(rep);
}
byId("start").onclick=start;
byId("stop").onclick=()=>halt();
byId("reset").onclick=()=>{tracker.reps.length=0;tracker.reset();picked=null;renderReport();set("feedback","Session cleared. Capture a new rep to start a report.");};
byId("mirror").onchange=()=>stage.classList.toggle("mirrored",byId("mirror").checked);
byId("mirror").onchange();
byId("view").onchange=()=>set("guide",byId("view").value==="side"?
  "Turn your shooting side toward the camera. Keep your shooting shoulder, wrist, hip, knee and shoe in view.":
  "Face the camera at waist to chest height. Leave space above your raised shooting hand and below your shoes.");
byId("export").onclick=()=>{
  const output=new Blob([JSON.stringify({schema:1,units:{angles:"degrees",time:"milliseconds",widths:"shoulder widths"},reps:tracker.reps},null,2)],{type:"application/json"});
  const url=URL.createObjectURL(output),link=document.createElement("a");
  link.href=url;link.download="shotform-session.json";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
window.addEventListener("pagehide",()=>{if(stream)halt();});
