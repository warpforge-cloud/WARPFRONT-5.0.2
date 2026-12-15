import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {randomInt} from 'node:crypto';

// Only execute shipped rule scripts. No browser UI or network input is evaluated.
const source = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
const rules = [...source('index.html').matchAll(/<script data-rules>([\s\S]*?)<\/script>/g)];
if (rules.length !== 4) throw Error('Check engine script boundaries');
const context=vm.createContext({window:{}});
for(const [,code] of rules) vm.runInContext(code,context);
for(const file of ['field-orders','tactical-planner','orks','first-legion','targets'])
  vm.runInContext(source('assets/'+file+'.js'),context,{filename:file});
export const {CARDS, WarpfrontGame:Game, initialGameForFaction:init,LEGION_POOLS,LEGION_LEADERS}=context.window.WARPFRONT_45;
export const leaders={cadia:['steel','cadia','artillery'],emperors:['emperors'],catachan:['marbo','straken'],orks:['ghazghkull','zagstruk','grukk'],angels:LEGION_LEADERS,inner:LEGION_LEADERS};
export const other=s=>s==='p'?'e':'p';
export const over=s=>s.playerHP<=0||s.enemyHP<=0;


// PvP only. A unit belongs to exactly one quality tier.
const lowNames=new Set(['征召兵','星界军','卡迪亚征召兵','荒诞风灵能者','声波教徒','色孽邪教徒','寻欢者','渴望者','卡塔昌新兵','丛林机枪手','屁精']);
const specialists=new Set(['药剂师','丛林医疗兵','丛林战斗教官','色孽祭坛','极乐侍从','紫金近卫','卡塔昌欧格林盾卫','欧格林护卫班','技师','技师加兹梅克','维修小子','旗手老大','痛苦使徒','连指挥部','丛林斥候','屁精马卡里']);
export function pvpQuality(c){
  if(c.kind==='tactic')return 'tactic';
  if(c.quality)return c.quality;
  if(specialists.has(c.name)||((c.guard||Number.isInteger(c.vanguardSkillIndex))&&c.hp>=4))return 'high';
  if(lowNames.has(c.name))return 'low';
  const power=c.hp+Math.max(c.m,c.r)+(c.skills?.length||+(c.sc>0))*0.75;
  if(power>=Math.max(5,Math.ceil(c.cost*2.1)+1))return 'high';
  return power>=Math.max(4,Math.ceil(c.cost*1.6))?'medium':'low';
}
const tiers=['high','medium','low','tactic'];
const zero=()=>({high:0,medium:0,low:0,tactic:0});
function nextQuota(q,tier){
  return {draws:q.draws+1,good:q.good+Number(tier==='high'),
    usable:(q.usable??q.good)+Number(tier==='high'||tier==='medium'),tactics:q.tactics+Number(tier==='tactic')};
}
export function pvpDrawCandidates(candidates,quota,available=candidates){
  const counts=zero();
  for(const item of available)counts[pvpQuality(item.card)]++;
  let best=Infinity;
  const scores={};
  // Find the minimum deficit among bounded four-card completions. Ordinary
  // weighted randomness breaks ties, including across every legal position.
  for(const tier of new Set(candidates.map(x=>pvpQuality(x.card)))){
    const q=nextQuota(quota,tier);
    const remaining=4-q.draws;
    counts[tier]--;
    let value=Infinity;
    for(let tactics=0;tactics<=Math.min(remaining,counts.tactic);tactics++){
      const units=remaining-tactics;
      const high=Math.min(units,counts.high);
      const medium=Math.min(units-high,counts.medium);
      const low=Math.min(units-high-medium,counts.low);
      const missing=units-high-medium-low;
      value=Math.min(value,missing*8+Math.abs(1-q.tactics-tactics)*4+
        Math.max(0,1-q.good-high)*2+Math.max(0,2-q.usable-high-medium));
    }
    counts[tier]++;
    scores[tier]=value;
    best=Math.min(best,value);
  }
  return candidates.filter(x=>scores[pvpQuality(x.card)]===best);
}
const quotaKey=side=>side==='p'?'playerDrawQuota':'enemyDrawQuota';
Game.prototype.pvpDrawPool=function(side,candidates,available,restricted){
  const q=this.s[quotaKey(side)];
  if(!q)return candidates;
  const withCard=list=>list.map(item=>({...item,card:CARDS[this.deck(side)[item.index]]}));
  const all=withCard(available);
  const allowed=withCard(candidates);
  const choices=pvpDrawCandidates(allowed,q,all);
  if(restricted&&!pvpDrawCandidates(all,q).some(item=>choices.some(v=>v.index===item.index)))q.restricted=true;
  return choices;
};
Game.prototype.pvpDrawn=function(side,card,restricted){
  const q=this.s[quotaKey(side)];
  if(!q)return;
  Object.assign(q,nextQuota(q,pvpQuality(card)));
  if(q.draws!==4)return;
  if(q.good<1||q.usable<2||q.tactics!==1){
    const reason=q.restricted||restricted?'restricted':'eligible_pool';
    q.failures??={};
    q.failures[reason]=(q.failures[reason]||0)+1;
    const defects=[q.good<1&&'premium_missing',q.usable<2&&'usable_missing',
      q.tactics<1&&'tactic_missing',q.tactics>1&&'extra_tactic'].filter(Boolean);
    q.failureDetails??={};
    for(const defect of defects){
      const key=reason+':'+defect;
      q.failureDetails[key]=(q.failureDetails[key]||0)+1;
    }
    this.log((side==='p'?'我方':'敌方')+'四张抽牌保底降级：'+(reason==='restricted'?'限定类型抽牌':'可抽牌库不足')+'。');
  }
  Object.assign(q,{draws:0,good:0,usable:0,tactics:0,restricted:false});
};
function pvpOpening(state){
  const g=new Game(state);
  for(const side of ['p','e']){
    const key=side==='p'?'playerDrawQuota':'enemyDrawQuota';
    const hand=g.hand(side),deck=g.deck(side),meta=g.orkCardMeta?.(side);
    const opening=hand.length;
    deck.push(...hand.splice(0));
    if(meta)meta.deck.push(...meta.hand.splice(0));
    g.s[key]={draws:0,good:0,usable:0,tactics:0};
    for(let i=0;i<opening;i++)if(!g.draw(side))break;
  }
  return g.s;
}

