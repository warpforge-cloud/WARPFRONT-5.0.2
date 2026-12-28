"""Run via python tests/battle.py with Playwright and Chromium installed."""
from pathlib import Path
from collections import Counter
from playwright.sync_api import sync_playwright
from shutil import which
import mimetypes


root = Path(__file__).resolve().parents[1]

def route(req):
    path = root / (req.request.url.split('wf.test/')[1].split('?')[0] or 'index.html')
    if not path.is_file():
        return req.fulfill(status=404)
    body = path.read_bytes()
    if path.name == 'index.html':
        body = body.replace(b'const arena=window.createArena', b'window.current=()=>engine;window.refresh=render;const arena=window.createArena')
    req.fulfill(body=body, content_type=mimetypes.guess_type(str(path))[0])


def ork_art_regression(page):
    """The board keeps its decoded thumbnails even when their HTTP response cannot be cached."""
    requests = Counter()

    def no_cache(req):
        name = req.request.url.rsplit('/', 1)[-1]
        requests[name] += 1
        req.fulfill(path=root / 'assets' / 'orks' / name,
                    content_type='image/webp', headers={'cache-control': 'no-store'})

    pattern = 'https://wf.test/assets/orks/*-board.webp'
    page.route(pattern, no_cache)
    try:
        page.goto('https://wf.test/')
        page.wait_for_selector('#arena:not(.playing)')
        page.evaluate("""() => {
            const api=window.WARPFRONT_45;
            const g=current();
            g.s=api.initialGameForFaction('ghazghkull','straken','orks','catachan');
            g.s.playerHand=[api.ORK_CARD_IDS[0],api.ORK_CARD_IDS[12],api.ORK_CARD_IDS[24]];
            refresh();
        }""")
        loaded = """() => {
            const cards = [...document.querySelectorAll('#arena .wf-card .wf-illustration-image')];
            return cards.length === 3 && cards.every(img => getComputedStyle(img).backgroundImage.includes('blob:'));
        }"""
        page.wait_for_function(loaded)
        before = page.locator('.wf-card .wf-illustration-image').evaluate_all(
            "images => images.map(img => getComputedStyle(img).backgroundImage)")
        for _ in range(8):
            assert page.evaluate("() => { refresh(); return (" + loaded + ")(); }")
        after = page.locator('.wf-card .wf-illustration-image').evaluate_all(
            "images => images.map(img => getComputedStyle(img).backgroundImage)")
        assert before == after and len(set(after)) == 3
        assert requests == Counter(f'cards-{group}-board.webp' for group in 'abc')
        print('Ork art survives redraws with the HTTP image cache disabled')
    finally:
        page.unroute(pattern, no_cache)


