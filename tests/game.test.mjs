import test from 'node:test';
import assert from 'node:assert/strict';
import {Game,init,start,apply,snapshot,other,CARDS,leaders} from '../server/game.mjs';

function setup(side,id,unit=false){
  const f=CARDS[id].faction||'cadia',l=leaders[f][0];
  const g=new Game(init(l,l,f,f));
  g.s.turn=g.s.maxEnergy=g.s.energy=g.s.enemyEnergy=12;
  const actor=unit?g.spawn(side,id,true):null;
  const ally=g.spawn(side,0,true),second=g.spawn(side,32,true);
  ally.hp=1;
  const enemy=g.spawn(other(side),id===39?3:0,true);
  g.spawn(other(side),10,true);
  enemy.hp=1;
  if(id===59||id===31)enemy.hidden=true;
  if(actor){actor.ready=true;actor.raptorBoostPending=true}
  g.hand(side).splice(0,9,id);
  const target=t=>{
    if(t==='enemyPair')return g.units(other(side)).map(v=>v.uid);
    if(t==='enemy')return enemy.uid;
    if(t==='allyInfPair')return [ally.uid,second.uid];
    if(t==='allyVehicle')return g.spawn(side,17,true).uid;
    return t?.startsWith('ally')?ally.uid:null;
  };
  return {match:{state:g.s,active:side,rev:0},actor,target,g};
}
function exercise(side,match,action){
  apply(match,side,{...action,rev:0});
  const [a,b]=[side,other(side)].map(s=>JSON.parse(JSON.stringify(snapshot(match,s))).state);
  assert.equal(a.energy,b.enemyEnergy);
  assert.ok(a.energy>=0);
  for(const [x,y] of [[a,b],[b,a]]){
    assert.equal(x.playerHP,y.enemyHP);
    for(const k of ['Deck','Hand','Discard'])assert.deepEqual(x['enemy'+k],y['player'+k].map(()=>null));
    assert.deepEqual(x.playerUnits,y.enemyUnits.map(u=>({...u,...(u.tempArmorSide?{tempArmorSide:other(u.tempArmorSide)}:{}),
      ...(u.legionMark?{legionMark:u.legionMark==='player'?'enemy':'player'}:{})})));
  }
}
for(const side of ['p','e'])test('card and skill matrix '+side,()=>{
  let skills=0;
  for(const [id,c] of CARDS.entries()){
    if(c.faction==='orks')continue;
    const {match,g,target}=setup(side,id);
    try{
      exercise(side,match,{type:'play',index:0,target:target(c.target)});
      if(c.kind==='tactic')continue;
      for(const [index,sk] of g.skillList({card:id}).entries()){
        const fixture=setup(side,id,true);
        exercise(side,fixture.match,{type:'skill',actor:fixture.actor.uid,index,target:fixture.target(sk.target)});
        skills++;
      }
    }catch(e){throw Error(id+' '+c.name,{cause:e})}
  }
  console.log(side,CARDS.length,'cards',skills,'skill slots');
});
test('new PvP games give the second seat two energy on its first turn',()=>{
  const players=[{faction:'cadia',leader:'steel'},{faction:'cadia',leader:'cadia'}];
  for(const first of [0,1]){
    let match=start(players,first);
    assert.equal(match.state.playerCommander,players[first].leader);
    assert.equal(match.state.energy,1);
    const second=new Game(snapshot(match,'e').state);
    assert.equal(second.energyCap('p'),2);
    assert.equal(second.energyCap('e'),1);

    apply(match,'p',{type:'end',rev:0});
    match=JSON.parse(JSON.stringify(match));
    assert.equal(snapshot(match,'e').state.energy,2);
    const twoCostUnit=CARDS.findIndex(card=>card.name==='卡迪亚震击部队');
    match.state.enemyHand[0]=twoCostUnit;
    apply(match,'e',{type:'play',index:0,rev:1});
    assert.equal(snapshot(match,'e').state.energy,0);
    apply(match,'e',{type:'end',rev:2});
    assert.equal(match.state.turn,2);
    assert.equal(match.state.energy,2);
    apply(match,'p',{type:'end',rev:3});
    assert.equal(new Game(snapshot(match,'e').state).energyCap('p'),2);
    assert.equal(match.state.enemyEnergy,2);
  }
});
test('turn hooks, draw cap, guard, rejection and private log',()=>{
  const g=new Game(init('emperors','marbo','emperors','catachan'));
  const m={state:g.s,active:'p',rev:0};
  g.spawn('e',10,true);
  g.s.enemySkipEnergy=true;
  g.s.logs.unshift('敌方抽到测试卡，但手牌已满（9张），该卡被销毁。');
  assert.ok(!snapshot(m,'p').state.logs[0].includes('测试卡'));
  assert.ok(snapshot(m,'e').state.logs[0].includes('测试卡'));
  const before=JSON.stringify(m);
  for(const action of [{type:'attack',actor:'commander',target:'commander',mode:'近战'},
     {type:'skill',actor:'commander',index:1},{type:'play',index:-1},{type:'end',rev:3}]){
    assert.throws(()=>apply(m,'p',{rev:0,...action}));
    assert.equal(JSON.stringify(m),before);
  }
  for(let rev=0;rev<10;rev++){
    apply(m,m.active,{type:'end',rev});
    if(!rev)assert.equal(m.state.enemyEnergy,0);
    assert.equal(m.state.turn,1+Math.floor((rev+1)/2));
  }
  assert.equal(m.state.playerHand.length,9);
});

