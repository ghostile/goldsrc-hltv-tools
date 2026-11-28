const assert=require('node:assert/strict');
const {build}=require('../web/pipe_timing.js');
function fixture({shots=[{t:1}],pipes=[{start:1,end:1.6}],blasts=[{t:1.6}],pauses=[],kills=[],step=.01,local=false}={}){
  const T=Float32Array.from({length:1201},(_,i)=>i*step),events=[],rows=[];
  for(const s of shots)events.push([s.t,s.slot||1,s.grenade?3:1,...Array(13).fill(0)]);
  for(const e of blasts)events.push([e.t,1023,2,...(e.pos||[20,0,0]),...Array(10).fill(0)]);
  const E=new Float32Array(events.flat()),pos=new Float32Array(T.length*5),info=new Uint32Array(T.length).fill(1);
  pipes.forEach((p,i)=>{
    const r=Array(24).fill(0);r[0]=Math.round(p.start/step);r[1]=p.ent||100+i;r[2]=p.grenade?2:1;r.splice(3,3,...(p.pos||[20,0,0]));rows.push(r);
    if(p.end!==undefined){const e=Array(24).fill(0);e[0]=Math.round(p.end/step);e[1]=r[1];e[2]=-1;rows.push(e);}
  });rows.sort((a,b)=>a[0]-b[0]);
  const meta={start:0,end:T.at(-1),pauses,kills,buffers:{events:[0,E.byteLength]},levels:[{t:0,frame:0,models:{1:'models/pipebomb.mdl',2:'models/ngrenade.mdl'},events:{1:'events/wpn/tf_pipel.sc',2:'events/explode/tf_pipe.sc',3:'events/wpn/tf_gl.sc'}}]};
  if(local){meta.hltv=false;meta.buffers={events:[shots.length*64,blasts.length*64],clientevents:[0,shots.length*64]};}
  return build(meta,{times:T,buf:E.buffer,objs:new Float32Array(rows.flat()),pos:{1:pos,2:pos},info:{1:info,2:info}});
}
let r=fixture();assert.equal(r.launches.length,1);assert.ok(Math.abs(r.launches[0].seconds-.6)<.001);assert.equal(r.launches[0].review,false);
// Older planted pipe must not be timed from the new launch.
r=fixture({shots:[{t:.1},{t:.6}],pipes:[{start:.1,end:.65},{start:.6,end:2}],blasts:[{t:.65},{t:2}]});
assert.ok(Math.abs(r.launches[0].seconds-.55)<.001);assert.ok(Math.abs(r.launches[1].seconds-1.4)<.001);
// Two players near one new pipe: no arbitrary owner selection.
r=fixture({shots:[{t:1},{t:1,slot:2}]});assert.ok(r.launches.every(s=>s.seconds===undefined));
// Same-time multi-pipe group has a determined time only with enough distinct effects.
r=fixture({shots:[{t:1},{t:1.3}],pipes:[{start:1,end:2},{start:1.3,end:2}],blasts:[{t:2},{t:2}]});
assert.equal(r.launches.filter(s=>s.seconds!==undefined).length,2);assert.equal(r.launches[0].status,'Shared-time group (inferred)');
r=fixture({shots:[{t:1},{t:1.3}],pipes:[{start:1,end:2},{start:1.3,end:2}],blasts:[{t:2}]});assert.ok(r.launches.every(s=>s.seconds===undefined));
// Competing explosion times cannot be reduced to an arbitrary nearest timestamp.
r=fixture({blasts:[{t:1.6},{t:1.65}]});assert.equal(r.launches[0].seconds,undefined);
// Reused entity index starts a new lifetime after explicit removal.
r=fixture({shots:[{t:1},{t:2}],pipes:[{start:1,end:1.6,ent:100},{start:2,end:2.6,ent:100}],blasts:[{t:1.6},{t:2.6}]});assert.ok(r.launches.every(s=>Math.abs(s.seconds-.6)<.001));
// Regular grenade fire / model cannot stand in for a pipe.
r=fixture({shots:[{t:1,grenade:true}]});assert.equal(r.launches.length,0);
r=fixture({pipes:[{start:1,end:1.6,grenade:true}]});assert.equal(r.launches[0].seconds,undefined);
// Missing destruction evidence is not a fast det.
r=fixture({blasts:[]});assert.equal(r.launches[0].seconds,undefined);
r=fixture({pipes:[{start:1}]});assert.equal(r.launches[0].seconds,undefined);
// Exclude paused game time and avoid calling death-associated bursts manual quick dets.
r=fixture({pipes:[{start:1,end:6.6}],blasts:[{t:6.6}],pauses:[{t:1.2,paused:true},{t:6.2,paused:false}]});assert.ok(Math.abs(r.launches[0].seconds-.6)<.001);
r=fixture({pipes:[{start:1,end:1.2}],blasts:[{t:1.2}],kills:[[1.2,2,1,'rocket']]});assert.equal(r.launches[0].ownerDied,true);assert.equal(r.launches[0].review,false);
r=fixture({pipes:[{start:1,end:1.2}],blasts:[{t:1.2}]});assert.equal(r.launches[0].review,true);
// At 20 Hz, a nominal 0.55 s result overlaps the 0.6 reference.
r=fixture({pipes:[{start:1,end:1.55}],blasts:[{t:1.55}],step:.05});assert.equal(r.launches[0].review,false);
const shots=[1,1.67,2.34,3.01].map(t=>({t})),ends=[1.62,2.29,2.96,3.65];
r=fixture({shots,pipes:shots.map((s,i)=>({start:s.t,end:ends[i]})),blasts:ends.map(t=>({t}))});assert.equal(r.sequences.length,1);assert.ok(Math.abs(r.sequences[0].seconds-2.65)<.001);
// Omitted launch during a run prevents reporting a complete four-pipe sequence.
r=fixture({shots,pipes:[...shots.map((s,i)=>({start:s.t,end:ends[i]})),{start:1.9,pos:[500,0,0]}],blasts:ends.map(t=>({t}))});assert.equal(r.sequences.length,0);
r=fixture({local:true});assert.equal(r.launches.length,1);assert.equal(r.launches[0].source,'client effect');assert.ok(Math.abs(r.launches[0].seconds-.6)<.001);
r=fixture({local:true,pipes:[{start:1,end:1.2}],blasts:[{t:1.2}]});assert.equal(r.launches[0].belowReference,true);assert.equal(r.launches[0].review,false);
console.log('Pipe timing: 19 synthetic cases passed');
