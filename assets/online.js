window.createOnline=function({rosters,factions,preloadArmy,brief,arena,getGame,setGame,render,onBoard,primeAudio}){
  const {WarpfrontGame:Game,LEADERS}=window.WARPFRONT_45;
  const key='wf.room.v1';
  const dialog=document.createElement('dialog');
  dialog.id='wf-room';
  document.body.append(dialog);
  const q=s=>dialog.querySelector(s);
  let socket,session,current,solo,heartbeat,reconnect,deadline,waiting=false,lastReply,delay=500;
  let queue=Promise.resolve();
  try{session=JSON.parse(sessionStorage.getItem(key))}catch{}
  function remember(value){
    session=value;
    try{if(value)sessionStorage.setItem(key,JSON.stringify(value));else sessionStorage.removeItem(key)}catch{}
  }
  const active=()=>!!solo;
  const connected=()=>socket?.readyState===1;
  const status=()=>!connected()?'正在重连':!current?.players.every(p=>p.online)?'对方离线':waiting?'同步中':current.mine?'结束回合':'对手回合';
  const allowed=()=>!active()||(connected()&&!waiting&&current.mine&&current.players.every(p=>p.online));
  function refresh(){
    const b=document.querySelector('#arena [data-ui=end]');
    if(!active()||!b||b.closest('.playing'))return;
    b.textContent=status();b.disabled=!allowed();
  }
  function open(message=''){
    delete dialog.dataset.faction;
    if(!dialog.open)dialog.showModal();
    dialog.innerHTML=`<div class="room-title">WARPFRONT　/　双人对战</div>
      <h2>在线联机</h2>
      <button data-room="create">创建房间</button>
      <div class="room-join"><input aria-label="房间码" inputmode="numeric" autocomplete="off" maxlength="6" placeholder="六位房间码"><button data-room="join">加入房间</button></div>
      <p role="status"></p><button data-room="back">返回人机对战</button>`;
    q('p').textContent=message||'将房间码私发给好友。双方准备后随机决定先手。';
  }
  function lobby(){
    const me=current.players[current.seat],peer=current.players[1-current.seat];
    const opts=(keys,selected,label)=>keys.map(k=>'<option value="'+k+'" '+(k===selected?'selected':'')+'>'+label(k)+'</option>').join('');
    const expanded=q('.wf-army-doctrine')?.open;
    if(dialog.dataset.faction!==me.faction)preloadArmy(me.faction);
    dialog.dataset.faction=me.faction;
    const disabled=me.ready?'disabled':'';
    if(!dialog.open)dialog.showModal();
    dialog.innerHTML=`<div class="room-title">房间码　/　${current.seat?'加入者':'房主'}</div><h2>${current.code}</h2>
      <p>我方 · 在线 · ${me.ready?'已准备':'选择出战阵容'}</p>
      <div class="room-join"><select aria-label="派系" ${disabled}>${opts(Object.keys(factions),me.faction,k=>factions[k])}</select>
      <select aria-label="指挥官" ${disabled}>${opts(rosters[me.faction],me.leader,k=>LEADERS[k].name)}</select></div>
      <details class="wf-army-doctrine" ${expanded?'open':''}><summary>指挥官与阵营机制</summary>${brief(me.faction,me.leader)}</details>
      <p role="status">${peer?'对方 · '+(peer.online?'在线':'离线')+' · '+factions[peer.faction]+' / '+LEADERS[peer.leader].name+' · '+(peer.ready?'已准备':'未准备'):'等待好友加入…'}</p>
      <button data-room="ready">${me.ready?'取消准备':'准备战斗'}</button> <button data-room="leave">离开房间</button>`;
  }
  function disconnect(message){
    const s=socket;socket=null;s?.close();
    clearTimeout(deadline);clearTimeout(reconnect);clearInterval(heartbeat);
    remember(null);current=null;waiting=false;
    if(solo){const saved=solo;solo=null;setGame(saved);render()}
    dialog.close();
    if(message)open(message);
  }
  function command(action){
    if(!allowed()||!connected())return;
    waiting=true;refresh();
    socket.send(JSON.stringify({...action,rev:current.rev}));
    deadline=setTimeout(()=>socket?.close(),8000);
  }
  async function receive(ws,msg){
    if(ws!==socket)return;
    if(msg.closed)return disconnect(msg.closed);
    if(msg.token){remember(msg);return}
    if(msg.error){
      waiting=false;clearTimeout(deadline);refresh();
      if(active())arena.toast(msg.error);
      else if(q('p'))q('p').textContent=msg.error;
      return;
    }
    if(current?.state && (!msg.state || msg.rev<current.rev))return;
    const prev=current;
    waiting=false;clearTimeout(deadline);
    current=msg;delay=500;
    if(!msg.state)return lobby();
    const presenceChanged=prev?.players.some((p,i)=>p.online!==msg.players[i]?.online);
    if(!active()){
      dialog.close();solo=getGame();
      setGame(new Game(msg.state));render();
      arena.toast(msg.rev?'战场已恢复':msg.mine?'我方先手':'对方先手');
    }else if(prev?.rev!==msg.rev){
      const old=getGame(),g=new Game(msg.state);
      setGame(g,true);
      if(msg.event&&onBoard()&&msg.rev===prev?.rev+1){
        await arena.onlineFrame(old,{...msg.event,g});
      }else render();
    }else if(presenceChanged||!msg.event){
      // A stale request or a reconnect gets a fresh authoritative board.
      setGame(new Game(msg.state),true);render();
    }
    if(socket!==ws)return;
    refresh();
  }
  function connect(hello){
    clearTimeout(reconnect);
    if(!active()){
      if(!dialog.open)dialog.showModal();
      dialog.innerHTML='<h2>'+(session?'重新连接…':'连接房间…')+'</h2><button data-room="back">取消</button>';
    }
    const ws=socket=new (window.RoomTransport||WebSocket)((location.protocol==='https:'?'wss://':'ws://')+location.host+'/ws');
    lastReply=Date.now();
    ws.onopen=()=>{if(ws===socket)ws.send(JSON.stringify(hello))};
    ws.onmessage=e=>{
      if(ws!==socket)return;
      lastReply=Date.now();
      const msg=JSON.parse(e.data);
      if(!msg.pong)queue=queue.then(()=>receive(ws,msg)).catch(err=>{
        console.error(err);ws.close();
      });
    };
    ws.onclose=event=>{queue=queue.then(()=>{
      if(socket!==ws)return;
      clearInterval(heartbeat);clearTimeout(deadline);
      socket=null;waiting=true;refresh();
      if(!session)return open(event?.message||'无法连接联机服务，请稍后再试。');
      if(!active())dialog.innerHTML='<h2>连接中断，正在重连…</h2><button data-room="back">取消</button>';
      reconnect=setTimeout(()=>connect({type:'resume',...session}),delay);
      delay=Math.min(6000,delay*2);
    })};
    heartbeat=setInterval(()=>{
      if(Date.now()-lastReply>15000)ws.close();
      else if(connected())ws.send('{"type":"ping"}');
    },5000);
  }
  function choose(ready,changeFaction=false){
    const faction=q('select').value;
    const leader=changeFaction?rosters[faction][0]:q('select:last-child').value;
    if(changeFaction){
      q('select:last-child').innerHTML=rosters[faction].map(k=>'<option value="'+k+'">'+LEADERS[k].name+'</option>').join('');
    }
    if(connected())socket.send(JSON.stringify({type:'choose',faction,leader,ready}));
  }
  function leave(){
    if(connected())socket.send('{"type":"leave"}');
    disconnect();
  }
  dialog.addEventListener('cancel',e=>{e.preventDefault();if(!session)disconnect()});
  dialog.addEventListener('change',e=>{if(e.target.matches('select'))choose(false,e.target===q('select'))});
  document.addEventListener('click',e=>{
    const action=e.target.closest('[data-room]')?.dataset.room;
    if(!action)return;
    primeAudio();
    switch(action){
      case 'open':return open();
      case 'back':return disconnect();
      case 'create':return connect({type:'create'});
      case 'join':{
        const code=q('input').value.trim();
        if(!/^\d{6}$/.test(code)){q('p').textContent='请输入六位数字';return}
        return connect({type:'join',code});
      }
      case 'ready':return choose(!current.players[current.seat].ready);
      case 'leave':
        if(!active()||!connected()||current.state.playerHP<=0||current.state.enemyHP<=0||
          confirm('离开将关闭双方房间，确认退出？'))leave();
    }
  });
  if(session)connect({type:'resume',...session});
  return {active,allowed,status,command,refresh,resuming:()=>!!session};
};
