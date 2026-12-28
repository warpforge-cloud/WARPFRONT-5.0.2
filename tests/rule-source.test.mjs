import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {ruleScripts,workerRules} from '../server/rule-source.mjs';
import {CARDS,leaders,init,Game,LEGION_POOLS} from '../server/game.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const html=read('index.html');
test('Only tagged game modules are available to both server engines, in browser order',()=>{
  const scripts=ruleScripts(html,read);
  const known=scripts.map(s=>s.filename).filter(f=>f.endsWith('.js'));
  assert.deepEqual(known,['field-orders','tactical-planner','orks','first-legion','death-guard','golden-host','targets'].map(id=>'assets/'+id+'.js'));
  assert.throws(()=>ruleScripts(html+'<script src="assets/orks.js" data-wf-engine></script>',read));
  assert.throws(()=>ruleScripts(html+'<script src="../example.js" data-wf-engine></script>',read));
  assert.ok(!workerRules(html,read).includes('module.exports='));
});

test('Twin Fronts use disjoint card pools and real opening labels in both seats',()=>{
  const ids=Object.values(LEGION_POOLS).flat();
  assert.equal(new Set(ids).size,120);
  assert.equal(new Set(ids.map(id=>CARDS[id].legionArt)).size,120);
  assert.equal(CARDS.length,269);
  const sides={plague:'死亡守卫',custodes:'禁军联合军团'};
  for (const [a,title] of Object.entries(sides)){
    const b=a==='plague'?'custodes':'plague';
    assert.equal(leaders[a].length,3);
    for (const leader of leaders[a]){
      const g=new Game(init(leader,leaders[b][0],a,b));
      assert.ok(g.s.logs[0].includes('我方'+title+'，敌方'+sides[b]));
      for(const [side,faction] of [['p',a],['e',b]]){
        const cards=[...g.hand(side),...g.deck(side)];
        assert.equal(cards.length,30);
        assert.equal(new Set(cards).size,30);
        assert.ok(cards.every(id=>CARDS[id].faction===faction));
        assert.equal(cards.filter(id=>CARDS[id].kind==='tactic').length,8);
      }
    }
  }
});
