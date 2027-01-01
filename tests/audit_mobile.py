"""Regression assertions for the Fieldmark-Equal audit reproductions."""
from playwright.sync_api import sync_playwright
import json,subprocess,time,os,copy,sys
url='http://127.0.0.1:8000/'
server=subprocess.Popen([sys.executable,'-m','http.server','8000','--bind','127.0.0.1','--directory','public'],stderr=subprocess.DEVNULL)
try:
 time.sleep(.5)
 assert server.poll() is None
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.getenv('CHROME'))
  ctx=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
  dialogs=[];errors=[];traffic=[]
  def dialog(d):
   dialogs.append(d.message)
   if d.type=='prompt':d.accept('Field crops')
   else:d.accept()
  def new(context=None,legacy=None):
   p=(context or ctx).new_page()
   p.set_default_timeout(10000)
   p.clock.set_fixed_time('2026-12-07T11:30:00Z')
   p.on('dialog',dialog);p.on('pageerror',lambda e:errors.append(str(e)))
   p.on('request',lambda r:traffic.append((r.method,r.url)))
   if legacy is not None:p.add_init_script("localStorage.setItem('fieldmark-demo-v1',"+json.dumps(legacy)+")")
   p.goto(url);p.wait_for_function('navigator.serviceWorker.controller !== null')
   p.locator('main h2').wait_for()
   return p
  def wait():
   p.wait_for_function("!document.querySelector('main').inert")
  def click(t,n=0):
   p.get_by_role('button',name=t,exact=True).nth(n).click();wait()
  def mark(t='Present',n=0):
   click('Confirm class held',n);click(t)
  def check(text):
   assert text in p.locator('body').inner_text(),text
  def day(d):p.locator('[aria-label="Class date"]').fill(d)
  def choose(batch='A1',code='SEA6213'):
   p.locator('#section').select_option(batch[0]);p.locator('#batch').select_option(batch);p.locator('#sec').select_option(code);click('Generate week')
  def export():
   with p.expect_download() as result:click('Export JSON')
   return json.loads(result.value.path().read_text())
  def restore(obj):
   i=len(dialogs)
   p.locator('#file').set_input_files({'name':'demo.json','mimeType':'application/json','buffer':json.dumps(obj).encode()})
   for _ in range(50):
    p.wait_for_timeout(50)
    if len(dialogs)>i:break
   wait()
   assert len(dialogs)>i
   return dialogs[-1]
  p=new()
  choose();click('Day')
  for d,n in [('2026-09-30',0),('2026-10-01',3),('2027-02-05',3),('2027-02-06',0),('2026-12-07',4)]:
   day(d);assert p.locator('article h3').count()==n
  ctx.set_offline(True)
  q=new()
  mark();check('1 attended / 1 held')
  a,p=p,q
  click('Setup');p.locator('#target').select_option('85');wait()
  p.close();p=a;p.reload();p.locator('section').wait_for()
  check('1 attended / 1 held');check('Target 85%')
  q=new();mark('Absent');a,p=p,q
  click('Cancelled')
  check('Another tab');check('0 attended / 1 held')
  p.close();p=a;mark()
  print('PASS simultaneous disjoint edits and conflict rejection')
  click('Setup')
  original=export()
  click('Day');click('Week');click('Edit');p.locator('form [name=time]').fill('09:30');click('Save changes')
  click('Day')
  assert p.locator('article').filter(has_text='Crop Production').count()==1
  check('09:15–11:15')
  click('Week');p.locator('#manager summary').click();click('Rename')
  click('Progress');check('Field crops')
  assert '1/1' in p.locator('article').filter(has_text='Field crops').inner_text()
  click('History');check('Crop Production');click('Clear mark')
  click('Day');check('09:15–11:15');check('Crop Production');check('0 held')
  day('2026-12-14');check('09:30–11:15');check('Field crops')
  print('PASS stable historical occurrence, rename, correction, later weekly change')
  click('Week')
  p.locator('form [name=subject]').fill('Overlapping session')
  p.locator('form [name=time]').fill('10:00');p.locator('form [name=end]').fill('10:45')
  click('Add class')
  assert 'Overlapping' in dialogs[-1]
  click('Day');day('2026-12-10')
  p.locator('#extra summary').click()
  p.locator('#extra [name=subject]').fill('Demo workshop')
  p.locator('#extra [name=time]').fill('14:45')
  click('Save one-off')
  click('Setup');choose('A2')
  assert 'exception on 2026-12-10' in dialogs[-1]
  click('Day');check('Demo workshop')
  day('2026-09-28')
  p.locator('#extra summary').click()
  p.locator('#extra [name=subject]').fill('Pre-term extra')
  p.locator('#extra [name=time]').fill('09:15')
  click('Save one-off');check('Pre-term extra')
  print('PASS collision rejection, reschedule exception protection, out-of-term extra')
  p.reload();p.locator('section').wait_for()
  p.clock.set_fixed_time('2026-12-08T05:00:00Z')
  p.evaluate("window.dispatchEvent(new Event('focus'))")
  assert p.locator('[aria-label="Class date"]').input_value()=='2026-12-08'
  day('2026-12-01')
  p.clock.set_fixed_time('2026-12-09T05:00:00Z')
  p.evaluate("window.dispatchEvent(new Event('focus'))")
  assert p.locator('[aria-label="Class date"]').input_value()=='2026-12-01'
  print('PASS rollover and retained backfill')
  click('Setup')
  obj=copy.deepcopy(original)
  r=obj['groups']['3-A']['slots'][0]
  item={'name':r['name'],'cid':r['cid'],'credits':3,'p':4,'a':1}
  obj['groups']['3-A']['base']=[item,item]
  assert 'Duplicate' in restore(obj)
  bad=copy.deepcopy(original);bad['version']=33
  assert 'Invalid' in restore(bad)
  stale=new()
  assert 'Replace' in restore(original)
  a,p=p,stale
  click('Setup');p.locator('#target').select_option('73');wait()
  check('Another tab')
  p.close();p=a
  assert export()==original
  click('Undo last restore');click('Day');day('2026-09-28');check('Pre-term extra')
  click('Setup');restore(original)
  print('PASS valid restore, duplicate rejection, undo and stale-tab restore isolation')
  for w in [320,360,390]:
   p.set_viewport_size({'width':w,'height':740})
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
   assert p.evaluate('''()=>[...document.querySelectorAll('input,select')].every(x=>x.labels.length||x.ariaLabel)''')
  click('Day')
  day('2026-12-07')
  assert p.get_by_role('button',name='Clear mark').first.bounding_box()['height']>=44
  p.locator('#extra summary').click()
  assert p.evaluate('''()=>[...document.querySelectorAll('#extra input,#extra select')].every(x=>x.labels.length||x.ariaLabel)''')
  p.close();p=new();check('1 attended / 1 held')
  p.goto(url+'?source=demo');p.locator('section').wait_for();check('1 attended / 1 held')
  print('PASS labelled controls, small screen width, offline reopen and safe query')
  ctx.set_offline(False)
  # Simulate malformed legacy JSON and unreadable versioned data in synthetic profiles only.
  c=browser.new_context()
  p=new(c,'invalid test JSON');check('Recover your data')
  with p.expect_download() as recovery:click('Download original')
  assert recovery.value.path().read_text()=='invalid test JSON'
  restore(original);click('Day');check('1 attended / 1 held')
  p.evaluate("""async()=>{const db=await new Promise(ok=>{const r=indexedDB.open('fieldmark-2:demo');r.onsuccess=()=>ok(r.result)})
   await new Promise(ok=>{const tx=db.transaction('data','readwrite');tx.objectStore('data').put({rev:1,epoch:'test',data:{bad:true}},'current');tx.oncomplete=ok});db.close()}""")
  p.reload();p.locator('main h2').wait_for();check('Recover your data')
  restore(original);click('Day');check('1 attended / 1 held')
  # Throw a one-shot quota failure in this disposable profile.
  p.evaluate("""()=>{const original=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...args){
    IDBObjectStore.prototype.put=original; throw new DOMException('Synthetic storage failure','QuotaExceededError')
  }}""")
  mark('Absent')
  assert 'Storage full' in dialogs[-1]
  check('1 attended / 1 held')
  p.reload();p.locator('section').wait_for();check('1 attended / 1 held')
  print('PASS failed storage write leaves saved counts intact')
  assert not [(m,u) for m,u in traffic if m!='GET' or not u.startswith(url)]
  assert not errors,errors
  print('PASS recovery, raw export and no off-origin attendance requests')
  browser.close()
finally:server.terminate();server.wait()
