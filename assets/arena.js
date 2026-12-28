/* One viewport, one live game. Replay snapshots are presentation-only. */
window.createArena=function({factions,branches,leaderPortrait,network,game,art,esc,primeAudio,playCombatSound,toneFx,impactNoise,redraw,detail,toggle}){
 const {CARDS:C,WarpfrontGame:Game}=window.WARPFRONT_45;
 const viewRoot=document.getElementById('view'), q=s=>viewRoot.querySelector(s);
 const online=()=>network().active(), allowed=()=>network().allowed();
 const cmd='commander', id=v=>v===cmd?cmd:Number(v);
 const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
 const sleep=ms=>new Promise(done=>setTimeout(done,reduced()?12:ms));
 const end=s=>s.playerHP<=0||s.enemyHP<=0;
 const node=k=>q(`[data-piece="${k}"]`);
 const portrait=matchMedia('(orientation: portrait)');
 let landscapeRequested=false;
 let ownsFullscreen=false;
 let switchingOrientation=false;
 const rotated=()=>landscapeRequested&&portrait.matches&&document.body.classList.contains('in-match');
 function boardPoint(x,y){
  if(!rotated())return {x,y};
  const bounds=viewRoot.getBoundingClientRect();
  return {x:y-bounds.top,y:bounds.right-x};
 }
 function setLandscape(enabled){
  landscapeRequested=enabled;
  viewRoot.classList.toggle('wf-landscape',enabled);
  const button=q('[data-ui="landscape"]');
  if(button)button.textContent=enabled?'退出横屏':'横屏';
 }
 async function toggleLandscape(){
  if(switchingOrientation)return;
  release();clear();
  switchingOrientation=true;
  try{
   if(landscapeRequested){
    if(ownsFullscreen&&document.fullscreenElement)await document.exitFullscreen();
    setLandscape(false);
    return;
   }
   // Fullscreen and orientation lock require a direct user gesture.
   try{
    if(!document.fullscreenElement&&document.documentElement.requestFullscreen){
     await document.documentElement.requestFullscreen();
     ownsFullscreen=true;
    }
    if(ownsFullscreen)await screen.orientation?.lock?.('landscape');
   }catch{
    // Embedded browsers may block either API. The rotated layout works in a normal tab.
   }
   setLandscape(true);
  }finally{switchingOrientation=false}
 }
 document.addEventListener('fullscreenchange',()=>{
  if(!document.fullscreenElement&&ownsFullscreen){
   ownsFullscreen=false;
   setLandscape(false);
  }
 });
 window.addEventListener('resize',()=>{
  if(drag){release();clear()}
 });
 const mid=el=>{const r=el.getBoundingClientRect();return boardPoint(r.left+r.width/2,r.top+r.height/2)};
 const cache=new Map();
 let mode='近战',busy=false,drag=null,pending=null,focus=null,last,serial=0;
 function artBox(i){
  if(!cache.has(i))cache.set(i,art(i,true));
  // Avoid duplicate SVG paint server IDs when a unit has multiple copies.
  const key='wf'+(++serial)+'-';
  return '<div class="wf-art" style="--hue:'+(i*31%60-30)+'deg">'+cache.get(i).replaceAll('id="','id="'+key).replaceAll('url(#','url(#'+key)+'</div>';
 }
 function factionSeal(f,leader){
  if(f==='custodes'||f==='plague')return '<span class="wf-insignia '+f+'" aria-hidden="true"></span>';
  if(f==='angels'||f==='inner')return '<span class="wf-legion-mark" aria-hidden="true">⚔</span>';
  if(f==='orks')return '<span class="wf-ork-mark" aria-hidden="true"></span>';
  if(['marbo','straken'].includes(leader))return '<span class="wf-portrait '+leader+'" aria-hidden="true"></span>';
  return f==='catachan'?'<svg viewBox="0 0 100 90" fill="#d1c78d"><path d="M8 8L32 21 83 76 75 81 17 27ZM92 8L68 21 17 76 25 81 83 27ZM50 8Q10 10 35 49L40 65H60L65 49Q90 10 50 8"/><path fill="#191911" d="M31 29L47 34 44 43 34 40ZM69 29L53 34 56 43 66 40ZM50 43L46 52H54Z"/></svg>':`<img alt="" src="assets/${f==='emperors'?'chaos-star-mark.webp':'aquila.webp'}">`;
 }
 function seal(faction,leader){
  const portrait=leaderPortrait(leader);
  const image=portrait?'<span class="wf-chief-photo" role="img" aria-label="'+esc(portrait.label)+'" style="background-image:url('+portrait.path+')"></span>':'';
  return factionSeal(faction,leader)+image;
 }
 const stats=(m,r,h)=>`<span class="wf-stats"><b title="近战">${m}</b><b title="远程">${r}</b><b title="生命">${h}</b></span>`;
 function status(u,s){
  return [u.plagueStacks&&'疫染 '+u.plagueStacks,u.rotShellReady&&!u.damageReductionDisabled&&'朽壳',...legionStatus(u,s),u.hidden&&'隐身',u.card===36&&'掩护',(u.stunTurns||u.stunnedThisTurn)&&'眩晕',
   (u.silenceTurns||u.silencedThisTurn)&&'封锁',u.poisonPending&&'中毒',u.blastActive&&'爆炸',
   u.blastPending&&'蓄能',(u.breakthroughActive||u.card===39)&&'突破',u.flank&&'侧翼',
   u.raptorBoostPending&&'献血',u.phoenixLimitUsed&&'极限已用',
   C[u.card].mob&&!u.orkMobUsed&&'群聚',u.guardDisabledThroughTurn>=s.turn&&'失守',...Object.entries(u.orders||{}).map(([k,v])=>v.turn>=s.turn&&(k==='mute'?'干扰':'压制'))].filter(Boolean);
 }
 const branchLabel={sun:'太阳',gold:'禁军',sister:'修女'};
 const formation=u=>u?.hostTriad?'三军齐聚':u?.hostLinked?'联阵':'';
 const unitStatus=(u,s)=>[
  formation(u),
  ...status(u,s),u.damageReductionDisabled&&'减伤失效',
  C[u.card].rotShell&&!u.rotShellReady&&!u.damageReductionDisabled&&'朽壳已用',
  u.legionM&&'近战 +'+u.legionM,u.legionR&&'远程 +'+u.legionR,u.legionAll&&'双攻 +'+u.legionAll
 ].filter(Boolean);
 function cooldown(s,side){
  const prefix=side==='p'?'player':'enemy';
  const until=s[prefix+'LegionCooldown']||s[prefix+'OrkCooldownUntil']||s[prefix+'MarboCooldownUntil']||0;
  return until>s.turn?'第 '+until+' 回合可用':'';
 }
 function piece(g,side,u){
  const s=g.s,p=side==='p',f=p?s.playerFaction:s.enemyFaction;
  const key=side+(u?u.uid:cmd),c=u?C[u.card]:g.leader(side);
  const hp=u?u.hp:s[g.hpKey(side)],armor=u?u.armor:s[g.armorKey(side)];
  const power=t=>u?g.unitPower(u,side,t):g.leaderPower(side,t);
  const guard=u&&g.guards(side).some(x=>x.uid===u.uid);
  const states=u?status(u,s):[s[p?'playerMarboHidden':'enemyMarboHidden']&&'隐身'].filter(Boolean);
  const branch=c.hostBranch;
  if(!u&&f==='custodes')states.push(formation(g.units(side).find(v=>v.hostLinked)));
  if(branch)states.push(branches[branch]);
  const badges=states.filter(Boolean).slice(0,2).map(text=>{
   if(branch&&text===branches[branch])return '<span class="wf-corps '+branch+'">'+branchLabel[branch]+'</span>';
   return '<span>'+esc(text)+'</span>';
  }).join('');
  const ready=p&&allowed()&&(u?u.ready&&!u.stunnedThisTurn:!s.cmdUsed);
  const commanderReady=!u&&p&&(g.canLegionCommander?.(side)??g.canOrkCommanderSkill?.(side));
  const skill=p&&allowed()&&(u?g.skillList(u).some((sk,i)=>g.canSkill(side,u,i)):(commanderReady??(s.energy>=c.cost&&!s.playerCmdSkillUsed&&(s.playerCommander!=='emperors'||g.units('p').some(x=>x.hp>=3))&&s.turn>=(s.playerMarboCooldownUntil||0))));
  return `<button data-piece="${key}" data-side="${side}" data-faction="${f}" aria-label="${esc(c.name)} 生命${hp}${guard?' 先锋':''}${armor?' 护甲'+armor:''} ${esc(states.join(' '))}" class="wf-piece ${u?'wf-unit':'wf-chief'} ${guard?'guard':''} ${ready?'ready':''}">
   ${u?artBox(u.card):`<div class="wf-seal">${seal(f,p?s.playerCommander:s.enemyCommander)}</div>`}
   <strong>${esc(c.name)}</strong>${stats(power('近战'),power('远程'),hp)}
   ${!u?`<i class="wf-bar" style="--hp:${Math.max(0,100*hp/(s[p?'playerMaxHP':'enemyMaxHP']||45))}%"></i>`:''}
   <span class="wf-flags">${guard?'<em>先锋</em>':''}${armor?'⬡'+armor:''}</span>
   ${badges?`<span class="wf-conditions" data-infected="${!!u?.plagueStacks}">${badges}</span>`:''}
   ${skill?'<i class="wf-skill">✦</i>':''}</button>`;
 }
 function handCard(i,j,n,s){
  const g=game(),c=C[i],t=c.kind==='tactic',cost=g.handCardCost?.('p',j)??c.cost;
  const melee=g.handCardMelee?.('p',j)??c.m;
  const branch=branches[c.hostBranch];
  const tide=c.tide&&!g.s.playerOrkCards?.hand[j]?.spent;
  return `<button data-faction="${c.faction||'cadia'}" data-hand="${j}" aria-label="${esc(c.name)} ${cost}能量" class="wf-card ${s.energy>=cost&&(t||s.playerUnits.length<6)?'payable':''}" style="--i:${j-(n-1)/2};--abs:${Math.abs(j-(n-1)/2)}">
  ${artBox(i)}<i>${cost}</i>${tide?'<span class="wf-tide">狂潮</span>':''}${branch?`<span class="wf-branch ${c.hostBranch}" title="${branch}">${branchLabel[c.hostBranch]}</span>`:''}<strong>${esc(c.name)}</strong>${t?'<small>计 谋</small>':stats(melee,c.r,c.hp)}</button>`;
 }
 function markup(g){
  const s=g.s, n=s.playerHand.length;
  if(s.playerFaction==='orks'||s.enemyFaction==='orks')window.WFOrkArt.preloadBoard();
  const row=side=>`<section class="wf-row ${side}" aria-label="${side==='p'?'我方':'敌方'}阵线">${g.units(side).map(u=>piece(g,side,u)).join('')||'<span class="wf-empty">'+(side==='p'?'拖动手牌至此部署':'敌方阵线')+'</span>'}</section>`;
  const energy=(v,side)=>`<div class="wf-energy ${side}"><b>${v}</b>/${g.energyCap(side)}</div>`;
  return `<div id="arena" class="${busy?'playing':''}" data-zone="${s.playerFaction}">
   <div class="wf-sky"></div><div class="wf-ground"></div><div class="wf-grain"></div><div class="wf-line"></div>
   <div class="wf-callsign e">敌方　${factions[s.enemyFaction]}</div>${piece(g,'e')}
   <div class="wf-callsign p">我方　${factions[s.playerFaction]}</div>${piece(g,'p')}
   <div class="wf-backs">${s.enemyHand.map(()=>'<i></i>').join('')}</div>
   ${online()?'':'<button class="wf-online" data-room="open">在线联机</button>'}
   <button data-ui="landscape"  class="wf-rotate">${landscapeRequested?'退出横屏':'横屏'}</button>
   <button data-ui="menu" class="wf-menu" aria-label="战场菜单">☰</button>
   <button data-ui="log" class="wf-turn">回合 <b>${String(s.turn).padStart(2,'0')}</b></button>
   ${row('e')}${row('p')}
   <aside class="wf-rail">${energy(s.enemyEnergy,'e')}<button data-ui="end" ${busy||end(s)||!allowed()?'disabled':''}>${busy?'结算中':online()?network().status():'结束回合'}</button>${energy(s.energy,'p')}</aside>
   <div class="wf-mode">${['近战','远程'].map((m,i)=>`<button data-ui="mode" data-mode="${m}" aria-pressed="${m===mode}">${i?'◎':'⚔'} ${m}</button>`).join('')}</div>
   <div class="wf-hand${n>=6?' compact':''}${n>=7?' packed':''}" style="--n:${Math.max(1,n)}">${s.playerHand.map((i,j)=>handCard(i,j,n,s)).join('')}</div>
   <button data-ui="deck" class="wf-deck">牌库 <b>${s.playerDeck.length}</b></button>
   <div class="wf-toast" role="status"></div><div class="wf-fx"></div>
   ${end(s)&&!busy?`<div class="wf-cover"><div class="wf-box"><h2>${s.playerHP<=0?'战役失败':'战役胜利'}</h2>第 ${s.turn} 回合　${s.playerHP} / ${s.enemyHP}<p>${online()?'<button data-room="leave">返回人机对战</button>':'<button data-act="reset">再战</button><button data-tab="config">配置</button>'}<button data-ui="log">战报</button></p></div></div>`:''}
   </div>`;
 }
 function view(){
  if(drag)release();
  if(last!==game().s){mode='近战';last=game().s}
  pending=focus=null;
  return markup(game());
 }
 function toast(text){
  const t=q('.wf-toast');if(!t)return;
  t.textContent=text;t.getAnimations().forEach(a=>a.cancel());
  t.animate({opacity:[1,1,0],offset:[0,.78,1]},1850);
 }
 function clear(){
  pending=focus=null;
  q('.wf-popup')?.remove();
  viewRoot.querySelectorAll('.selected,.legal,.over').forEach(e=>e.classList.remove('selected','legal','over'));
 }
 function popup(html){
  q('.wf-popup')?.remove();
  q('#arena').insertAdjacentHTML('beforeend',`<div class="wf-cover wf-popup"><div class="wf-box"><button class="wf-x" data-ui="cancel">×</button>${html}</div></div>`);
 }
 function open(key){
  clear();focus=key;
  const g=game(),s=g.s,side=key[0],uid=id(key.slice(1)),hand=side==='h',leader=uid===cmd;
  const u=hand||leader?null:g.find(side,uid),i=hand?s.playerHand[uid]:u?.card;
  const c=leader?g.leader(side):C[i];
  const more=leader?'':`<button data-ui="detail" data-card="${i}">卡牌详情</button>`;
  if((side==='e'||!allowed())&&!leader)return detail(i,key);
  const skills=leader?[{name:c.skill,cost:c.cost}]:g.skillList(hand?{card:i}:u);
  const actions=side!=='p'||!allowed()?'':`<div>${['近战','远程'].map(m=>`<button data-ui="attack" data-mode="${m}" ${node(key).classList.contains('ready')?'':'disabled'}>${m} ${u?g.unitPower(u,side,m):g.leaderPower(side,m)}</button>`).join('')}${more}</div>`+
   skills.map((sk,j)=>`<button class="wf-cast" data-ui="skill" data-index="${j}" ${(leader?node(key).querySelector('.wf-skill'):g.canSkill(side,u,j))?'':'disabled'}>✦ ${esc(sk.name.split(/[：:]/)[0])} · ${sk.dynamicCost?'动态':sk.cost} 能量</button>`).join('');
  const leaderId=side==='p'?s.playerCommander:s.enemyCommander;
  const portrait=leader?leaderPortrait(leaderId):null;
  const tags=[branches[c.hostBranch],...(u?unitStatus(u,s):[]),leader&&cooldown(s,side),
   leader&&formation(g.units(side).find(v=>v.hostLinked))].filter(Boolean);
  const passive=c.effectText||c.passive||c.desc;
  const descriptions=skills.map(sk=>{
   const fee=hand&&!sk.passive?' · '+(sk.dynamicCost?'动态':sk.cost)+' 能量':'';
   const info=sk.desc&&sk.desc!==sk.name?' '+esc(sk.desc):'';
   return '<p>'+esc(sk.name)+fee+info+'</p>';
  }).join('');
  popup(`${portrait?`<img class="wf-chief-icon" src="${esc(portrait.path)}" alt="">`:''}
    <h3>${esc(c.name)}</h3>
    ${tags.length?`<span class="wf-traits">${esc(tags.join(' · '))}</span>`:''}
    ${portrait?.source?'<a class="wf-chief-credit" href="'+esc(portrait.source)+'" target="_blank" rel="noopener noreferrer">'+esc(portrait.label)+'</a>':''}
    ${passive&&passive!=='无'&&passive!=='无。'?'<p>'+esc(passive)+'</p>':''}${descriptions}
    ${hand?`<button data-ui="play">${c.kind==='tactic'?'施展':'部署'} · ${g.handCardCost?.('p',uid)??c.cost}</button>${more}`:actions}`);
 }

 const legal=(a,key)=>window.wfLegal(game(),a,key,mode);
 function aim(a){
  clear();pending=a;
  (a.type==='play'?q(`[data-hand="${a.index}"]`):node('p'+a.actor))?.classList.add('selected');
  const targets=[...viewRoot.querySelectorAll('[data-piece]')].filter(el=>legal(a,el.dataset.piece));
  if(!targets.length){clear();toast('当前没有可选目标');return false}
  for(const el of targets)el.classList.add('legal');
  toast((a.type==='attack'?mode:a.chosen?.length?'再选一名单位':'选择目标')+' · 点击亮起的单位');
  return true;
 }
 function play(index,key){
  if(!allowed())return toast(network().status());
  const g=game(),card=C[g.s.playerHand[index]];
  clear();
  const cost=g.handCardCost?.('p',index)??card.cost;
  if(g.s.energy<cost)return toast('能量不足 · 需要 '+cost);
  const a={type:'play',index,target:card.target,chosen:[]};
  if(card.target){
   if(aim(a)&&key&&legal(a,key))select(key);
  }else execute(a);
 }
 function select(key){
  const a=pending;
  if(!legal(a,key))return toast('请选亮起的目标，点空地取消');
  const value=id(key.slice(1));
  if(a.target==='allyInfPair'||a.target==='enemyPair'){
   a.chosen.push(value);
   if(a.chosen.length===1)return aim(a);
  }
  execute(a,a.chosen?.length?a.chosen:value);
 }
 const clone=g=>new Game(g.s);
 function execute(a,target=null){
  if(busy||end(game().s))return;
  if(online()){
   clear();
   return network().command({type:a.type,actor:a.actor,index:a.index,target,mode});
  }
  const g=game(),old=clone(g);
  let ok=false,error='',kind='skill',label='';
  clear();
  if(a.type==='attack'){
   error=g.attack('p',a.actor,target,mode);ok=error==='';
   kind=mode==='近战'?'melee':'ranged';
  }else if(a.type==='play'){
   const c=C[g.s.playerHand[a.index]];label=c.name;
   if(c.kind==='tactic')ok=g.playTactic('p',a.index,target);
   else {kind='deploy';ok=g.deployCard('p',g.s.playerHand[a.index],a.index)}
  }else if(a.actor===cmd)ok=g.commanderSkill('p',target);
  else ok=g.useSkill('p',a.actor,target,a.index);
  if(!ok)return toast(error||(kind==='deploy'?'战场已满或无法部署':'能量、目标或发动条件不符'));
  if(kind==='skill'&&a.actor!=null)label=(a.actor===cmd?g.leader('p').skill:old.skillList(old.find('p',a.actor))[a.index]?.name)?.split(/[：:]/)[0];
  if(kind==='skill'&&C[old.s.playerHand[a.index]]?.effect==='catachanScout'&&a.type==='play')label=g.s.logs.find(l=>l.startsWith('情报侦察'))||label;
  replay(old,[{g,kind,actor:a.actor,side:'p',target,label}]);
 }
 // Only instrument the live instance for this turn. AI search branches emit no events.
 function enemyFrames(g,opening=false){
  const frames=[],restore=[];
  let inside=false;
  for(const name of ['attack','useSkill','commanderSkill','deploy','playTactic']){
   const original=g[name],own=Object.hasOwn(g,name);
   restore.push(()=>{if(own)g[name]=original;else delete g[name]});
   g[name]=function(side,i,target,style){
    if(inside||side!=='e')return original.apply(this,arguments);
    inside=true;
    try{
     const card=C[g.hand(side)[i]],isCard=name==='playTactic'||name==='deploy';
     const kind=name==='attack'?(style==='近战'?'melee':'ranged'):name==='deploy'&&card?.kind!=='tactic'?'deploy':'skill';
     const actor=isCard?null:name==='commanderSkill'?cmd:i;
     const skill=actor===cmd?g.leader(side).skill:name==='useSkill'?g.skillList(g.find(side,actor))[style||0]?.name:null;
     const result=original.apply(this,arguments);
     if(name==='attack'?result==='':result)frames.push({g:clone(g),side,kind,actor,target,label:isCard?card?.name:kind==='skill'?skill?.split(/[：:]/)[0]:''});
     return result;
    }finally{inside=false}
   };
  }
  // Some commanders resolve directly in the phase instead of calling commanderSkill.
  const commanderPhase=g.aiCommanderSkillPhase;
  const ownPhase=Object.hasOwn(g,'aiCommanderSkillPhase');
  g.aiCommanderSkillPhase=function(){
   const count=frames.length,used=g.s.enemyCmdSkillUsed;
   const result=commanderPhase.call(g);
   if(!used&&g.s.enemyCmdSkillUsed&&count===frames.length)
    frames.push({g:clone(g),kind:'skill',side:'e',actor:cmd,label:g.leader('e').skill.split(/[：:]/)[0]});
   return result;
  };
  try{if(opening)g.runEnemyTurn();else g.endTurn()}finally{
   restore.forEach(f=>f());
   if(ownPhase)g.aiCommanderSkillPhase=commanderPhase;else delete g.aiCommanderSkillPhase;
  }
  frames.push({g,side:'p',kind:'turn',label:end(g.s)?'战斗结束':'我方回合  '+g.s.turn});
  return frames;
 }
 function animate(el,frames,duration,delay=0){
  if(!el||reduced())return;
  return el.animate(frames,{duration,delay,easing:'cubic-bezier(.22,.65,.3,1)',fill:'backwards'});
 }
 function fx(className,pos,text=''){
  const el=document.createElement('span');if(reduced()&&!text)return el;el.className='wf-effect '+className;el.textContent=text;
  Object.assign(el.style,{left:pos.x+'px',top:pos.y+'px'});
  (rotated()?viewRoot:document.body).appendChild(el);setTimeout(()=>el.remove(),reduced()?260:800);return el;
 }
 function values(g){
  const out={};
  for(const side of ['p','e']){
   out[side+cmd]=[g.s[g.hpKey(side)],g.s[g.armorKey(side)],g.leaderPower(side,'近战'),g.leaderPower(side,'远程')];
   for(const u of g.units(side))out[side+u.uid]=[u.hp,u.armor||0,g.unitPower(u,side,'近战'),g.unitPower(u,side,'远程')];
  }
  return out;
 }
 async function frame(old,{g,kind,actor,side,target,label}){
  const a=node(side+actor),b=node((side==='p'?'e':'p')+target),prev=values(old),next=values(g);
  const before=new Map([...viewRoot.querySelectorAll('[data-piece]')].map(el=>[el.dataset.piece,el]));
  const f=side==='e'?g.s.enemyFaction:g.s.playerFaction;
  let returning;
  if(a&&b&&(kind==='melee'||kind==='ranged')){
   const from=mid(a),to=mid(b),dx=to.x-from.x,dy=to.y-from.y;
   if(kind==='melee'){
    returning={x:dx*.82,y:dy*.82};a.style.zIndex=20;
    animate(a,[{transform:'none'},{transform:`translate(${dx*.83}px,${dy*.83}px) rotate(-7deg) scale(1.1)`}],130);
    await sleep(65);playCombatSound(kind,f);await sleep(67);
   }else{
    const unit=old.find(side,actor);
    playCombatSound(unit&&C[unit.card].cost>=5&&CARD_CLASSIFICATION[unit.card]?.type!=='infantry'?'cannon':kind,f);
    animate(a,[{transform:'none'},{transform:'translateY('+(side==='p'?9:-9)+'px)'},{transform:'none'}],135);
    const bolt=fx('bolt',from);
    bolt.style.rotate=Math.atan2(dy,dx)+'rad';
    animate(bolt,[{translate:'0 0'},{translate:dx+'px '+dy+'px'}],115);
    await sleep(115);bolt.remove();
   }
   fx('spark',to);
   if(kind==='melee')fx('slash',to);
   impactNoise(.115,.17,520,'lowpass');
  }else if(kind==='skill'){
   playCombatSound(kind,f);if(a)fx('pulse',mid(a));await sleep(105);
  }else if(kind==='turn'){
   toneFx(175,88,.35,'triangle',.065);
  }else {playCombatSound('deploy',f);toneFx(120,42,.19,'sine',.09)}
  const positions={};
  for(const [k,el] of before){
   positions[k]=mid(el);
   if(!next[k]){
    const r=el.getBoundingClientRect();
    const origin=rotated()?boardPoint(r.right,r.top):{x:r.left,y:r.top};
    Object.assign(el.style,{position:'fixed',left:origin.x+'px',top:origin.y+'px',width:(rotated()?r.height:r.width)+'px',height:(rotated()?r.width:r.height)+'px',zIndex:28});
    q('#arena').append(el);
    animate(el,[{opacity:1,filter:'brightness(2)'},{opacity:0,transform:'translateY(18px) scale(.62) rotate(12deg)',filter:'grayscale(1)'}],210);
    fx('loss',positions[k],'−'+prev[k][0]);
   }
  }
  if(Object.keys(prev).some(k=>!next[k]))await sleep(205);
  const effects=[...viewRoot.querySelectorAll(':scope > .wf-effect')];
  viewRoot.innerHTML=markup(g);
  viewRoot.append(...effects);
  if(label)toast(label);
  for(const [key,v] of Object.entries(next)){
   const el=node(key),p=prev[key],pos=mid(el);
   if(!p){
    animate(el,[{opacity:.1,transform:'translateY('+(side==='p'?70:-70)+'%) scale(1.22)'},{opacity:1,transform:'scale(.92)'},{transform:'none'}],250);
    fx('pulse',pos);continue;
   }
   const hp=v[0]-p[0],armor=v[1]-p[1],buff=v[2]>p[2]||v[3]>p[3];
   if(hp||armor||buff){
    const hit=hp<0||armor<0;
    const num=n=>(n>0?'+':'')+n;
    fx(hit?'loss':'gain',pos,[hp&&num(hp),armor&&('⬡'+num(armor)),buff&&'↑'].filter(Boolean).join(' '));
    animate(el,[{filter:hit?'brightness(2.4) sepia(.7)':'brightness(1.9) hue-rotate(55deg)',translate:hit?'5px 0':'0 -4px'},{translate:'-3px 0'},{filter:'none',translate:'0 0'}],275);
    if(!hit){fx('pulse',pos);toneFx(310,630,.23,'sine',.027)}
    if(hit&&key.endsWith(cmd))animate(q('#arena'),[{translate:'-4px 2px'},{translate:'4px -1px'},{translate:'0 0'}],175);
   }
   if(returning&&key===side+actor){
    animate(el,[{transform:'translate('+returning.x+'px,'+returning.y+'px) rotate(-6deg)'},{transform:'none'}],175);
    continue;
   }
   const oldPos=positions[key];
   if(oldPos&&Math.abs(oldPos.x-pos.x)>2)animate(el,[{transform:'translateX('+(oldPos.x-pos.x)+'px)'},{transform:'none'}],200);
  }
  const kept=old.s.playerHand.slice();
  g.s.playerHand.forEach((card,i)=>{
   const at=kept.indexOf(card);if(at!==-1){kept.splice(at,1);return}
   const el=q(`[data-hand="${i}"]`);
   animate(el,[{translate:(mid(q('.wf-deck')).x-mid(el).x)+'px -45px',rotate:'25deg',opacity:0},{translate:'0 0',rotate:'0deg',opacity:1}],270);
   impactNoise(.07,.13,2600,'bandpass');
  });
  await sleep(kind==='turn'?360:side==='e'?305:250);
 }
 async function replay(old,frames){
  const owner=game();
  busy=true;q('#arena').classList.add('playing');
  try{
   if(!frames){
    toast('敌方回合');toneFx(130,65,.29,'triangle',.06);await sleep(270);
    frames=enemyFrames(game());
   }
   for(const item of frames){
    if(game()!==owner||!q('#arena'))break;
    await frame(old,item);
    old=item.g;
   }
  }finally{
   busy=false;
   if(game()!==owner||end(game().s))redraw();
   else if(q('#arena')){
    q('#arena').classList.remove('playing');
    const btn=q('[data-ui=end]');btn.disabled=false;btn.textContent='结束回合';
    network().refresh();
   }
  }
 }


 function setMode(m){
  mode=m;
  viewRoot.querySelectorAll('[data-ui=mode]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mode===m));
 }
 function act(d){
  const g=game(),s=g.s,k=focus,actor=k&&id(k.slice(1));
  switch(d.ui){
   case 'cancel':return clear();
   case 'landscape':return toggleLandscape();
   case 'menu':return popup(`<h3>战场菜单</h3>${online()?'<button data-room="leave">离开房间</button>':'<button data-room="open">在线联机</button><button data-tab="config">配置区</button>'}<button data-tab="cards">卡牌区</button><button data-tab="rules">规则</button><button data-ui="log">战报</button><p><button data-ui="soundToggle">${esc(document.getElementById('soundLabel').textContent)}</button><button data-ui="musicToggle">${esc(document.getElementById('musicLabel').textContent)}</button>${online()?'':'<button data-ui="restart">重置战局</button>'}</p><p>拖手牌部署，切换近战或远程后拖向亮起的敌军。点己方单位使用技能，长按查看详情。红为近战，紫为远程，绿为生命，⬡ 为护甲。</p>`);
   case 'restart':return popup('<h3>重新开始本局？</h3><button data-act="reset">确认重置</button>');
   case 'musicToggle':case 'soundToggle':toggle(d.ui);return act({ui:'menu'});
   case 'log':return popup('<h3>战斗记录</h3>'+s.logs.map(x=>'<p>'+esc(x)+'</p>').join(''));
   case 'deck':return popup(`<h3>我方牌库 ${s.playerDeck.length}　弃牌 ${s.playerDiscard.length}</h3><p>敌方手牌 ${s.enemyHand.length}　牌库 ${s.enemyDeck.length}　弃牌 ${s.enemyDiscard.length}</p><button data-tab="cards">查看卡牌区</button>`);
   case 'mode':clear();return setMode(d.mode);
   case 'attack':setMode(d.mode);return aim({type:'attack',actor});
   case 'skill':{
    const index=Number(d.index),target=actor===cmd?(g.leader('p').target||'none'):g.skillList(g.find('p',actor))[index].target;
    const a={type:'skill',actor,index,target,chosen:[]};
    return target&&target!=='none'?aim(a):execute(a);
   }
   case 'detail':clear();return detail(+d.card,k);
   case 'play':return play(actor);
   case 'end':clear();if(online())return network().command({type:'end'});return replay(clone(g));
  }
 }
 const keyOf=el=>el.dataset.piece||'h'+el.dataset.hand;
 viewRoot.addEventListener('click',e=>{
  if(!e.target.closest('#arena')||busy)return;
  if(e.target.closest('[data-room=open]'))clear();
  const b=e.target.closest('[data-ui]');
  if(b){primeAudio();toneFx(560,250,.04,'triangle',.034);act(b.dataset);return}
  if(e.target.matches('.wf-popup'))clear();
  if(e.detail===0){
   const el=e.target.closest('[data-piece],[data-hand]');
   if(el)pending?select(keyOf(el)):open(keyOf(el));
  }
 });
 function release(){
  if(!drag)return;
  clearTimeout(drag.timer);drag.ghost?.remove();drag.line?.remove();
  drag.el.classList.remove('lift');q('.wf-row.p')?.classList.remove('drop');
  drag.tacticTargets?.forEach(el=>el.classList.remove('legal','over'));
  drag=null;
 }
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){release();clear()}});
 // Block compatibility clicks landing on a newly opened touch dialog.
 viewRoot.addEventListener('touchstart',e=>{if(e.target.closest('#arena [data-piece],#arena [data-hand]'))e.preventDefault()},{passive:false});
 viewRoot.addEventListener('dragstart',e=>{if(e.target.closest('#arena'))e.preventDefault()});
 viewRoot.addEventListener('contextmenu',e=>{if(e.target.closest('#arena'))e.preventDefault()});
 viewRoot.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0||busy||drag||!e.target.closest('#arena')||e.target.closest('.wf-cover,[data-ui]'))return;
  const el=e.target.closest('[data-piece],[data-hand]');
  if(!el)return clear();
  primeAudio();
  const key=keyOf(el),hand=key.startsWith('h');
  el.setPointerCapture(e.pointerId);
  drag={el,key,hand,pointer:e.pointerId,x:e.clientX,y:e.clientY,from:mid(el),tapOnly:!!pending};
  if(hand){el.classList.add('lift');impactNoise(.045,.075,2100,'bandpass')}
  drag.timer=setTimeout(()=>{
   release();clear();
   const uid=id(key.slice(1));
   if(uid===cmd)open(key);
   else detail(hand?game().s.playerHand[uid]:game().find(key[0],uid).card,key);
  },480);
 });
 function update(e,d){
  const {x,y}=boardPoint(e.clientX,e.clientY);
  const hit=document.elementFromPoint(e.clientX,e.clientY);
  const piece=hit?.closest('[data-piece]');
  d.target=piece?.dataset.piece;
  if(d.hand){
   d.ghost.style.translate=(x-d.from.x)+'px '+(y-d.from.y-18)+'px';
   const home=!!hit?.closest('.wf-row.p,.wf-chief[data-side=p]');
   const targeted=d.tacticTargets?.includes(piece);
   if(d.tacticTargets){
    q('.over')?.classList.remove('over');
    if(targeted)piece.classList.add('over');
   }
   d.drop=home||targeted;
   q('.wf-row.p').classList.toggle('drop',home);
  }else{
   q('.over')?.classList.remove('over');
   const valid=piece?.classList.contains('legal');
   if(valid)piece.classList.add('over');
   const path=d.line.firstChild;
   path.setAttribute('d',`M${d.from.x} ${d.from.y} Q${(x+d.from.x)/2+28} ${Math.min(d.from.y,y)-30} ${x} ${y}`);
   path.setAttribute('stroke',valid?mode==='近战'?'#ff6749':'#d597ff':'#ebe0b0');
   d.line.lastChild.setAttribute('cx',x);d.line.lastChild.setAttribute('cy',y);
  }
 }
 viewRoot.addEventListener('pointermove',e=>{
  const d=drag;if(!d||e.pointerId!==d.pointer)return;
  if(!d.moved){
   if(Math.hypot(e.clientX-d.x,e.clientY-d.y)<7)return;
   clearTimeout(d.timer);
   if(!allowed()||d.tapOnly||d.key[0]==='e')return release();
   if(d.hand){
    const index=Number(d.el.dataset.hand),g=game(),card=C[g.s.playerHand[index]];
    // Dragging a targeted tactic directly onto a highlighted enemy follows the
    // same validation as selecting it via the popup. Empty home drops still aim.
    if(card?.kind==='tactic'&&card.target&&g.handCardCost('p',index)<=g.s.energy){
     const action={type:'play',index,target:card.target,chosen:[]};
     d.tacticTargets=[...viewRoot.querySelectorAll('[data-piece]')].filter(el=>legal(action,el.dataset.piece));
     d.tacticTargets.forEach(el=>el.classList.add('legal'));
    }
    const ghost=d.ghost=d.el.cloneNode(true);
    ghost.className='wf-card floating';
    Object.assign(ghost.style,{width:d.el.offsetWidth+'px',height:d.el.offsetHeight+'px',left:(d.from.x-d.el.offsetWidth/2)+'px',top:(d.from.y-d.el.offsetHeight/2)+'px'});
    q('#arena').append(ghost);impactNoise(.055,.12,2800,'bandpass');
   }else{
    if(!d.el.classList.contains('ready')){release();return toast('本回合不能攻击 · 点击查看技能')}
    if(!aim({type:'attack',actor:id(d.key.slice(1))}))return release();
    q('#arena').insertAdjacentHTML('beforeend','<svg class="wf-aim"><path fill="none" stroke-width="5" stroke-linecap="round"/><circle r="14" fill="none" stroke="#fff2bf" stroke-width="3"/></svg>');
    d.line=q('.wf-aim');
   }
   d.moved=true;
  }
  update(e,d);
 });
 viewRoot.addEventListener('pointerup',e=>{
  const d=drag;if(!d||e.pointerId!==d.pointer)return;
  if(d.moved)update(e,d);
  const card=d.hand&&C[game().s.playerHand[+d.el.dataset.hand]];
  const cost=d.hand?(game().handCardCost?.('p',+d.el.dataset.hand)??card?.cost):0;
  if(d.ghost&&(!d.drop||cost>game().s.energy||(card.kind!=='tactic'&&game().units('p').length>=6))){
   const ghost=d.ghost;d.ghost=null;
   animate(ghost,[{translate:ghost.style.translate},{translate:'0px 0px'}],190);
   setTimeout(()=>ghost.remove(),190);
   if(d.drop)toast(cost>game().s.energy?'能量不足':'我方阵线已满');
   return release();
  }
  release();
  if(!d.moved){
   if(d.tapOnly)return d.el.classList.contains('selected')?clear():d.hand?clear():select(d.key);
   return open(d.key);
  }
  if(d.hand)return play(+d.el.dataset.hand,d.target);
  if(d.target&&legal(pending,d.target))return select(d.target);
  clear();toast('攻击已取消');
 });
 for(const name of ['pointercancel','lostpointercapture'])viewRoot.addEventListener(name,e=>{
  if(drag?.pointer===e.pointerId){release();clear()}
 });
 window.addEventListener('blur',()=>{if(drag){release();clear()}});
 function onlineFrame(old,event){
  release();clear();last=event.g.s;
  return replay(old,[event]);
 }
 function opening(){
  const g=game(),old=clone(g);
  const frames=enemyFrames(g,true);
  frames.unshift({g:old,kind:'turn',side:'e',label:'敌方先手 · 我方后手'});
  return replay(old,frames);
 }
 return {view,play,onlineFrame,toast,opening,unitStatus};
};
