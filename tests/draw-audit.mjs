import assert from 'node:assert/strict';
import {CARDS,Game,start,init,leaders,pvpQuality,snapshot,apply} from '../server/game.mjs';

const labels=['high','medium','low','tactic'];
const counts=()=>Object.fromEntries(labels.map(k=>[k,0]));
const quota=()=>({draws:0,good:0,usable:0,tactics:0});
const legal=stat=>stat.high>=1&&stat.high+stat.medium>=2&&stat.tactic===1;
const qkey=s=>s==='p'?'playerDrawQuota':'enemyDrawQuota';
const rounds=[1,3,5,7,9];
const overall={};

function verifyPrivacy(match){
  for(const side of ['p','e']){
    const view=snapshot(match,side).state;
    assert.ok(!view.enemyDrawQuota&&!view.playerDrawQuota);
    assert.ok(view.enemyHand.every(id=>id===null));
    assert.ok(view.enemyDeck.every(id=>id===null));
  }
}
for(const [f,choices] of Object.entries(leaders)){
  const setup={leader:choices[0],faction:f};
  const state=init(setup.leader,setup.leader,f,f);
  const deck=[...state.playerHand,...state.playerDeck];
  const works=[counts(),counts(),counts(),counts()];
  const seats={p:counts(),e:counts()};
  const stages=Object.fromEntries(rounds.map(turn=>[turn,counts()]));
  const details={};
  const special={burned:0,recycled:0,restricted:0,eligible_pool:0,noEligible:0,skill:0,roundFive:0};
  for(let i=0;i<10000;i++){
    const turn=rounds[i%rounds.length],side=i%2?'p':'e';
    let g;
    if(turn===1){
      const match=start([setup,setup],i%2);
      assert.equal(match.state.playerHand.length,3);
      assert.equal(match.state.enemyHand.length,4);
      verifyPrivacy(match);
      g=new Game(match.state);
      if(side==='p')assert.ok(g.draw(side));
    }else{
      g=new Game(state);
      g.s.turn=turn;
      g.hand(side).length=0;
      g.deck(side).splice(0,999,...deck);
      const meta=g.orkCardMeta(side);
      if(meta)meta.hand.length=0;
      g.s[qkey(side)]=quota();
      for(let j=0;j<4;j++)assert.ok(g.draw(side));
    }
    const result=counts();
    for(const [j,id] of g.hand(side).entries()){
      const tier=pvpQuality(CARDS[id]);
      works[j][tier]++;
      result[tier]++;
      seats[side][tier]++;
      stages[turn][tier]++;
    }
    assert.ok(legal(result),JSON.stringify({f,turn,side,result}));
    assert.equal(g.s[qkey(side)].draws,0);
  }
  const eligible=deck.filter(id=>CARDS[id].cost<=5);
  for(let i=0;i<50;i++){
    const g=new Game(state);
    g.s.playerDrawQuota=quota();
    const meta=g.orkCardMeta('p');
    g.s.playerHand=Array(9).fill(eligible[0]);
    g.s.playerDeck=[...eligible];
    const n=g.s.playerDeck.length;
    assert.ok(g.draw('p'));
    assert.equal(g.s.playerDeck.length,n-1);
    assert.equal(g.s.playerDrawQuota.draws,0);
    special.burned++;
    g.s.playerHand=[];
    if(meta)meta.hand=[];
    g.s.playerDeck=[];
    g.s.playerDiscard=[...eligible];
    for(let j=0;j<4;j++)assert.ok(g.draw('p'));
    assert.equal(g.s.playerDrawQuota.draws,0);
    assert.equal(g.s.playerDrawQuota.failures,undefined);
    special.recycled++;
    g.s.playerHand=[];
    if(meta)meta.hand=[];
    g.s.playerDeck=eligible.filter(id=>CARDS[id].kind!=='tactic');
    for(let j=0;j<4;j++)assert.ok(g.draw('p',{unitsOnly:true}));
    special.restricted+=g.s.playerDrawQuota.failures?.restricted||0;
    g.s.playerDeck=Array(4).fill(eligible.find(id=>CARDS[id].kind!=='tactic'));
    g.s.playerDiscard=[];
    for(let j=0;j<4;j++)assert.ok(g.draw('p'));
    special.eligible_pool+=g.s.playerDrawQuota.failures?.eligible_pool||0;
    for(const [key,value] of Object.entries(g.s.playerDrawQuota.failureDetails||{}))details[key]=(details[key]||0)+value;
    g.s.playerDeck=deck.filter(id=>CARDS[id].cost>5);
    assert.equal(g.draw('p'),false);
    assert.equal(g.s.playerDrawQuota.draws,0);
    special.noEligible++;
  }
  const match=start([setup,setup],0);
  for(let step=0;step<8;step++){
    for(const side of ['p','e']){
      match.state[side==='p'?'playerHand':'enemyHand'].length=0;
      const g=new Game(match.state),meta=g.orkCardMeta(side);
      if(meta){meta.hand=[];match.state=g.s;}
    }
    const key=qkey(match.active==='p'?'e':'p');
    const before=match.state[key].draws;
    apply(match,match.active,{type:'end',rev:match.rev});
    const expected=match.state.turn>=5?2:1;
    assert.equal(match.state[key].draws,(before+expected)%4);
    if(expected===2)special.roundFive++;
  }
  // Exercise a genuine card draw through the authoritative request path.
  const caster=new Game(start([setup,setup],0).state);
  const source=CARDS.findIndex(c=>c.name==='战术补给');
  if(f==='angels'){
    caster.s.energy=12;
    caster.s.playerHand=[source];
    caster.orkCardMeta('p').hand=[null];
    const test={state:caster.s,active:'p',rev:0};
    const before=caster.s.playerDrawQuota.draws;
    apply(test,'p',{type:'play',index:0,rev:0});
    assert.equal(test.state.playerDrawQuota.draws,(before+2)%4);
    special.skill+=2;
  }
  overall[f]={pool:deck.reduce((out,id)=>{out[pvpQuality(CARDS[id])]++;return out;},counts()),
    positions:works, seats,stages,normalPassed:10000,special,details};
}
console.log(JSON.stringify(overall,null,2));