def touch_regression(page):
    """Use real Chromium touch input, including a rejected drop and a guarded target."""
    page.goto('https://wf.test/')
    page.wait_for_selector('#arena:not(.playing)')
    cdp = page.context.new_cdp_session(page)
    def center(selector):
        r = page.locator(selector).first.bounding_box()
        return dict(x=r['x']+r['width']/2, y=r['y']+r['height']/2)

    def drag(src, dst):
        start, stop = center(src), center(dst)
        def send(event, points):
            cdp.send('Input.dispatchTouchEvent', dict(type='touch'+event, touchPoints=points))
        send('Start', [start])
        for step in range(1, 6):
            send('Move', [{k: start[k]+(stop[k]-start[k])*step/5 for k in start}])
        send('End', [])
        page.wait_for_function("!document.querySelector('#arena.playing')")

    page.evaluate("""()=>{
        const g=current();
        g.s.energy=g.s.maxEnergy=6;
        g.s.playerHand=[0,53,2];
        refresh();
    }""")
    drag('[data-hand="0"]', '.wf-row.e')
    assert page.evaluate('current().s.energy===6')
    drag('[data-hand="0"]', '.wf-row.p')
    assert page.evaluate('current().s.energy===4')
    drag('[data-hand="0"]', '[data-piece=p1]')
    assert page.evaluate('current().s.energy===3')
    page.evaluate("current().spawn('e',0,true);refresh()")
    drag('[data-piece=pcommander]', '[data-piece=ecommander]')
    assert page.evaluate('!current().s.cmdUsed')
    page.locator('[data-mode=远程]').tap()
    drag('[data-piece=pcommander]', '[data-piece=e2]')
    assert page.evaluate('current().s.cmdUsed')
    assert page.evaluate("""()=>{
        const g=current(), instructor=g.spawn('p',65,true), unit=g.spawn('p',31,true);
        unit.ready=unit.hidden=true;
        return g.attack('p',unit.uid,2,'近战')===''&&instructor.instructorPassiveUsed;
    }""")
    print('Touch and hidden infantry regression passed')

    # A tactic dropped directly onto an enemy must use the popup's target rules.
    page.evaluate("""()=>{
        const g=current(), api=window.WARPFRONT_45;
        const id=name=>api.CARDS.findIndex(card=>card.name===name);
        g.s=api.initialGameForFaction('plagueMarshal','helian','plague','custodes');
        g.s.energy=g.s.maxEnergy=8;
        g.s.playerHand=[id('污染源'),id('污染源'),id('污染源'),id('腐锈护层')];
        g.spawn('e',id('太阳盾兵'),true);
        g.spawn('p',id('行尸群'),true);
        refresh();
    }""")
    card='[data-hand="0"]'
    enemy='.wf-unit[data-side=e]'
    ally='.wf-unit[data-side=p]'
    page.locator(card).tap()
    page.locator('[data-ui=detail]').tap()
    assert page.locator('.card-artwork-caption b').inner_text()=='污染源'
    page.locator('.card-detail-close').tap()
    drag(card, '.wf-chief[data-side=e]')
    assert page.evaluate('current().s.energy===8 && current().s.playerHand.length===4')
    for expected in (2,3):
        drag(card, enemy)
        assert page.evaluate('current().s.enemyUnits[0].plagueStacks')==expected
    drag(card, enemy)
    assert page.evaluate('current().s.energy===6 && current().s.playerHand.length===2')
    assert page.locator('.wf-piece.legal').count()==0
    page.locator(enemy).tap()
    assert '疫染 3' in page.locator('.card-detail-type').inner_text()
    page.locator('.card-detail-close').tap()
    drag('[data-hand="1"]', ally)
    assert page.evaluate("""() => {
        const s=current().s,u=s.playerUnits[0];
        return s.energy===4 && u.rotShellReady && u.armor===2;
    }""")
    page.locator('.wf-menu').tap()
    page.locator('#arena [data-tab=cards]').tap()
    catalog = page.locator('.wf-catalog-entry')
    assert catalog.count() == 30
    assert catalog.locator('.wf-illustration-image').count() == 30
    tile = catalog.first.element_handle()
    catalog.first.locator('.detail-btn').tap()
    assert page.locator('.card-artwork-caption b').inner_text() == '污染源'
    page.keyboard.press('Escape')
    assert page.locator('.card-detail-dialog').count() == 0
    assert tile.evaluate("el => el.isConnected")
    print('Tactic targeting, status and illustrated catalog passed')


