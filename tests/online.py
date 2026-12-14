"""Run with python tests/online.py after npm ci and Playwright installation."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from shutil import which
from subprocess import Popen, PIPE
import os

root=Path(__file__).resolve().parents[1]
errors=[]
# Capture actual inbound frames, without reaching into either engine.
trace="""const WS=window.WebSocket;
window.WebSocket=class extends WS {
 constructor(...a){super(...a);window.sock=this;
 this.addEventListener('message',e=>{const m=JSON.parse(e.data);
 if(m.state){window.snap=m;if(m.players.some(p=>!p.online))window.sawOffline=true;}
 if(m.error)window.err=m.error;});}
}"""
def wait(p,condition='true',arg=None):
    p.wait_for_function("v=>window.snap&&("+condition+")&&!document.querySelector('#arena.playing')",arg=arg)

def action(p,code):
    rev=p.evaluate("snap.rev")
    p.evaluate(code)
    wait(p,'snap.rev>v||window.err',rev)
    if p.evaluate('window.err'):
        p.evaluate('window.err=null')
        return False
    return True

def check(a,b):
    rev=a.evaluate('snap.rev')
    wait(b,'snap.rev===v',rev)
    x,y=[p.evaluate('snap') for p in [a,b]]
    for u,v in [(x,y),(y,x)]:
        s,t=u['state'],v['state']
        for k in ['HP','Units','CmdArmor','Commander','Faction','CmdSkillUsed']:
            assert s['player'+k]==t['enemy'+k]
        assert s['energy']==t['enemyEnergy']
        for zone in ['Hand','Deck','Discard']:
            assert t['enemy'+zone]==[None]*len(s['player'+zone])
    return x['state']

def run(url):
    with sync_playwright() as w:
        browser=w.chromium.launch(executable_path=which('chromium'))
        a=browser.new_page(viewport=dict(width=1280,height=720),reduced_motion='reduce')
        b=browser.new_page(viewport=dict(width=844,height=390),has_touch=True,is_mobile=True,reduced_motion='reduce')
        for p in [a,b]:
            p.set_default_timeout(15000)
            p.on('pageerror',lambda e: (print(e),errors.append(e)))
            p.add_init_script(trace)
            p.goto(url)
            p.locator('.wf-online').click() if p==a else p.locator('.wf-online').tap()
        a.click('[data-room=create]')
        code=a.locator('#wf-room:has(select) h2').inner_text()
        b.fill('#wf-room input',code)
        b.tap('[data-room=join]')
        legion=os.getenv('WF_TEST_LEGION')
        first_faction, first_leader = ('inner','belial') if legion else ('orks','zagstruk') if os.getenv('WF_TEST_ORKS') else ('emperors','emperors')
        second_faction, second_leader = ('angels','azrael') if legion else ('catachan','straken')
        for p,f,l in [(a,first_faction,first_leader),(b,second_faction,second_leader)]:
            p.select_option('[aria-label=派系]',f)
            p.wait_for_function("l=>document.querySelector('option[value='+l+']')",arg=l)
            p.select_option('[aria-label=指挥官]',l)
            p.wait_for_function("l=>document.querySelector('[aria-label=指挥官]').value===l",arg=l)
            p.click('[data-room=ready]')
            if p==a:p.wait_for_selector('select:disabled')
        for p in [a,b]:wait(p)
        assert check(a,b)['enemyCommander']==second_leader
        assert b.evaluate("snap.state.enemyCommander") == first_leader
        # Break the transport, then reload the mobile client with the saved seat.
        b.evaluate('sock.close()')
        a.wait_for_function('window.sawOffline')
        a.wait_for_function("snap.players.every(p=>p.online)")
        b.reload()
        wait(b)
        check(a,b)
        a.wait_for_function("snap.players.every(p=>p.online)")
        counts=dict(deploy=0,skill=0,attack=0)
        # Tap on the mobile client and drag on the desktop. Start on an empty board.
        p,q=(a,b) if a.evaluate('snap.mine') else (b,a)
        if p==a:
            p.drag_and_drop('[data-piece=pcommander]','[data-piece=ecommander]')
        else:
            p.tap('[data-piece=pcommander]')
            p.tap('[data-mode="近战"][data-ui=attack]')
            p.tap('[data-piece=ecommander]')
        wait(p,'snap.rev===1')
        check(p,q)
        counts['attack']+=1
        for turn in range(80):
            p,q=(a,b) if a.evaluate('snap.mine') else (b,a)
            s=check(p,q)
            if min(s['playerHP'],s['enemyHP'])<=0:break
            assert q.is_disabled('[data-ui=end]')
            for _ in range(6):
                if legion and p.locator('[data-piece=pcommander] .wf-skill').count():
                    break
                i=p.evaluate("""()=>snap.state.playerHand.findIndex((id,i)=>CARDS[id].kind!=='tactic'&&document.querySelector('[data-hand="'+i+'"]').classList.contains('payable'))""")
                if i<0 or p.locator('.wf-row.p .wf-unit').count()>=6:break
                if not action(p,f"""()=>{{document.querySelector('[data-hand="{i}"]').click();document.querySelector('[data-ui=play]').click()}}"""):break
                counts['deploy']+=1
                check(p,q)
            if p.locator('[data-piece=pcommander] .wf-skill').count():
                if action(p,"()=>{document.querySelector('[data-piece=pcommander]').click();document.querySelector('.wf-cast').click();document.querySelector('.legal')?.click()}"):
                    counts['skill']+=1
                    check(p,q)
            for actor in p.locator('.wf-piece.ready').evaluate_all('els=>els.map(x=>x.dataset.piece)'):
                if p.locator('.wf-cover').count():break
                result=p.evaluate("""k=>{
                   const el=document.querySelector('[data-piece='+k+'].ready');if(!el)return false;
                   el.click();document.querySelector('[data-ui=attack][data-mode="近战"]').click();
                   return !!document.querySelector('.legal')
                }""",actor)
                if result:
                    if action(p,"()=>(document.querySelector('.wf-chief.legal')||document.querySelector('.legal')).click()"):
                        counts['attack']+=1
                        check(p,q)
            if p.locator('.wf-cover').count():break
            assert action(p,"document.querySelector('[data-ui=end]').click()")
            check(p,q)
        results=[p.locator('.wf-cover h2').inner_text() for p in [a,b]]
        print('Desktop + mobile',results,counts,flush=True)
        assert min(counts.values())>0 and not errors
        assert set(results)=={'战役胜利','战役失败'} or a.evaluate('snap.state.playerHP<=0&&snap.state.enemyHP<=0')
        a.click('[data-room=leave]')
        a.wait_for_selector('.wf-online')
        b.wait_for_selector('#wf-room[open]')
        browser.close()

if __name__=='__main__':
    server=Popen(['node','server/main.mjs'],cwd=root,stdout=PIPE,env=dict(os.environ,DB_PATH=':memory:',HOST='127.0.0.1',PORT='0'))
    try:run('http://127.0.0.1:'+server.stdout.readline().decode().split()[-1])
    finally:server.terminate();server.wait()
