import {createServer} from 'node:http';
import {createReadStream,statSync} from 'node:fs';
import {extname,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes,randomInt,createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {WebSocketServer} from 'ws';
import {start,leaders,apply,snapshot,over} from './game.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml',
  '.webp':'image/webp','.wav':'audio/wav','.mp3':'audio/mpeg','.ogg':'audio/ogg','.m4a':'audio/mp4'};
const http=createServer((req,res)=>{
  if(req.url==='/health')return res.end('ok');
  const path=req.url.split('?')[0],file=resolve(root,'.'+(path==='/'?'/index.html':path));
  const type=types[extname(file)];
  if(!type||!(file===root+'index.html'||file.startsWith(root+'assets'+sep))||
    !statSync(file,{throwIfNoEntry:false})?.isFile()){
    res.writeHead(404);return res.end();
  }
  res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff',
    'Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'});
  createReadStream(file).on('error',()=>res.destroy()).pipe(res);
});

const db=new DatabaseSync(process.env.DB_PATH||root+'rooms.sqlite');
db.exec('CREATE TABLE IF NOT EXISTS rooms(code TEXT PRIMARY KEY, data TEXT NOT NULL)');
const save=db.prepare('INSERT OR REPLACE INTO rooms VALUES (?,?)');
const erase=db.prepare('DELETE FROM rooms WHERE code=?');
const rooms=new Map();
for(const {code,data} of db.prepare('SELECT * FROM rooms').all()){
  const r=JSON.parse(data);
  rooms.set(code,{...r,sockets:[null,null]});
}
const send=(ws,msg)=>{
  if(ws?.readyState!==1)return;
  if(ws.bufferedAmount>262144)return ws.terminate();
  ws.send(JSON.stringify(msg));
};
const hash=s=>createHash('sha256').update(s).digest('hex');
function persist(r){
  const {code,players,match}=r;
  r.expires=Date.now()+60000*(!match?20:over(match.state)?15:120);
  save.run(code,JSON.stringify({code,players,match,expires:r.expires}));
}
function broadcast(r,event){
  r.sockets.forEach((ws,i)=>{
    if(!ws)return;
    const side=r.match?.first===i?'p':'e';
    const msg={code:r.code,seat:i,players:r.players.map(({ready,faction,leader},j)=>
      ({ready,faction,leader,online:!!r.sockets[j]}))};
    if(r.match){
      Object.assign(msg,snapshot(r.match,side));
      if(event){
        msg.event={...event,side:event.side===side?'p':'e'};
        if(event.kind==='turn')msg.event.label=(msg.mine?'我方':'敌方')+'回合 '+msg.state.turn;
      }
    }
    send(ws,msg);
  });
}
function closeRoom(r,reason){
  rooms.delete(r.code);erase.run(r.code);
  for(const ws of r.sockets)if(ws){
    send(ws,{closed:reason});ws.close();
  }
}
const attempts=new Map();
function limit(ip){
  const now=Date.now();
  let item=attempts.get(ip);
  if(!item||item.until<now)attempts.set(ip,item={until:now+60000,n:0});
  return ++item.n<=30;
}
function cleanup(){
  for(const r of rooms.values())if(r.expires<=Date.now())closeRoom(r,'房间已过期');
  for(const [ip,item] of attempts)if(item.until<Date.now())attempts.delete(ip);
}
cleanup();
const wss=new WebSocketServer({noServer:true,maxPayload:2048,perMessageDeflate:false});
http.on('upgrade',(req,socket,head)=>{
  const origin=process.env.PUBLIC_ORIGIN||process.env.RENDER_EXTERNAL_URL||'http://'+req.headers.host;
  if(req.url!=='/ws'||req.headers.origin!==origin||wss.clients.size>=1000)return socket.destroy();
  wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws,req));
});
setInterval(()=>{
  cleanup();
  for(const ws of wss.clients){
    if(!ws.alive||(!ws.bound&&Date.now()-ws.created>30000))ws.terminate();
    else {ws.alive=false;ws.ping()}
  }
},15000).unref();

