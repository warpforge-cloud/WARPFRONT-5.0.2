(function installOrders(api) {
 const proto=api.WarpfrontGame.prototype;
 const pools={cadia:api.CADIA_CARD_IDS,emperors:api.EMPEROR_CARD_IDS,catachan:api.CATACHAN_CARD_IDS};
 const rows={
 cadia:[['通讯干扰兵',1,2,1,1,'range',1],['压制火力组',3,5,1,3,'range',2],['战线监察官',5,8,3,2,'weak',2],['烟幕掩护',2,0,0,0,'screen',3],['后送医疗',3,0,0,0,'heal',5],['通讯封锁',4,0,0,0,'mute',1]],
 emperors:[['眩音侍从',1,2,1,1,'melee',1],['失谐乐师',3,4,2,3,'range',2],['诱惑使徒',5,7,4,2,'mute',1],['痛苦回流',2,0,0,0,'heal',4],['感官屏障',3,0,0,0,'armor',5],['失控共鸣',4,0,0,0,'weak',3]],
 catachan:[['诱饵侦察兵',1,2,1,1,'range',1],['绊索伏击兵',3,5,3,1,'melee',2],['丛林破坏者',5,7,3,3,'mute',1],['草丛掩护',2,0,0,0,'armor',3],['战地救护',3,0,0,0,'heal',5],['诱敌深入',4,0,0,0,'weak',3]]};
 const describe={range:n=>'敌方远程最高单位下回合远程−'+n,melee:n=>'敌方近战最高单位下回合近战−'+n,weak:n=>'敌方总攻击最高单位下回合近战与远程−'+n,mute:()=>'敌方主动技能最多的单位下回合无法发动主动技能',screen:n=>'指挥官获得'+n+'护甲',armor:n=>'生命最低友军获得'+n+'护甲',heal:n=>'损失生命最多的友军恢复'+n+'生命'};
 for(const [faction,entries] of Object.entries(rows)){
  for(const [name,cost,hp,m,r,order,amount] of entries){
   const desc=describe[order](amount);
   const card={name,cost,hp,m,r,order,amount,faction,sc:0,skills:[]};
   Object.assign(card,hp?{inf:true,passive:'部署：'+desc,skill:'无主动技能。'}:{kind:'tactic',effect:order,effectName:name,effectText:desc,skill:desc,passive:'计谋'});
   const id=CARDS.push(card)-1;
   pools[faction].push(id);
   CARD_CLASSIFICATION[id]={type:hp?'infantry':'tactic',role:hp?'control':'support'};
  }
 }
 const init=api.initialGameForFaction;
 api.initialGameForFaction=function(...args){
  const s=init(...args);
  for(const side of ['player','enemy']){
   const deck=s[side+'Deck'], present=new Set([...deck,...s[side+'Hand']]);
   for(const id of pools[s[side+'Faction']])if(!present.has(id))deck.push(id);
  }
  const opening = new api.WarpfrontGame(s);
  for (const side of ['p','e']) {
   const hand = opening.hand(side);
   const count = hand.length;
   opening.deck(side).push(...hand.splice(1));
   while (hand.length < count && opening.draw(side)) {}
  }
  return opening.s;
 };
 function targetFor(g,side,k){
  if(k==='screen')return side;
  const owner=['heal','armor'].includes(k)?side:side==='p'?'e':'p';
  function priority(u){
   if(k==='armor')return 1000-u.hp;
   if(k==='heal')return (u.hpMax||CARDS[u.card].hp)-u.hp;
   if(k==='mute')return g.skillList(u).filter(sk=>!sk.passive).length;
   return (k==='range'?0:g.unitPower(u,owner,'近战'))+(k==='melee'?0:g.unitPower(u,owner,'远程'));
  }
  return g.units(owner).filter(u=>priority(u)>0).sort((a,b)=>priority(b)-priority(a))[0];
 }
 function apply(g,side,c,u){
  if(!u)return;
  const k=c.order,n=c.amount;
  if(k==='screen')g.s[g.armorKey(side)]+=n;
  else if(k==='armor')u.armor+=n;
  else if(k==='heal')u.hp=Math.min(u.hp+n,u.hpMax||CARDS[u.card].hp);
  else{
   const turn=g.s.turn+(side==='e'?1:0);
   u.orders ||= {};
   u.orders[k]={turn,amount:Math.max(n,u.orders[k]?.turn===turn?u.orders[k].amount:0)};
  }
  g.log(c.name+' → '+(typeof u==='string'?'指挥官':CARDS[u.card].name));
 }
 const spawn=proto.spawn,play=proto.playTactic,power=proto.unitPower,can=proto.canSkill,score=proto.aiDeployScore;
 proto.spawn=function(side,id,token){
  const u=spawn.call(this,side,id,token),c=CARDS[id];
  if(u&&c.order)apply(this,side,c,targetFor(this,side,c.order));
  return u;
 };
 proto.playTactic=function(side,index,...rest){
  const hand=this.hand(side),c=CARDS[hand[index]];
  if(!c?.order)return play.call(this,side,index,...rest);
  const u=targetFor(this,side,c.order),key=this.energyKey(side);
  if(!u||this.s[key]<c.cost)return false;
  this.s[key]-=c.cost;
  this.discard(side).push(hand.splice(index,1)[0]);
  apply(this,side,c,u);
  return true;
 };
 function penalty(g,u,k){const mark=u?.orders?.[k];return mark?.turn===g.s.turn?mark.amount:0;}
 proto.unitPower=function(u,side,mode){return Math.max(0,power.call(this,u,side,mode)-penalty(this,u,'weak')-penalty(this,u,mode==='近战'?'melee':'range'));};
 proto.canSkill=function(side,u,...rest){return !penalty(this,u,'mute')&&can.call(this,side,u,...rest);};
 proto.aiDeployScore=function(id){
  const c=CARDS[id];
  if(!c.order)return score.call(this,id);
  const t=targetFor(this,'e',c.order);
  if(c.kind==='tactic'&&!t)return -100;
  if(c.order==='screen')return this.s.enemyHP<16?20:4;
  return (c.hp?score.call(this,id):4)+(t?4+c.amount:0);
 };

})(window.WARPFRONT_45);