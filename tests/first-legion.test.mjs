import assert from 'node:assert/strict';
import test from 'node:test';
import {CARDS,Game,LEGION_POOLS,init,start,apply,snapshot,other} from '../server/game.mjs';

const id=name=>CARDS.findIndex((c,i)=>i>=149&&c.name===name);
const add=(g,s,name)=>g.spawn(s,id(name),true);
const orders=(g,s,...names)=>{
  g.hand(s).splice(0,9,...names.map(id));
  g.orkCardMeta(s).hand=names.map(()=>null);
};
const fixture=(leader='belial',faction='inner')=>{
  const g=new Game(init(leader,leader,faction,faction));
  g.s.turn=g.s.energy=g.s.enemyEnergy=g.s.maxEnergy=12;
  return g;
};
const armor=(unit,n)=>{unit.armor=n;return unit;};
const ready=u=>{u.ready=true;return u;};

test('first legion has two disjoint 30-card pools and exact panels',()=>{
  const angels=[[1,3,1,2],[2,5,2,2],[2,5,3,1],[3,6,2,3],[3,5,2,3],[3,5,2,4],
    [3,5,3,2],[3,6,3,3],[4,5,1,5],[4,6,2,5],[4,8,4,1],[4,5,2,2],
    [5,7,4,2],[5,7,3,3],[5,8,4,4],[5,10,4,3],[6,11,5,3],[6,11,1,3],
    [7,12,1,8],[7,13,6,5],[9,20,7,8],[10,22,3,12]];
  const inner=[[2,4,2,2],[2,5,3,1],[3,6,3,2],[3,6,3,1],[4,7,4,2],[4,8,3,3],
    [5,9,3,5],[5,10,5,0],[5,8,2,3],[5,9,3,3],[5,9,5,1],[6,12,5,1],
    [6,12,6,1],[6,11,5,2],[6,10,3,4],[7,15,6,0],[8,16,7,0],[7,12,6,2],
    [8,13,3,6],[9,20,8,5],[10,24,3,10],[12,26,10,2]];
  const match=start([{faction:'angels',leader:'lion'},{faction:'inner',leader:'belial'}],0);
  for(const [side,f,want] of [['p','angels',angels],['e','inner',inner]]){
    const deck=LEGION_POOLS[f].map(id=>CARDS[id]);
    assert.deepEqual(Array.from(deck.slice(0,22),c=>[c.cost,c.hp,c.m,c.r]),want);
    assert.deepEqual(Array.from(deck.slice(22),c=>c.cost),f==='angels'?[1,2,2,3,3,4,4,6]:[1,2,2,3,3,4,5,6]);
    assert.deepEqual(new Set([...new Game(match.state).hand(side),...new Game(match.state).deck(side)]),new Set(LEGION_POOLS[f]));
  }
});
test('mark applies to real normal target once, stacks for sergeant and plasma consumes it',()=>{
  const g=fixture('lion','angels');
  const scout=add(g,'p','侦察兵'),sergeant=ready(add(g,'p','黑暗天使军士'));
  const target=armor(add(g,'e','剑卫老兵'),0);
  assert.ok(g.useSkill('p',scout.uid,target.uid));
  assert.equal(snapshot({state:g.s,active:'p',rev:0},'e').state.playerUnits[0].legionMark,'enemy');
  assert.equal(g.attack('p',sergeant.uid,target.uid,'远程'),'');
  assert.equal(target.hp,3);
  assert.equal(target.legionMark,undefined);
  target.hp=8;
  orders(g,'p','瞬间誓言','等离子齐射');
  assert.ok(g.playTactic('p',0,target.uid));
  assert.ok(g.playTactic('p',0,target.uid));
  assert.equal(target.hp,1);
  assert.equal(target.legionMark,undefined);
});
test('seal lasts one owner turn, rejects duplicate targets, permits attack and passive armour',()=>{
  const g=fixture(), psyker=add(g,'p','以西结');
  const a=add(g,'e','死翼冠军'),b=add(g,'e','死翼等离子终结者');
  assert.equal(g.useSkill('p',psyker.uid,[a.uid,a.uid]),false);
  assert.ok(g.useSkill('p',psyker.uid,[a.uid,b.uid]));
  assert.equal(psyker.armor,2);
  g.finishOrkSide('p');g.beginSide('e');
  assert.equal(g.canSkill('e',a),false);
  assert.equal(g.attack('e',a.uid,'commander','近战'),'');
  g.finishOrkSide('e');g.beginSide('e');
  assert.equal(g.canSkill('e',b),true);
});
test('champion growth respects honour cap, extra actions stack and ranged boost consumes only on firing',()=>{
  const g=fixture();
  const c=ready(add(g,'p','内环冠军'));
  c.legionHonor=3;
  c.hp=13;
  assert.ok(g.useSkill('p',c.uid,null,0));
  assert.equal(c.hpMax,28);
  assert.equal(c.hp,15);
  assert.equal(c.legionHonor,3);
  assert.ok(g.commanderSkill('p',c.uid));
  assert.ok(g.useSkill('p',c.uid,null,1));
  assert.equal(c.hp,26);
  assert.equal(c.legionExtra,2);
  g.s.energy=3;
  assert.ok(g.useSkill('p',c.uid,null,2));
  assert.equal(g.unitPower(c,'p','远程'),7);
  assert.equal(g.attack('p',c.uid,'commander','近战'),'');
  assert.equal(g.unitPower(c,'p','远程'),7);
  assert.equal(g.attack('p',c.uid,'commander','远程'),'');
  assert.equal(g.unitPower(c,'p','远程'),2);
  assert.ok(c.ready);
  assert.equal(g.attack('p',c.uid,'commander','近战'),'');
  assert.equal(c.ready,false);
  const clone=new Game(JSON.parse(JSON.stringify(g.s)));
  clone.s.energy=12;
  assert.equal(clone.useSkill('p',add(clone,'p','内环冠军').uid,null,1),false);
});
test('Belial re-enables spent or freshly deployed units and heals at end with a qualifying guard',()=>{
  for(const readyState of [false,true]){
    const g=fixture();
    const guard=add(g,'p','死翼骑士');
    guard.ready=readyState;
    guard.hp=5;
    g.s.playerHP=37;
    assert.ok(g.commanderSkill('p',guard.uid));
    assert.equal(guard.hp,8);
    assert.equal(guard.ready,true);
    assert.equal(guard.legionExtra||0,Number(readyState));
    g.finishOrkSide('p');
    assert.equal(guard.legionExtra,undefined);
    assert.equal(g.s.playerHP,38);
  }
});
test('Lion armour, first-hit reduction and parry; Azrael discount and kill recovery',()=>{
  const g=fixture('lion','angels');
  orders(g,'p','死翼终结者','鸦翼黑骑士');
  assert.ok(g.deploy('p',0));
  assert.equal(g.units('p')[0].armor,3);
  assert.ok(g.deploy('p',0));
  assert.equal(g.units('p')[1].armor,0);
  g.damageCommander('p',4);g.damageCommander('p',4);
  assert.equal(g.s.playerHP,36);
  g.s.energy=3;
  assert.ok(g.commanderSkill('p'));
  assert.equal(g.attack('p','commander','commander','近战'),'');
  assert.equal(g.s.playerHP,36);
  assert.equal(g.s.enemyHP,37);
  const a=fixture('azrael','angels');
  const ally=add(a,'p','剑卫老兵');
  orders(a,'p','顽强防御','等离子齐射');
  assert.ok(a.commanderSkill('p'));
  assert.equal(ally.armor,4);
  assert.equal(a.handCardCost('p',0),1);
  assert.ok(a.playTactic('p',0,ally.uid));
  const enemy=add(a,'e','侦察兵');
  assert.equal(a.handCardCost('p',0),4);
  assert.ok(a.playTactic('p',0,enemy.uid));
  assert.equal(a.s.energy,5);
});
test('watcher and unyielding protect independently before armour; rewards and buffs clear',()=>{
  const g=fixture();
  const u=add(g,'p','死翼骑士');
  orders(g,'p','黑暗守望者');
  assert.ok(g.playTactic('p',0,u.uid));
  g.damageUnit('p',u.uid,4);
  assert.equal(u.armor,2);
  assert.equal(u.legionUnyielding,true);
  g.damageUnit('p',u.uid,3);
  assert.equal(u.armor,1);
  assert.equal(u.legionUnyielding,undefined);
  g.beginSide('p');
  assert.equal(u.legionUnyielding,true);
});
test('summons discount follows drawn card with phase limit, and Raider discount is spent once',()=>{
  const g=fixture();
  g.s.turn=1;
  const term=id('死翼重装终结者'), elite=id('内环冠军');
  const raider=add(g,'p','死翼兰德掠袭者');
  g.s.playerDeck=[elite,term,term];
  orders(g,'p','内环召集令');
  assert.ok(g.playTactic('p',0));
  assert.deepEqual(Array.from(g.hand('p')),[term,term]);
  assert.deepEqual(Array.from(g.deck('p')),[elite]);
  assert.equal(g.handCardCost('p',0),3);
  assert.equal(g.handCardCost('p',1),4);
  assert.ok(g.useSkill('p',raider.uid));
  assert.equal(g.handCardCost('p',0),1);
  assert.ok(g.deploy('p',0));
  assert.equal(g.handCardCost('p',0),4);
});
