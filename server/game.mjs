import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {randomInt} from 'node:crypto';

// Only execute shipped rule scripts. No browser UI or network input is evaluated.
const source = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
const rules = [...source('index.html').matchAll(/<script data-rules>([\s\S]*?)<\/script>/g)];
if (rules.length !== 4) throw Error('Check engine script boundaries');
const context=vm.createContext({window:{}});
for(const [,code] of rules) vm.runInContext(code,context);
for(const file of ['field-orders','tactical-planner','orks','targets'])
  vm.runInContext(source('assets/'+file+'.js'),context,{filename:file});
export const {CARDS, WarpfrontGame:Game, initialGameForFaction:init}=context.window.WARPFRONT_45;
export const leaders={cadia:['steel','cadia','artillery'],emperors:['emperors'],catachan:['marbo','straken'],orks:['ghazghkull','zagstruk','grukk']};
export const other=s=>s==='p'?'e':'p';
export const over=s=>s.playerHP<=0||s.enemyHP<=0;


// PvP only: per-player blocks of four draws (including opening draws).
// Quality is a unit's stat efficiency or meaningful specialist role, not cost alone.
// Explicit weak fillers stay eligible for the flexible slot.
const pvpWeakNames=new Set(['征召兵','星界军','卡迪亚征召兵','军务部牧师','荒诞风灵能者','声波教徒','色孽邪教徒','噪音战士新兵','寻欢者','渴望者','丛林斥候','卡塔昌新兵','丛林潜行兵','丛林机枪手','屁精']);
const pvpSpecialistNames=new Set(['药剂师','丛林医疗兵','丛林战斗教官','色孽祭坛','极乐侍从','紫金近卫','卡塔昌欧格林盾卫','欧格林护卫班','技师','维修小子','旗手老大','痛苦使徒']);
export function pvpGoodCard(c){
  if(!c||c.kind==='tactic'||pvpWeakNames.has(c.name))return false;
  if(pvpSpecialistNames.has(c.name))return true;
  const hp=Number(c.hp)||0,attack=Math.max(Number(c.m)||0,Number(c.r)||0);
  return hp+attack>=Math.max(5,Math.ceil(c.cost*2.1)+1)
    || ((c.guard||Number.isInteger(c.vanguardSkillIndex))&&hp>=4);
}
export function pvpMediumCard(c){
  if(!c||c.kind==='tactic'||pvpWeakNames.has(c.name))return false;
  if(pvpGoodCard(c))return true;
  const hp=Number(c.hp)||0,attack=Math.max(Number(c.m)||0,Number(c.r)||0);
  return hp+attack>=Math.max(4,Math.ceil(c.cost*1.6));
}
export function pvpDrawCandidates(all,q,unitsOnly=false){
  const units=all.filter(x=>x.card.kind!=='tactic');
  const tactics=all.filter(x=>x.card.kind==='tactic');
  const good=units.filter(x=>pvpGoodCard(x.card));
  const usable=units.filter(x=>pvpMediumCard(x.card));
  const count=q.usable??q.good; // old saved quotas counted only premium units
  const remaining=4-q.draws;
  if(q.good<1&&good.length&&(q.draws<2||remaining<=Math.max(1,2-count)+(q.tactics===0&&!unitsOnly?1:0)))return good;
  if(count<2&&usable.length&&(q.draws<2||remaining<=2-count+(q.tactics===0&&!unitsOnly?1:0)))return usable;
  if(!unitsOnly&&q.tactics===0&&q.draws>=2&&tactics.length)return tactics;
  if(units.length)return units;
  return all;
}
const pvpOriginalDraw=Game.prototype.draw;
const pvpWeightedDraw=function(side,{unitsOnly=false,meleeBonus=0}={}) {
    const meta=this.orkCardMeta?.(side);
    const h=this.hand(side),d=this.deck(side),pool=this.discard(side);
    if(!d.length&&pool.length){
      d.push(...pool.splice(0,pool.length));
      if(meta)meta.deck.push(...meta.discard.splice(0));
    }
    if(!d.length)return false;

    // Draws are weighted by battle stage. Cards above the current cost ceiling
    // remain in the deck until later rounds; they are not discarded or removed.
    const turn=Math.max(1,Number(this.s.turn)||1);
    let maxCost=5,weights=[0,6,6,5,2,1];
    if(turn>=3&&turn<=4){maxCost=6;weights=[0,2,5,6,6,3,1];}
    else if(turn>=5&&turn<=6){maxCost=8;weights=[0,1,2,4,6,6,4,2,1];}
    else if(turn>=7&&turn<=8){maxCost=10;weights=[0,1,1,2,4,6,6,5,4,2,1];}
    else if(turn>=9){maxCost=12;weights=[0,1,2,2,3,3,3,3,3,3,3,2,2];}

    const eligible=[];
    let totalWeight=0;
    const faction=this.s[side==='p'?'playerFaction':'enemyFaction'];
    const isVanguard=card=>card.guard||Number.isInteger(card.vanguardSkillIndex);
    const nearBudget=Math.min(12,this.s.maxEnergy+1);
    const needsVanguard=!this.guards(side).length&&!h.some(id=>{
      const card=CARDS[id];
      return isVanguard(card)&&card.cost+(card.vanguardSkillCost||0)<=nearBudget;
    });
    for(let i=0;i<d.length;i++){
      const card=CARDS[d[i]];
      if(!card||card.cost>maxCost||(unitsOnly&&card.kind==='tactic'))continue;
      const baseWeight=weights[card.cost]||1;
      const tacticMultiplier=card.kind==='tactic'?2:1;
      const vanguardMultiplier=isVanguard(card)?
        (needsVanguard?3.2:faction==='cadia'?1.3:1):1;
      const apothecaryMultiplier=d[i]===30?3:1;
      const weight=baseWeight*tacticMultiplier*vanguardMultiplier*apothecaryMultiplier;
      eligible.push({index:i,weight});
      totalWeight+=weight;
    }
    if(!eligible.length){
      this.log((side==='p'?'我方':'敌方')+'本回合抽牌暂缓：当前阶段费用上限为'+maxCost+'费，剩余牌均为更高费用；高费卡保留在牌库。');
      return false;
    }

    const quota=this.s[side==='p'?'playerDrawQuota':'enemyDrawQuota'];
    const candidates=eligible.map(item=>({...item,card:CARDS[d[item.index]]}));
    const chosen=pvpDrawCandidates(candidates,quota,unitsOnly);
    // Preserve original cost, vanguard and card-specific weights within the quota.
    totalWeight=chosen.reduce((sum,item)=>sum+item.weight,0);
    let roll=Math.random()*totalWeight,selected=chosen[chosen.length-1];
    for(const item of chosen){roll-=item.weight;if(roll<0){selected=item;break;}}
    quota.usable??=quota.good;
    if(selected.card.kind==='tactic')quota.tactics++;
    else {
      if(pvpMediumCard(selected.card))quota.usable++;
      if(pvpGoodCard(selected.card))quota.good++;
    }
    quota.draws++;
    if(quota.draws===4){quota.draws=0;quota.good=0;quota.usable=0;quota.tactics=0;}
    const drawn=d.splice(selected.index,1)[0];
    const entry=meta?.deck.splice(selected.index,1)[0];

    if(h.length>=9){
      this.log((side==='p'?'我方':'敌方')+'抽到'+(CARDS[drawn]?.name||'未知卡牌')+'，但手牌已满（9张），该卡被销毁。');
      return true;
    }
    h.push(drawn);
    if(meta)meta.hand.push(meleeBonus?{...entry,meleeBonus:(entry?.meleeBonus||0)+meleeBonus}:entry);
    return true;
  };
