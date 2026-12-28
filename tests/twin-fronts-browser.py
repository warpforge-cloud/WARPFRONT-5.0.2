"""Run a local match over WebSocket, or use --worker http://127.0.0.1:8787
to exercise the built site with an already running local Wrangler + D1 instance.
"""
import argparse
import os
import re
from collections import Counter
from pathlib import Path
from shutil import which
from subprocess import PIPE, Popen

from playwright.sync_api import sync_playwright

from online import check, root, trace, wait

# Observe the game's own JSON reads. Ignore unchanged polls and transport errors.
HTTP_TRACE = """
const roomFetch = window.fetch;
window.fetch = async (...args) => {
    const response = await roomFetch(...args);
    if (args[0] === '/room' && response.ok) {
        const read = response.json.bind(response);
        response.json = async () => {
            const data = await read();
            if (data.state) {
                window.snap = data;
                if (JSON.parse(args[1].body).type === 'resume') window.resumed = true;
            } else if (data.players) {
                window.chosen = data.players[data.seat];
            }
            if (data.error) window.err = data.error;
            return data;
        };
    }
    return response;
};
"""


def local_worker(value):
    match = re.fullmatch(r"http://(?:127\.0\.0\.1|localhost):([0-9]{1,5})/?", value)
    if not match or not 0 < int(match[1]) < 65536:
        raise argparse.ArgumentTypeError("Use http://127.0.0.1:PORT or http://localhost:PORT")
    return value.rstrip("/")


def press(page, selector):
    if page.viewport_size["width"] < 1000:
        page.tap(selector)
    else:
        page.click(selector)


def choose(page, army, commander):
    page.get_by_label("派系").select_option(army)
    page.wait_for_function("id=>!window.RoomTransport || window.chosen?.faction===id", arg=army)
    page.wait_for_selector(f'[aria-label=指挥官] option[value={commander}]', state="attached")
    assert page.locator('[aria-label=指挥官] option').count() == 3
    page.get_by_label("指挥官").select_option(commander)
    page.wait_for_function("id=>!window.RoomTransport || window.chosen?.leader===id", arg=commander)
    page.wait_for_function("id=>document.querySelector('[aria-label=指挥官]').value===id", arg=commander)
    press(page, "[data-room=ready]")
    page.wait_for_function("!document.querySelector('#wf-room').open || !!document.querySelector('#wf-room select:disabled')")


def commit(page, opponent, selector):
    rev = page.evaluate("snap.rev")
    press(page, selector)
    wait(page, "snap.rev>v||window.err", rev)
    assert not page.evaluate("window.err"), page.evaluate("window.err")
    assert page.evaluate("snap.rev") == rev + 1
    return check(page, opponent)


def interrupt_worker(mobile, url):
    # The first poll and first resume both fail. A temporary HTTP 503 must
    # never invalidate the seat, even when the body resembles a room closure.
    endpoint = local_worker(url) + "/room"
    faults = ["poll", "resume"]

    def transient(route):
        if faults and route.request.post_data_json["type"] == faults[0]:
            faults.pop(0)
            route.fulfill(status=503, json={"closed": "临时服务错误"})
        else:
            route.continue_()

    mobile.evaluate("window.resumed=false")
    mobile.route(endpoint, transient)
    try:
        wait(mobile, "window.resumed && snap.players.every(p=>p.online)")
        assert not faults, faults
    finally:
        mobile.unroute(endpoint, transient)


def reconnect(desktop, mobile, worker):
    # Disconnect after the two targeted effects. Both armor and pending
    # silence, the private hand, energy and turn ownership must survive.
    before = mobile.evaluate("snap")
    saved = mobile.evaluate("sessionStorage.getItem('wf.room.v1')")
    assert saved
    if worker:
        interrupt_worker(mobile, worker)
    else:
        mobile.evaluate("sock.close()")
        desktop.wait_for_function("window.sawOffline")
        for page in (desktop, mobile):
            wait(page, "snap.players.every(p=>p.online) && sock.readyState===1")
    assert mobile.evaluate("sessionStorage.getItem('wf.room.v1')") == saved
    check(desktop, mobile)
    mobile.reload()
    wait(mobile, "snap.players.every(p=>p.online)")
    wait(desktop, "snap.players.every(p=>p.online)")
    after = mobile.evaluate("snap")
    for key in ("code", "seat", "rev", "mine", "state"):
        assert before[key] == after[key], key
    check(mobile, desktop)
    print("Verified both leader targets and restored the same seat at revision", after["rev"], flush=True)


def commander(page, opponent, state):
    allied = state["playerCommander"] == "rotArchitect"
    side, key = ("p", "playerUnits") if allied else ("e", "enemyUnits")
    press(page, "[data-piece=pcommander]")
    label = "污秽修复" if allied else "寂静敕令"
    assert label in page.locator(".wf-cast").inner_text()
    press(page, ".wf-cast")
    targets = page.locator(".wf-piece.legal").evaluate_all("els=>els.map(x=>x.dataset.piece)")
    assert targets and all(x.startswith(side) and x[1:].isdigit() for x in targets), targets
    old = max((u for u in state[key] if side + str(u["uid"]) in targets),
              key=lambda u: u["armor"] + u["hp"])
    piece = f'[data-piece={side}{old["uid"]}]'
    new = commit(page, opponent, piece + ".legal")
    assert new["playerCmdSkillUsed"] and new["energy"] == state["energy"] - 2
    assert not page.locator("[data-piece=pcommander] .wf-skill").count()
    target = next(u for u in new[key] if u["uid"] == old["uid"])
    if allied:
        assert target["armor"] == old["armor"] + 2
    else:
        assert target["legionSealPending"]
        assert target["armor"] + target["hp"] < old["armor"] + old["hp"]
        assert "封印" in page.locator(piece).inner_text()
    return new


