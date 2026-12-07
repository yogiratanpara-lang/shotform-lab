import test from "node:test";
import assert from "node:assert/strict";
import {angle, feetMeasure, measure, RepTracker, cues} from "./mechanics.mjs";

const frame=(mode,knee,elbow,wrist,wristAngle=170)=>({mode,knee,elbow,wrist,wristAngle,
  quality:.90,center:.50,shoulderWidth:.24,stance:mode==="full"?1:null,
  hipAngle:mode==="full"?152:null,otherKnee:null,ankle:mode==="full"?92:null,guideGap:.5,elbowOffset:null});
function start(tracker,mode){
  for(const t of [0,100,240])tracker.update(frame(mode,mode==="full"?174:null,162,-.66),t);
}
test("full shot progresses through set, load, extend, and hold",()=>{
  const tracker=new RepTracker();start(tracker,"full");
  assert.equal(tracker.phase,"set");
  tracker.update(frame("full",126,105,-.04),300);assert.equal(tracker.phase,"load");
  tracker.update(frame("full",140,124,.14),430);assert.equal(tracker.phase,"extend");
  tracker.update(frame("full",166,164,.48),520);assert.equal(tracker.phase,"hold");
  tracker.update(frame("full",173,175,.55,145),640);
  const result=tracker.update(frame("full",174,148,-.1,140),800);
  assert.equal(result.frames.load.knee,126);assert.equal(result.riseMs,220);
  assert.equal(result.holdMs,120);assert.equal(result.wristChange,-25);assert.equal(cues(result)[0][0],"Keep the finish up");
});
test("hips-up rep uses elbow motion with no leg data",()=>{
  const tracker=new RepTracker();start(tracker,"upper");
  tracker.update(frame("upper",null,98,-.01),300);
  tracker.update(frame("upper",null,121,.13),430);assert.equal(tracker.phase,"extend");
  tracker.update(frame("upper",null,156,.49),520);assert.equal(tracker.phase,"hold");
  const rep=tracker.update(frame("upper",null,130,-.1),710);
  assert.equal(rep.mode,"upper");assert.equal(rep.kneeRise,null);
});
test("failed tracking and raised idle pose do not generate reps",()=>{
  const t=new RepTracker();start(t,"full");t.update(frame("full",126,110,.03),300);
  t.update(null,710);assert.equal(t.phase,"set");
  t.update(frame("full",174,166,.5),760);assert.equal(t.reps.length,0);
});
test("hips-up measurements accept cropped feet and suppress untracked wrist",()=>{
  const p=Array.from({length:33},()=>({x:.5,y:.5,visibility:0}));
  for(const [id,x,y] of [[12,.66,.32],[14,.72,.43],[16,.70,.25],[24,.63,.72]])p[id]={x,y,visibility:.94};
  const measurement=measure(p,"right","side",1,"upper");
  assert.ok(measurement);assert.equal(measurement.wristAngle,null);assert.equal(measure(p,"right","side",1,"full"),null);
});
test("overhead feet angles are signed relative to the target",()=>{
  const p=[];
  for(const [id,x,y] of [[29,.35,.68],[31,.35,.40],[30,.64,.63],[32,.78,.49]])p[id]={x,y,visibility:1};
  const f=feetMeasure(p,1);assert.equal(f.feet.left.angle,0);assert.ok(Math.abs(f.feet.right.angle-45)<1e-8);
  assert.ok(Math.abs(f.spread-45)<1e-8);assert.equal(angle({x:0,y:0},{x:1,y:0},{x:1,y:1}),90);
});
