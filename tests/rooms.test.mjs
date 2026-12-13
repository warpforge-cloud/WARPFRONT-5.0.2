import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import WebSocket from 'ws';

test('real sockets: permissions, duplicate actions, disconnects, SQLite restart', {timeout:15000},async t=>{
  const dir=mkdtempSync(tmpdir()+'/wf-');
  let server,port;
  const stop=async()=>{if(server?.exitCode===null&&!server.signalCode){server.kill();await once(server,'exit')}};
  t.after(async()=>{await stop();rmSync(dir,{recursive:true,force:true})});
  async function boot(){
    server=spawn(process.execPath,['server/main.mjs'],{env:{...process.env,HOST:'127.0.0.1',PORT:'0',DB_PATH:dir+'/test.sqlite'},stdio:['ignore','pipe','inherit']});
    port=(await once(server.stdout,'data'))[0].toString().trim().split(' ').at(-1);
  }
  async function peer(){
    const socket=new WebSocket('ws://127.0.0.1:'+port+'/ws',{origin:'http://127.0.0.1:'+port});
    const inbox=[],waiters=[];
    socket.on('message',data=>{
      const m=JSON.parse(data);
      if(waiters.length)waiters.shift()(m);else inbox.push(m);
    });
    await once(socket,'open');
    const receive=()=>inbox.length?Promise.resolve(inbox.shift()):new Promise(done=>waiters.push(done));
    return {socket,receive,send:m=>socket.send(JSON.stringify(m)),ask(m){this.send(m);return receive()}};
  }
  await boot();
  const a=await peer(),b=await peer(),c=await peer();
  const sa=await a.ask({type:'create'}),{code}=sa;
  assert.match(code,/^[1-9]\d{5}$/);
  await a.receive();
  const sb=await b.ask({type:'join',code});
  assert.notEqual(sa.token,sb.token);
  assert.ok((await c.ask({type:'join',code})).closed);
  assert.ok((await c.ask({type:'resume',code,token:'bad'})).closed);
  c.socket.terminate();
  await a.receive();await b.receive();
  const choice={type:'choose',faction:'cadia',leader:'steel',ready:true};
  assert.ok((await b.ask({...choice,leader:'marbo'})).error);
  a.send(choice);await a.receive();await b.receive();
  b.send({...choice,leader:'artillery'});
  const x=await a.receive(),y=await b.receive();
  assert.notEqual(x.mine,y.mine);
  assert.equal(x.state.playerHand.length,x.mine?3:4);
  for(const m of [x,y]){
    assert.ok(!JSON.stringify(m).includes('digest'));
    assert.ok(m.state.enemyHand.every(k=>k===null));
    assert.ok(m.state.enemyDeck.every(k=>k===null));
  }
  const [p,q]=x.mine?[a,b]:[b,a];
  const attack={type:'attack',actor:'commander',target:'commander',mode:'近战',rev:0};
  assert.ok((await q.ask(attack)).error);
  await a.receive();await b.receive();
  const ok=await p.ask(attack);
  assert.equal(ok.rev,1);
  assert.equal((await q.receive()).event.side,'e');
  assert.ok((await p.ask(attack)).error);
  assert.deepEqual(await p.receive(),Object.fromEntries(Object.entries(ok).filter(([k])=>k!=='event')));
  await q.receive();
  q.socket.terminate();
  assert.equal((await p.receive()).players.filter(k=>k.online).length,1);
  assert.ok((await p.ask({type:'end',rev:1})).error);
  await stop();await boot();
  const load=await peer(),second=await peer();
  const saved=await load.ask({type:'resume',...sa});
  assert.equal(saved.rev,1);
  assert.deepEqual(saved.state.playerHand,x.state.playerHand);
  assert.equal((await second.ask({type:'resume',...sb})).rev,1);
  await load.receive();
  (x.mine?load:second).send({type:'end',rev:1});
  assert.equal((await load.receive()).rev,2);
  assert.equal((await second.receive()).rev,2);
  load.send({type:'leave'});
  assert.ok((await second.receive()).closed);
});
