const err = (error, terminal=false) => terminal ? {closed:error} : {error};
const token = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), x=>x.toString(16).padStart(2,'0')).join('');
const hash = async value => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), x=>x.toString(16).padStart(2,'0')).join('');
const live = (player,now) => player.last > now-14000;
const expiry = (room,now) => now+60000*(!room.match?20:over(room.match.state)?15:120);
const view = (room,seat,now,request) => {
  if(request?.type==='poll' && room.match && request.rev===room.match.rev &&
     request.presence===room.players.map(p=>Number(live(p,now))).join('')){
    return {unchanged:true};
  }
  const side=room.match?.first===seat?'p':'e';
  const result={code:room.code,seat,players:room.players.map(p=>({leader:p.leader,faction:p.faction,ready:p.ready,online:live(p,now)}))};
  if(room.match){
    Object.assign(result,snapshot(room.match,side));
    if(room.event) {
      result.event={...room.event,side:room.event.side===side?'p':'e'};
      if(result.event.kind==='turn')result.event.label=(result.mine?'我方':'敌方')+'回合 '+result.state.turn;
    }
  }
  return result;
};
async function action(db,m,ip){
  const now=Date.now(), type=m.type;
  const hello=['create','join','resume'].includes(type);
  if(type==='create'||type==='join'){
    const minute=Math.floor(now/60000);
    const row=await db.prepare('INSERT INTO room_limits VALUES (?,1) ON CONFLICT(bucket) DO UPDATE SET count=count+1 RETURNING count').bind(minute+':'+ip).first();
    if(row.count>30)return err('尝试太频繁，请稍后再试。',true);
    await db.batch([db.prepare('DELETE FROM rooms WHERE expires<=?').bind(now),db.prepare('DELETE FROM room_limits WHERE bucket<?').bind(minute+':')]);
  }
  const fresh=type==='create'||type==='join'?token():null;
  const digest=await hash(fresh||String(m.token||''));
  const player=()=>({digest,last:now,faction:'cadia',leader:'steel',ready:false});
  if(type==='create'){
    const count=await db.prepare('SELECT count(*) AS n FROM rooms').first();
    if(count.n>=500)return err('服务器繁忙，请稍后再试。',true);
    for(let i=0;i<8;i++){
      const code=String(100000+randomInt(900000));
      const room={code,players:[player()],match:null};
      const created=await db.prepare('INSERT OR IGNORE INTO rooms VALUES (?,0,?,?)').bind(code,expiry(room,now),JSON.stringify(room)).run();
      if(created.meta.changes)return {...view(room,0,now),token:fresh};
    }
    return err('暂时无法生成房间码。',true);
  }
  if(typeof m.code!=='string'||!/^\d{6}$/.test(m.code))return err('房间码无效。',true);
  for(let retry=0;retry<5;retry++){
    const row=await db.prepare('SELECT * FROM rooms WHERE code=? AND expires>?').bind(m.code,now).first();
    if(!row)return err('房间已关闭或过期。',true);
    const room=JSON.parse(row.room);
    let seat=room.players.findIndex(p=>p.digest===digest);
    if(type==='join'){
      if(room.players.length!==1||!live(room.players[0],now))return err('房间已满或房主离线。',true);
      seat=1;
      room.players.push(player());
    }
    if(seat<0)return err('座位凭证失效。',true);
    if(type==='leave'){
      const deleted=await db.prepare('DELETE FROM rooms WHERE code=? AND version=?').bind(m.code,row.version).run();
      if(deleted.meta.changes)return err('房间已关闭。',true);
      continue;
    }
    const me=room.players[seat];
    if(type==='poll'&&now-me.last<5500)return view(room,seat,now,m);
    me.last=Math.max(me.last,now);
    const both=room.players.length===2&&room.players.every(p=>live(p,now));
    let updateExpiry=false;
    if(!hello&&type!=='poll'){
      if(!room.match){
        if(type!=='choose'||typeof m.faction!=='string'||!Object.hasOwn(leaders,m.faction)||!leaders[m.faction].includes(m.leader)||typeof m.ready!=='boolean')
          return err('请选择有效的出战阵容。');
        Object.assign(me,{leader:m.leader,faction:m.faction,ready:m.ready});
      }else{
        if(!both)return err('等待对方重连。');
        try{room.event=apply(room.match,room.match.first===seat?'p':'e',m)}
        catch{return err('当前无法执行，正在同步战场。')}
      }
      updateExpiry=true;
    }
    if(!room.match&&both&&room.players.every(p=>p.ready)){room.match=start(room.players);updateExpiry=true}
    const updated=await db.prepare('UPDATE rooms SET room=?,expires=?,version=version+1 WHERE code=? AND version=?')
      .bind(JSON.stringify(room),updateExpiry?expiry(room,now):row.expires,m.code,row.version).run();
    if(updated.meta.changes)return {...view(room,seat,now,m),...(fresh?{token:fresh}:{})};
  }
  if(type==='resume')return {error:'房间正在同步，请稍候重连。',retry:true};
  return err('房间繁忙，请再试一次。',hello);
}
// Initialize only this application's schema, and only when tables are absent.
async function ensureRoomSchema(db) {
  if (!db || typeof db.prepare !== 'function') throw new Error('DB_NOT_BOUND');
  const rows = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('rooms','room_limits')").all();
  if (rows.results.length===2) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, version INTEGER NOT NULL, expires INTEGER NOT NULL, room TEXT NOT NULL)'),
    db.prepare('CREATE INDEX IF NOT EXISTS rooms_expiry ON rooms(expires)'),
    db.prepare('CREATE TABLE IF NOT EXISTS room_limits (bucket TEXT PRIMARY KEY, count INTEGER NOT NULL)')
  ]);
}
export default {
  async fetch(request,env){
    const url=new URL(request.url),path=url.pathname;
    if(path==='/health'){
      try{
        await ensureRoomSchema(env.DB);
        const row=await env.DB.prepare('SELECT count(*) AS n FROM rooms').first();
        return Response.json({ok:typeof row.n==='number',service:'warpfront-rooms',
          build:typeof buildRevision==='string'?buildRevision:undefined, factions:Object.keys(leaders).length, cards:CARDS.length},{headers:{'Cache-Control':'no-store'}});
      }catch(e){
        console.error(e);
        return Response.json({ok:false,reason:env.DB?'database_unavailable':'database_not_bound'},{status:503,headers:{'Cache-Control':'no-store'}});
      }
    }
    if(path==='/room'){
      if(request.method!=='POST'||request.headers.get('Origin')!==url.origin)return new Response(null,{status:403});
      try{
        if(Number(request.headers.get('Content-Length'))>2048)return new Response(null,{status:413});
        const body=await request.text();
        if(body.length>2048)return new Response(null,{status:413});
        let m;
        try{m=JSON.parse(body)}catch{return new Response(null,{status:400})}
        if(!m||typeof m.type!=='string')return new Response(null,{status:400});
        if(!['create','join','resume','poll','leave','choose','play','attack','skill','end'].includes(m.type))
          return new Response(null,{status:400});
        const opening=m.type==='create'||m.type==='join';
        if(!opening && (typeof m.token!=='string'||!/^[a-f0-9]{64}$/.test(m.token)))
          return Response.json(err('座位凭证失效。',true));
        const ip=opening?await hash(request.headers.get('CF-Connecting-IP')||'unknown'):null;
        if(!env.DB)return Response.json(err('联机数据库尚未绑定，请联系管理员。'),{status:503,headers:{'Cache-Control':'no-store'}});
        let result;
        try{result=await action(env.DB,m,ip)}
        catch(e){
          if(!/no such table/i.test(String(e)))throw e;
          await ensureRoomSchema(env.DB);
          result=await action(env.DB,m,ip);
        }
        return Response.json(result,{status:result.retry?503:200,headers:{'Cache-Control':'no-store'}});
      }catch(e){console.error(e);return Response.json(err('联机服务器暂时不可用。'),{status:503,headers:{'Cache-Control':'no-store'}})}
    }
    if(Object.hasOwn(artFiles,path)){
      const bytes=Uint8Array.from(atob(artFiles[path]),char=>char.charCodeAt(0));
      return new Response(bytes,{headers:{'Content-Type':'image/webp','Cache-Control':'public, max-age=3600'}});
    }
    if(Object.hasOwn(files,path)){
      const [type,body]=files[path];
      return new Response(body,{headers:{'Content-Type':type,'X-Content-Type-Options':'nosniff','Cache-Control':'no-cache'}});
    }
    if(/^\/assets\/[a-zA-Z0-9_./-]+\.(webp|png|wav|ogg|mp3|svg)$/.test(path)){
      return Response.redirect('https://warpforge-cloud.github.io/WARPFRONT-5.0.2'+path,302);
    }
    return new Response('Not found',{status:404});
  }
};