export function start(players,first=randomInt(2)){
  const [a,b]=[players[first],players[1-first]];
  const state=pvpOpening(init(a.leader,b.leader,a.faction,b.faction));
  state.enemyOpeningEnergy=2;
  state.enemyEnergy=state.enemyOpeningEnergy;
  return {first,active:'p',rev:0,state};
}

// The engine uses two asymmetric field names and player*/enemy* pairs elsewhere.
const special={energy:'enemyEnergy',enemyEnergy:'energy',cmdUsed:'enemyCmdUsed',enemyCmdUsed:'cmdUsed'};
function opposite(k){
  return special[k]??k.replace(/^(player|enemy)(?=[A-Z])/,m=>m==='enemy'?'player':'enemy');
}
export function perspective(state,side){
  if(side==='p')return structuredClone(state);
  const out={};
  for(const [k,v] of Object.entries(state))out[opposite(k)]=structuredClone(v);
  if(out.rangedBonusSide)out.rangedBonusSide=other(out.rangedBonusSide);
  for(const u of [...out.playerUnits,...out.enemyUnits]){
    if(u.tempArmorSide)u.tempArmorSide=other(u.tempArmorSide);
    if(u.legionMark)u.legionMark=u.legionMark==='player'?'enemy':'player';
  }
  out.logs=out.logs.map(x=>x.replace(/我方|敌方/g,t=>t==='我方'?'敌方':'我方'));
  return out;
}
export function snapshot(match,side){
  const s=perspective(match.state,side);
  for(const key of ['enemyDeck','enemyHand','enemyDiscard'])s[key].fill(null);
  delete s.playerDrawQuota;
  delete s.enemyDrawQuota;
  delete s.enemyLegionCards;
  delete s.enemyOrkCards;
  delete s.enemyOrkSpentInstances;
  s.logs=s.logs.filter(l=>!l.includes('四张抽牌保底降级：')).map(l=>l.replace(/^敌方抽到.*，但手牌已满/,'敌方抽到一张牌，但手牌已满'));
  return {state:s,rev:match.rev,mine:side===match.active&&!over(s)};
}
function advance(g,side){
  if(side==='p'){
    g.online=true;
    g.endTurn(); // includes all pre-enemy faction hooks
    g.log('敌方回合开始。');
  }else{
    g.finishOrkSide?.('e');
    for(const u of g.units('e'))u.ready=false;
    g.s.rangedBonusSide=null;
    g.finishEnemyEffects();
    g.finishMarbo();
    if(!over(g.s))g.playerNextRound();
  }
}
const uid=x=>Number.isSafeInteger(x)&&x>0;
const slot=x=>Number.isSafeInteger(x)&&x>=0;
const cmd='commander';
function check(ok){if(!ok)throw Error('invalid action')}

// Validate against exactly the same selectable targets shown on the acting player's board.
function validate(g,a,target,mode){
  if(!a.target||a.target==='none')return check(target===null);
  const pair=a.target==='allyInfPair'||a.target==='enemyPair';
  const list=pair?target:[target];
  check(Array.isArray(list)&&list.length===(pair?2:1)&&new Set(list).size===list.length);
  const side=a.target.startsWith('enemy')?'e':'p';
  for(const t of list){
    check(t===cmd||(uid(t)&&g.find(side,t)));
    check(context.window.wfLegal(g,a,side+t,mode));
  }
}
// Speculate only on a clone. A failed skill must never partially spend resources.
export function apply(match,side,request){
  check(match.active===side&&request.rev===match.rev&&!over(match.state));
  const g=new Game(match.state), local=new Game(perspective(g.s,side));
  const {type,actor,index,target=null,mode}=request;
  const event={side,kind:'skill',label:''};
  let ok;
  if(type==='end'){
    advance(g,side);
    event.kind='turn';
    ok=true;
  }else if(type==='play'){
    check(slot(index)&&index<g.hand(side).length);
    const id=g.hand(side)[index],card=CARDS[id];
    validate(local,{type,index,target:card.target},target);
    event.label=card.name;
    if(card.kind==='tactic')ok=g.playTactic(side,index,target);
    else {event.kind='deploy';ok=g.deployCard(side,id,index)}
  }else{
    const u=uid(actor)&&g.find(side,actor);
    check(actor===cmd||u);
    event.actor=actor;
    if(type==='attack'){
      check(mode==='近战'||mode==='远程');
      validate(local,{type,actor,target:'enemy'},target,mode);
      event.kind=mode==='近战'?'melee':'ranged';
      event.target=target;
      ok=g.attack(side,actor,target,mode)==='';
    }else if(type==='skill'){
      check(slot(index));
      const sk=u?g.skillList(u)[index]:index===0&&{name:g.leader(side).skill,target:g.leader(side).target};
      check(sk);
      validate(local,{type,actor,index,target:sk.target},target);
      event.label=sk.name.split(/[：:]/)[0];
      ok=u?g.useSkill(side,actor,target,index):g.commanderSkill(side,target);
    }
  }
  check(ok);
  match.state=g.s;
  if(type==='end')match.active=other(side);
  match.rev++;
  return event;
}
