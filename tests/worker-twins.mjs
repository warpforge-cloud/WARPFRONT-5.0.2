// Run after wrangler dev --local. Never create synthetic races on live rooms.
import assert from 'node:assert/strict';
const url=new URL(process.argv[2]||'http://127.0.0.1:8795');
if(!['localhost','127.0.0.1'].includes(url.hostname)||url.protocol!=='http:'||!url.port)
  throw new Error('Use a local Worker');
const post=async message=>{
  const r=await fetch(url.origin+'/room',{method:'POST',headers:{Origin:url.origin,'Content-Type':'application/json'},
    body:JSON.stringify(message),signal:AbortSignal.timeout(15000)});
  assert.equal(r.status,200);
  return r.json();
};
const seat=response=>({code:response.code,token:response.token});
const health=await (await fetch(url.origin+'/health')).json();
assert.ok(health.ok);
assert.equal(health.factions,8);
assert.equal(health.cards,269);
const html=await (await fetch(url.origin)).text();
assert.match(health.build,/^[a-f0-9]{12}$/);
assert.ok(html.includes('name="wf-build" content="'+health.build+'"'));
const a=seat(await post({type:'create'}));
assert.match(a.code,/^\d{6}$/);
try{
  const b=seat(await post({type:'join',code:a.code}));
  const poll=who=>post({...who,type:'poll'});
  const ready=(who,faction,leader)=>post({...who,type:'choose',faction,leader,ready:true});
  const choices=await Promise.all([ready(a,'custodes','helian'),ready(b,'plague','bellAbbot')]);
  assert.ok(choices.every(x=>!x.error&&!x.closed));
  const [host,guest]=await Promise.all([poll(a),poll(b)]);
  assert.notEqual(host.mine,guest.mine);
  const [active,other]=host.mine?[a,b]:[b,a];
  for(const [response,army] of [[host,'custodes'],[guest,'plague']]){
    assert.equal(response.state.playerFaction,army);
    assert.equal(response.rev,0);
    assert.equal(response.state.playerHand.length,response.mine?3:4);
    assert.equal(response.state.energy,response.mine?1:2);
    assert.ok(response.state.enemyHand.every(id=>id===null));
    assert.ok(response.state.enemyDeck.every(id=>id===null));
    assert.ok(!response.state.enemyDrawQuota&&!response.state.enemyLegionCards);
  }
  const compact=await post({...active,type:'poll',rev:0,presence:'11'});
  assert.deepEqual(compact,{unchanged:true});
  assert.ok((await post({...other,type:'end',rev:0})).error);
  const pass=()=>post({...active,type:'end',rev:0});
  const results=await Promise.all([pass(),pass()]);
  assert.equal(results.filter(r=>r.rev===1).length,1);
  assert.equal(results.filter(r=>r.error).length,1);
  const [one,two]=await Promise.all([post({...active,type:'resume'}),poll(other)]);
  assert.equal(one.mine,false);
  assert.equal(two.mine,true);
  assert.equal(one.rev,1);
  assert.equal(two.rev,1);
  assert.equal(two.state.energy,2);
  assert.equal(two.state.playerHand.length,5);
  assert.equal(two.state.playerHand.length,one.state.enemyHand.length);
  assert.deepEqual(two.state.playerHand,(await post({...other,type:'resume'})).state.playerHand);
  assert.ok((await post({...active,type:'leave'})).closed);
  assert.ok((await poll(other)).closed);
  console.log('Concurrent ready and duplicate pass, seat privacy, restore and close passed.',
    'Full versus unchanged poll bytes',Buffer.byteLength(JSON.stringify(one)),Buffer.byteLength(JSON.stringify(compact)));
} finally {
  const last=await post({...a,type:'poll'});
  if(!last.closed)await post({...a,type:'leave'});
}
