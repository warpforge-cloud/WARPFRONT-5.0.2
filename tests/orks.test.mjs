import assert from 'node:assert/strict';
import test from 'node:test';
import {Game,CARDS,apply,snapshot,start,other} from '../server/game.mjs';

const cards=Array.from(CARDS).filter(c=>c.faction==='orks');
const id=name=>CARDS.findIndex(c=>c.name===name);
const commander=(faction,leader)=>({faction,leader});
const setup=(leader='ghazghkull',foe='grukk')=>new Game(start([commander('orks',leader),commander('orks',foe)],0).state);
function fixture(side,leader='ghazghkull'){
  const g=side==='p'?setup(leader):setup('ghazghkull',leader);
  g.s.turn=12;
  g.s.energy=g.s.enemyEnergy=g.s.maxEnergy=12;
  return g;
}
function hand(g,s,...names){
  const h=g.hand(s);
  h.splice(0,h.length,...names.map(id));
  g.orkCardMeta(s).hand=h.map(()=>null);
}
const ready=u=>{u.ready=true;return u};
const spawn=(g,s,name)=>g.spawn(s,id(name),true);
const match=(g,active='p')=>({state:g.s,active,rev:0});
const use=(m,type,request={})=>apply(m,m.active,{type,rev:m.rev,...request});
const life=(g,side)=>g.s[g.hpKey(side)];

