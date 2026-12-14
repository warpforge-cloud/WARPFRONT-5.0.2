"""Check the new factions in real Cloudflare rooms using isolated browser contexts."""
import os
import sys
from shutil import which

from playwright.sync_api import sync_playwright

urls = sys.argv[1:] or ['http://127.0.0.1:8797'] * 2
trace = """const fetchRoom = window.fetch;
window.fetch = async (...args) => {
  const response = await fetchRoom(...args);
  if (response.ok && args[0] === '/room') {
    const data = await response.clone().json();
    if (data.state) window.latestRoom = data;
  }
  return response;
};"""
with sync_playwright() as p:
    proxy = os.environ.get('HTTPS_PROXY') if urls[0].startswith('https:') else None
    browser = p.chromium.launch(executable_path=which('chromium'),
                                proxy={'server': proxy} if proxy else None)
    contexts = [browser.new_context(viewport={'width': 1280, 'height': 720},
                                    ignore_https_errors=True, reduced_motion='reduce'),
                browser.new_context(**p.devices['Pixel 7'], ignore_https_errors=True,
                                    reduced_motion='reduce')]
    if 'floot.app' in urls[1]:
        contexts[1].route('https://warpfront-orks-free.zzq727815.workers.dev/**',
                          lambda route: route.abort('connectionreset'))
    pages = [ctx.new_page() for ctx in contexts]
    errors = []
    for page, url in zip(pages, urls):
        page.set_default_timeout(20000)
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
    for page, faction, leader in ((a, 'angels', 'azrael'), (b, 'inner', 'belial')):
        page.get_by_label('派系').select_option(faction)
        page.wait_for_function('leader => !!document.querySelector("option[value=" + leader + "]")', arg=leader)
        page.get_by_label('指挥官').select_option(leader)
        page.wait_for_function('leader => document.querySelector("[aria-label=指挥官]").value === leader', arg=leader)
        page.locator('[data-room=ready]').click()
        page.wait_for_function(
            "!document.querySelector('#wf-room').open || !!document.querySelector('#wf-room select:disabled')"
        )
    for page, faction in ((a, 'angels'), (b, 'inner')):
        page.wait_for_selector('#arena[data-zone=' + faction + ']')
        ready = """async () => {
          const {CARDS, LEGION_POOLS}=window.WARPFRONT_45;
          const ids=Object.values(LEGION_POOLS).flat();
          const art=ids.map(id=>WFLegionArt.card(CARDS[id]));
          if(new Set(art.map(a=>a.image+' '+a.position)).size!==60)return false;
          const image=path=>{const img=new Image();img.src=path;return img.decode();};
          await Promise.all(['lion','azrael','belial'].map(id=>image(WFLegionArt.commander(id).path)));
          return [0,1,2,3,4].every(i=>document.documentElement.style.getPropertyValue('--legion-deck-'+i).includes('blob:'));
        }"""
        page.wait_for_function(ready)
    active = a if a.locator('[data-ui=end]').is_enabled() else b
    active.locator('[data-ui=end]').click()
    for page in pages:
        page.wait_for_function("!document.querySelector('#arena.playing') && !document.querySelector('[data-ui=end]').textContent.includes('同步中')")
    b.reload(wait_until='domcontentloaded')
    b.wait_for_selector('#arena[data-zone=inner]')
    assert b.evaluate("JSON.parse(sessionStorage.getItem('wf.room.v1')).code") == code
    assert not errors, errors
    a.on('dialog', lambda d: d.accept())
    a.locator('.wf-menu').click()
    a.locator('#arena [data-room=leave]').click()
    b.wait_for_function("!sessionStorage.getItem('wf.room.v1')")
    print('Two browsers: custom factions, all card art and portraits, end turn, reload and room close passed.')
