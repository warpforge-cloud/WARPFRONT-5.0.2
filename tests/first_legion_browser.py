"""Check the new factions in real Cloudflare rooms using isolated browser contexts."""
import os
import sys
from shutil import which

from playwright.sync_api import sync_playwright

twin = '--twin' in sys.argv
urls = [arg for arg in sys.argv[1:] if arg != '--twin'] or ['http://127.0.0.1:8797'] * 2
if len(urls) == 1:
    urls *= 2
trace = """const fetchRoom = window.fetch;
window.fetch = async (...args) => {
  const response = await fetchRoom(...args);
  if (response.ok && ['/room', '/_api/warpfront-free-room'].includes(args[0])) {
    const data = await response.clone().json();
    if (data.players) window.chosen = data.players[data.seat];
    if (data.state) window.latestRoom = data;
  }
  return response;
};"""
with sync_playwright() as p:
    proxy = os.environ.get('HTTPS_PROXY') if urls[0].startswith('https:') else None
    browser = p.chromium.launch(executable_path=which('chromium'),
                                proxy={'server': proxy} if proxy else None)
    phone_engine = browser
    phone_device = 'Pixel 7'
    if os.environ.get('WF_WEBKIT'):
        phone_engine = p.webkit.launch(executable_path=os.environ['WF_WEBKIT'])
        phone_device = 'iPhone 13'
    contexts = [browser.new_context(viewport={'width': 1280, 'height': 720},
                                    ignore_https_errors=True, reduced_motion='reduce'),
                phone_engine.new_context(**p.devices[phone_device], ignore_https_errors=True,
                                    reduced_motion='reduce')]
    if 'floot.app' in urls[1]:
        contexts[1].route('https://warpfront-orks-free.zzq727815.workers.dev/**',
                          lambda route: route.abort('connectionreset'))
    pages = [ctx.new_page() for ctx in contexts]
    errors = []
    for page, url in zip(pages, urls):
        page.set_default_timeout(45000 if url.startswith("https:") else 30000)
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script(trace)
        assert page.goto(url, wait_until='domcontentloaded').ok
        page.locator('.wf-online').click()
    a, b = pages
    a.locator('[data-room=create]').click()
    a.wait_for_selector('#wf-room select')
    code = a.locator('#wf-room h2').inner_text()
    b.get_by_label('房间码').fill(code)
    b.locator('[data-room=join]').click()
    b.wait_for_selector('#wf-room select')
    picks = (((a, 'custodes', 'veyra'), (b, 'plague', 'rotArchitect')) if twin else
             ((a, 'angels', 'azrael'), (b, 'inner', 'belial')))
    for page, faction, leader in picks:
        assert page.get_by_label('派系').locator('option').count() == 8
        page.get_by_label('派系').select_option(faction)
        page.wait_for_function('f => window.chosen?.faction === f', arg=faction)
        page.wait_for_function('leader => !!document.querySelector("option[value=" + leader + "]")', arg=leader)
        page.get_by_label('指挥官').select_option(leader)
        page.wait_for_function('id => window.chosen?.leader === id', arg=leader)
        page.wait_for_function('leader => document.querySelector("[aria-label=指挥官]").value === leader', arg=leader)
        page.locator('[data-room=ready]').click()
        page.wait_for_function(
            "!document.querySelector('#wf-room').open || !!document.querySelector('#wf-room select:disabled')"
        )
    for page, faction, leader in picks:
        page.wait_for_selector('#arena[data-zone=' + faction + ']')
        page.wait_for_function('id=>window.latestRoom?.state.playerCommander===id', arg=leader)
        assert page.evaluate("latestRoom.state.enemyHand.every(c=>c===null) && latestRoom.state.enemyDeck.every(c=>c===null)")
        ready = """async () => {
          const {CARDS, LEGION_POOLS}=window.WARPFRONT_45;
          const ids=Object.values(LEGION_POOLS).flat();
          const art=ids.map(id=>WFLegionArt.card(CARDS[id]));
          if(new Set(art.map(a=>a.image+' '+a.position)).size!==120)return false;
          const image=path=>{const img=new Image();img.src=path;return img.decode();};
          await Promise.all(['lion','azrael','belial','plagueMarshal','bellAbbot','rotArchitect','helian','veyra','seviro'].map(id=>image(WFLegionArt.commander(id).path)));
          return [0,1,2,3,4,5,6,7,8,9].every(i=>document.documentElement.style.getPropertyValue('--legion-deck-'+i).includes('blob:'));
        }"""
        page.wait_for_function(ready)
    assert a.evaluate('latestRoom.mine') != b.evaluate('latestRoom.mine')
    assert sorted(page.evaluate('latestRoom.state.playerHand.length') for page in pages) == [3, 4]
    active = a if a.locator('[data-ui=end]').is_enabled() else b
    active.locator('[data-ui=end]').click()
    for page in pages:
        page.wait_for_function("latestRoom.rev===1 && !document.querySelector('#arena.playing') && !document.querySelector('[data-ui=end]').textContent.includes('同步中')")
    b.reload(wait_until='domcontentloaded')
    b.wait_for_selector('#arena[data-zone=' + picks[1][1] + ']')
    b.wait_for_function('window.latestRoom?.rev===1')
    assert b.evaluate('latestRoom.state.playerCommander') == picks[1][2]
    assert b.evaluate("JSON.parse(sessionStorage.getItem('wf.room.v1')).code") == code
    assert not errors, errors
    a.on('dialog', lambda d: d.accept())
    a.locator('.wf-menu').click()
    a.locator('#arena [data-room=leave]').click()
    b.wait_for_function("!sessionStorage.getItem('wf.room.v1')")
    print(phone_device, 'Two browsers: custom factions, all card art and portraits, end turn, reload and room close passed.')