def play(page, pf, ef):
    page.goto('https://wf.test/')
    page.wait_for_selector('#arena:not(.playing)')
    page.locator('.wf-menu').tap()
    page.locator('#arena [data-tab=config]').tap()
    page.select_option('#pf', pf)
    page.select_option('#ef', ef)
    page.locator('[data-act=apply]').tap()
    page.wait_for_function("!document.querySelector('#arena.playing')")
    assert page.evaluate("current().s.playerFaction") == pf
    result = page.evaluate("""async ()=>{
      const g=current(),s=g.s,Q=sel=>document.querySelector(sel);
      const wait=async()=>{
        for(let i=0;i<500;i++){
          if(!Q('#arena.playing'))return;
          await new Promise(resolve=>setTimeout(resolve,15));
        }
        throw Error('stuck replay');
      };
      let skills=0, attacks=0, deploys=0;
      const over=()=>s.playerHP<=0||s.enemyHP<=0;
      for(let t=1;t<=35&&!over();t++){
        if(t!==s.turn)throw Error('turn mismatch');
        for(let n=0;n<6&&s.playerUnits.length<6;n++){
          const i=s.playerHand.findIndex(id=>CARDS[id].kind!=='tactic'&&CARDS[id].cost<=s.energy);
          if(i<0)break;
          Q('[data-hand="'+i+'"]').click();Q('[data-ui=play]').click();
          await wait();deploys++;
        }
        for(const key of ['commander',...s.playerUnits.map(u=>u.uid)]){
          if(over())break;
          const el=Q('[data-piece=p'+key+']');
          if(!el?.querySelector('.wf-skill'))continue;
          el.click();
          const sk=Q('.wf-cast:enabled');
          if(!sk){Q('.wf-x').click();continue}
          const before=s.energy;
          sk.click();Q('.legal')?.click();await wait();
          if(s.energy<before)skills++;
        }
        for(const key of [...s.playerUnits.map(u=>u.uid),'commander']){
          if(over())break;
          const el=Q('[data-piece=p'+key+'].ready');if(!el)continue;
          el.click();Q('[data-ui=attack][data-mode="近战"]').click();
          const target=Q('.wf-chief.legal')||Q('.legal');
          if(target){target.click();attacks++;await wait()}
        }
        if(!over()){Q('[data-ui=end]').click();await wait()}
        if(s.logs.some(l=>l.includes('异常')))throw Error('AI exception');
      }
      return {turn:s.turn,deploys,skills,attacks,result:Q('.wf-cover h2')?.textContent};
    }""")
    print(pf, ef, result, flush=True)
    assert result.get('result') in ['战役胜利','战役失败']
    assert min(result[k] for k in ['deploys','skills','attacks']) > 0
    page.locator('[data-act=reset]').tap()
    page.wait_for_function("!document.querySelector('#arena.playing')")
    assert page.evaluate("current().s.turn===1 && current().s.playerHand.length===(current().s.aiFirst?5:3)")

if __name__ == '__main__':
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=which('chromium'))
        page = browser.new_page(viewport={'width':844,'height':390},has_touch=True,reduced_motion='reduce')
        page.set_default_timeout(15000)
        page.set_default_navigation_timeout(45000)
        errors=[]
        page.on('pageerror',lambda e: (print(e,flush=True), errors.append(str(e))))
        page.route('https://wf.test/**',route)
        page.add_init_script("let seed=54321; Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)")
        page.add_init_script("""const originalRandom=crypto.getRandomValues.bind(crypto);
          crypto.getRandomValues=array=>array.length===1 ? array.fill(200) : originalRandom(array);""")
        for pf,ef in [('cadia','emperors'),('emperors','catachan'),('catachan','cadia'),
                      ('plague','custodes'),('custodes','plague')]:
            play(page,pf,ef)
        page.evaluate("() => { crypto.getRandomValues=a=>a.fill(0) }")
        page.evaluate("document.getElementById('resetBtn').click()")
        page.wait_for_function("!document.querySelector('#arena.playing')")
        assert page.evaluate("current().s.aiFirst && current().s.energy===2 && current().s.turn===1 && current().s.playerHand.length===5")
        page.locator('[data-ui=end]').tap()
        page.wait_for_function("!document.querySelector('#arena.playing')")
        assert page.evaluate("current().s.turn===2 && current().s.energy===2")
        touch_regression(page)
        ork_art_regression(page)
        assert not errors, errors
        browser.close()
