// node tests/paired-summary.mjs games-0.jsonl games-1.jsonl > summary.json
// Each leader pairing must play twice per seed. Report each opponent with
// equal weight so armies with more commanders do not dominate the average.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {leaders} from '../server/game.mjs';

const rows=process.argv.slice(2).flatMap(path=>readFileSync(path,'utf8').trim().split('\n').map(s=>JSON.parse(s)));
assert.ok(rows.length);
const keys=new Set();
const armies=Object.keys(leaders);
const key=(game,first)=>[game.a,game.b,game.la,game.lb,game.seedIndex,first].join('/');
for(const row of rows){
  assert.ok(armies.indexOf(row.a)<armies.indexOf(row.b));
  assert.ok(leaders[row.a].includes(row.la)&&leaders[row.b].includes(row.lb));
  assert.ok([0,1].includes(row.first));
  assert.ok(!row.timeout&&Math.min(row.pa,row.pb)<=0);
  assert.equal(row.winner,row.pa>0?row.a:row.pb>0?row.b:null);
  assert.ok(!keys.has(key(row,row.first)),'Duplicate game');
  keys.add(key(row,row.first));
}
for(const row of rows)assert.ok(keys.has(key(row,1-row.first)),'Missing reverse seat');
const mean=values=>values.reduce((a,b)=>a+b,0)/values.length;
const pct=p=>+(100*p).toFixed(2);
const result={games:rows.length,rounds:+mean(rows.map(r=>r.turn)).toFixed(2),factions:{}};
for(const faction of armies){
  const games=rows.filter(r=>[r.a,r.b].includes(faction));
  if(!games.length)continue;
  const opponent=r=>r.a===faction?r.b:r.a;
  const rivals=[...new Set(games.map(opponent))];
  const points=r=>r.winner===faction?1:r.winner?0:.5;
  const stats=sample=>{
    const wins=sample.filter(r=>r.winner===faction).length;
    const draws=sample.filter(r=>!r.winner).length;
    return {games:sample.length,wins,losses:sample.length-wins-draws,draws,score:pct(mean(sample.map(points)))};
  };
  function macro(subset){
    return pct(mean(rivals.map(other=>mean(subset.filter(r=>opponent(r)===other).map(points)))));
  }
  const leads=r=>r.first===Number(r.b===faction);
  const matchup={};
  for(const f of rivals){
    const pair=games.filter(r=>opponent(r)===f);
    const count=new Set(pair.map(r=>r.seedIndex)).size;
    assert.equal(pair.length,2*count*leaders[faction].length*leaders[f].length,'Missing leader pair');
    matchup[f]=stats(pair);
  }
  const byLeader={};
  for(const leader of leaders[faction]){
    const subset=games.filter(r=>(faction===r.a?r.la:r.lb)===leader);
    byLeader[leader]={...stats(subset),equalOpponent:macro(subset)};
  }
  result.factions[faction]={...stats(games),equalOpponent:macro(games),
    first:macro(games.filter(leads)),second:macro(games.filter(r=>!leads(r))),matchup,byLeader};
}
console.log(JSON.stringify(result,null,2));