def match(browser, url, worker):
    errors = []
    desktop = browser.new_page(viewport=dict(width=1366, height=768), reduced_motion="reduce")
    mobile = browser.new_page(viewport=dict(width=844, height=390), reduced_motion="reduce",
                              is_mobile=True, has_touch=True)
    for page in (desktop, mobile):
        page.set_default_timeout(15000)
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.add_init_script(HTTP_TRACE if worker else trace)
        assert page.goto(url).ok
        assert page.url.rstrip("/") == url and page.evaluate("!!window.RoomTransport") == bool(worker)
        press(page, "#arena:not(.playing) .wf-online")
    press(desktop, "[data-room=create]")
    code = desktop.locator("#wf-room:has(select) h2").inner_text()
    assert len(code) == 6 and code.isdigit()
    mobile.get_by_label("房间码").fill(code)
    press(mobile, "[data-room=join]")
    mobile.wait_for_selector("#wf-room select")
    choose(desktop, "custodes", "veyra")
    choose(mobile, "plague", "rotArchitect")
    for page, zone, name in ((desktop, "custodes", "维拉"), (mobile, "plague", "赫斯克")):
        wait(page)
        page.wait_for_selector(f"#arena[data-zone={zone}]")
        assert name in page.locator("[data-piece=pcommander]").inner_text()
        assert page.evaluate("snap.state.playerHand.every(id=>CARDS[id].faction===snap.state.playerFaction)")
        assert page.evaluate("snap.state.playerHand.length===(snap.mine?3:4) && snap.state.energy===(snap.mine?1:2)")
        assert page.evaluate("!('enemyDrawQuota' in snap.state || 'enemyLegionCards' in snap.state)")
    check(desktop, mobile)
    print("Lobby and opening hands verified. First to act:",
          "desktop" if desktop.evaluate("snap.mine") else "touch", flush=True)
    counts = Counter()
    shots = os.environ.get('WF_SHOTS')
    most_units = 0
    for _ in range(80):
        p, q = (desktop, mobile) if desktop.evaluate("snap.mine") else (mobile, desktop)
        s = check(p, q)
        if min(s["playerHP"], s["enemyHP"]) <= 0:
            break
        assert q.is_disabled("[data-ui=end]") and p.is_enabled("[data-ui=end]")
        # Let the plague player protect a unit before the opposing leader seals it.
        leader = s["playerCommander"]
        if not counts[leader] and (leader == "rotArchitect" or counts["rotArchitect"]):
            if p.locator("[data-piece=pcommander] .wf-skill").count():
                s = commander(p, q, s)
                counts[leader] += 1
                if leader == "veyra":
                    reconnect(desktop, mobile, worker)
        while len(s["playerUnits"]) < 6:
            i = p.evaluate("""() => snap.state.playerHand.findIndex((id,i)=>
                CARDS[id].kind!=='tactic' && document.querySelector('[data-hand="'+i+'"].payable'))""")
            if i < 0:
                break
            press(p, f"[data-hand='{i}']")
            s = commit(p, q, "[data-ui=play]")
            counts[s["playerFaction"]] += 1
        occupancy = len(s["playerUnits"]) + len(s["enemyUnits"])
        if shots and counts['veyra'] and occupancy > most_units:
            most_units = occupancy
            folder = Path(shots)
            folder.mkdir(parents=True, exist_ok=True)
            for client, army in ((desktop, 'custodes'), (mobile, 'plague')):
                client.screenshot(path=folder / f'{army}.png')
        if counts["veyra"]:
            for actor in p.locator(".wf-piece.ready").evaluate_all("els=>els.map(x=>x.dataset.piece)"):
                if min(s["playerHP"], s["enemyHP"]) <= 0:
                    break
                press(p, f"[data-piece={actor}]")
                mode = "远程" if p == mobile else "近战"
                press(p, f"[data-ui=attack][data-mode={mode}]")
                target = ".wf-chief.legal" if p.locator(".wf-chief.legal").count() else ".wf-unit.legal"
                s = commit(p, q, target)
                counts[mode] += 1
        if min(s["playerHP"], s["enemyHP"]) <= 0:
            break
        commit(p, q, "[data-ui=end]")
        counts["turn"] += 1
        if counts["turn"] % 10 == 0:
            print("Completed turns:", counts["turn"], "actions:", p.evaluate("snap.rev"), flush=True)
    assert min(s["playerHP"], s["enemyHP"]) <= 0, counts
    results = [page.locator(".wf-cover h2").inner_text() for page in (desktop, mobile)]
    assert set(results) == {"战役胜利", "战役失败"} or max(s["playerHP"], s["enemyHP"]) <= 0
    assert all(counts[k] for k in ("custodes", "plague", "veyra", "rotArchitect", "近战", "远程")), counts
    press(desktop, "[data-room=leave]")
    desktop.wait_for_selector(".wf-online")
    mobile.wait_for_selector("#wf-room[open]")
    assert not errors, errors
    print("Custodes desktop vs Death Guard mobile, reconnect + reload", results, dict(counts))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--worker", type=local_worker, help="Origin of a local Cloudflare development server")
    worker = parser.parse_args().worker
    server = None
    try:
        url = worker
        if not worker:
            env = dict(os.environ, HOST="127.0.0.1", PORT="0", DB_PATH=":memory:")
            server = Popen(["node", "server/main.mjs"], cwd=root, stdout=PIPE, env=env)
            line = server.stdout.readline()
            if not line:
                raise RuntimeError("Local server failed to start")
            port = int(line.split()[-1])
            url = f"http://127.0.0.1:{port}"
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=which("chromium"))
            match(browser, url, worker)
            browser.close()
    finally:
        if server:
            server.terminate()
            server.wait()