test('36 audited base cards, exact order and seven intrinsic Vanguard units',()=>{
  assert.equal(cards.length,36);
  assert.deepEqual(cards.slice(0,26).map(c=>[c.cost,c.hp,c.m,c.r]),[
    [1,2,1,1],[2,3,1,0],[2,4,2,1],[2,3,3,2],[3,5,2,3],[3,4,4,1],[3,4,2,2],
    [4,5,2,4],[4,5,2,4],[5,8,3,5],[3,4,2,2],[4,5,3,1],[4,6,2,5],[5,9,3,2],
    [6,11,4,3],[4,5,4,2],[5,7,3,1],[5,7,2,4],[3,5,3,3],[3,7,1,3],[4,8,3,2],
    [6,15,6,3],[5,9,1,5],[7,15,4,4],[9,22,8,7],[12,28,8,8],
  ]);
  assert.deepEqual(cards.slice(26).map(c=>c.cost),[2,1,3,2,3,4,4,4,6,5]);
  assert.deepEqual(cards.filter(c=>c.guard).map(c=>c.name),['手枪小子','伤疤老大','兽人老大','屁精坦克','杀戮罐头','战斗堡垒车','践踏者']);
  assert.equal(cards.filter(c=>c.inf).length,18);
  assert.equal(cards.filter(c=>c.vehicle).length,8);
});
for(const side of ['p','e'])test('every Ork card and active skill through authoritative requests: '+side,()=>{
  let skills=0;
  for(const c of cards){
    const foe=other(side);
    {
      const g=fixture(side);
      const a=spawn(g,side,'战斗堡垒车'),b=spawn(g,foe,'死亡无畏');
      a.hp-=3;
      hand(g,side,c.name,'屁精');
      const m=match(g,side);
      const target=c.target==='ally'?a.uid:c.target==='enemy'?b.uid:null;
      assert.doesNotThrow(()=>use(m,'play',{index:0,target}),c.name);
      assert.equal(m.rev,1);
      assert.ok(snapshot(m,foe).state.enemyHand.every(x=>x===null));
      assert.equal(snapshot(m,foe).state.enemyOrkCards,undefined);
    }
    for(const [index,skill] of c.skills.entries()){
      const g=fixture(side);
      const user=spawn(g,side,c.name);
      const v=spawn(g,side,'战斗堡垒车'),inf=spawn(g,side,'兽人小子');
      v.hp-=3;inf.hp-=2;
      const enemy=spawn(g,foe,'死亡无畏');
      spawn(g,foe,'屁精坦克');
      const target={none:null,ally:inf.uid,allyInf:inf.uid,allyVehicle:v.uid,enemy:enemy.uid}[skill.target];
      const m=match(g,side);
      assert.doesNotThrow(()=>use(m,'skill',{actor:user.uid,index,target}),c.name+' '+skill.name);
      assert.equal(m.state[g.energyKey(side)],12-skill.cost);
      assert.throws(()=>use(m,'skill',{actor:user.uid,index,target}),c.name+' used twice');
      skills++;
    }
  }
  assert.equal(skills,22);
});
test('Tide follows original and copy through discard recycle and hand limit',()=>{
  const g=fixture('p','zagstruk');
  hand(g,'p','兽人小子');
  assert.equal(g.handCardCost('p',0),1);
  assert.ok(g.deploy('p',0));
  assert.equal(g.hand('p').length,1);
  assert.equal(g.handCardCost('p',0),3);
  assert.ok(g.deploy('p',0));
  assert.equal(g.hand('p').length,0);
  g.deck('p').length=0;g.orkCardMeta('p').deck.length=0;
  assert.ok(g.draw('p'));
  assert.ok(g.deploy('p',0));
  assert.equal(g.hand('p').length,0);
  hand(g,'p',...Array(9).fill('屁精'));
  assert.ok(g.deploy('p',0));
  assert.equal(g.hand('p').length,9);
});
test('Muscle gives melee to the two drawn units and tracks each independently',()=>{
  const g=fixture('p');
  hand(g,'p','肌肉狂潮','兽人小子');
  g.s.playerDeck=[id('攻击史古格'),id('兽人小子'),id('手枪小子')];
  g.orkCardMeta('p').deck=[null,null,null];
  assert.ok(g.playTactic('p',0));
  assert.equal(g.hand('p').length,3);
  assert.equal(g.handCardMelee('p',0),3);
  const reinforced=g.hand('p').indexOf(id('兽人小子'),1);
  assert.equal(g.handCardMelee('p',reinforced),4);
  assert.ok(g.deploy('p',reinforced));
  const v=g.units('p')[0];
  assert.equal(g.unitPower(v,'p','近战'),4);
  assert.equal(g.handCardMelee('p',g.hand('p').length-1),3);
  assert.equal(CARDS[id('兽人小子')].m,3);
});
test('Mob fires only from another unit’s normal attack, with no repeat or leftover temporary buff',()=>{
  const g=fixture('p','grukk');
  const mob=ready(spawn(g,'p','掠夺小子'));
  const guard=spawn(g,'p','伤疤老大');
  const boy=ready(spawn(g,'p','兽人小子'));
  const tank=spawn(g,'e','死亡无畏');
  g.damageUnit('e',tank.uid,1,'技能','p');
  assert.equal(mob.orkRanged,undefined);
  assert.equal(g.attack('p',mob.uid,tank.uid,'远程'),'');
  assert.equal(mob.orkRanged,undefined);
  assert.equal(guard.permanentMelee,1);
  assert.equal(g.attack('p',boy.uid,tank.uid,'远程'),'');
  assert.equal(mob.orkRanged,1);
  assert.equal(guard.permanentMelee,1);
  g.finishOrkSide('p');
  assert.equal(mob.orkRanged,0);
  assert.equal(guard.permanentMelee,1);
});
test('tokens, aura, stealth and repair use shared battle rules',()=>{
  const g=fixture('p');
  const boy=spawn(g,'p','兽人小子');
  const ninja=spawn(g,'p','特战小子');
  spawn(g,'p','旗手老大');spawn(g,'p','旗手老大');
  assert.equal(g.unitPower(boy,'p','近战'),4);
  hand(g,'p','屁精大军');
  assert.ok(g.playTactic('p',0));
  assert.equal(g.units('p').length,6);
  assert.equal(g.guards('p').length,2);
  assert.equal(g.hand('p').length,0);
  assert.ok(ninja.hidden);
  g.playerNextRound();
  assert.ok(ninja.hidden);
  assert.equal(g.attack('p',ninja.uid,'commander','近战'),'');
  assert.equal(ninja.hidden,false);
  const heal=fixture('e'), v=spawn(heal,'e','死亡无畏');
  spawn(heal,'e','维修小子');v.hp-=5;
  heal.finishOrkSide('e');
  assert.equal(v.hp,11);
});
test('commander cooldown, issued-card discount, passive death and direct kill',()=>{
  const g=fixture('p','ghazghkull'),v=spawn(g,'p','兽人小子'),dead=spawn(g,'p','屁精');
  g.s.energy=3;
  assert.equal(g.commanderSkill('p'),false);
  g.s.energy=4;
  assert.ok(g.commanderSkill('p'));
  assert.equal(g.s.energy,0);
  assert.equal(g.unitPower(v,'p','近战'),5);
  assert.equal(v.armor,1);
  g.damageUnit('p',dead.uid,8);
  assert.equal(v.permanentMelee,1);
  g.finishOrkSide('p');
  assert.equal(g.unitPower(v,'p','近战'),4);
  g.s.energy=4;g.s.playerCmdSkillUsed=false;g.s.turn++;
  assert.equal(g.commanderSkill('p'),false);
  g.s.turn++;
  assert.ok(g.commanderSkill('p'));
  const z=fixture('p','zagstruk');
  z.s.energy=3;
  assert.equal(z.commanderSkill('p'),false);
  z.s.energy=4;
  assert.ok(z.commanderSkill('p'));
  assert.equal(z.s.energy,0);
  assert.equal(z.units('p')[0].card,id('风暴小子'));
  assert.ok(z.units('p')[0].ready);
  const r=fixture('e','grukk');
  hand(r,'e');
  assert.ok(r.commanderSkill('e'));
  assert.equal(r.handCardCost('e',0),1);
  assert.ok(r.deploy('e',0));
  assert.equal(r.hand('e').length,0);
  const attacker=ready(r.units('e')[0]);
  const victim=spawn(r,'p','屁精');
  r.s.enemyHP=30;
  assert.equal(r.attack('e',attacker.uid,victim.uid,'近战'),'');
  assert.equal(life(r,'e'),31);
});
test('extra commander attack is exactly one and expires at end of turn',()=>{
  for(const hadAttacked of [false,true]){
    const g=fixture('p');
    hand(g,'p','杀个痛快');
    g.s.cmdUsed=hadAttacked;
    g.s.energy=3;
    assert.equal(g.playTactic('p',0),false);
    g.s.energy=4;
    assert.ok(g.playTactic('p',0));
    assert.equal(g.s.energy,0);
    assert.equal(g.leaderPower('p','近战'),5);
    const results=Array.from({length:3},()=>g.attack('p','commander','commander','近战')==='');
    assert.deepEqual(results,hadAttacked?[true,false,false]:[true,true,false]);
    g.finishOrkSide('p');
    assert.equal(g.leaderPower('p','近战'),3);
  }
});
test('Stompa lifetime restriction follows its recycled card, Mob and guard growth respect caps',()=>{
  const g=fixture('p');
  hand(g,'p','践踏者');
  assert.ok(g.deploy('p',0));
  g.s.energy=12;
  const first=g.units('p')[0];
  assert.ok(g.useSkill('p',first.uid,null,1));
  assert.equal(g.unitPower(first,'p','远程'),13);
  assert.ok(!g.useSkill('p',first.uid,null,1));
  g.deck('p').length=0;g.orkCardMeta('p').deck.length=0;
  assert.ok(g.draw('p'));g.s.energy=12;
  assert.ok(g.deploy('p',0));g.s.energy=12;
  assert.equal(g.canSkill('p',g.units('p')[1],1),false);
  g.beginSide('p');
  assert.equal(first.armor,3);
});

