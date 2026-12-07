// All angles are projected onto the camera plane. 180° means a straight joint.
export const JOINTS={
  left:{s:11,e:13,w:15,p:19,t:21,h:23,k:25,a:27,heel:29,toe:31},
  right:{s:12,e:14,w:16,p:20,t:22,h:24,k:26,a:28,heel:30,toe:32}
};
export const LINKS=[[11,12],[11,23],[12,24],[23,24]];
for(const j of Object.values(JOINTS)) LINKS.push([j.s,j.e],[j.e,j.w],[j.w,j.p],[j.w,j.t],
  [j.h,j.k],[j.k,j.a],[j.a,j.heel],[j.heel,j.toe],[j.a,j.toe]);
export const visible=(p,threshold=.59)=>!!p&&(p.visibility??1)>=threshold&&
  p.x>=.015&&p.x<=.985&&p.y>=.015&&p.y<=.985;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const distance=(a,b,aspect)=>Math.hypot((a.x-b.x)*aspect,a.y-b.y);
const mid=(a,b)=>(a+b)/2;
export const PHASES=["set","load","extend","hold"];

export function angle(a,b,c,aspect=1){
  const ax=(a.x-b.x)*aspect,ay=a.y-b.y,cx=(c.x-b.x)*aspect,cy=c.y-b.y;
  const size=Math.hypot(ax,ay)*Math.hypot(cx,cy);
  return size>1e-8?Math.acos(clamp((ax*cx+ay*cy)/size,-1,1))*180/Math.PI:null;
}

export function measure(points,hand,view,aspect,mode="full"){
  const j=JOINTS[hand],o=JOINTS[hand==="right"?"left":"right"];
  const full=mode==="full";
  const core=full?[j.s,j.e,j.w,j.h,j.k,j.a,j.toe]:[j.s,j.e,j.w,j.h];
  if(view==="front")core.push(...(full?[o.s,o.h,o.k,o.a,o.toe]:[o.s,o.h]));
  const P=id=>points[id];
  if(!core.every(i=>visible(P(i))))return null;
  const A=(a,b,c)=>[a,b,c].every(i=>visible(P(i)))?angle(P(a),P(b),P(c),aspect):null;
  const torso=Math.max(.06,distance(P(j.s),P(j.h),aspect));
  const width=visible(P(o.s))?Math.abs(P(j.s).x-P(o.s).x)*aspect:0;
  const front=view==="front"&&width>.05;
  const bothFeet=visible(P(o.a));
  const elbow=A(j.s,j.e,j.w),knee=A(j.h,j.k,j.a);
  if(elbow===null||(full&&knee===null))return null;
  const wristAngle=visible(P(j.p),.69)&&visible(P(j.w),.69)&&distance(P(j.p),P(j.w),aspect)>.018
    ? A(j.e,j.w,j.p):null;
  return {
    quality:core.reduce((sum,id)=>sum+(P(id).visibility??1),0)/core.length,
    mode,elbow,knee,wrist:(P(j.s).y-P(j.w).y)/torso,wristAngle,
    hipAngle:A(j.s,j.h,j.k),ankle:A(j.k,j.a,j.toe),otherKnee:front?A(o.h,o.k,o.a):null,
    torsoLean:view==="side"?Math.atan2(Math.abs(P(j.s).x-P(j.h).x)*aspect,Math.abs(P(j.s).y-P(j.h).y))*180/Math.PI:null,
    center:full?(bothFeet?mid(P(j.a).x,P(o.a).x):P(j.a).x)*aspect:null,
    shoulderWidth:width,stance:full&&front&&bothFeet?Math.abs(P(j.a).x-P(o.a).x)*aspect/width:null,
    elbowOffset:front?Math.abs(P(j.e).x-P(j.w).x)*aspect/width:null,
    guideGap:visible(P(o.w),.66)?distance(P(o.w),P(j.w),aspect)/torso:null,
    guideDrop:visible(P(o.w),.66)?(P(o.w).y-P(j.w).y)/torso:null,
    points:points.map(p=>[p.x,p.y,p.visibility??1]),aspect
  };
}

const integer=value=>Number.isFinite(value)?Math.round(value):null;
const delta=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)?Math.round(b-a):null;

