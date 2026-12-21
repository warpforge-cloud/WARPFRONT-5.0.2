// Ork rules are loaded by the browser and by the authoritative room server.
(function installOrks(api) {
  const { CARDS, LEADERS, WarpfrontGame: Game } = api;
  const proto = Game.prototype;
  const prefix = side => side === 'p' ? 'player' : 'enemy';
  const key = (side, name) => prefix(side) + 'Ork' + name;
  const opposing = side => side === 'p' ? 'e' : 'p';
  const faction = (game, side) => game.s[prefix(side) + 'Faction'];
  const ork = unit => CARDS[unit.card].faction === 'orks';
  const vehicle = unit => CARDS[unit.card].vehicle;
  const infantry = unit => CARDS[unit.card].inf;
  const cap = unit => unit.hpMax || CARDS[unit.card].hp;
  const wound = unit => cap(unit) - unit.hp;
  const pick = list => list[Math.floor(Math.random() * list.length)];
  const heal = (unit, amount) => { unit.hp = Math.min(cap(unit), unit.hp + amount); };
  const boost = (unit, stat, amount) => { unit[stat] = (unit[stat] || 0) + amount; };
  const armor = (unit, amount) => boost(unit, 'armor', amount);
  const melee = (unit, amount) => boost(unit, 'orkMelee', amount);
  const ranged = (unit, amount) => boost(unit, 'orkRanged', amount);
  const grow = (unit, amount) => { const max = cap(unit); unit.hpMax = max + amount; unit.hp += amount; };
  const damage = (g, side, unit, n) => g.damageUnit(opposing(side), unit.uid, n, '技能', side);
  const allDamage = (g, side, n) => g.units(opposing(side)).slice().forEach(u => damage(g, side, u, n));
  const stun = unit => { unit.stunTurns = Math.max(unit.stunTurns || 0, 1); unit.stunnedThisTurn = true; unit.ready = false; };
  const skill = (name, cost, desc, run, {target='none', valid=()=>true, once=false, worth}={}) =>
    ({name, cost, desc, run, target, valid, once, worth});
  const buff = (name,cost,style,n) => skill(name,cost,'本回合'+style+'+'+n,
    (g,s,u) => (style==='近战'?melee:ranged)(u,n), {worth:(g,u)=>u.ready?2+n:0});
  const strike = (name,cost,n) => skill(name,cost,'指定敌方单位受到'+n+'点技能伤害',
    (g,s,u,v) => damage(g,s,v,n),{target:'enemy',worth:(g,u,v)=>n+(v.hp+v.armor<=n?5:0)});
  const blast = (name,cost,n) => skill(name,cost,'敌方全体战场单位受到'+n+'点技能伤害',
    (g,s)=>allDamage(g,s,n),{valid:(g,s)=>g.units(opposing(s)).length>0,worth:g=>n*g.units('p').length});
  const mend = (name,cost,n,target,kind) => skill(name,cost,'指定友方'+(target==='allyInf'?'步兵':'载具')+'恢复'+n+'点生命',
    (g,s,u,v)=>heal(v,n),{target,valid:(g,s,u,v)=>!!v&&kind(v)&&wound(v)>0,worth:(g,u,v)=>Math.min(n,wound(v))*1.6});
  const slots = (g,s) => 6-g.units(s).length;

  const pool = [];
  const ids = {};
  function add(code,name,cost,hp,m,r,type,passive,skills=[],traits={}){
    const card={name,cost,hp,m,r,inf:type==='infantry',vehicle:['vehicle','walker','aircraft','titan'].includes(type),
      faction:'orks',passive,skills,sc:skills[0]?.cost||0,skill:skills.map(sk=>sk.name+'：'+sk.desc).join('；')||'无主动技能。',...traits};
    ids[code]=CARDS.push(card)-1;
    card.orkArt=pool.length;
    CARD_CLASSIFICATION[ids[code]]={type,role:card.guard?'defense':type==='tactic'?'command':card.mob?'assault':'support'};
    pool.push(ids[code]);
  }
  const inf=(...a)=>add(...a.slice(0,6),'infantry',...a.slice(6));
  inf('grot','屁精',1,2,1,1,'狂潮：从手牌部署时，若此卡尚未触发过狂潮且手牌未满，获得1张费用额外+1的同名卡。每张原卡仅可触发一次；复制卡及直接召唤的单位不触发狂潮，回收原卡也不会重置资格。手牌上限9张。',[],{tide:true});
  inf('makari','屁精马卡里',2,3,1,0,'友方兽人单位部署时，自身恢复1点生命',
    [skill('幸运旗帜',1,'指定友军获得2点护甲',(g,s,u,v)=>armor(v,2),{target:'ally',worth:(g,u,v)=>v.hp<=3||g.guards('e').includes(v)?4:1})]);
  inf('slugga','手枪小子',2,4,3,1,'先锋',[buff('砍砍',1,'近战',1)],{guard:true});
  inf('boy','兽人小子',2,3,3,2,'狂潮：从手牌部署时，若此卡尚未触发过狂潮且手牌未满，获得1张费用额外+1的同名卡。每张原卡仅可触发一次；复制卡及直接召唤的单位不触发狂潮，回收原卡也不会重置资格。手牌上限9张。',[],{tide:true});
  inf('shoota','突突枪小子',3,6,2,3,'无',[buff('更多突突',1,'远程',2)]);
  inf('storm','风暴小子',3,4,4,1,'部署回合即可攻击',[buff('火箭冲锋',1,'近战',1)],{rush:true});
  inf('bomb','炸弹小子',3,4,2,2,'无',[skill('炸弹',2,'随机两个不同敌方单位各受到2点技能伤害',(g,s)=>{
    const targets=g.units(opposing(s)).slice();
    const first=pick(targets);
    const second=pick(targets.filter(u=>u!==first));
    damage(g,s,first,2);if(second)damage(g,s,second,2);
  },{valid:(g,s)=>g.units(opposing(s)).length>0,worth:g=>Math.min(2,g.units('p').length)*3})]);
  inf('burna','喷火小子',4,6,2,4,'普通远程攻击对另一随机敌方单位造成1点伤害',[blast('烈焰',3,2)]);
  inf('rokkit','火箭小子',4,5,2,4,'攻击载具时额外造成2点伤害');
  inf('bigShoota','大突突枪小子',5,8,3,5,'群聚：其他友方单位完成普通攻击后，自身远程攻击+1，持续至己方回合结束。每个单位每个己方回合最多触发一次；自身攻击、反击、主动技能及计谋伤害不触发。',[strike('疯狂射击',2,3)],{mob:'ranged'});
  inf('spanner','维修小子',3,5,2,2,'己方回合结束时，随机受伤友方载具恢复1点生命',[mend('维修',1,3,'allyVehicle',vehicle)]);
  inf('banner','旗手老大',4,5,3,1,'存活期间其他友方兽人步兵近战+1；同名光环不叠加',
    [skill('举起旗帜',2,'所有友方步兵获得1点护甲',(g,s)=>g.units(s).filter(infantry).forEach(u=>armor(u,1)),
      {valid:(g,s)=>g.units(s).some(infantry),worth:g=>g.units('e').filter(infantry).length*1.6})]);
  inf('loota','掠夺小子',4,6,2,5,'群聚：其他友方单位完成普通攻击后，自身远程攻击+1，持续至己方回合结束。每个单位每个己方回合最多触发一次；自身攻击、反击、主动技能及计谋伤害不触发。',[],{mob:'ranged'});
  inf('skar','伤疤老大',5,9,3,2,'先锋；群聚：其他友方单位完成普通攻击后，自身永久近战攻击+1。每个单位每个己方回合最多触发一次；自身攻击、反击、主动技能及计谋伤害不触发。',[buff('老兵之怒',1,'近战',2)],{mob:'growth',guard:true});
  inf('nob','兽人老大',6,11,4,3,'先锋；受到的伤害-1，最低为1',[buff('狠狠地砍',2,'近战',3)],{guard:true,reduction:true});
  inf('kommando','特战小子',4,5,4,2,'部署时获得隐身，首次攻击后解除',[buff('偷袭',1,'近战',2)]);
  inf('painboy','疯医斯尼克劳',5,7,3,1,'己方回合结束时，随机受伤友方步兵恢复2点生命',[mend('疯狂治疗',2,4,'allyInf',infantry)]);
  inf('mek','技师加兹梅克',5,7,2,4,'友方载具部署时获得2点护甲',
    [skill('机械改造',3,'指定友方载具永久远程+1、生命上限与当前生命+2；同一目标限改造一次',
      (g,s,u,v)=>{v.orkModified=true;boost(v,'orkPermanentRanged',1);grow(v,2);},
      {target:'allyVehicle',valid:(g,s,u,v)=>!!v&&vehicle(v)&&!v.orkModified,worth:()=>7})]);
  add('bike','战争摩托',3,5,3,3,'vehicle','部署回合即可攻击',[buff('油门到底',1,'近战',2)],{rush:true});
  add('tank','屁精坦克',3,7,1,3,'vehicle','先锋',[],{guard:true});
  add('kan','杀戮罐头',4,8,3,2,'walker','先锋',[buff('机械重击',1,'近战',2)],{guard:true});
  add('dread','死亡无畏',6,15,6,3,'walker','受到的伤害-1，最低为1',[buff('疯狂切割',2,'近战',4)],{reduction:true});
  add('kopta','死亡直升机',5,9,1,5,'aircraft','50%概率闪避普通近战攻击',[strike('火箭齐射',2,3)]);
  add('wagon','战斗堡垒车',7,15,4,4,'vehicle','先锋；下个己方回合开始时获得2点护甲，此后每隔一个己方回合触发',
    [skill('兽人大军',2,'召唤1名兽人小子（直接召唤不触发狂潮；受6个战场位置上限限制）',(g,s)=>g.spawn(s,ids.boy,true),{valid:(g,s)=>slots(g,s)>0,worth:()=>6})],{guard:true,turnArmor:2,armorInterval:2});
  add('gork','搞哥巨像',9,22,8,7,'walker','群聚：其他友方单位完成普通攻击后，自身永久近战攻击+1。每个单位每个己方回合最多触发一次；自身攻击、反击、主动技能及计谋伤害不触发。',
    [skill('巨像咆哮',3,'所有其他友方单位本回合近战+2',(g,s,u)=>g.units(s).filter(v=>v!==u).forEach(v=>melee(v,2)),
      {valid:(g,s)=>g.units(s).length>1,worth:(g,u)=>g.units('e').filter(v=>v!==u&&v.ready).length*3})],{mob:'growth'});
  add('stompa','践踏者',12,28,8,8,'titan','先锋；己方回合开始时获得3点护甲',
    [blast('践踏',4,4),skill('超级突突',3,'自身永久远程+5，每张单位卡限用一次',(g,s,u)=>boost(u,'orkPermanentRanged',5),{once:true,worth:()=>10})],
    {guard:true,turnArmor:3});

  // Tactics share the same resource, random source, damage path and draw caps.
  function tactic(code,name,cost,text,target,valid,run,worth){
    add(code,name,cost,'—','—','—','tactic','计谋',[],{kind:'tactic',target,effectText:text,effectName:name,skill:text,
      orkTactic:{valid,run,worth}});
  }
  const yes=()=>true;
  const hasEnemies=(g,s)=>g.units(opposing(s)).length>0;
  const hasUnits=(g,s)=>g.units(s).length>0;
  const hasVehicle=(g,s)=>g.units(s).some(vehicle);
  tactic('squig','攻击史古格',2,'指定敌方单位受到2点技能伤害，并眩晕一回合','enemy',yes,
    (g,s,v)=>{damage(g,s,v,2);if(g.find(opposing(s),v.uid))stun(v);},(g,v)=>4+Math.max(CARDS[v.card].m,CARDS[v.card].r));
  tactic('grotBomb','屁精炸弹',1,'随机敌方单位受到2点技能伤害',null,hasEnemies,
    (g,s)=>damage(g,s,pick(g.units(opposing(s))),2),()=>4);
  tactic('smoke','烟雾笼罩',3,'所有友方载具获得2点护甲',null,hasVehicle,
    (g,s)=>g.units(s).filter(vehicle).forEach(u=>armor(u,2)),g=>g.units('e').filter(vehicle).length*2);
  tactic('nails','硬如铁钉',2,'指定友方单位永久生命上限与当前生命+2','ally',yes,
    (g,s,u)=>grow(u,2),(g,u)=>g.guards('e').includes(u)?4:3);
  tactic('scrag','干掉他们',3,'指定友方单位本回合近战+3；载具额外获得2点护甲','ally',yes,
    (g,s,u)=>{melee(u,3);if(vehicle(u))armor(u,2);},(g,u)=>(u.ready?5:0)+(vehicle(u)?2:0));
  tactic('killy','杀个痛快',4,'指挥官本回合近战+2，并可额外攻击一次',null,yes,
    (g,s)=>{boost(g.s,key(s,'ChiefMelee'),2);if(g.s[g.cmdUsedKey(s)])g.s[g.cmdUsedKey(s)]=false;else boost(g.s,key(s,'ExtraAttack'),1);},
    g=>g.s.enemyHP>7&&!g.guards('p').length?5:1);
  tactic('muscle','肌肉狂潮',4,'从当前可抽取的单位池抽取最多2张单位卡，使抽到的卡牌实例永久近战+1；不改变同名卡的基础面板，受9张手牌上限限制。此计谋不触发狂潮。',null,(g,s)=>g.hand(s).length<10,
    (g,s)=>{for(let n=0;n<2;n++)if(!g.draw(s,{unitsOnly:true,meleeBonus:1}))break;},g=>g.hand('e').length<=7?7:1);
  tactic('mob','屁精大军',4,'召唤2名拥有先锋的屁精；空位不足时仅召唤可容纳的数量。衍生单位不触发狂潮，也不加入牌库。',null,(g,s)=>slots(g,s)>0,
    (g,s)=>{for(let n=0;n<2&&slots(g,s)>0;n++)g.spawn(s,ids.grot,true).orkTokenGuard=true;},g=>!g.guards('e').length?8:2);
  tactic('pyro','纵火狂',6,'所有敌方战场单位受到3点技能伤害',null,hasEnemies,
    (g,s)=>allDamage(g,s,3),g=>g.units('p').length*3);
  tactic('camp','兽人营地',5,'所有友方单位获得1点护甲，并恢复2点生命',null,hasUnits,
    (g,s)=>g.units(s).forEach(u=>{armor(u,1);heal(u,2);}),g=>g.units('e').reduce((n,u)=>n+1+Math.min(2,wound(u)),0));

  Object.assign(LEADERS,{
    ghazghkull:{name:'碎骨者·加兹格尔',english:'Ghazghkull Thraka',hp:40,m:3,r:2,cost:4,passive:'绿皮之王：每回合首次有友军阵亡，使随机存活友方兽人永久近战+1。',
      skill:'WAAAGH!：所有友军本回合近战+2并获得1护甲。冷却2回合。'},
    zagstruk:{name:'扎格斯特鲁克老大',english:'Boss Zagstruk',hp:36,m:4,r:2,cost:4,passive:'风暴大军：每回合第一张原始费用不超过3的步兵部署费用−1，最低1。',
      skill:'空降增援：召唤1名风暴小子。冷却2回合。'},
    grukk:{name:'撕脸者格鲁克',english:'Grukk Face-Rippa',hp:40,m:2,r:3,cost:2,passive:'越打越强：每回合首次由友方单位普通攻击消灭敌军时，指挥官恢复1生命。',
      skill:'绿皮增援：获得一张部署费用−1的兽人小子，最低1。该卡不能触发狂潮；受9张手牌上限限制。冷却2回合。'}
  });
  const leaders=['ghazghkull','zagstruk','grukk'];
  api.ORK_CARD_IDS=pool;
  api.ORK_IDS=ids;
  api.ORK_LEADERS=leaders;
  const commander = (g,s) => g.s[prefix(s)+'Commander'];

  const initial = api.initialGameForFaction;
  api.initialGameForFaction=function(pc,ec,pf,ef){
    const s=initial(pf==='orks'?'steel':pc,ef==='orks'?'cadia':ec,pf==='orks'?'cadia':pf,ef==='orks'?'cadia':ef);
    const g=new Game(s);
    for(const [side,f] of [['p',pf],['e',ef]]){
      if(f!=='orks')continue;
      const k=prefix(side), name=side==='p'?pc:ec, hp=LEADERS[name].hp, opening=side==='p'?3:4;
      Object.assign(g.s,{[k+'Faction']:'orks',[k+'Commander']:name,[k+'HP']:hp,[k+'MaxHP']:hp,[k+'Hand']:[ids.grot],[k+'Deck']:pool.filter(id=>id!==ids.grot),[k+'Discard']:[]});
      while(g.hand(side).length<opening&&g.draw(side)){}
    }
    return g.s;
  };

  // Metadata travels alongside the existing card IDs through draw and discard.
  // It lives in the match state so snapshots/rollback and save restoration are exact.
  proto.orkCardMeta=function(side){
    if(faction(this,side)!=='orks')return;
    const meta=this.s[key(side,'Cards')]??={hand:[],deck:[],discard:[]};
    for(const zone of ['hand','deck','discard']){
      const list=this[zone](side);
      while(meta[zone].length<list.length)meta[zone].push(null);
    }
    return meta;
  };
  function receive(g,s,id,entry){
    if(g.hand(s).length>=9)return false;
    const meta=g.orkCardMeta(s);
    g.hand(s).push(id);
    meta.hand.push(entry);
    return true;
  }
  proto.handCardCost=function(side,index){
    const card=CARDS[this.hand(side)[index]];
    if(!card)return Infinity;
    if(faction(this,side)!=='orks')return card.cost;
    const storm=commander(this,side)==='zagstruk'&&card.inf&&card.cost<=3&&!this.s[key(side,'DiscountUsed')];
    const entry=this.orkCardMeta(side).hand[index];
    return Math.max(1,card.cost+(entry?.tideCopy?1:0)-(entry?.discount||0)-(storm?1:0));
  };
  proto.handCardMelee=function(side,index){
    const card=CARDS[this.hand(side)[index]];
    if(!card||card.kind==='tactic')return card?.m;
    return card.m+(this.orkCardMeta(side)?.hand[index]?.meleeBonus||0);
  };

  const deploy=proto.deploy;
  proto.deploy=function(side,index){
    const card=CARDS[this.hand(side)[index]];
    if(card?.faction!=='orks')return deploy.call(this,side,index);
    if(card.kind==='tactic')return this.playTactic(side,index,card.target?this.chooseTacticTarget(side,card):null);
    const cost=this.handCardCost(side,index),energy=this.energyKey(side),meta=this.orkCardMeta(side);
    if(!Number.isInteger(index)||cost>this.s[energy]||slots(this,side)<=0)return false;
    const entry=meta.hand[index];
    const unit=this.spawn(side,this.hand(side)[index],false);
    if(!unit)return false;
    this.hand(side).splice(index,1);
    meta.hand.splice(index,1);
    const drawsCopy=card.tide&&!entry?.spent;
    const discarded=card.tide?{...entry,spent:true}:entry;
    unit.orkCardInstance=entry?.instanceId??unit.uid;
    meta.discard.push(unit.card===ids.stompa?{...discarded,instanceId:unit.orkCardInstance}:discarded);
    if(commander(this,side)==='zagstruk'&&card.inf&&card.cost<=3)this.s[key(side,'DiscountUsed')]=true;
    this.s[energy]-=cost;
    if(entry?.meleeBonus)boost(unit,'permanentMelee',entry.meleeBonus);
    if(drawsCopy&&receive(this,side,unit.card,{spent:true,tideCopy:true})){
      this.log(card.name+'触发狂潮：一张同名卡加入手牌。');
    }
    this.log(card.name+'完成部署，消耗'+cost+'点能量。');
    return true;
  };
  const spawn=proto.spawn;
  proto.spawn=function(side,id,token){
    const unit=spawn.call(this,side,id,token);
    if(!unit||!ork(unit))return unit;
    unit.ready=!!CARDS[id].rush;
    if(id===ids.kommando){unit.orkStealth=true;unit.hidden=true;}
    if(!token){
      for(const ally of this.units(side)){
        if(ally===unit)continue;
        if(ally.card===ids.makari)heal(ally,1);
        if(ally.card===ids.mek&&vehicle(unit))armor(unit,2);
      }
    }
    return unit;
  };
  const guards=proto.guards;
  proto.guards=function(side){
    const base=guards.call(this,side);
    return base.concat(this.units(side).filter(u=>u.orkTokenGuard&&(u.guardDisabledThroughTurn??-1)<this.s.turn));
  };

  const unitPower=proto.unitPower;
  proto.unitPower=function(u,side,mode){
    const value=unitPower.call(this,u,side,mode);
    if(!u||!ork(u))return value;
    if(mode==='远程')return value+(u.orkRanged||0)+(u.orkPermanentRanged||0);
    const aura=infantry(u)&&this.units(side).some(v=>v!==u&&v.card===ids.banner)?1:0;
    return value+(u.orkMelee||0)+aura;
  };
  const leaderPower=proto.leaderPower;
  proto.leaderPower=function(side,mode){
    return leaderPower.call(this,side,mode)+(mode==='近战'?this.s[key(side,'ChiefMelee')]||0:0);
  };

  proto.orkAttackDamage=function(actor,defender,mode,out){
    if(defender.card===ids.kopta&&mode==='近战'&&!defender.damageReductionDisabled&&Math.random()<0.5){
      this.log('死亡直升机闪避了近战攻击。');
      return null;
    }
    return out+(actor?.card===ids.rokkit&&vehicle(defender)?2:0);
  };
  proto.orkAttackResult=function(side,actor,defender,mode,directKill){
    const opponent=opposing(side);
    if(actor?.orkStealth){actor.orkStealth=false;actor.hidden=false;}
    if(!actor){
      const extra=this.s[key(side,'ExtraAttack')]||0;
      if(extra){this.s[key(side,'ExtraAttack')]=extra-1;this.s[this.cmdUsedKey(side)]=false;}
      return;
    }
    if(directKill&&commander(this,side)==='grukk'&&!this.s[key(side,'KillUsed')]){
      this.s[key(side,'KillUsed')]=true;
      const hp=this.hpKey(side);
      this.s[hp]=Math.min(this.s[prefix(side)+'MaxHP'],this.s[hp]+1);
    }
    if(actor.card===ids.burna&&mode==='远程'){
      const others=this.units(opponent).filter(v=>v.uid!==defender?.uid);
      if(others.length)damage(this,side,pick(others),1);
    }
    for(const ally of this.units(side)){
      const mob=CARDS[ally.card].mob;
      if(ally===actor||!mob||ally.orkMobUsed)continue;
      ally.orkMobUsed=true;
      if(mob==='ranged')ranged(ally,1);
      else boost(ally,'permanentMelee',1);
      this.log(CARDS[ally.card].name+'触发群聚。');
    }
  };
  proto.orkDeath=function(side){
    if(commander(this,side)!=='ghazghkull'||this.s[key(side,'DeathUsed')])return;
    this.s[key(side,'DeathUsed')]=true;
    const allies=this.units(side).filter(ork);
    if(allies.length)boost(pick(allies),'permanentMelee',1);
  };

  const canSkill=proto.canSkill;
  proto.canSkill=function(side,unit,index=0,target=null){
    if(!unit||!ork(unit))return canSkill.call(this,side,unit,index,target);
    const sk=CARDS[unit.card].skills[index];
    if(!sk||unit.stunnedThisTurn||unit.silencedThisTurn||unit.orders?.mute?.turn===this.s.turn||
       unit.skillUsesByIndex?.[index]||(sk.once&&this.s[key(side,'SpentInstances')]?.[unit.orkCardInstance??unit.uid])||this.s[this.energyKey(side)]<sk.cost)return false;
    if(sk.target==='none')return target===null&&sk.valid(this,side,unit,null);
    const owner=sk.target==='enemy'?opposing(side):side;
    if(target===null)return this.units(owner).some(v=>sk.valid(this,side,unit,v));
    const selected=this.find(owner,target);
    return !!selected&&sk.valid(this,side,unit,selected);
  };
  const useSkill=proto.useSkill;
  proto.useSkill=function(side,uid,target=null,index=0){
    const unit=this.find(side,uid);
    if(!unit||!ork(unit))return useSkill.call(this,side,uid,target,index);
    const sk=CARDS[unit.card].skills[index];
    if(!this.canSkill(side,unit,index,target)||(sk.target!=='none'&&target===null))return false;
    const selected=target===null?null:this.find(sk.target==='enemy'?opposing(side):side,target);
    sk.run(this,side,unit,selected);
    this.s[this.energyKey(side)]-=sk.cost;
    (unit.skillUsesByIndex??={})[index]=1;
    if(sk.once){
      (this.s[key(side,'SpentInstances')]??={})[unit.orkCardInstance??unit.uid]=true;
    }
    this.log(CARDS[unit.card].name+'使用'+sk.name+'。');
    return true;
  };
  const playTactic=proto.playTactic;
  proto.playTactic=function(side,index,target=null){
    const card=CARDS[this.hand(side)[index]],t=card?.orkTactic;
    if(!t)return playTactic.call(this,side,index,target);
    const energy=this.energyKey(side);
    if(!Number.isInteger(index)||this.s[energy]<card.cost)return false;
    const v=card.target?this.find(card.target==='enemy'?opposing(side):side,target):null;
    if(card.target?!v:target!==null)return false;
    if(!t.valid(this,side,v))return false;
    const meta=this.orkCardMeta(side);
    this.hand(side).splice(index,1);
    meta.hand.splice(index,1);
    this.s[energy]-=card.cost;
    t.run(this,side,v);
    this.discard(side).push(CARDS.indexOf(card));
    meta.discard.push(null);
    this.log('施展兽人计谋：'+card.name+'。');
    return true;
  };

  proto.canOrkCommanderSkill=function(side){
    const name=commander(this,side);
    if(!leaders.includes(name))return null;
    if(this.s[this.cmdSkillKey(side)]||this.s.turn<(this.s[key(side,'CooldownUntil')]||0)||
       this.s[this.energyKey(side)]<LEADERS[name].cost)return false;
    return name==='zagstruk'?slots(this,side)>0:name==='grukk'?this.hand(side).length<9:this.units(side).length>0;
  };
  const commanderSkill=proto.commanderSkill;
  proto.commanderSkill=function(side){
    const can=this.canOrkCommanderSkill(side);
    if(can===null)return commanderSkill.call(this,side);
    if(!can)return false;
    const name=commander(this,side);
    if(name==='ghazghkull')this.units(side).forEach(u=>{melee(u,2);armor(u,1);});
    if(name==='zagstruk')this.spawn(side,ids.storm,true);
    if(name==='grukk')receive(this,side,ids.boy,{discount:1,spent:true});
    this.s[key(side,'CooldownUntil')]=this.s.turn+2;
    this.s[this.cmdSkillKey(side)]=true;
    this.s[this.energyKey(side)]-=LEADERS[name].cost;
    this.log(LEADERS[name].name+'发动'+LEADERS[name].skill.split('：')[0]+'。');
    return true;
  };

  const begin=proto.beginSide;
  proto.beginSide=function(side){
    begin.call(this,side);
    if(faction(this,side)!=='orks')return;
    this.s[key(side,'DiscountUsed')]=false;
    this.s[key(side,'KillUsed')]=false;
    for(const u of this.units(side)){
      u.orkMobUsed=false;
      u.skillUsesByIndex={};
      const card=CARDS[u.card];
      if(card.turnArmor&&this.s.turn>=(u.orkArmorNextTurn??0)){
        armor(u,card.turnArmor);
        if(card.armorInterval)u.orkArmorNextTurn=this.s.turn+card.armorInterval;
      }
    }
  };
  proto.finishOrkSide=function(side){
    for(const u of this.units(side)){
      if(u.card===ids.spanner||u.card===ids.painboy){
        const isSpanner=u.card===ids.spanner;
        const list=this.units(side).filter(v=>(isSpanner?vehicle(v):infantry(v))&&wound(v)>0);
        if(list.length){const target=pick(list);heal(target,isSpanner?1:2);this.log(CARDS[u.card].name+'治疗了'+CARDS[target.card].name+'。');}
      }
      if(u.cadiaActive){
        u.armor=Math.max(0,u.armor-(u.cadiaArmor||0));
        delete u.cadiaArmor;
        delete u.cadiaActive;
      }
      if(u.orkMelee)u.orkMelee=0;
      if(u.orkRanged)u.orkRanged=0;
    }
    if(faction(this,side)==='orks'){
      this.s[key(side,'ChiefMelee')]=0;
      this.s[key(side,'ExtraAttack')]=0;
    }
    for(const s of ['p','e'])if(this.s[key(s,'DeathUsed')])this.s[key(s,'DeathUsed')]=false;
  };

  const chooseTacticTarget=proto.chooseTacticTarget;
  proto.chooseTacticTarget=function(side,card){
    if(!card.orkTactic)return chooseTacticTarget.call(this,side,card);
    const owner=card.target==='enemy'?opposing(side):side;
    return this.units(owner).slice().sort((a,b)=>card.orkTactic.worth(this,b)-card.orkTactic.worth(this,a))[0]?.uid??null;
  };

  // This branch is only used for the Ork opponent. Retreat, attack and reply
  // planning still use the shared tactical planner and its real combat simulation.
  const aiDeploy=proto.aiDeployPhase;
  proto.aiDeployPhase=function(){
    if(faction(this,'e')!=='orks')return aiDeploy.call(this);
    for(let step=0;step<9;step++){
      const units=this.units('e'), foes=this.units('p'), hand=this.hand('e');
      const threatened=foes.filter(v=>!v.stunTurns).length;
      const areaThreat=foes.some(v=>[25,26,28,34,40,63,ids.burna,ids.stompa].includes(v.card));
      const options=hand.flatMap((id,index)=>{
        const c=CARDS[id],cost=this.handCardCost('e',index);
        if(cost>this.s.enemyEnergy)return [];
        if(c.kind==='tactic'){
          const target=c.target?this.chooseTacticTarget('e',c):null;
          const selected=c.target?this.find(c.target==='enemy'?'p':'e',target):null;
          if((c.target&&!selected)||!c.orkTactic.valid(this,'e',selected))return [];
          return [{index,score:c.orkTactic.worth(this,selected)/cost*3,target,tactic:true}];
        }
        if(!slots(this,'e'))return [];
        const guards=this.guards('e').length;
        let value=(c.hp*.6+c.m*.8+c.r*.8)/cost;
        if(c.guard&&!guards)value+=this.s.turn<5?16:8+threatened;
        if(c.tide&&hand.length<=9&&!this.orkCardMeta('e').hand[index]?.spent)value+=3;
        if(c.mob)value+=units.filter(u=>u.ready).length*.7;
        if(id===ids.banner)value+=units.filter(u=>ork(u)&&infantry(u)).length*1.5;
        if(id===ids.mek&&units.some(vehicle))value+=2;
        if(id===ids.spanner&&units.some(u=>vehicle(u)&&wound(u)))value+=2;
        if(id===ids.painboy&&units.some(u=>infantry(u)&&wound(u)))value+=2;
        if(id===ids.storm||id===ids.bike)value+=2;
        if(commander(this,'e')==='zagstruk'&&cost<c.cost)value+=1;
        if(commander(this,'e')==='ghazghkull'&&units.length===2&&this.s.enemyEnergy-cost>=3)value+=2;
        if(areaThreat&&units.length>=3&&c.hp<=4)value-=6;
        const remaining=this.s.enemyEnergy-cost;
        const followUp=hand.some((other,j)=>j!==index&&this.handCardCost('e',j)===remaining&&
          CARDS[other].kind!=='tactic'&&slots(this,'e')>=2);
        if(followUp)value+=1.25;
        return [{index,score:value}];
      });
      const best=options.sort((a,b)=>b.score-a.score)[0];
      if(!best||best.score<1.3)break;
      if(!(best.tactic?this.playTactic('e',best.index,best.target):this.deploy('e',best.index)))break;
    }
  };
  const aiCommand=proto.aiCommanderSkillPhase;
  proto.aiCommanderSkillPhase=function(){
    if(faction(this,'e')!=='orks')return aiCommand.call(this);
    const name=commander(this,'e'), allies=this.units('e');
    if(name==='ghazghkull'&&allies.length<3&&allies.filter(v=>v.ready).length<2)return;
    if(name==='grukk'&&(this.hand('e').length>=7||!slots(this,'e')))return;
    this.commanderSkill('e');
  };
  const aiSkill=proto.aiUnitSkillPhase;
  proto.aiUnitSkillPhase=function(){
    if(faction(this,'e')!=='orks')return aiSkill.call(this);
    for(let n=0;n<8;n++){
      const options=[];
      for(const u of this.units('e'))for(const [index,sk] of CARDS[u.card].skills.entries()){
        const targets=sk.target==='none'?[null]:this.units(sk.target==='enemy'?'p':'e');
        for(const v of targets){
          if(!this.canSkill('e',u,index,v?.uid??null))continue;
          const worth=sk.worth?.(this,u,v)||0;
          if(worth>0)options.push({uid:u.uid,index,target:v?.uid??null,score:worth/Math.max(1,sk.cost)});
        }
      }
      const best=options.sort((a,b)=>b.score-a.score)[0];
      if(!best||best.score<1.1||!this.useSkill('e',best.uid,best.target,best.index))break;
    }
  };
  proto.orkThreat=function(side,u){
    const c=CARDS[u.card];
    if(!ork(u))return 0;
    return (c.mob?3:0)+(u.card===ids.banner?this.units(side).filter(v=>v!==u&&infantry(v)&&ork(v)).length*2:0)
      +([ids.mek,ids.painboy,ids.spanner].includes(u.card)?3:0)+(u.permanentMelee||0)+(u.orkPermanentRanged||0);
  };
  const threat=proto.aiThreatValue;
  proto.aiThreatValue=function(unit){
    return threat.call(this,unit)+(unit&&ork(unit)?this.orkThreat(this.units('p').includes(unit)?'p':'e',unit):0);
  };
})(window.WARPFRONT_45);