test('non-Ork commanders, both seats, use limits, Marbo cooldown and Fulgrim health cost',()=>{
  for(const [f,list] of Object.entries(leaders).filter(([f])=>f!=='orks'))for(const leader of list)for(const side of ['p','e']){
    const g=new Game(init(leader,leader,f,f));
    g.s.turn=g.s.maxEnergy=g.s.energy=g.s.enemyEnergy=5;
    const u=g.spawn(side,leader==='belial'?CARDS.findIndex(c=>c.name==='死翼重装终结者'):24,true);
    const opponent=g.spawn(other(side),0,true);
    const m={active:side,state:g.s,rev:0};
    const cast={type:'skill',actor:'commander',index:0,target:g.leader(side).target==='enemy'?opponent.uid:g.leader(side).target?.startsWith('ally')?u.uid:null};
    exercise(side,m,cast);
    const s=snapshot(m,side).state;
    assert.equal(s.playerCmdSkillUsed,true);
    assert.throws(()=>apply(m,side,{...cast,rev:1}));
    if(leader==='emperors'){
      assert.equal(s.playerUnits[0].hp,u.hp-2);
      assert.equal(s.playerFulgrimMeleeBonus,4);
    }
    if(leader==='marbo'){
      for(let rev=1;rev<=2;rev++)apply(m,m.active,{type:'end',rev});
      assert.throws(()=>apply(m,side,{...cast,rev:3}));
      for(let rev=3;rev<=4;rev++)apply(m,m.active,{type:'end',rev});
      apply(m,side,{...cast,rev:5});
    }
  }
});

test('last target killed by demolition death effect still resolves the skill on either seat',()=>{
  for(const side of ['p','e']){
    const g=new Game(init('marbo','straken','catachan','catachan'));
    g.s.energy=g.s.enemyEnergy=12;
    const actor=g.spawn(side,33,true);
    g.spawn(other(side),31,true).hp=1;
    assert.ok(g.useSkill(side,actor.uid));
    assert.equal(g.units(other(side)).length,0);
    assert.equal(g.units(side).length,0);
  }
});

for(const side of ['p','e'])test('Cadia lasts only the following friendly turn '+side,()=>{
  const game=new Game(init('cadia','cadia','cadia','cadia'));
  game.s.turn=game.s.maxEnergy=game.s.energy=game.s.enemyEnergy=5;
  const unit=game.spawn(side,0,true);
  const armor=unit.armor;
  const match={state:game.s,active:side,rev:0};
  const act=(type,fields={})=>apply(match,match.active,{type,rev:match.rev,...fields});
  const check=(attack,shield)=>{
    const g=new Game(match.state),u=g.find(side,unit.uid);
    for(const mode of ['近战','远程'])
      assert.equal(g.unitPower(u,side,mode),game.unitPower(unit,side,mode)+attack);
    assert.equal(u.armor,armor+shield);
  };
  act('skill',{actor:'commander',index:0});
  check(0,0);
  act('end');check(0,0);
  act('end');check(1,1);
  act('skill',{actor:'commander',index:0});
  const restored=new Game(match.state);
  restored.damageUnit(side,unit.uid,1);
  match.state=restored.s;
  check(1,0);
  act('end');check(0,0);
  act('end');check(1,1);
  act('end');check(0,0);
  act('end');check(0,0);
});
