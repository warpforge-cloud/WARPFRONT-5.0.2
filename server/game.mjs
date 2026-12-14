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

export function start(players,first=randomInt(2)){
  const [a,b]=[players[first],players[1-first]];
  return {first,active:'p',rev:0,state:init(a.leader,b.leader,a.faction,b.faction)};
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
