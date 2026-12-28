(function installFirstLegion(api) {
  const {CARDS, LEADERS, WarpfrontGame: Game}=api;
  const proto=Game.prototype;
  const prefix=s=>s==='p'?'player':'enemy';
  const foe=s=>s==='p'?'e':'p';
  const stateKey=(s,key)=>prefix(s)+'Legion'+key;
  const faction=(g,s)=>g.s[prefix(s)+'Faction'];
  const chief=(g,s)=>g.s[prefix(s)+'Commander'];
  const card=u=>CARDS[u.card];
  const veteran=u=>u&&(card(u).deathwing||card(u).inner);
  const slots=(g,s)=>6-g.units(s).length;
  const hpMax=u=>u.hpMax||card(u).hp;
  const wound=u=>hpMax(u)-u.hp;
  const heal=(u,n)=>{u.hp=Math.min(hpMax(u),u.hp+n);};
  const honor=u=>{u.legionHonor=Math.min(3,(u.legionHonor||0)+1);};
  const marked=(g,s,u)=>u?.legionMark===prefix(s);
  const mark=(g,s,u)=>{u.legionMark=prefix(s);};
  const seal=u=>{u.legionSealPending=true;};
  const extra=u=>{if(u.ready)u.legionExtra=(u.legionExtra||0)+1;else u.ready=true;};
  function sample(units){
    const pool=units.slice();
    return Array.from({length:Math.min(2,pool.length)},()=>pool.splice(Math.floor(Math.random()*pool.length),1)[0]);
  }
  const ids={};
  const pools={angels:[],inner:[]};
  const quality={high:'high',medium:'medium',low:'low'};
  const skill=(name,cost,desc,run,target='none',valid=()=>true)=>({name,cost,desc,run,target,valid});
  function unit(f,code,name,cost,hp,m,r,passive,skills=[],tags={}){
    add(f,code,{name,cost,hp,m,r,passive,skills,inf:!tags.vehicle,...tags});
  }
  let nextTile=0;
  function add(f,code,entry){
    const id=CARDS.length;
    ids[code]=id;
    CARDS.push({faction:f,legionArt:nextTile++,
      sc:entry.skills[0]?.cost||0,skill:entry.skills.map(s=>s.name+'：'+s.desc).join('；')||'无主动技能。',...entry});
    CARD_CLASSIFICATION[id]={type:entry.kind==='tactic'?'tactic':entry.vehicle?'vehicle':'infantry',role:entry.guard?'defense':entry.kind==='tactic'?'command':'assault'};
    pools[f].push(id);
  }
  const a=(...args)=>unit('angels',...args), i=(...args)=>unit('inner',...args);
  const {high,medium,low}=quality;
  const hit=(g,s,u,n)=>g.damageUnit(foe(s),u.uid,n,'技能',s);
  const foes=(g,s)=>g.units(foe(s));
  const buff=(name,cost,n,mode='远程',after)=>skill(name,cost,'本回合'+mode+'+'+n+(after?'，下一次主动远程攻击后直接失去1点生命':''),
    (g,s,u)=>{const key=mode==='近战'?'legionM':'legionR';u[key]=(u[key]||0)+n;if(after)u.legionPlasma=true;});
  const healSkill=(name,cost,n,target,condition,bonus=()=>0)=>skill(name,cost,
    '指定'+({allyInf:'友方步兵',allyVehicle:'友方载具',ally:'友方单位'}[target])+'恢复'+n+'点生命'+(name==='死翼救治'?'，有荣誉时额外恢复1点':''),
    (g,s,u,v)=>heal(v,n+bonus(v)),target,(g,s,u,v)=>condition(v));
  const markSkill=(name,boost)=>skill(name,1,'指定敌方单位施加猎杀标记'+(boost?'，自身本回合远程+1':''),
    (g,s,u,v)=>{mark(g,s,v);if(boost)u.legionR=(u.legionR||0)+1;},'enemy');
  a('scout','侦察兵',1,3,1,2,'无',[markSkill('猎杀标记',false)],{quality:medium});
  a('tactical','战术星际战士',2,5,2,2,'无',[],{quality:low});
  a('assault','突击仲裁者',2,4,3,1,'部署当回合近战+1。',[],{quality:medium});
  a('intercessor','仲裁者',3,5,2,3,'无',[buff('精准火力',1,2)],{quality:medium});
  a('infiltrator','渗透者',3,4,2,3,'部署时获得隐身，首次普通攻击后解除。',[],{deploymentStealth:true,quality:medium});
  a('incinerator','焚灭者',3,5,2,3,'无',[skill('烈焰覆盖',2,'随机两个不同敌方单位各受到2点技能伤害',
    (g,s)=>sample(foes(g,s)).forEach(u=>hit(g,s,u,2)),'none',(g,s)=>foes(g,s).length>0)],{quality:high});
  a('outrider','游骑兵小队',3,4,2,2,'紧急部署。',[],{rush:true,vehicle:true,quality:high});
  a('sergeant','黑暗天使军士',3,5,3,2,'每回合首次普通攻击被标记单位时，在猎杀标记基础上额外造成1点伤害。',[],{quality:high});
  a('eliminator','消灭者',4,5,1,5,'无',[markSkill('瞄准猎物',true)],{quality:medium});
  a('hellblaster','地狱轰击者',4,6,2,4,'无',[buff('等离子超载',2,4,'远程',true)],{quality:high});
  a('bladeguard','剑卫老兵',4,6,3,1,'先锋。部署时获得1点护甲。',[],{guard:true,armor:1,quality:high});
  a('apothecary','星际战士药剂师',4,6,2,3,'无',[healSkill('战场救治',1,3,'allyInf',v=>card(v).inf)],{quality:high});
  a('chaplain','战团牧师',4,7,4,2,'无',[skill('战斗祷言',2,'所有在场友方步兵本回合近战+1',
    (g,s)=>g.units(s).filter(u=>card(u).inf).forEach(u=>{u.legionM=(u.legionM||0)+1;}))],{quality:medium});
  a('techmarine','技术军士',5,8,3,2,'无',[healSkill('修复载具',2,4,'allyVehicle',v=>card(v).vehicle)],{quality:medium});
  a('blackknight','鸦翼黑骑士',5,7,3,3,'紧急部署。普通攻击被标记单位后获得1点护甲。',[],{rush:true,vehicle:true,quality:high});
  a('terminator','死翼终结者',5,8,3,2,'先锋。部署时获得2点护甲。',[],{deathwing:true,guard:true,armor:2,quality:high});
  a('lazarus','拉撒路连长',6,10,4,2,'每回合首次受到技能伤害时，该次伤害减少2。',[],{quality:high});
  a('darkshroud','鸦翼黑幕',6,11,1,4,'己方回合开始时，随机两名不同的其他友方单位各获得1点护甲。',[],{vehicle:true,quality:medium});
  a('vengeance','鸦翼复仇者飞行器',7,10,1,7,'无',[skill('标定航线',2,'随机标记两个不同敌方单位',
    (g,s)=>sample(foes(g,s)).forEach(u=>mark(g,s,u)),'none',(g,s)=>foes(g,s).length>0)],{vehicle:true,quality:high});
  a('sammael','萨麦尔',7,10,5,4,'紧急部署。每回合首次击杀敌方单位时抽取1张卡牌。',[],{rush:true,vehicle:true,quality:high});
  a('redemptor','救赎者无畏机甲',9,16,6,7,'先锋。',[skill('重炮轰击',3,'指定敌方单位造成7点技能伤害',
    (g,s,u,v)=>hit(g,s,v,7),'enemy')],{guard:true,vehicle:true,quality:high});
  a('lancer','角斗士枪骑兵坦克',10,18,3,9,'普通攻击敌方载具额外造成2点伤害。',[buff('激光长枪',3,5)],{vehicle:true,quality:high});

  function tactic(f,code,name,cost,desc,target,run,valid){
    add(f,code,{name,cost,hp:'—',m:'—',r:'—',kind:'tactic',passive:'计谋卡',effectName:name,effectText:desc,skills:[],
      skill:desc,target,legionTactic:{run,valid:valid||(()=>true)}});
  }
  const t=(...args)=>tactic('angels',...args);
  const n=(...args)=>tactic('inner',...args);
  const draw=(g,s,count,options)=>{for(let j=0;j<count;j++)if(!g.draw(s,options))break;};
  t('oath','瞬间誓言',1,'指定敌方单位施加猎杀标记。','enemy',mark);
  t('supplies','战术补给',3,'抽取2张卡牌。',null,(g,s)=>draw(g,s,2));
  t('defense','顽强防御',3,'指定友方单位获得3点护甲。','ally',(g,s,u)=>{u.armor+=3;});
  t('wrath','卡利班的怒火',3,'指定友方单位本回合近战+3、远程+3。','ally',(g,s,u)=>{u.legionAll=(u.legionAll||0)+3;});
  t('raid','鸦翼突袭',4,'召唤一名可立即行动的游骑兵小队。',null,(g,s)=>g.spawn(s,ids.outrider,true),(g,s)=>slots(g,s)>0);
  t('plasma','等离子齐射',5,'指定敌方单位受到5点技能伤害；若有猎杀标记，消耗标记并造成7点。','enemy',(g,s,u)=>{
    const boost=marked(g,s,u);
    if(boost)delete u.legionMark;
    hit(g,s,u,boost?7:5);
  });
  t('combined','联合战术',5,'所有在场友军本回合近战+1、远程+1，并获得1点护甲。',null,(g,s)=>g.units(s).forEach(u=>{u.legionAll=(u.legionAll||0)+1;u.armor++;}));
  t('judgement','第一军团的审判',7,'所有敌军受到4点技能伤害，对存活单位施加猎杀标记。',null,(g,s)=>{
    foes(g,s).slice().forEach(u=>hit(g,s,u,4));
    foes(g,s).forEach(u=>mark(g,s,u));
  },(g,s)=>foes(g,s).length>0);

  i('candidate','内环候选者',2,4,2,2,'无',[],{inner:true,quality:low});
  i('absolver','赦免者',2,4,3,1,'该单位首次击杀时获得1层荣誉。',[],{inner:true,quality:high});
  i('veteran','黑暗天使荣誉老兵',3,5,3,2,'无',[skill('护甲加固',1,'自身获得1点护甲',(g,s,u)=>u.armor++)],{inner:true,quality:medium});
  i('honourguard','剑卫荣誉卫队',3,5,2,1,'先锋。部署时获得1点护甲。',[],{inner:true,guard:true,armor:1,quality:high});
  i('ravenchamp','鸦翼冠军',4,6,3,2,'紧急部署。击杀敌方单位后获得1点护甲。',[],{inner:true,rush:true,vehicle:true,quality:high});
  i('heavy','死翼重装终结者',4,6,3,2,'先锋。部署时获得1点护甲。',[],{deathwing:true,guard:true,armor:1,quality:high});
  i('plasmaterm','死翼等离子终结者',5,8,2,4,'无',[buff('等离子火力',2,4)],{deathwing:true,quality:high});
  i('assaultterm','死翼突击终结者',5,9,4,0,'先锋。不屈。',[],{deathwing:true,guard:true,unyielding:true,quality:high});
  i('deathmedic','死翼药剂师',5,8,2,3,'无',[healSkill('死翼救治',2,4,'ally',()=>true,v=>v.legionHonor?1:0)],{deathwing:true,quality:high});
  i('ancient','死翼旗手',5,8,3,3,'己方回合结束时，随机一名其他友方死翼或内环单位获得1点护甲。',[],{deathwing:true,quality:high});
  i('companion','内环伙伴',5,8,5,1,'每回合首次通过普通攻击击杀时获得1层荣誉。',[],{inner:true,quality:high});
  i('swordguard','内环持剑卫士',6,10,4,1,'先锋。不屈。',[],{inner:true,guard:true,unyielding:true,quality:high});
  i('deathchamp','死翼冠军',6,10,5,1,'无',[skill('死翼荣耀',2,'自身获得1层荣誉及2点护甲',(g,s,u)=>{honor(u);u.armor+=2;})],{deathwing:true,quality:high});
  i('termchaplain','终结者牧师',6,10,5,2,'无',[skill('骑士授勋',3,'两名不同的其他友方步兵各获得1层荣誉',
    (g,s,u,targets)=>targets.forEach(honor),'allyInfPair',(g,s,u,v)=>v!==u&&card(v).inf)],{deathwing:true,quality:medium});
  i('librarian','终结者智库馆长',5,9,3,4,'无',[skill('灵能封印',2,'指定敌军施加封印',(g,s,u,v)=>seal(v),'enemy')],{deathwing:true,quality:medium});
  i('knight','死翼骑士',7,14,5,0,'先锋。不屈。部署时获得3点护甲。',[],{deathwing:true,guard:true,unyielding:true,armor:3,quality:high});
  i('master','死翼骑士大师',8,13,6,0,'先锋。每回合首次击杀敌方单位时获得1层荣誉。',[buff('骑士冲锋',2,3,'近战')],{deathwing:true,guard:true,quality:high});
  i('asmodai','阿斯莫代',7,11,6,2,'普通攻击被封印的单位时额外造成2点伤害。',[skill('严厉审讯',3,'指定敌军承受3点技能伤害并施加封印',
    (g,s,u,v)=>{hit(g,s,v,3);if(g.find(foe(s),v.uid))seal(v);},'enemy')],{inner:true,quality:high});
  i('ezekiel','以西结',8,13,3,6,'每回合首次使用主动技能后获得2点护甲。',[skill('双重封印',3,'封印两名不同的敌方单位',
    (g,s,u,targets)=>targets.forEach(seal),'enemyPair')],{inner:true,quality:high});
  i('dread','内环无畏机甲',9,16,7,4,'先锋。不屈。己方回合结束时自身恢复2点生命。',[],{inner:true,guard:true,unyielding:true,vehicle:true,quality:high});
  i('raider','死翼兰德掠袭者',10,19,3,9,'先锋。部署时获得4点护甲。',[skill('死翼运输',3,'下一张部署的死翼单位费用−2，最低1',
    (g,s)=>{g.s[stateKey(s,'DeathwingDiscount')]=true;})],{deathwing:true,guard:true,vehicle:true,armor:4,quality:high});
  i('champion','内环冠军',12,26,10,2,'传奇步兵。初始护甲3。不屈。非先锋，无紧急部署。',[
    skill('无尽誓言',3,'获得1层荣誉，永久增加2点生命上限并恢复2点生命。荣誉已满时仍增加生命上限并治疗。',
      (g,s,u)=>{honor(u);u.hpMax=hpMax(u)+2;heal(u,2);}),
    skill('最后的审判',4,'恢复自身8点生命并获得一次额外行动。每名玩家整局仅可发动一次。',
      (g,s,u)=>{heal(u,8);extra(u);g.s[stateKey(s,'JudgementUsed')]=true;},'none',(g,s)=>!g.s[stateKey(s,'JudgementUsed')]),
    skill('精准射击',3,'本回合远程+5，完成一次主动远程攻击后清除。不可叠加。',
      (g,s,u)=>{u.legionAim=true;},'none',(g,s,u)=>!u.legionAim)
  ],{inner:true,unyielding:true,armor:3,quality:high});
  n('silence','沉默誓言',1,'指定友方单位获得2点护甲。','ally',(g,s,u)=>{u.armor+=2;});
  n('watcher','黑暗守望者',3,'指定友方单位抵消下一次受到的3点伤害。','ally',(g,s,u)=>{u.legionWatcher=true;},(g,s,u)=>!u.damageReductionDisabled);
  n('glory','骑士的荣耀',2,'指定友方单位获得1层荣誉。','ally',(g,s,u)=>honor(u));
  n('secret','不可告人的秘密',3,'封印指定敌军，然后抽取1张卡牌。','enemy',(g,s,u)=>{seal(u);g.draw(s);});
  n('stand','死翼坚守',4,'指定友方步兵永久获得先锋与2点护甲。','allyInf',(g,s,u)=>{u.permanentGuard=true;u.armor+=2;},(g,s,u)=>card(u).inf);
  n('summons','内环召集令',4,'按当前抽牌阶段抽两张死翼或内环单位，第一张部署费用−1，最低1。',null,(g,s)=>{
    const filter=c=>c.deathwing||c.inner;
    if(g.draw(s,{filter,discount:1}))g.draw(s,{filter});
  });
  n('knights','卡利班骑士团',5,'所有在场友方步兵获得1层荣誉及1点护甲。',null,(g,s)=>g.units(s).filter(u=>card(u).inf).forEach(u=>{honor(u);u.armor++;}));
  n('absolution','永恒的赦免',6,'所有在场友方单位恢复4点生命并获得一次不屈保护。',null,(g,s)=>g.units(s).forEach(u=>{heal(u,4);if(!u.damageReductionDisabled)u.legionUnyielding=true;}));

  Object.assign(LEADERS,{
    lion:{name:'狮王·莱恩·艾尔庄森',hp:42,m:4,r:2,cost:3,
      skill:'第一军团之主：本回合自身近战+3，下一次主动近战攻击免受反击。冷却2回合。',
      passive:'帝皇之盾：每回合首次受伤减2。原体威仪：每回合首个部署的至少5费友方单位获得1点护甲。'},
    azrael:{name:'阿兹瑞尔',hp:38,m:3,r:3,cost:3,
      skill:'狮盔庇护：所有在场友军获得2点护甲。冷却2回合。',
      passive:'至高统帅：每回合首次击杀敌军恢复1点能量。战团调度：每回合首张计谋费用−1，最低1。'},
    belial:{name:'贝利亚',hp:40,m:4,r:2,cost:3,target:'allyVeteran',
      skill:'死翼降临：指定友方死翼或内环单位恢复3点生命，并获得一次行动机会。冷却2回合。',
      passive:'第一连之主：每回合首个部署的死翼或内环单位永久近战+1。不屈誓言：己方回合结束时，若有符合条件的先锋，恢复1点生命。'}
  });
  const roster=['lion','azrael','belial'];
  api.LEGION_POOLS=pools;
  api.LEGION_LEADERS=roster;
  api.ARMY_LEADERS={angels:roster,inner:roster};
  const armyCommanders=Object.create(null);
  api.registerArmy=function(f,setup,displayRoles={}){
    if(Object.hasOwn(pools,f))throw Error('Duplicate army '+f);
    pools[f]=[];
    const commanders=Object.create(null),localIds=Object.create(null);
    function register(create,code,...args){
      if(Object.hasOwn(localIds,code))throw Error('Duplicate card '+code);
      localIds[code]=CARDS.length;
      create(f,f+'.'+code,...args);
      return localIds[code];
    }
    setup({
      unit:(...args)=>register(unit,...args),
      tactic:(...args)=>register(tactic,...args),
      skill,ids:localIds,commanders,foe,card,heal,hit,sample,hpMax,slots,chief,prefix,proto,CARDS
    });
    // Presentation is kept separate from role-based targeting and scout checks.
    for(const [code,role] of Object.entries(displayRoles)){
      if(!Object.hasOwn(localIds,code)||!Object.hasOwn(CARD_ROLE_LABELS,role))throw Error('Bad role '+f+'.'+code);
      CARD_CLASSIFICATION[localIds[code]].displayRole=role;
    }
    for(const [key,leader] of Object.entries(commanders)){
      if(Object.hasOwn(LEADERS,key))throw Error('Duplicate commander '+key);
      const {run,valid=()=>true,...info}=leader;
      LEADERS[key]=info;
      armyCommanders[key]={run,valid};
    }
    api.ARMY_LEADERS[f]=Object.keys(commanders);
  };
  api.FACTION_NAMES={cadia:'星界军',emperors:'帝皇之子',catachan:'卡塔昌',orks:'兽人',
    angels:'黑暗天使',inner:'黑暗天使·内环',plague:'死亡守卫',custodes:'禁军联合军团'};
  const init=api.initialGameForFaction;
  api.initialGameForFaction=function(pc,ec,pf,ef){
    const state=init(pools[pf]?'steel':pc,pools[ef]?'cadia':ec,pools[pf]?'cadia':pf,pools[ef]?'cadia':ef);
    const g=new Game(state);
    for(const [s,f,l,count] of [['p',pf,pc,3],['e',ef,ec,4]]){
      if(!pools[f])continue;
      const key=prefix(s),hp=LEADERS[l].hp;
      Object.assign(g.s,{[key+'Faction']:f,[key+'Commander']:l,[key+'HP']:hp,[key+'MaxHP']:hp,
        [key+'Hand']:[],[key+'Deck']:pools[f].slice(),[key+'Discard']:[]});
      for(let j=0;j<count;j++)g.draw(s);
    }
    const names=api.FACTION_NAMES;
    g.s.logs[0]='第1回合开始。我方'+names[g.s.playerFaction]+'，敌方'+names[g.s.enemyFaction]+'；先手初始3张、后手初始4张。';
    return g.s;
  };

  // Share the existing parallel metadata handling for draw and recycling.
  const cardMeta=proto.orkCardMeta;
  proto.orkCardMeta=function(s){
    if(!pools[faction(this,s)])return cardMeta.call(this,s);
    const meta=this.s[stateKey(s,'Cards')]??={hand:[],deck:[],discard:[]};
    for(const zone of ['hand','deck','discard']){
      while(meta[zone].length<this[zone](s).length)meta[zone].push(null);
    }
    return meta;
  };
  const cost=proto.handCardCost;
  proto.handCardCost=function(s,index){
    const c=CARDS[this.hand(s)[index]];
    if(!c||!pools[c.faction])return cost.call(this,s,index);
    const discount=this.orkCardMeta(s)?.hand[index]?.discount||0;
    const tactic=c.kind==='tactic'&&chief(this,s)==='azrael'&&!this.s[stateKey(s,'TacticUsed')];
    const transport=c.deathwing&&this.s[stateKey(s,'DeathwingDiscount')];
    return Math.max(1,c.cost-discount-Number(tactic)-2*Number(!!transport));
  };
  const spawn=proto.spawn;
  proto.spawn=function(s,id,token){
    const u=spawn.call(this,s,id,token);
    const c=CARDS[id];
    if(!u||!pools[c.faction])return u;
    u.ready=!!c.rush;
    u.armor+=c.armor||0;
    if(c.unyielding)u.legionUnyielding=true;
    if(id===ids.infiltrator)u.hidden=true;
    if(id===ids.assault)u.legionM=1;
    if(!token){
      const flag=stateKey(s,'DeploymentUsed');
      if(!this.s[flag]&&chief(this,s)==='lion'&&c.cost>=5){u.armor++;this.s[flag]=true;}
      if(!this.s[flag]&&chief(this,s)==='belial'&&veteran(u)){u.permanentMelee=1;this.s[flag]=true;}
    }
    return u;
  };
  const deploy=proto.deploy,play=proto.playTactic;
  proto.deploy=function(s,index){
    const id=this.hand(s)[index],c=CARDS[id];
    if(!c||!pools[c.faction])return deploy.call(this,s,index);
    if(c.kind==='tactic')return this.playTactic(s,index,this.chooseTacticTarget(s,c));
    const energy=this.energyKey(s),price=this.handCardCost(s,index);
    if(!Number.isInteger(index)||price>this.s[energy]||!slots(this,s))return false;
    const meta=this.orkCardMeta(s);
    if(!this.spawn(s,id,false))return false;
    this.hand(s).splice(index,1);
    meta.hand.splice(index,1);
    meta.discard.push(null);
    if(c.deathwing)delete this.s[stateKey(s,'DeathwingDiscount')];
    this.s[energy]-=price;
    return true;
  };
  function enemyTarget(target){return target==='enemy'||target==='enemyPair';}
  function isPair(target){return target==='allyInfPair'||target==='enemyPair';}
  function selection(g,s,target,raw,legal){
    if(!target||target==='none')return raw===null?null:undefined;
    const side=enemyTarget(target)?foe(s):s;
    const list=Array.isArray(raw)?raw:[raw];
    if(list.length!==(isPair(target)?2:1)||new Set(list).size!==list.length)return undefined;
    const units=list.map(id=>g.find(side,id));
    if(units.some(u=>!u||!legal(u)))return undefined;
    return isPair(target)?units:units[0];
  }
  proto.playTactic=function(s,index,target=null){
    const c=CARDS[this.hand(s)[index]];
    const t=c?.legionTactic;
    if(!t)return play.call(this,s,index,target);
    const energy=this.energyKey(s),price=this.handCardCost(s,index);
    if(!Number.isInteger(index)||price>this.s[energy])return false;
    const select=selection(this,s,c.target,target,u=>t.valid(this,s,u));
    if(select===undefined||(!c.target&&!t.valid(this,s,null)))return false;
    const meta=this.orkCardMeta(s);
    const id=this.hand(s).splice(index,1)[0];
    meta.hand.splice(index,1);
    this.s[energy]-=price;
    this.s[stateKey(s,'TacticUsed')]=true;
    t.run(this,s,select);
    this.discard(s).push(id);
    meta.discard.push(null);
    this.log('施展计谋：'+c.name+'。');
    return true;
  };
  const can=proto.canSkill,use=proto.useSkill;
  proto.canSkill=function(s,u,index=0,target=null){
    if(u?.legionSealed)return false;
    if(!u||!pools[card(u).faction])return can.call(this,s,u,index,target);
    const sk=card(u).skills[index];
    if(!sk||u.stunnedThisTurn||u.silencedThisTurn||u.orders?.mute?.turn===this.s.turn||
       u.skillUsesByIndex?.[index]||this.s[this.energyKey(s)]<sk.cost)return false;
    if(sk.target==='none')return target===null&&sk.valid(this,s,u,null);
    const legal=v=>sk.valid(this,s,u,v);
    if(target===null||isPair(sk.target)&&!Array.isArray(target)){
      const options=this.units(enemyTarget(sk.target)?foe(s):s).filter(legal);
      return options.length>=(isPair(sk.target)?2:1)&&(target===null||options.some(v=>v.uid===target));
    }
    return selection(this,s,sk.target,target,legal)!==undefined;
  };
  function award(g,s,u,ordinary){
    if(!u||!g.find(s,u.uid))return;
    const flag=stateKey(s,'Kills');
    const triggered=g.s[flag]??={};
    if(u.card===ids.ravenchamp)u.armor++;
    if(u.card===ids.absolver&&!u.legionFirstKill){honor(u);u.legionFirstKill=true;}
    if(!triggered[u.uid]&&(u.card===ids.master||u.card===ids.sammael||u.card===ids.companion&&ordinary)){
      triggered[u.uid]=true;
      if(u.card===ids.sammael)g.draw(s);
      else honor(u);
    }
  }
  proto.useSkill=function(s,id,target=null,index=0){
    const u=this.find(s,id);
    if(!u||!pools[card(u).faction])return use.call(this,s,id,target,index);
    if(!this.canSkill(s,u,index,target))return false;
    const sk=card(u).skills[index];
    const selected=selection(this,s,sk.target,target,v=>sk.valid(this,s,u,v));
    if(selected===undefined)return false;
    const before=new Set(foes(this,s).map(v=>v.uid));
    this.s[this.energyKey(s)]-=sk.cost;
    sk.run(this,s,u,selected);
    (u.skillUsesByIndex??={})[index]=1;
    if(u.card===ids.ezekiel&&!u.legionEzekielUsed){u.armor+=2;u.legionEzekielUsed=true;}
    for(const v of foes(this,s))before.delete(v.uid);
    for(const id of before)award(this,s,u,false);
    this.log(card(u).name+'发动'+sk.name+'。');
    return true;
  };
  const commander=proto.commanderSkill;
  proto.canLegionCommander=function(s,target=null){
    const name=chief(this,s);
    const custom=armyCommanders[name];
    if(!custom&&!roster.includes(name))return null;
    const leader=LEADERS[name];
    if(this.s[this.cmdSkillKey(s)]||this.s.turn<(this.s[stateKey(s,'Cooldown')]||0)||this.s[this.energyKey(s)]<leader.cost)return false;
    if(custom){
      if(!leader.target||leader.target==='none')return target===null&&custom.valid(this,s,null);
      const side=enemyTarget(leader.target)?foe(s):s;
      const valid=u=>custom.valid(this,s,u);
      if(target===null)return this.units(side).some(valid);
      const unit=this.find(side,target);
      return !!unit&&valid(unit);
    }
    if(name==='belial')return target===null?this.units(s).some(veteran):veteran(this.find(s,target))===true;
    return target===null&&(name!=='azrael'||this.units(s).length>0);
  };
  proto.commanderSkill=function(s,target=null){
    const name=chief(this,s),valid=this.canLegionCommander(s,target);
    if(valid===null)return commander.call(this,s);
    const leader=LEADERS[name];
    if(!valid||leader.target&&leader.target!=='none'&&target===null)return false;
    this.s[this.energyKey(s)]-=leader.cost;
    this.s[this.cmdSkillKey(s)]=true;
    this.s[stateKey(s,'Cooldown')]=this.s.turn+2;
    if(armyCommanders[name]){
      const side=enemyTarget(leader.target)?foe(s):s;
      armyCommanders[name].run(this,s,target===null?null:this.find(side,target));
    }
    if(name==='lion')this.s[stateKey(s,'LionMelee')]=this.s[stateKey(s,'LionParry')]=true;
    if(name==='azrael')this.units(s).forEach(u=>{u.armor+=2;});
    if(name==='belial'){const u=this.find(s,target);heal(u,3);extra(u);}
    this.log(LEADERS[name].skill.split('：')[0]+'发动。');
    return true;
  };

  const unitPower=proto.unitPower,leaderPower=proto.leaderPower;
  proto.unitPower=function(u,s,mode){
    return unitPower.call(this,u,s,mode)+(u.legionAll||0)+(mode==='近战'?(u.legionM||0)+(u.legionHonor||0):
      (u.legionR||0)+(u.legionAim?5:0));
  };
  proto.leaderPower=function(s,mode){return leaderPower.call(this,s,mode)+(mode==='近战'&&this.s[stateKey(s,'LionMelee')]?3:0);};
  proto.legionAttackBonus=function(s,u,v,mode){
    let n=0;
    if(marked(this,s,v)){
      n++;
      delete v.legionMark;
      if(u?.card===ids.sergeant&&!u.legionSergeantUsed){n++;u.legionSergeantUsed=true;}
      if(u?.card===ids.blackknight)u.armor++;
    }
    if(u?.card===ids.lancer&&card(v).vehicle)n+=2;
    if(u?.card===ids.asmodai&&(v.legionSealPending||v.legionSealed))n+=2;
    return n;
  };
  proto.legionParry=function(s,mode){
    if(mode!=='近战'||!this.s[stateKey(s,'LionParry')])return false;
    delete this.s[stateKey(s,'LionParry')];
    return true;
  };
  const attack=proto.attack;
  proto.attack=function(s,id,target,mode){
    const u=id==='commander'?null:this.find(s,id);
    const result=attack.call(this,s,id,target,mode);
    if(result!==''||!u)return result;
    if(u.card===ids.infiltrator)u.hidden=false;
    if(mode==='远程'){
      delete u.legionAim;
      if(u.legionPlasma){delete u.legionPlasma;this.loseUnitHealth(s,id,1,'等离子过热');}
    }
    if(u.legionExtra>0&&this.find(s,id)){u.legionExtra--;u.ready=true;}
    return result;
  };
  proto.legionKill=function(s,u){award(this,s,u,true);};
  proto.legionShield=function(u,damage,mode){
    if(damage<=0||u.damageReductionDisabled)return damage;
    if(u.card===ids.lazarus&&mode==='技能'&&!u.legionLazarusUsed){
      u.legionLazarusUsed=true;
      damage=Math.max(0,damage-2);
    }
    if(damage&&u.legionWatcher){delete u.legionWatcher;return Math.max(0,damage-3);}
    if(damage&&u.legionUnyielding){delete u.legionUnyielding;return Math.max(0,damage-2);}
    return damage;
  };
  const damage=proto.damageUnit,damageCommander=proto.damageCommander;
  proto.damageUnit=function(s,id,amount,mode='技能',source){
    const before=this.find(s,id);
    const result=damage.apply(this,arguments);
    if(before&&!this.find(s,id)&&source===foe(s)&&chief(this,source)==='azrael'&&!this.s[stateKey(source,'EnergyUsed')]){
      this.s[stateKey(source,'EnergyUsed')]=true;
      const energy=this.energyKey(source);
      this.s[energy]=Math.min(this.energyCap(source),this.s[energy]+1);
    }
    return result;
  };
  proto.damageCommander=function(s,amount){
    const flag=stateKey(s,'LionShield');
    if(amount>0&&chief(this,s)==='lion'&&!this.s[flag]){
      this.s[flag]=true;
      amount=Math.max(0,amount-2);
    }
    return damageCommander.call(this,s,amount);
  };
  const begin=proto.beginSide,finish=proto.finishOrkSide;
  proto.beginSide=function(s){
    begin.call(this,s);
    for(const u of this.units(s)){
      if(card(u).unyielding&&!u.damageReductionDisabled)u.legionUnyielding=true;
      if(u.legionSealPending){u.legionSealed=true;delete u.legionSealPending;}
      if(pools[card(u).faction])u.skillUsesByIndex={};
      if(u.card===ids.darkshroud)sample(this.units(s).filter(v=>v!==u)).forEach(v=>v.armor++);
    }
  };
  proto.finishOrkSide=function(s){
    finish.call(this,s);
    for(const u of this.units(s)){
      if(u.card===ids.ancient){
        const candidates=this.units(s).filter(v=>v!==u&&veteran(v));
        if(candidates.length)candidates[Math.floor(Math.random()*candidates.length)].armor++;
      }
      if(u.card===ids.dread)heal(u,2);
      for(const key of ['M','R','All','Aim','Plasma','Extra','Sealed','EzekielUsed'])delete u['legion'+key];
    }
    if(chief(this,s)==='belial'&&this.guards(s).some(veteran)){
      const hp=this.hpKey(s);
      this.s[hp]=Math.min(40,this.s[hp]+1);
    }
    for(const u of foes(this,s))if(marked(this,s,u))delete u.legionMark;
    for(const side of ['p','e']){
      for(const key of ['LionShield','EnergyUsed','Kills','DeploymentUsed','TacticUsed'])delete this.s[stateKey(side,key)];
      for(const u of this.units(side)){delete u.legionSergeantUsed;delete u.legionLazarusUsed;}
    }
    delete this.s[stateKey(s,'LionMelee')];
    delete this.s[stateKey(s,'LionParry')];
  };

  const deployment=proto.aiDeployPhase,skills=proto.aiUnitSkillPhase,commanderAI=proto.aiCommanderSkillPhase;
  const threat=proto.aiThreatValue;
  proto.aiThreatValue=function(u){
    const c=u&&card(u);
    return threat.call(this,u)+(pools[c?.faction]?
      (u.legionHonor||0)*1.25+(u.legionUnyielding?2:0)+(c.guard?1.5:0)+
      ([ids.apothecary,ids.deathmedic,ids.ancient,ids.champion,ids.termchaplain,ids.ezekiel].includes(u.card)?3:0):0);
  };
  function targets(g,s,kind){
    const pool=g.units(enemyTarget(kind)?foe(s):s);
    if(!kind||kind==='none')return [null];
    if(!isPair(kind))return pool.map(u=>u.uid);
    return pool.flatMap((u,j)=>pool.slice(j+1).map(v=>[u.uid,v.uid]));
  }
  // Same public board effects for the deployment planner and combat search.
  proto.armyPositionValue=function(u){
    let value=u.rotShellReady?1:0;
    if(u.plagueStacks){
      value-=1.2*u.plagueStacks;
      if(u.hp+u.armor<=u.plagueStacks)value-=2;
    }
    if(u.hostTriad)value+=.65;
    if(u.hostLinked&&card(u).hostBranch==='sister')value++;
    return value;
  };
  function boardValue(g){
    let total=(g.s.enemyHP-g.s.playerHP)*3+(g.s.enemyCmdArmor-g.s.playerCmdArmor);
    for(const s of ['p','e']){
      const sign=s==='e'?1:-1;
      const guardIds=new Set(g.guards(s).map(u=>u.uid));
      const enemyUnits=foes(g,s);
      const canAttack=enemyUnits.some(u=>!u.hidden&&u.card!==36)||!g.s[prefix(foe(s))+'MarboHidden'];
      for(const u of g.units(s)){
        const base=card(u);
        const power=Math.max(g.unitPower(u,s,'近战'),g.unitPower(u,s,'远程'));
        let v=base.cost+u.hp*.78+u.armor*.8+power+(guardIds.has(u.uid)?4:0);
        v+=g.aiThreatValue(u)*.16+(u.hidden?1.4:0)+(u.legionExtra||0)*3;
        if(u.ready&&canAttack)v+=power*.55;
        if(marked(g,foe(s),u))v-=1.8+foes(g,s).filter(v=>v.ready&&v.card===ids.blackknight).length*.65;
        if(u.legionSealPending||u.legionSealed)v-=Math.min(5,g.skillList(u).length*2.5);
        v+=g.armyPositionValue(u);
        if(u.legionWatcher)v+=2.4;
        if(u.legionUnyielding)v+=1.8;
        if(u.legionPlasma&&u.hp<=1)v-=power+u.armor;
        if(s==='e'&&u.ready&&!u.stunnedThisTurn&&canAttack)v+=power*.55;
        if(base.rush&&u.ready)v+=1.5;
        total+=sign*v;
      }
    }
    const cards=g.hand('e').length;
    total+=Math.min(cards,6)*3+Math.max(0,cards-6);
    if(!g.s.enemyCmdUsed){
      total+=Math.max(g.leaderPower('e','近战'),g.leaderPower('e','远程'))*1.4;
      if(g.s.enemyLegionLionParry)total+=2;
    }
    return total;
  }
  function bestAction(g,actions){
    const base=boardValue(g);
    let best=null;
    for(const action of actions){
      const trial=api.planningCopy(g);
      const result=action.run(trial);
      if(!result)continue;
      const spent=g.s.enemyEnergy-trial.s.enemyEnergy;
      // Trading the Beacon for one unit leaves hand size unchanged. Give it
      // a small fallback value only if the legal draw actually succeeded.
      const refilled=action.refill&&trial.hand('e').length===g.hand('e').length;
      const gain=boardValue(trial)-base+(refilled ? .75 : 0);
      const score=gain/Math.max(1,spent)+action.bonus;
      if(gain>.09&&(!best||score>best.score))best={...action,score};
    }
    return best;
  }
  function skillActions(g,leader=false){
    const actions=[];
    if(leader&&g.canLegionCommander('e')){
      for(const target of targets(g,'e',g.leader('e').target)){
        if(!g.canLegionCommander('e',target))continue;
        const unit=g.find(enemyTarget(g.leader('e').target)?'p':'e',target);
        actions.push({run:b=>b.commanderSkill('e',target),bonus:unit&&!unit.stunnedThisTurn?1:0});
      }
    }
    for(const u of g.units('e'))for(const [index,sk] of g.skillList(u).entries()){
      for(const target of targets(g,'e',sk.target)){
        if(!g.canSkill('e',u,index,target))continue;
        if(u.card===ids.champion&&index===1&&wound(u)<5&&g.s.playerHP>g.unitPower(u,'e','近战')*2)continue;
        if(u.card===ids.champion&&index===2&&(!u.ready||u.stunnedThisTurn))continue;
        if(u.card===ids.hellblaster&&(!u.ready||u.hp<=1))continue;
        const run=b=>{
          if(!b.useSkill('e',u.uid,target,index))return false;
          if(u.card===ids.champion&&index===2&&!b.guards('p').some(v=>v.uid)&&b.s.playerHP<=7)return true;
          if(u.card===ids.champion&&index===2){
            const plan=b.aiChooseAttack(b.find('e',u.uid),false);
            return plan?.mode==='远程';
          }
          return true;
        };
        actions.push({run,bonus:(u.card===ids.techmarine||u.card===ids.deathmedic)?0.5:0});
      }
    }
    return actions;
  }
  proto.aiDeployPhase=function(){
    if(!pools[faction(this,'e')])return deployment.call(this);
    for(let step=0;step<9&&this.s.enemyEnergy>0;step++){
      const actions=skillActions(this,true);
      for(const [index,id] of this.hand('e').entries()){
        if(this.handCardCost('e',index)>this.s.enemyEnergy)continue;
        const c=CARDS[id];
        if(c.kind==='tactic'){
          for(const target of targets(this,'e',c.target))actions.push({
            run:g=>g.playTactic('e',index,target),bonus:0,
            refill:id===ids['custodes.beacon']&&this.hand('e').length<=6&&slots(this,'e')>0
          });
        }else if(slots(this,'e')){
          const risk=c.guard&&!this.guards('e').length&&(this.s.enemyHP<20||this.units('p').length>=2);
          actions.push({run:g=>g.deploy('e',index),bonus:risk?6:c.rush?1:0});
        }
      }
      const best=bestAction(this,actions);
      if(!best||best.score<.6||!best.run(this))break;
    }
  };
  proto.aiCommanderSkillPhase=function(){
    if(!pools[faction(this,'e')])return commanderAI.call(this);
  };
  proto.aiUnitSkillPhase=function(){
    if(!pools[faction(this,'e')])return skills.call(this);
    for(let j=0;j<8;j++){
      const best=bestAction(this,skillActions(this));
      if(!best||best.score<.6||!best.run(this))break;
    }
  };
})(window.WARPFRONT_45);
