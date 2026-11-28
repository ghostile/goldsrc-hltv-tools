'use strict';
// Recorded effects and entity lifetimes, not det commands or server acceptance times.
const PipeTiming = (() => {
  const reference = { min: 0.600, max: 0.683, videoError: 0.017, fourMin: 2.600, fourMax: 2.650 };
  const distance = (a,b) => Math.hypot(...a.map((v,i)=>v-b[i]));
  function frameAt(T,t) {
    let a=0,b=T.length-1;
    while(a<b){const m=Math.ceil((a+b)/2);if(T[m]<=t+0.001)a=m;else b=m-1;}
    return a;
  }
  function build(meta,D) {
    const T=D.times, O=D.objs, levels=meta.levels?.length?meta.levels:[{t:meta.start,frame:0,events:meta.events,models:meta.models}];
    const levelAt=t=>{let i=levels.length-1;while(i>0&&levels[i].t>t+0.001)i--;return i;};
    const stepAt=t=>{const i=frameAt(T,t);return Math.max(0.001,i>0?T[i]-T[i-1]:0,i+1<T.length?T[i+1]-T[i]:0);};
    const pauses=[];let pause=null;
    for(const e of [...(meta.pauses||[]),...levels.slice(1).map(l=>({t:l.t,paused:false}))].sort((a,b)=>a.t-b.t)){
      if(e.paused){if(pause===null)pause=e.t;}else if(pause!==null){pauses.push([pause,e.t]);pause=null;}
    }
    if(pause!==null)pauses.push([pause,meta.end]);
    const elapsed=(a,b)=>Math.max(0,b-a-pauses.reduce((v,[x,y])=>v+Math.max(0,Math.min(b,y)-Math.max(a,x)),0));
    const launches=[],explosions=[],tracks=[],active=new Map();
    for(const source of ['events',...(!meta.hltv?['clientevents']:[])]){
    const layout=meta.buffers[source];
    const E=layout?new Float32Array(D.buf,layout[0],layout[1]/4):[];
    for(let o=0;o+15<E.length;o+=16){
      const t=E[o],level=levelAt(t),name=levels[level].events?.[E[o+2]]||'';
      if(/(?:^|\/)wpn\/tf_pipel\.sc$/i.test(name)){
        // If both streams record precisely the same event, keep the network one.
        if(source==='clientevents'&&launches.some(s=>s.source==='network'&&s.level===level&&s.slot===E[o+1]&&Math.abs(s.t-t)<0.001))continue;
        launches.push({id:launches.length,t,slot:E[o+1],level,source:source==='events'?'network':'client effect',status:'No unique pipe track'});
      }
      if(source==='events'&&/(?:^|\/)explode\/tf_pipe\.sc$/i.test(name))explosions.push({id:explosions.length,t,level,pos:Array.from(E.slice(o+3,o+6))});
    }
    }
    launches.sort((a,b)=>a.t-b.t);explosions.sort((a,b)=>a.t-b.t);
    // Object rows are deltas: a stationary pipe remains present until an explicit removal.
    for(let o=0;o+23<O.length;o+=24){
      const fi=O[o],t=T[fi],ent=O[o+1],level=levelAt(t),mi=O[o+2];
      const pipe=/(?:^|\/)pipebomb\.mdl$/i.test(levels[level].models?.[mi]||'');
      let tr=active.get(ent);
      if(tr&&(!pipe||tr.level!==level)){
        tr.end=t;tr.endFrame=fi;tr.removed=mi<0&&tr.level===level;active.delete(ent);tr=null;
      }
      if(!pipe)continue;
      const pos=Array.from(O.slice(o+3,o+6));
      if(!tr){tr={id:tracks.length,ent,level,start:t,startFrame:fi,first:pos,last:pos,rows:[]};tracks.push(tr);active.set(ent,tr);}
      tr.last=pos;tr.rows.push({t,pos});
    }
    // Both directions must be unique. Never resolve a tie just because one candidate is closer.
    const launchCandidates=new Map(),trackCandidates=new Map();
    for(const shot of launches){
      const candidates=[];
      for(const tr of tracks){
        if(tr.level!==shot.level||tr.startFrame===levels[tr.level].frame||tr.start<shot.t-0.002||tr.start-shot.t>0.120)continue;
        const fi=frameAt(T,shot.t),P=D.pos[shot.slot],flags=D.info?.[shot.slot]?.[fi];
        if(!P||flags===0)continue;
        const pos=Array.from(P.slice(fi*5,fi*5+3));
        if(distance(pos,tr.first)>160)continue;
        candidates.push(tr);if(!trackCandidates.has(tr.id))trackCandidates.set(tr.id,[]);trackCandidates.get(tr.id).push(shot);
      }
      launchCandidates.set(shot.id,candidates);
    }
    const explosionCandidates=new Map(),endCandidates=new Map();
    for(const tr of tracks){
      if(!tr.removed)continue;
      const candidates=explosions.filter(e=>e.level===tr.level&&Math.abs(e.t-tr.end)<=0.110&&e.t>=tr.start-0.002&&distance(e.pos,tr.last)<=96);
      endCandidates.set(tr.id,candidates);
      for(const e of candidates){if(!explosionCandidates.has(e.id))explosionCandidates.set(e.id,[]);explosionCandidates.get(e.id).push(tr);}
    }
    // Several nearby pipes can explode in the same packet. Spatial assignment is
    // ambiguous, but the time is still determined if distinct events cover ALL
    // competing tracks in that connected group and every event has the same time.
    const groupTimes=new Map(),visited=new Set();
    for(const first of tracks){
      if(visited.has(first.id)||!(endCandidates.get(first.id)||[]).length)continue;
      const group=[],events=new Map(),queue=[first];visited.add(first.id);
      while(queue.length){const tr=queue.pop();group.push(tr);for(const e of endCandidates.get(tr.id)||[]){
        events.set(e.id,e);for(const other of explosionCandidates.get(e.id)||[]){if(!visited.has(other.id)){visited.add(other.id);queue.push(other);}}
      }}
      const all=[...events.values()];
      if(group.length>64||all.length<group.length||Math.max(...all.map(e=>e.t))-Math.min(...all.map(e=>e.t))>0.002)continue;
      const used=new Map();
      const assign=(tr,seen)=>{for(const e of endCandidates.get(tr.id)||[]){if(seen.has(e.id))continue;seen.add(e.id);if(!used.has(e.id)||assign(used.get(e.id),seen)){used.set(e.id,tr);return true;}}return false;};
      if(group.every(tr=>assign(tr,new Set())))for(const tr of group)groupTimes.set(tr.id,all[0].t);
    }
    for(const shot of launches){
      const cs=launchCandidates.get(shot.id);
      if(cs.length!==1||trackCandidates.get(cs[0].id).length!==1){if(cs.length)shot.status='Ambiguous launch / pipe';continue;}
      const tr=cs[0];shot.entity=tr.ent;shot.track=tr.id;shot.appearance=tr.start;tr.launch=shot.id;
      if(!tr.removed){shot.status='No recorded removal';continue;}
      const es=endCandidates.get(tr.id)||[];
      const unique=es.length===1&&explosionCandidates.get(es[0].id).length===1;
      if(!unique&&!groupTimes.has(tr.id)){shot.status=es.length?'Ambiguous explosion / pipe':'Removal without matching explosion';continue;}
      const e={t:unique?es[0].t:groupTimes.get(tr.id)};shot.explosion=e.t;shot.disappearance=tr.end;
      shot.seconds=elapsed(shot.t,e.t);shot.disappearSeconds=elapsed(shot.t,tr.end);
      // One local snapshot interval at each endpoint + a 2 ms encoding cushion
      // (also covers the per-event rounding in exports older than version 17).
      // This is not a statistical confidence interval; packet loss and delayed effects can exceed it.
      shot.allowance=stepAt(shot.t)+stepAt(e.t)+0.002;
      shot.low=Math.max(0,shot.seconds-shot.allowance);shot.high=shot.seconds+shot.allowance;
      shot.ownerDied=(meta.kills||[]).some(k=>k[2]===shot.slot&&k[0]>=shot.t&&k[0]<=e.t+stepAt(e.t));
      shot.belowReference=shot.high<reference.min-reference.videoError;
      shot.review=shot.belowReference&&!shot.ownerDied&&shot.source==='network';
      shot.status=unique?'Unique track match (inferred)':'Shared-time group (inferred)';
    }
    const sequences=[];
    for(const slot of new Set(launches.map(s=>s.slot))){
      const list=launches.filter(s=>s.slot===slot);
      for(let i=0;i<list.length;i++){
        const s=list[i],next=list[i+1];
        if(s.explosion!==undefined&&next&&next.level===s.level&&next.t>=s.explosion)s.repipe=elapsed(s.explosion,next.t);
        const four=list.slice(i,i+4);
        if(four.length<4||four.some(x=>x.explosion===undefined||x.level!==s.level||x.ownerDied))continue;
        if(four.slice(0,3).some((x,j)=>four[j+1].t<x.explosion-0.002||elapsed(x.explosion,four[j+1].t)>0.200))continue;
        // An unpaired pipe appearing during the run could be an omitted launch event.
        if(tracks.some(tr=>tr.level===s.level&&tr.start>=s.t-0.002&&tr.start<=four[3].disappearance&&tr.launch===undefined))continue;
        const last=four[3],seconds=elapsed(s.t,last.disappearance),allowance=stepAt(s.t)+stepAt(last.disappearance)+0.002;
        sequences.push({slot,t:s.t,end:last.disappearance,seconds,allowance,ids:four.map(x=>x.id)});
      }
    }
    return {launches,sequences,tracks:tracks.length,explosions:explosions.length,unpairedTracks:tracks.filter(t=>t.launch===undefined).length,reference,pauses};
  }
  return {build,reference};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=PipeTiming;
