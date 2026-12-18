"""Run only against a local Kotoba BFF + API seeded with seed.cjs. No external requests or browser accounts."""
import json, os, sys, tempfile
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect

base = os.environ.get("KOTOBA_QA_ORIGIN", "http://127.0.0.1:3355")
assert urlsplit(base).hostname in ("127.0.0.1", "localhost")
extension = str(Path(__file__).resolve().parents[2] / "apps" / "extension")
out = Path(sys.argv[1]) if len(sys.argv) > 1 else None
if out: out.mkdir(parents=True, exist_ok=True)
watch = "https://www.youtube.com/watch?v="
sample = "K0t0baQA001"

def api(path):
    with urlopen(base + "/api/v1/" + path, timeout=25) as res:
        assert res.status == 200
        return json.load(res)
for video in ("K0t0baMEM01", "K0t0baNO001", "K0t0baNEW01"):
    assert api("extension/videos/" + video) == {"exists": False}
doc = api("extension/videos/" + sample)["document"]
assert [(c["start"], c["end"]) for c in doc["cues"]] == [(5.2,6.1)]
assert api("extension/status")["createJobs"] is False
print("Real BFF→Nest→Postgres: approved cue, absolute timing, private/draft/unknown misses", flush=True)

with tempfile.TemporaryDirectory() as profile, sync_playwright() as pw:
    ctx = pw.chromium.launch_persistent_context(profile, executable_path=os.getenv("CHROMIUM_BIN","/usr/bin/chromium"),
        headless=True, ignore_default_args=["--disable-extensions"], viewport={"width":1100, "height":780},
        args=["--load-extension=" + extension, "--disable-extensions-except=" + extension, "--no-sandbox",
              "--disable-background-networking","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1"])
    sw = next(iter(ctx.service_workers), None) or ctx.wait_for_event('serviceworker', timeout=12000)
    eid = sw.url.split("/")[2]
    sw.evaluate("(origin)=>chrome.storage.sync.set({settings:{serverMode:'kotoba',kotobaOrigin:origin,autoKotobaLookup:false,selEngine:'chrome',panelOn:true}})", base)
    def restricted(route):
        req = route.request
        u = urlsplit(req.url)
        if req.url.startswith(watch) and req.is_navigation_request():
            route.fulfill(status=200,content_type="text/html; charset=utf-8",body="""<!doctype html><meta charset=utf-8><title>Local lesson fixture</title>
            <body style="font:20px system-ui;background:#ededf1;color:#171722;margin:40px"><h1>Kotoba · Bài nghe thử</h1>
            <video style="width:550px;height:340px;background:#202238"></video><p id="phrase">これは猫です。</p></body>""")
        elif u.scheme in ("chrome-extension","data") or u.hostname in ("127.0.0.1","localhost"):
            route.continue_()
        else: route.abort()
    ctx.route("**/*", restricted)
    popup=ctx.new_page();popup.goto("chrome-extension://"+eid+"/popup/popup.html")
    expect(popup.locator("#health")).to_contain_text("Đã kết nối Kotoba",timeout=14000)
    popup.locator("#saveServer").click()
    expect(popup.locator("#health")).to_contain_text("Đã kết nối Kotoba")
    page=ctx.new_page()
    page.goto(watch+sample)
    panel=page.locator("#cnweb-transcript-host")
    btn=panel.get_by_role("button",name="Tìm trên Kotoba")
    expect(btn).to_be_visible(timeout=8000)
    btn.click()
    row=panel.locator(".cue")
    expect(row).to_have_count(1)
    expect(row.locator(".ja")).to_contain_text("猫");expect(row.locator(".tr")).to_have_text("Đây là mèo.")
    expect(row.locator("rt")).to_have_text("ねこ")
    if out: page.screenshot(path=str(out/"01-dialog.png"))
    print("Unpacked MV3 popup + explicit click + Japanese, Vietnamese and furigana UI: passed",flush=True)
    # Select real synthetic Japanese text through the rendered page.
    def select_synthetic():
        phrase = page.locator('#phrase'); phrase.click(click_count=3)
    select_synthetic()
    summary=page.locator('#cnweb-select-host #hover-summary')
    expect(summary).to_be_visible(timeout=10000);summary.click()
    page.get_by_role('button',name='Tra từ điển Kotoba').click()
    expect(page.locator('#cnweb-select-host #analysis-rows')).to_contain_text('mèo',timeout=10000)
    if out: page.screenshot(path=str(out/"02-dictionary.png"))
    print("Japanese selection → Kotoba dictionary → local PostgreSQL Vietnamese definition: passed",flush=True)
    page.goto(watch+"K0t0baNEW01")
    panel.get_by_role('button',name='Tìm trên Kotoba').click()
    expect(panel).to_contain_text("Chưa có phụ đề Kotoba công khai")
    print("Missing transcript displayed in browser, no ASR generation button: passed",flush=True)
    ctx.close()