Game.prototype.draw=function(side,options){
  const quota=this.s[side==='p'?'playerDrawQuota':'enemyDrawQuota'];
  return quota?pvpWeightedDraw.call(this,side,options):pvpOriginalDraw.call(this,side,options);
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
  return {first,active:'p',rev:0,state:pvpOpening(init(a.leader,b.leader,a.faction,b.faction))};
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
  for(const u of [...out.playerUnits,...out.enemyUnits])
    if(u.tempArmorSide)u.tempArmorSide=other(u.tempArmorSide);
  out.logs=out.logs.map(x=>x.replace(/我方|敌方/g,t=>t==='我方'?'敌方':'我方'));
  return out;
}
export function snapshot(match,side){
  const s=perspective(match.state,side);
  for(const key of ['enemyDeck','enemyHand','enemyDiscard'])s[key].fill(null);
  delete s.enemyDrawQuota;
  delete s.enemyOrkCards;
  delete s.enemyOrkSpentInstances;
  s.logs=s.logs.map(l=>l.replace(/^敌方抽到.*，但手牌已满/,'敌方抽到一张牌，但手牌已满'));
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
  const pair=a.target==='allyInfPair';
  const list=pair?target:[target];
  check(Array.isArray(list)&&list.length===(pair?2:1)&&new Set(list).size===list.length);
  const side=a.target==='enemy'?'e':'p';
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
      const sk=u?g.skillList(u)[index]:index===0&&{name:g.leader(side).skill};
      check(sk);
      validate(local,{type,actor,index,target:sk.target},target);
      event.label=sk.name.split(/[：:]/)[0];
      ok=u?g.useSkill(side,actor,target,index):g.commanderSkill(side);
    }
  }
  check(ok);
  match.state=g.s;
  if(type==='end')match.active=other(side);
  match.rev++;
  return event;
}