wss.on('connection',(ws,req)=>{
  const ip=(process.env.TRUST_PROXY==='1'&&req.headers['x-forwarded-for']?.split(',').at(-1).trim())||req.socket.remoteAddress;
  let room,seat,burst=0,since=Date.now();
  ws.created=since;ws.alive=true;
  ws.on('pong',()=>ws.alive=true);
  ws.on('error',()=>ws.terminate());
  ws.on('close',()=>{
    if(room&&rooms.get(room.code)===room&&room.sockets[seat]===ws){
      room.sockets[seat]=null;
      broadcast(room);
    }
  });
  const fail=(error,terminal=false)=>send(ws,terminal?{closed:error}:{error});
  function enter(m){
    if(!limit(ip))return fail('尝试太频繁，请稍后再试',true);
    let r=rooms.get(m.code),i,token;
    if(r&&r.expires<=Date.now()){
      closeRoom(r,'房间已过期');
      r=undefined;
    }
    if(m.type==='create'){
      if(rooms.size>=500)return fail('服务器繁忙',true);
      let code;
      do{code=String(randomInt(100000,1000000))}while(rooms.has(code));
      r={code,players:[],sockets:[null,null],match:null};
      rooms.set(code,r);
      i=0;
    }else if(m.type==='join'&&r&&r.players.length===1&&r.sockets[0]){
      i=1;
    }else if(m.type==='resume'&&r&&typeof m.token==='string'){
      i=r.players.findIndex(p=>p.digest===hash(m.token));
      if(i<0)return fail('重连凭证失效',true);
      if(r.sockets[i]){
        send(r.sockets[i],{closed:'已在其他页面恢复'});
        r.sockets[i].close();
      }
    }else return fail('房间不存在、已满或房主离线',true);
    if(m.type!=='resume'){
      token=randomBytes(32).toString('hex');
      r.players[i]={digest:hash(token),faction:'cadia',leader:'steel',ready:false};
      persist(r);
    }
    room=r;seat=i;ws.bound=true;r.sockets[i]=ws;
    if(token)send(ws,{code:r.code,token});
    if(!r.match&&r.sockets.every(s=>s?.readyState===1)&&r.players.every(p=>p.ready)){
      r.match=start(r.players);
      persist(r);
    }
    broadcast(r);
  }
  function handle(m){
    if(!room)return enter(m);
    if(room.sockets[seat]!==ws||rooms.get(room.code)!==room)return;
    if(m.type==='leave')return closeRoom(room,'玩家已离开，房间关闭');
    const both=room.sockets.every(s=>s?.readyState===1);
    let event;
    if(!room.match){
      if(m.type!=='choose'||typeof m.faction!=='string'||!Object.hasOwn(leaders,m.faction)||!leaders[m.faction].includes(m.leader)
          ||typeof m.ready!=='boolean')return fail('请选择有效的派系和指挥官');
      Object.assign(room.players[seat],{leader:m.leader,faction:m.faction,ready:m.ready});
      if(both&&room.players.every(p=>p.ready))room.match=start(room.players);
    }else{
      if(!both)return fail('等待对方重连');
      try{event=apply(room.match,room.match.first===seat?'p':'e',m)}
      catch(err){
        if(err.message!=='invalid action')console.error(err);
        fail('当前无法执行，已同步战场');
        return broadcast(room);
      }
    }
    persist(room);
    broadcast(room,event);
  }
  ws.on('message',(data,binary)=>{
    if(Date.now()-since>1000){burst=0;since=Date.now()}
    if(binary||++burst>25)return ws.close(1008);
    let m;
    try{m=JSON.parse(data)}catch{return ws.close(1007)}
    if(!m||typeof m.type!=='string')return ws.close(1008);
    if(m.type==='ping')return send(ws,{pong:true});
    try{handle(m)}catch(err){
      console.error('Could not commit room update',err);
      // Fail closed on a storage error. Reconnects reload the last committed state.
      if(err.code?.startsWith('ERR_SQLITE'))process.exit(1);
      ws.close(1011);
    }
  });
});
http.listen(Number(process.env.PORT||3000),process.env.HOST||'0.0.0.0',()=>{
  console.log('WARPFRONT listening',http.address().port);
});