test('Pyromaniaks requires and spends six energy on either seat',()=>{
  for(const side of ['p','e']){
    const g=fixture(side);
    const victim=spawn(g,other(side),'手枪小子');
    hand(g,side,'纵火狂');
    g.s[g.energyKey(side)]=5;
    const m=match(g,side);
    assert.throws(()=>use(m,'play',{index:0}));
    assert.equal(m.rev,0);
    g.s[g.energyKey(side)]=6;
    use(m,'play',{index:0});
    assert.equal(m.state[g.energyKey(side)],0);
    assert.equal(new Game(m.state).find(other(side),victim.uid).hp,1);
  }
});

test('Battlewagon gains armour every other own turn, including on resumed matches',()=>{
  for(const side of ['p','e']){
    const g=fixture(side);
    const wagon=spawn(g,side,'战斗堡垒车');
    const stompa=spawn(g,side,'践踏者');
    const m=match(g,side);
    const opponent=other(side);
    // Each pair of ends brings the match back to the tested player's turn.
    for(let i=0;i<4;i++){
      use(m,'end');use(m,'end');
      const saved=new Game(JSON.parse(JSON.stringify(m.state)));
      assert.equal(saved.find(side,wagon.uid).armor,i<2?2:4);
      assert.equal(saved.find(side,stompa.uid).armor,(i+1)*3);
      assert.equal(saved.find(opponent,wagon.uid),undefined);
    }
  }
});


test('Ork ranged skills deal three and encampment heals two with one armour',()=>{
  for(const name of ['大突突枪小子','死亡直升机']){
    const g=fixture('p');
    const shooter=spawn(g,'p',name);
    const target=spawn(g,'e','手枪小子');
    assert.ok(g.useSkill('p',shooter.uid,target.uid));
    assert.equal(target.hp,1);
  }
  const g=fixture('e');
  const ally=spawn(g,'e','兽人小子');
  ally.hp=1;
  hand(g,'e','兽人营地');
  assert.ok(g.playTactic('e',0));
  assert.equal(ally.hp,3);
  assert.equal(ally.armor,1);
});

test('Ork armour and growth tactics apply their revised costs and bonuses',()=>{
  for(const side of ['p','e']){
    const g=fixture(side);
    const tank=spawn(g,side,'屁精坦克');
    hand(g,side,'烟雾笼罩','硬如铁钉','干掉他们');
    const m=match(g,side);
    use(m,'play',{index:0});
    assert.equal(m.state[g.energyKey(side)],9);
    assert.equal(new Game(m.state).find(side,tank.uid).armor,2);
    use(m,'play',{index:0,target:tank.uid});
    assert.equal(m.state[g.energyKey(side)],7);
    assert.equal(new Game(m.state).find(side,tank.uid).hp,9);
    use(m,'play',{index:0,target:tank.uid});
    const after=new Game(m.state), unit=after.find(side,tank.uid);
    assert.equal(after.s[g.energyKey(side)],4);
    assert.equal(unit.armor,4);
    assert.equal(after.unitPower(unit,side,'近战'),4);
  }
});
