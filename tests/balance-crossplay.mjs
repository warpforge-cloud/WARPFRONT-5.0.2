// From repo root: WF_SAMPLES=7 node tests/balance-crossplay.mjs > games.jsonl
// Optional shard arguments: index and count. WF_ONLY filters by faction. WF_OFFSET skips seeds.
import {readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=resolve(process.env.WF_REPO||process.cwd());
const sourcePath=JSON.stringify(root);
const engine=readFileSync(join(root,'server/game.mjs'),'utf8')
  .replace("'./rule-source.mjs'",JSON.stringify(pathToFileURL(join(root,'server/rule-source.mjs')).href))
  .replace("new URL('../'+path,import.meta.url)",sourcePath+"+'/'+path")
  .replace('vm.createContext({window:{}})','vm.createContext({window:{},Math})');
if(!engine.includes("vm.createContext({window:{},Math})")||engine.includes("import.meta.url"))throw Error("Update simulation engine bindings");
// Optional local simulation of the built Worker. Never contact deployed rooms.
const worker = process.env.WF_WORKER === '1';
const source=worker ? readFileSync(join(root,'cloudflare-dist/worker.mjs'),'utf8')+
  '\nexport {Game,start,leaders,over,perspective,apply};' : engine;
const moduleUrl='data:text/javascript;base64,'+Buffer.from(source).toString('base64');
const info=console.info;
if(worker)console.info=()=>{};
const {Game,start,leaders,over,perspective,apply}=await import(moduleUrl);
console.info=info;

// Observe only the live game. The planner also creates speculative games.
let live,played,seen;
for(const method of ['deploy','playTactic']){
  const original=Game.prototype[method];
  Game.prototype[method]=function(side,index,...rest){
    if(this!==live)return original.call(this,side,index,...rest);
    const id=this.hand(side)[index];
    const ok=original.call(this,side,index,...rest);
    if(ok)played.add(id);
    return ok;
  };
}
const offset=Number(process.env.WF_OFFSET||0);
const processIndex=Number(process.argv[2]||0);
const workers=Number(process.argv[3]||1);
const samples=Number(process.env.WF_SAMPLES||4);
const factions=Object.keys(leaders);
if(![offset,processIndex,workers,samples].every(Number.isSafeInteger)||offset<0||processIndex<0||processIndex>=workers||samples<1)throw Error("Invalid sample or shard");
let index=0;
for(const [at,a] of factions.entries())for(const b of factions.slice(at+1)){
  for(const [i,la] of leaders[a].entries())for(const [j,lb] of leaders[b].entries()){
    for(let repeat=0;repeat<samples;repeat++)for(const first of [0,1]){
      if(index++%workers!==processIndex)continue;
      if(process.env.WF_ONLY&&!process.env.WF_ONLY.split(',').some(f=>f===a||f===b))continue;
      let seed=(((factions.indexOf(a)+1)*1299827)^(factions.indexOf(b)*11867)^(i*5369)^(j*7789)^((repeat+offset+1)*217645177))>>>0;
      Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
      const players=[{leader:la,faction:a},{leader:lb,faction:b}];
      const match=start(players,first);
      let turns=0;
      played=new Set();seen=new Set();
      while(!over(match.state)&&turns++<100){
        const view=match.active==='p'?'e':'p';
        const g=new Game(perspective(match.state,view));
        live=g;
        for(const id of g.hand('e'))seen.add(id);
        // The AI always evaluates from seat e after the perspective swap.
        g.s.aiFirst=view==='e';
        g.aiOpeningSkill?.();
        if(!over(g.s)){
          g.aiDeployPhase();
          g.aiCommanderSkillPhase();
          g.aiUnitSkillPhase();
          g.aiAttackPhase();
          g.aiCommanderAttackPhase();
        }
        if(g.s.logs.some(line=>line.includes('环节异常')))throw Error(g.s.logs.find(line=>line.includes('环节异常')));
        if(g.units('e').length>6||g.hand('e').length>9||g.s.enemyEnergy<0)throw Error('illegal state');
        delete g.s.aiFirst;
        match.state=perspective(g.s,view);
        if(!over(match.state))apply(match,match.active,{type:'end',rev:match.rev});
      }
      const pa=match.state[first===0?'playerHP':'enemyHP'];
      const pb=match.state[first===0?'enemyHP':'playerHP'];
      const winner=pa>0&&pb<=0?a:pb>0&&pa<=0?b:null;
      console.log(JSON.stringify({a,b,la,lb,first,pa,pb,winner,turn:match.state.turn,timeout:!over(match.state),seedIndex:repeat+offset,seen:[...seen],played:[...played]}));
    }
  }
}
