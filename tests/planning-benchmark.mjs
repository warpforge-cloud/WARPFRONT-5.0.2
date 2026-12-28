// Run after npm run build:cloudflare. Measure the local Worker engine, not network time.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const source=readFileSync('cloudflare-dist/worker.mjs','utf8')+'\nexport {Game,init,planningCopy,buildRevision,LEGION_POOLS}';
const originalInfo=console.info;
console.info=()=>{};
const {Game,init,planningCopy,buildRevision,LEGION_POOLS}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
console.info=originalInfo;
const g=new Game(init('plagueMarshal','helian','plague','custodes'));
for(const side of ['p','e'])for(let i=0;i<4;i++){
  const u=g.spawn(side,LEGION_POOLS[side==='e'?'custodes':'plague'][i],true);
  u.orders={mute:{turn:4,amount:1}};
  u.ready=true;
}
g.s.turn=g.s.enemyEnergy=7;
g.s.enemyLegionCards.hand[0]={discount:1};
const methods={original:g=>new Game({...g.s,logs:[]}),planningCopy};
assert.equal(JSON.stringify(methods.original(g).s), JSON.stringify(planningCopy(g).s));
const times={original:[],planningCopy:[]};
const iterations=3000;
for(let sample=0;sample<9;sample++){
  const names=Object.keys(methods);
  for(const name of (sample%2?names:names.reverse())){
    const run=methods[name];
    const t=process.cpuUsage();
    let count=0;
    for(let i=0;i<iterations;i++)count+=run(g).s.playerUnits.length;
    const elapsed=process.cpuUsage(t);
    assert.equal(count,4*iterations);
    if(sample>=2)times[name].push((elapsed.user+elapsed.system)/1000);
  }
}
function median(samples){return [...samples].sort((a,b)=>a-b)[3];}
const before=median(times.original), after=median(times.planningCopy);
console.log(JSON.stringify({buildRevision,iterations,medianMs:{before,after},cpuReductionPct:+((before-after)*100/before).toFixed(2),times},null,2));
