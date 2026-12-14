"""Run with Playwright against a local 'wrangler dev' Worker."""
import sys
from collections import Counter
from shutil import which
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8795'
if urlparse(URL).hostname not in ('localhost', '127.0.0.1', '::1'):
    raise SystemExit('Run fault injection against a local Worker.')

TRACE = """const roomFetch=window.fetch;
AbortSignal.timeout=undefined;
window.fetch=async (...args)=>{
  const reply=await roomFetch(...args);
  if(reply.ok&&new URL(args[0],location.href).pathname==='/room'){
    const data=await reply.clone().json();
    if(data.state)window.latestRoom=data;
  }
  return reply;
};"""

def session(page):
    return page.evaluate("JSON.parse(sessionStorage.getItem('wf.room.v1'))")

def wait_synced(page, rev):
    page.wait_for_function(
        "rev=>window.latestRoom?.rev===rev&&!document.querySelector('#arena.playing')"
        "&&document.querySelector('[data-ui=end]')?.textContent!=='正在重连'",
        arg=rev,
    )

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=which('chromium'))
    desktop = browser.new_page(viewport={'width': 1280, 'height': 720}, reduced_motion='reduce')
    phone = browser.new_page(**p.devices['Pixel 7'], reduced_motion='reduce')
    pages = [desktop, phone]
    errors = []
    for page in pages:
        page.set_default_timeout(12000)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.add_init_script(TRACE)
        page.goto(URL)
        page.locator('.wf-online').click()
    desktop.locator('[data-room=create]').click()
    desktop.wait_for_selector('#wf-room select')
    code = desktop.locator('#wf-room h2').inner_text()
    phone.get_by_label('房间码').fill(code)
    phone.locator('[data-room=join]').click()
    phone.wait_for_selector('#wf-room select')
    for page in pages:
        page.locator('[data-room=ready]').click()
    for page in pages:
        wait_synced(page,0)
    actor, other = (desktop,phone) if desktop.evaluate('latestRoom.mine') else (phone,desktop)
    saved = session(actor)
    assert saved['code'] == code

    faults = Counter()
    delivered = {'drop_poll': True, 'drop_end': False}

    def intercept(route):
        action = route.request.post_data_json['type']
        faults[action] += 1
        if action == 'poll' and delivered['drop_poll']:
            delivered['drop_poll'] = False
            return route.fulfill(status=503,json={'closed':'暂时不可用'})
        if action == 'resume' and faults[action] == 1:
            return route.fulfill(status=429,json={'error':'暂时限流'})
        if action == 'resume' and faults[action] == 2:
            return route.abort('internetdisconnected')
        if action == 'end' and delivered['drop_end']:
            delivered['drop_end'] = False
            committed = route.fetch()
            assert committed.ok and committed.json()['rev'] == 1
            return route.fulfill(status=502,content_type='text/html',body='Lost reply')
        return route.continue_()

    actor.route('**/room',intercept)
    actor.wait_for_function("document.querySelector('[data-ui=end]')?.textContent==='正在重连'")
    assert session(actor) == saved
    wait_synced(actor,0)
    assert faults['resume'] >= 3
    assert session(actor) == saved

    delivered['drop_end'] = True
    actor.locator('[data-ui=end]').click()
    wait_synced(other,1)
    wait_synced(actor,1)
    assert faults['end'] == 1
    assert session(actor) == saved
    assert actor.evaluate('latestRoom.mine') is False
    other.on('dialog',lambda d:d.accept())
    other.locator('.wf-menu').click()
    other.locator('#arena [data-room=leave]').click()
    actor.wait_for_function("!sessionStorage.getItem('wf.room.v1')")
    assert not errors, errors
    print('Cloudflare D1: 503, 429, lost command acknowledgement, resume, and genuine close passed')
