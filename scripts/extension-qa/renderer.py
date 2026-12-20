"""Browser DOM gate when the host cannot start a native MV3 profile.
Carries requests from the actual extension UI to its actual network adapter, then a live local BFF.
Only Chrome storage, messaging, tabs and permissions are simulated; never contacts YouTube, Google or AI.
"""
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import urlopen
import json, os, sys
from playwright.sync_api import sync_playwright, expect
base=os.environ.get("KOTOBA_QA_ORIGIN","http://127.0.0.1:3355")
assert urlsplit(base).hostname in ("127.0.0.1","localhost")
ext=Path(__file__).resolve().parents[2]/"apps"/"extension"
out=Path(sys.argv[1]) if len(sys.argv)>1 else None
if out: out.mkdir(parents=True,exist_ok=True)
settings={"settings":{"serverMode":"kotoba","kotobaOrigin":base,"autoKotobaLookup":False,"panelOn":True,"selEngine":"chrome"}}
mock="""
const values=SETTINGS;
function storage(keys,callback){ const ks=Array.isArray(keys)?keys:[keys];const ret=Object.fromEntries(ks.filter(k=>k in values).map(k=>[k,values[k]]));if(callback)queueMicrotask(()=>callback(ret));return Promise.resolve(ret);}
const local={get:storage,set:async(v)=>Object.assign(values,v)};
Object.assign(window.chrome??={}, {storage:{sync:local,local:local,onChanged:{addListener(){}}},
 permissions:{request:async()=>true},tabs:{query:async()=>[]},
 runtime:{onMessage:{addListener(){}},sendMessage(m,callback){const p=m.type==='api'?window.KOTOBA_API.call(m,values.settings):Promise.resolve({ok:false});if(callback)p.then(callback);return p;}}});
""".replace("SETTINGS",json.dumps(settings))
with sync_playwright() as p:
 br=p.chromium.launch(executable_path=os.environ['CHROMIUM_BIN'],headless=True,args=['--no-sandbox','--disable-background-networking',
   '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1'])
 print('Chromium renderer started',flush=True)
 ctx=br.new_context(viewport={'width':1100,'height':780})
 browser_errors=[]
 watch='https://www.youtube.com/watch?v='
 def route(r):
  url=r.request.url
  u=urlsplit(url)
  if u.path.startswith('/__qa_transport/api/v1/'):
   assert r.request.method=='GET'
   local=base+u.path[len('/__qa_transport'):] + ('?'+u.query if u.query else '')
   with urlopen(local,timeout=12) as response: return r.fulfill(status=response.status,content_type='application/json',body=response.read())
  if url.startswith(base+'/qa-harness/'):
   part=url[len(base+'/qa-harness/'):]
   if part=='worker': return r.fulfill(status=200,content_type='text/html',body='<p>QA bridge</p>')
   if part in ['popup/popup.html','popup/popup.js','popup/popup.css','shared/server.js']:
    f=ext/part
    if f.exists(): return r.fulfill(path=f)
   return r.fulfill(status=404,body='')
  if url.startswith(base+'/api/v1/'):return r.continue_()
  if url.startswith(watch) and r.request.is_navigation_request():
   return r.fulfill(content_type='text/html;charset=utf-8',body="""<!doctype html><meta charset=utf-8><title>Bài nghe mẫu (local UI test)</title><style>body{font:20px system-ui;color:#222;background:#f6f6fa;margin:48px}video{background:#333447;width:520px;height:310px}#phrase{width:440px}</style><h1>Bài nghe · hội thoại tiếng Nhật</h1><video></video><p id=phrase>これは猫です。</p>""")
  return r.abort()
 ctx.route('**/*',route)
 bootstrap=mock+"\n"+(ext/'shared/server.js').read_text()+"\n"+(ext/'shared/server-client.js').read_text()
 # Emulate host-permitted extension GETs while retaining the real adapter's URL, privacy, and status behavior.
 bootstrap+="""
 const nativeFetch=window.fetch.bind(window);
 window.fetch=(url,options)=>{const u=new URL(url,location.origin);
 if(u.origin===values.settings.kotobaOrigin && u.pathname.startsWith('/api/v1/'))
    return nativeFetch(location.origin+'/__qa_transport'+u.pathname+u.search,options);
 throw new Error('Non-Kotoba request blocked by offline QA');
 };
 """
 ctx.add_init_script(script=bootstrap)
 popup=ctx.new_page();popup.on('pageerror',lambda err:browser_errors.append(str(err)))
 print('Opening popup',flush=True);popup.goto(base+'/qa-harness/popup/popup.html')
 print('Popup loaded',flush=True);expect(popup.locator('#health')).to_contain_text('Đã kết nối Kotoba',timeout=12000)
 popup.locator('#saveServer').click()
 print('Real popup renders local Kotoba service health; Chrome APIs simulated',flush=True)
 page=ctx.new_page();page.on('pageerror',lambda err:browser_errors.append(str(err)))
 scripts=['shared/server.js','shared/engines.js','content/select.js','content/render.js','content/content.js']
 def lesson(id):
  page.goto(watch+id)
  for js in scripts:page.add_script_tag(content=(ext/js).read_text())
  return page.locator('#cnweb-transcript-host')
 panel=lesson('K0t0baQA001')
 btn=panel.get_by_role('button',name='Tìm trên Kotoba')
 try: expect(btn).to_be_visible(timeout=7000)
 except AssertionError:
  print('UI errors:',browser_errors,'panel:',page.evaluate("document.querySelector('#cnweb-transcript-host')?.shadowRoot?.querySelector('#body')?.innerText"),flush=True);raise
 btn.click()
 row=panel.locator('.cue');expect(row).to_have_count(1)
 expect(row.locator('.ja')).to_contain_text('猫');expect(row.locator('.tr')).to_have_text('Đây là mèo.');expect(row.locator('rt')).to_have_text('ねこ')
 if out:page.screenshot(path=str(out/'01-dialog.png'))
 print('Browser click → adapter → local BFF/Nest/Postgres → dialogue, Vietnamese and furigana: passed',flush=True)
 page.locator('#phrase').click(click_count=3)
 summary=page.locator('#cnweb-select-host #hover-summary');expect(summary).to_be_visible(timeout=8000);summary.click()
 page.get_by_role('button',name='Tra từ điển Kotoba').click()
 expect(page.locator('#cnweb-select-host #analysis-rows')).to_contain_text('mèo',timeout=10000)
 if out:page.screenshot(path=str(out/'02-dictionary.png'))
 print('Real word selection → dictionary button → local BFF/Nest/Redis/Postgres → Vietnamese meaning: passed',flush=True)
 panel=lesson('K0t0baNEW01');panel.get_by_role('button',name='Tìm trên Kotoba').click()
 expect(panel).to_contain_text('Chưa có phụ đề Kotoba công khai');assert panel.get_by_text('Nhận dạng giọng nói trên server').count()==0
 print('Unknown video → graceful missing state; no paid job button: passed',flush=True)
 assert not browser_errors, browser_errors
 br.close()
