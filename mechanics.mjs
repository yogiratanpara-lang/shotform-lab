// Camera-plane measurements. Angles are estimates and depend on the setup.
export const JOINTS = {
  left: {s:11,e:13,w:15,p:19,t:21,h:23,k:25,a:27,heel:29,toe:31},
  right:{s:12,e:14,w:16,p:20,t:22,h:24,k:26,a:28,heel:30,toe:32}
};
export const LINKS = [[11,12],[11,23],[12,24],[23,24]];
for (const j of Object.values(JOINTS)) {
  LINKS.push([j.s,j.e],[j.e,j.w],[j.w,j.p],[j.w,j.t],[j.h,j.k],[j.k,j.a],
    [j.a,j.heel],[j.heel,j.toe],[j.a,j.toe]);
}
export const visible = (p, threshold=.59) => !!p && (p.visibility??1)>=threshold &&
  p.x>=.015 && p.x<=.985 && p.y>=.015 && p.y<=.985;
export const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
const mean=(a,b)=>(a+b)/2;
export function angle(a,b,c,aspect=1) {
  const ax=(a.x-b.x)*aspect, ay=a.y-b.y, cx=(c.x-b.x)*aspect, cy=c.y-b.y;
  const size=Math.hypot(ax,ay)*Math.hypot(cx,cy);
  return size>1e-8?Math.acos(clamp((ax*cx+ay*cy)/size,-1,1))*180/Math.PI:null;
}
export function measure(points, hand, view, aspect) {
  const j=JOINTS[hand], o=JOINTS[hand==="right"?"left":"right"];
  const core=[j.s,j.e,j.w,j.h,j.k,j.a,j.toe];
  if(view==="front") core.push(o.s,o.h,o.k,o.a,o.toe);
  if(!core.every(i=>visible(points[i]))) return null;
  const P=id=>points[id], width=Math.abs(P(j.s).x-P(o.s).x);
  const torso=Math.max(.06,Math.hypot((P(j.s).x-P(j.h).x)*aspect,P(j.s).y-P(j.h).y));
  const both=visible(P(o.a));
  const elbow=angle(P(j.s),P(j.e),P(j.w),aspect);
  const knee=angle(P(j.h),P(j.k),P(j.a),aspect);
  if(elbow===null||knee===null) return null;
  return {
    quality:core.reduce((sum,id)=>sum+(P(id).visibility??1),0)/core.length,
    elbow,knee, wrist:(P(j.s).y-P(j.w).y)/torso,
    hip:P(j.h).y/torso, scale:torso,
    center: (both?mean(P(j.a).x,P(o.a).x):P(j.a).x)*aspect,
    shoulderWidth:width*aspect,
    stance: view==="front"&&width>.045?Math.abs(P(j.a).x-P(o.a).x)/width:null,
    elbowOffset:view==="front"&&width>.045?Math.abs(P(j.e).x-P(j.w).x)/width:null,
    guideHeight:visible(P(o.w))?(P(o.w).y-P(j.w).y)/torso:null
  };
}

export class RepTracker {
  constructor() { this.reps=[];this.reset(); }
  reset() { this.phase="ready";this.base=null;this.started=null;this.last=null;this.trace=[]; }
  lose(t) {
    if(this.last!==null&&t-this.last>420) this.reset();
  }
  update(sample,t) {
    if(!sample) {this.lose(t);return null;}
    if(this.last!==null&&t-this.last>420) this.reset();
    this.last=t;
    if(this.phase==="ready") {
      if(sample.wrist<.10) this.base=this.base===null?sample.knee:.93*this.base+.07*sample.knee;
      if(this.base!==null&&sample.wrist<.12&&sample.knee<Math.min(153,this.base-11)) {
        this.phase="load";this.started=t;this.trace=[];this.startCenter=sample.center;
        this.minKnee=sample.knee;this.stance=sample.stance;this.startWidth=sample.shoulderWidth;
      } else return null;
    }
    const elapsed=t-this.started;
    if(elapsed>3400&&this.phase==="load") {this.reset();return null;}
    if(this.trace.length<150) this.trace.push({ms:Math.round(elapsed),elbow:Math.round(sample.elbow),knee:Math.round(sample.knee)});
    this.minKnee=Math.min(this.minKnee,sample.knee);
    if(this.phase==="load" && elapsed>=130 && sample.wrist>.23 && sample.elbow>132 && sample.knee>=this.minKnee+11) {
      this.phase="follow";this.extended=t;this.maxElbow=sample.elbow;
      this.align=sample.elbowOffset;this.guide=sample.guideHeight;this.quality=sample.quality;
    }
    if(this.phase!=="follow") return null;
    this.maxElbow=Math.max(this.maxElbow,sample.elbow);
    const hold=t-this.extended;
    this.quality=Math.min(this.quality,sample.quality);
    if(hold<140 || (sample.wrist>.12 && hold<850)) return null;
    const result={
      id:this.reps.length+1, duration:Math.round(this.extended-this.started),
      hold:Math.round(hold), elbow:Math.round(this.maxElbow), knee:Math.round(this.minKnee),
      stance:this.stance, align:this.align, guide:this.guide, quality:this.quality,
      drift:this.startWidth>.05?Math.abs(sample.center-this.startCenter)/this.startWidth:null,
      trace:this.trace
    };
    this.reps.push(result);this.reset();return result;
  }
}

export function cues(rep,view) {
  const notes=[];
  if(rep.quality<.72) notes.push(["Tracking", "Reframe and repeat. One or more key joints had uncertain tracking at extension."]);
  if(rep.hold<440) notes.push(["Follow-through", "Try finishing with your shooting hand high and holding it a moment before lowering it."]);
  if(rep.elbow<155) notes.push(["Arm extension", "Try letting your shooting elbow extend smoothly as your legs rise. Review the trace from the side."]);
  if(rep.knee>148) notes.push(["Load", "Try a comfortable knee bend before extending into the shot."]);
  if(view==="front"&&rep.stance!==null&&(rep.stance<.68||rep.stance>1.55))
    notes.push(["Base width", "Check whether a comfortable base closer to shoulder width feels more balanced."]);
  if(view==="front"&&rep.align!==null&&rep.align>.35)
    notes.push(["Forearm alignment", "At extension, check whether your wrist tracks over your shooting elbow from this view."]);
  return notes.length?notes:[["Repeat this rep","Your tracked load, extension, and finish cleared the current coaching checks. Compare several reps for consistency."]];
}