export class RepTracker{
  constructor(){this.reps=[];this.reset();}
  reset(){
    this.phase="set";this.setFrame=null;this.base=null;this.steady=0;this.last=null;
    this.trace=[];this.loadFrame=null;this.extendFrame=null;this.holdFrame=null;
  }
  lose(t){if(this.last!==null&&t-this.last>350)this.reset();}
  update(sample,t){
    if(!sample){this.lose(t);return null;}
    if(this.last!==null&&t-this.last>350)this.reset();
    this.last=t;
    const upper=sample.mode==="upper",flex=upper?sample.elbow:sample.knee;
    if(this.phase==="set"){
      if(sample.wrist<(upper?-.24:.18)&&(upper||sample.knee>=151)){
        if(!this.steady)this.setSince=t;
        this.steady++;
        if(t-this.setSince>=220){this.setFrame=sample;this.base=flex;}
      } else this.steady=0;
      if(!this.setFrame)return null;
      const loading=upper?(sample.wrist>=-.05&&sample.elbow<125):(sample.wrist<=.20&&sample.knee<Math.min(148,this.base-14));
      if(!loading)return null;
      this.phase="load";this.start=t;this.loadFrame={...sample,t};
    }
    if(t-this.start>4000&&this.phase!=="hold"){this.reset();return null;}
    const low=()=>upper?this.loadFrame.elbow:this.loadFrame.knee;
    if(this.phase==="load"&&flex<=low())this.loadFrame={...sample,t};
    if(this.phase==="load"&&flex>=low()+8&&t-this.start>=90)this.phase="extend";
    if(this.phase==="extend"){
      if(flex<=low()+3&&sample.wrist<.12){
        if(flex<low())this.loadFrame={...sample,t};
        this.phase="load";
      }else if(sample.wrist>.21&&sample.elbow>=136&&(upper||sample.knee>=this.loadFrame.knee+12)){
        this.extendFrame={...sample,t};this.holdFrame={...sample,t};this.phase="hold";
      }
    }
    this.trace.push({ms:Math.round(t-this.start),phase:this.phase,elbow:integer(sample.elbow),
      knee:integer(sample.knee),hip:integer(sample.hipAngle),ankle:integer(sample.ankle),wrist:integer(sample.wristAngle)});
    if(this.phase!=="hold")return null;
    const elapsed=t-this.extendFrame.t, high=sample.wrist>.14&&sample.elbow>=126;
    if(high)this.holdFrame={...sample,t};
    if(high&&elapsed<1200)return null;
    const start=this.setFrame,load=this.loadFrame,extension=this.extendFrame,hold=this.holdFrame;
    const result={id:this.reps.length+1,mode:sample.mode??"full",frames:{set:start,load,extend:extension,hold},
      riseMs:Math.round(extension.t-load.t),holdMs:Math.round(hold.t-extension.t),holdCapped:high,
      kneeRise:delta(load.knee,extension.knee),hipRise:delta(load.hipAngle,extension.hipAngle),
      wristChange:delta(extension.wristAngle,hold.wristAngle),
      drift:start.stance===null?null:Math.abs(hold.center-start.center)/start.shoulderWidth,
      trace:this.trace};
    this.reps.push(result);this.reset();return result;
  }
}

export function cues(rep){
  const {set,load,extend,hold}=rep.frames;
  const notes=[];
  if(extend.quality<.72)notes.push(["Reframe the finish","The key joints had weaker visibility around extension. Move the camera or improve the lighting and repeat."]);
  if(set.stance!==null&&(set.stance<.68||set.stance>1.55))notes.push(["Check your base","Try a comfortable stance closer to shoulder width, then see if your feet return to a similar position across reps."]);
  if(rep.drift!==null&&rep.drift>.65)notes.push(["Check sideways movement","The midpoint between your feet moved noticeably from set to finish. Compare several front-view reps to see whether that shift repeats."]);
  if(load.knee!==null&&load.otherKnee!==null&&Math.abs(load.knee-load.otherKnee)>25)notes.push(["Compare both knees","One knee looked more bent at the bottom. Check a straight-on view before treating the difference as a form issue."]);
  if(extend.elbowOffset!==null&&extend.elbowOffset>.35)notes.push(["Check the shooting forearm","From the front, your wrist appeared to the side of your elbow at extension. Try bringing them closer into line."]);
  if(rep.holdMs<440)notes.push(["Keep the finish up","Your hand came down quickly. On the next dry rep, hold your shooting hand high long enough to see the finish clearly."]);
  if(rep.wristChange===null)notes.push(["Show your fingertips","The wrist-to-finger landmark was too small, hidden, or uncertain for a wrist estimate. Try a brighter side view."]);
  if(hold.guideGap!==null&&hold.guideGap<.22)notes.push(["Inspect the guide hand","Your wrists still appear close at the finish. Check that the guide hand is steady and the shooting hand finishes the motion."]);
  return notes.length?notes:[["Repeat and compare","The tracked positions did not trigger a coaching cue. Compare several reps from the same angle for consistency."]];
}

// Foot yaw relative to the top of the screen, which the user aligns toward the target.
export function feetMeasure(points,aspect) {
  const feet={};
  for(const [side,j] of Object.entries(JOINTS)) {
    const heel=points[j.heel],toe=points[j.toe];
    if(!visible(heel,.65)||!visible(toe,.65)||distance(heel,toe,aspect)<.04)return null;
    feet[side]={heel:[heel.x,heel.y],toe:[toe.x,toe.y],
      angle:Math.atan2((toe.x-heel.x)*aspect,heel.y-toe.y)*180/Math.PI};
  }
  const l=points[29],r=points[30];
  const length=mid(distance(l,points[31],aspect),distance(r,points[32],aspect));
  const spread=Math.abs((feet.left.angle-feet.right.angle+540)%360-180);
  return {feet,spread,aspect,stance:Math.abs(l.x-r.x)*aspect/length,stagger:(l.y-r.y)/length};
}
