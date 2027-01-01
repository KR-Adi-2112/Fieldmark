from playwright.sync_api import sync_playwright
import subprocess,time,tempfile
server=subprocess.Popen(['python','-m','http.server','8391','--bind','127.0.0.1','--directory','public'],stderr=subprocess.DEVNULL)
try:
 time.sleep(.5)
 with sync_playwright() as pw,tempfile.TemporaryDirectory() as tmp:
  b=pw.chromium.launch(executable_path=__import__('os').getenv('CHROME'))
  c=b.new_context(viewport={'width':360,'height':760},has_touch=True)
  p=c.new_page()
  p.set_default_timeout(10000)
  errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
  p.on('dialog',lambda d:d.accept())
  p.clock.set_fixed_time("2026-12-10T10:00:00Z")
  p.goto('http://127.0.0.1:8391/')
  p.wait_for_function('navigator.serviceWorker.controller !== null')
  c.set_offline(True)
  p.reload()
  def tap(t):p.get_by_role('button',name=t,exact=True).first.tap()
  def check(t):
   assert t in p.locator('body').inner_text(),t
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
  def pick(batch,sec):
   p.locator('#section').select_option(batch[0])
   assert p.locator('#batch option').all_text_contents()==['Choose batch',batch[0]+'1',batch[0]+'2']
   p.locator('#batch').select_option(batch)
   p.locator('#sec').select_option(sec)
   tap('Generate week')
   check('Weekly timetable')
   assert p.get_by_role('button',name='Edit',exact=True).count()==20
  check('Build your week')
  pick('A1','SEA6213');check('Soil Health Clinic')
  for width in (320,360,390,430):
   p.set_viewport_size({'width':width,'height':844});check('Weekly timetable')
   p.locator('#weekly').scroll_into_view_if_needed()
   assert p.evaluate('''()=>{
    const boxes=[...document.querySelectorAll('#weekly input,#weekly select,#weekly button')].map(x=>x.getBoundingClientRect());
    return boxes.length===6 && boxes.every((a,i)=>a.height>=44 && boxes.slice(0,i).every(b=>
      Math.max(b.left-a.right,a.left-b.right,b.top-a.bottom,a.top-b.bottom)>=10))
     && [...document.querySelectorAll('nav button')].every(x=>x.getBoundingClientRect().height>=44&&x.scrollWidth<=x.clientWidth)
   }'''),width
   if width==390 and __import__('os').getenv('FIELD_CAPTURE'):
    p.screenshot(path=__import__('os').getenv('FIELD_CAPTURE')+'/week.png')
  print('PASS 320, 360, 390, 430 px timetable spacing, tap targets and six-tab navigation')
  p.set_viewport_size({'width':360,'height':760})
  tap('Day')
  p.locator('[type=date]').first.fill('2026-10-05')
  check('0 held');assert not p.get_by_role('button',name='Present',exact=True).count()
  tap('Confirm class held');check('0 held');tap('Present');check('100%')
  check('09:15–11:15 · Practical');check('11:30–12:30 · Theory')
  p.get_by_role('button',name='Confirm class held',exact=True).nth(1).tap();tap('Absent');check('1 attended / 2 held');check('50%')
  p.get_by_role('button',name='Clear mark',exact=True).nth(1).tap();check('1 attended / 1 held')
  tap('Confirm class held');tap('Absent');check('Attend next 4')
  tap('Cancelled');check('0 held')
  tap('Confirm class held');tap('Present');tap('Week');tap('Edit')
  p.locator('[name=subject]').fill('Updated')
  tap('Save changes');check('Updated')
  tap('History');check('Crop Production')
  tap('Progress');check('Practical · 100%')
  tap('Past');check('Past attendance')
  p.locator('#past [name=cutoff]').fill('2026-10-04')
  row=p.locator('#past fieldset').first
  row.locator('[name=held]').fill('4');check('your missed count')
  row.locator('[name=missed]').fill('0');check('5 / 5 held')
  if __import__('os').getenv('FIELD_CAPTURE'):p.screenshot(path=__import__('os').getenv('FIELD_CAPTURE')+'/past.png')
  tap('Save past attendance');check('5 attended');tap('Setup');check('Local backup')
  with p.expect_download() as d:tap('Export JSON')
  path=tmp+'/backup.json'
  d.value.save_as(path)
  pick('C2','SEA6212');check('Horticulture Nursery Management')
  tap('History');check('Crop Production')
  tap('Setup')
  p.locator('#file').set_input_files(path)
  p.wait_for_function("document.querySelector('#batch').value==='A1'")
  p.reload();check('100%')
  tap('History');tap('Clear mark');check('No marks yet')
  tap('Day');p.locator('[type=date]').first.fill('2026-10-05');tap('Reschedule');p.locator('#extra [name=time]').fill('07:00');p.locator('#extra [name=end]').fill('08:00');tap('Save one-off');check('One-off');check('4 attended / 4 held');tap('Confirm class held');tap('Absent');check('4 attended / 5 held')
  tap('Week');p.locator('summary').first.tap();tap('Down');check('Manage subjects')
  assert not errors,errors
  print('Offline mobile flow passed')
  b.close()
finally:server.terminate()
