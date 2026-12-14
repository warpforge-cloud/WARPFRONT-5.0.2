import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const transportSource=readFileSync(new URL('../assets/room-transport.js',import.meta.url),'utf8');
const seat={code:'123456',token:'seat-token'};
const board={code:seat.code,seat:0,players:[{online:true}],rev:7,state:{turn:3}};

async function open(fetch){
  const window={};
  // No AbortSignal global here. Older browsers still get request timeouts.
  vm.runInNewContext(transportSource,{window,fetch,queueMicrotask,AbortController,setTimeout,clearTimeout,setInterval,clearInterval});
  const socket=new window.RoomTransport();
  const messages=[],errors=[];
  socket.onmessage=e=>messages.push(JSON.parse(e.data));
  socket.onclose=e=>errors.push(e.message);
  await new Promise(resolve=>socket.onopen=resolve);
  return {socket,messages,errors};
}

for(const [status,body] of [[503,{error:'database temporarily unavailable'}],
  [503,{closed:'legacy database error'}],[429,{error:'temporarily throttled'}],[502,'<html>Bad Gateway</html>']]){
  test('transient HTTP '+status+' reconnects without reporting a terminal room closure',async t=>{
    const {socket,messages,errors}=await open(async()=>new Response(typeof body==='string'?body:JSON.stringify(body),{status}));
    t.after(()=>socket.close());
    socket.session=seat;
    socket.enqueue({type:'poll'});
    await socket.queue;
    assert.deepEqual(messages,[]);
    assert.equal(socket.readyState,3);
    assert.equal(errors.length,1);
    assert.equal(socket.session,seat);
  });
}

test('successful application replies can report a closed room',async t=>{
  const {socket,messages,errors}=await open(async()=>Response.json({closed:'expired room'}));
  t.after(()=>socket.close());
  socket.enqueue({type:'resume',...seat});
  await socket.queue;
  assert.deepEqual(messages,[{pong:true},{closed:'expired room'}]);
  assert.deepEqual(errors,[]);
});

test('resume reuses the saved seat and reads the current revision',async t=>{
  const sent=[];
  const {socket,messages,errors}=await open(async(url,options)=>{
    sent.push(JSON.parse(options.body));
    assert.ok(options.signal);
    return Response.json(board);
  });
  t.after(()=>socket.close());
  socket.enqueue({type:'resume',...seat});
  await socket.queue;
  assert.deepEqual(sent,[{type:'resume',...seat}]);
  assert.deepEqual(messages,[{pong:true},board]);
  assert.deepEqual(errors,[]);
  assert.equal(socket.session.token,seat.token);
});

test('compact polls retain revision, reset after errors and request a fresh snapshot', async t=>{
  const sent=[];
  const replies=[board,{unchanged:true},{error:'sync'},board];
  const {socket,messages}=await open(async(_,options)=>{
    sent.push(JSON.parse(options.body));
    return Response.json(replies.shift());
  });
  t.after(()=>socket.close());
  socket.enqueue({type:'resume',...seat});
  await socket.queue;
  for(let i=0;i<3;i++){
    socket.poll();
    await socket.queue;
  }
  assert.equal(sent[1].rev,7);
  assert.equal(sent[1].presence,'1');
  assert.deepEqual(sent[1],sent[2]);
  assert.equal(sent[3].rev,undefined);
  assert.deepEqual(messages.filter(m=>!m.pong),[board,{error:'sync'},board]);
});
