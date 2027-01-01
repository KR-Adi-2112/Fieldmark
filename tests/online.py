"""Production UI + real SDK + local SQL. Intercept all external HTTP, simulate OTP only."""
from playwright.sync_api import sync_playwright
import os,sys,subprocess,json,time,datetime,pathlib,shutil,tempfile,zipfile,re
from contextlib import ExitStack
from functools import partial
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
HOST="https://fieldmarktestproject.supabase.co"
URL="http://127.0.0.1:8432/"
def ident(n):return "00000000-0000-4000-8000-"+str(n).zfill(12)
def session(n):
 return dict(access_token="test-session-"+str(n),refresh_token="test-renew-"+str(n),expires_in=3600,expires_at=int(time.time())+3600,token_type="bearer",user=dict(id=ident(n),email=f'test{n}@example.invalid',aud="authenticated",role="authenticated",app_metadata={},user_metadata={}))
class Local(SimpleHTTPRequestHandler):
 def log_message(self,*args):pass
 def end_headers(self):
  self.send_header('Content-Security-Policy',"default-src 'self'; connect-src 'self' "+HOST+"; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
  super().end_headers()
errors=[];sent=[];rpc_calls=[]
def route(r):
 req=r.request
 if req.url.startswith(URL):return r.continue_()
 if not req.url.startswith(HOST+'/'):
  errors.append('Unexpected network destination '+req.url)
  return r.abort()
 path=req.url[len(HOST):].split('?')[0]
 data=req.post_data_json if req.post_data else {}
 sent.append((path,data))
 headers={'Access-Control-Allow-Origin':URL[:-1],'Access-Control-Allow-Headers':'*','Content-Type':'application/json'}
 def reply(content,status=200):r.fulfill(status=status,headers=headers,body=json.dumps(content))
 if req.method=='OPTIONS':return reply({})
 if path=='/auth/v1/otp':return reply({})
 if path=='/auth/v1/verify':
  if data.get('token')!='123456':return reply({'message':'Bad code'},400)
  return reply(session(int(data['email'][4])))
 if path=='/auth/v1/logout':return reply({})
 if path=='/auth/v1/token':return reply(session(int(data['refresh_token'][-1])))
 if path=='/rest/v1/rpc/fieldmark':
  auth=req.headers.get('authorization','')
  if not auth.lower().startswith('bearer test-session-'):return reply({'message':'missing session'},401)
  n=int(auth[-1]);rpc_calls.append((n,data['op']))
  proc.stdin.write(json.dumps(dict(n=n,**data))+'\n');proc.stdin.flush()
  resp=json.loads(proc.stdout.readline())
  if 'error' in resp:return reply({'code':resp['error'],'message':resp['message']},403 if resp['error']=='42501' else 400)
  return reply(resp['data'])
 errors.append('Unexpected path '+path);return r.abort()
def poll(page,expression):
 for _ in range(100):
  if page.evaluate(expression):return
  page.wait_for_timeout(100)
 raise RuntimeError(expression)
def click(p,t,i=0):p.get_by_role('button',name=t,exact=True).nth(i).click()
def expect(p,text):p.get_by_text(text,exact=False).first.wait_for(state='visible')
def create(n):
 c=b.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True)
 c.route('**/*',route)
 p=c.new_page();p.set_default_timeout(10000)
 p.on('pageerror',lambda e:errors.append(str(e)))
 def dialog(d):
  print('dialog',d.message[:80])
  d.accept()
 p.on('dialog',dialog)
 p.goto(URL)
 poll(p,'navigator.serviceWorker.controller !== null')
 login(p,n)
 return c,p
def capture(p,element,name):
 path=os.getenv('FIELD_CAPTURE')
 if path:
  p.locator(element).first.evaluate("el=>el.scrollIntoView({block:'start'})")
  p.screenshot(path=str(pathlib.Path(path)/(name+'.png')))
def login(p,n):
 p.locator('#login [name=email]').fill(f'test{n}@example.invalid')
 click(p,'Send sign-in code')
 if n==1:
  p.locator('#login [name=token]').fill('000000');click(p,'Verify and sign in');expect(p,'Could not sign in')
 p.locator('#login [name=token]').fill('123456')
 click(p,'Verify and sign in')
 p.locator('main h2').wait_for()
 print('logged in',n,p.locator('main h2').inner_text())
def pick(p):
 p.locator('#section').select_option('A');p.locator('#batch').select_option('A1');p.locator('#sec').select_option('SEA6213')
 click(p,'Generate week');expect(p,'Weekly timetable')
def reload_user(p):
 p.reload();p.locator('main h2').wait_for()
def check_no_leaks():
 for path,v in sent:
  if path=='/rest/v1/rpc/fieldmark':
   assert not any(s in json.dumps(v) for s in ('Absent','Present','Unrecorded','Cancelled','records','opening','Private class'))
   if v['op']=='status':assert v['payload']=={}
   if v['op']=='week':assert set(v['payload'])=={'term','batch','sec'}
   if v['op']=='terms':assert v['payload']=={}
   if v['op'] in ('heldDates','held','saveHeld'):
    keys={'term','batch','sec','weekRevision'}
    if v['payload']['term']!='2026-27-S3':
     keys.add('termRevision')
     assert v['payload']['termRevision']==2
    if v['op']!='heldDates':keys.add('through')
    if v['op']=='saveHeld':
     keys.update(['counts','expected','verified'])
     assert list(v['payload']['counts'].values()) in ([15],[7],[])
    assert set(v['payload'])==keys
 assert not errors,errors
def release_flow(a,p):
 # Scope is the revised A1/SEA6213 timetable. No snapshot has been seeded.
 click(p,'Past');p.locator('#shortcut summary').click();click(p,'Check available dates');expect(p,'No shared counts')
 a.locator('#heldAdmin summary').click()
 a.locator('#heldDate [name=through]').fill('2026-12-26')
 click(a,'Open held counts');expect(a,'No current snapshot')
 assert all(not v for v in a.locator('#share input').evaluate_all('els=>els.map(x=>x.value)'))
 a.locator('#share input').first.fill('15')
 capture(a,'#heldAdmin','share-held')
 click(a,'Publish held counts');expect(a,'Edit existing snapshot')
 click(p,'Check available dates');click(p,'Use 2026-12-26')
 expect(p,'snapshot 1')
 f=p.locator('#past fieldset').first
 capture(p,'#shortcut','shared-snapshot')
 assert f.locator('[name=held]').input_value()=='15'
 assert f.locator('[name=missed]').input_value()==''
 assert p.locator('#past [name=cutoff]').is_disabled()
 click(p,'Save past attendance');expect(p,'your missed count')
 f.locator('[name=missed]').fill('16');expect(p,'Missed cannot exceed held')
 f.locator('[name=held]').fill('16');f.locator('[name=missed]').fill('3')
 expect(p,'13 / 16 held')
 f.locator('[name=held]').fill('15');expect(p,'12 / 15 held · 80%')
 click(p,'Save past attendance');expect(p,'13 attended / 16 held')
 expect(p,'Combined · 80%');expect(p,'combined only');expect(p,'Admin reference · Unofficial')
 click(p,'Past');click(p,'Edit saved')
 f.locator('summary').click();f.locator('[name=split]').check()
 f.locator('[name=th]').fill('10');f.locator('[name=tm]').fill('1')
 click(p,'Save past attendance');expect(p,'13 attended / 16 held')
 expect(p,'Theory · 90%');expect(p,'Practical · 60%')
 click(p,'Past');click(p,'Edit saved');f.locator('[name=missed]').fill('2')
 click(p,'Save past attendance');expect(p,'14 attended / 16 held')
 click(a,'Withdraw this snapshot');expect(a,'No current snapshot')
 click(p,'Past');p.locator('#shortcut summary').click();click(p,'Check available dates');expect(p,'No shared counts')
 expect(p,'15 held · 2 missed')
 print('PASS shared held only, blank private response, editable totals, checks, split, idempotent replacement and withdrawal')
 click(a,'New semester')
 a.locator('#semester [name=titleText]').fill('Synthetic term four')
 a.locator('#semester [name=starts]').fill('2026-08-10')
 a.locator('#semester [name=ends]').fill('2027-01-15')
 a.locator('#semester [name=choices]').fill('OP1 | Field design\nOP2 | Water use')
 capture(a,'#semester','new-semester')
 click(a,'Save semester');expect(a,'Semester saved.')
 click(a,'Edit semester details')
 a.locator('#semester [name=titleText]').fill('Spring field course')
 a.locator('#semester [name=ends]').fill('2027-01-16')
 click(a,'Save semester');expect(a,'2027-01-16')
 click(a,'Load server template');expect(a,'Revision 0')
 a.locator('#slot [name=subject]').fill('AG401 · Field science')
 click(a,'Add session');expect(a,'1 class')
 a.locator('#slot [name=day]').select_option('2')
 click(a,'Fill selected elective');click(a,'Add session');expect(a,'2 classes')
 click(a,'Publish template revision');expect(a,'Published revision 1')
 a.locator('#editor details summary').click()
 a.locator('#copy [name=batch]').select_option('C2')
 a.locator('#copy [name=sec]').select_option('OP2')
 click(a,'Copy and review');expect(a,'Draft copied')
 expect(a,'OP2 · Water use · Theory')
 click(a,'Publish template revision');expect(a,'Published revision 1')
 a.locator('#heldAdmin summary').click()
 a.locator('#heldDate [name=through]').fill('2026-12-15')
 click(a,'Open held counts');expect(a,'No current snapshot')
 a.locator('#share input').first.fill('7')
 click(a,'Publish held counts');expect(a,'Edit existing snapshot')
 click(p,'Setup');click(p,'Find semesters online')
 p.locator('#published [name=term]').select_option('2026-S4')
 p.locator('#published [name=batch]').select_option('C2')
 capture(p,'#published','select-semester')
 assert p.locator('#published [name=sec]').input_value()=='OP2'
 click(p,'Use this timetable');expect(p,'Spring field course');p.locator('main article h3').filter(has_text='AG401').wait_for();p.locator('main article h3').filter(has_text='OP2 · Water use').wait_for()
 click(p,'Day');expect(p,'0 attended / 0 held')
 click(p,'History');expect(p,'No marks yet')
 click(p,'Past');p.locator('#shortcut summary').click();click(p,'Check available dates');click(p,'Use 2026-12-15')
 expect(p,'snapshot 1')
 assert p.locator('#past [name=held]').first.input_value()=='7'
 assert p.locator('#past [name=missed]').first.input_value()==''
 p.locator('#past [name=missed]').first.fill('1')
 click(p,'Save past attendance');expect(p,'6 attended / 7 held')
 click(p,'Day');p.locator('[aria-label="Class date"]').fill('2026-12-14');expect(p,'Covered by Past through 2026-12-15')
 assert p.get_by_role('button',name='Confirm class held',exact=True).count()==0
 click(p,'Setup')
 with p.expect_download() as d:click(p,'Export JSON')
 path=d.value.path()
 backup=json.loads(path.read_text())
 assert set(backup['groups'])=={'3-A','term-2026-S4'}
 assert backup['groups']['3-A']['base'][0]['theory']=={'p':9,'a':1}
 assert backup['groups']['3-A']['base'][0]['source']==dict(term='2026-27-S3',batch='A1',sec='SEA6213',weekRevision=2,revision=1,held=15)
 assert backup['groups']['term-2026-S4']['term']['revision']==2
 assert backup['groups']['term-2026-S4']['base'][0]['source']==dict(term='2026-S4',batch='C2',sec='OP2',weekRevision=1,termRevision=2,revision=1,held=7)
 p.locator('#group').select_option('3-A');expect(p,'Generate week')
 click(p,'Progress');expect(p,'14 attended / 16 held')
 click(p,'History');expect(p,'Private class')
 click(p,'Setup');p.locator('#file').set_input_files(str(path));expect(p,'Restored on this device.')
 assert p.locator('#group').input_value()=='term-2026-S4'
 click(p,'Progress');expect(p,'6 attended / 7 held');click(p,'Setup')
 p.locator('#group').select_option('3-A');expect(p,'Generate week')
 click(p,'Progress');expect(p,'14 attended / 16 held')
 click(p,'Past');click(p,'Clear saved');expect(p,'Past totals cleared')
 click(p,'Day');expect(p,'1 attended / 1 held')
 print('PASS admin term create and edit, draft copy between choices, student adoption, saved term switch and multi-term restore')

def exercise():
 global b,p
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=os.getenv('CHROME'),args=['--disable-background-networking','--proxy-server=http://127.0.0.1:1','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
  try:
   student,p=create(2)
   expect(p,'Access required');assert not p.locator('#tools').count()
   admins,a=create(1)
   click(a,'Account & setup')
   a.locator('#tools summary').click()
   expect(a,'Server checks every change')
   capture(a,'#tools summary','admin-overview');print('admin stats rendered')
   a.locator('#policy [name=mode]').select_option('premium');click(a,'Save access policy')
   poll(a,"document.querySelector('#policy [name=mode]')?.value==='premium'&&!document.querySelector('#desk').inert")
   a.locator('#find [name=member]').fill(ident(2));click(a,'Look up member')
   expect(a,'No premium grant')
   click(a,'Set premium expiry');expect(a,'Premium expires at');capture(a,'#find','member-access')
   click(p,'Check access')
   expect(p,'Active access')
   pick(p);p.locator('main article h3').filter(has_text='Soil Health Clinic').first.wait_for()
   print('verified email UI, denial, admin grant and template download')
   click(p,'Day')
   # A one-off works on any date. No assertions depend on the system date.
   p.locator('#extra summary').click()
   p.locator('#extra [name=subject]').fill('Private class')
   p.locator('#extra [name=time]').fill('06:00')
   click(p,'Save one-off');expect(p,'Private class')
   click(p,'Confirm class held');click(p,'Present');expect(p,'1 attended / 1 held')
   a.locator('#load [name=sec]').select_option('SEA6213');click(a,'Load server template')
   click(a,'Edit session');capture(a,'#editor','template-editor');a.locator('#slot [name=subject]').fill('Revised agriculture lab')
   click(a,'Apply edit');click(a,'Publish template revision');expect(a,'Published revision 2')
   assert a.evaluate('document.documentElement.scrollWidth<=innerWidth')
   click(p,'Setup');click(p,'Generate week');p.locator('main article h3').filter(has_text='Revised agriculture lab').first.wait_for()
   click(p,'History');expect(p,'Private class')
   print('admin template publish, update and personal history preservation')
   release_flow(a,p)
   # Exercise genuine offline state. Explicitly remove interceptors first.
   student.unroute('**/*',route)
   student.set_offline(True)
   reload_user(p);expect(p,'1 attended / 1 held')
   click(p,'Setup');expect(p,'Local logging until')
   p.clock.set_fixed_time((datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(hours=73)).isoformat())
   p.evaluate("window.dispatchEvent(new Event('focus'))")
   expect(p,'Read only');click(p,'Day')
   assert not p.get_by_role('button',name='Confirm class held',exact=True).count()
   p.clock.set_fixed_time(datetime.datetime.now(datetime.timezone.utc).isoformat())
   student.route('**/*',route);student.set_offline(False)
   click(a,'Revoke premium');expect(a,'No premium grant')
   reload_user(p);expect(p,'Access required')
   click(p,'History');expect(p,'Private class')
   click(p,'Setup')
   with p.expect_download() as d:click(p,'Export JSON')
   assert 'Private class' in d.value.path().read_text()
   print('offline lease, expiry, revocation, history and export')
   click(p,'Sign out');expect(p,'Send sign-in code')
   login(p,3);expect(p,'Access required')
   click(p,'History');expect(p,'No marks yet')
   assert not p.locator('#tools').count()
   a.locator('#policy [name=mode]').select_option('free');click(a,'Save access policy')
   poll(a,"document.querySelector('#policy [name=mode]')?.value==='free'&&!document.querySelector('#desk').inert")
   reload_user(p);expect(p,'Build your week')
   check_no_leaks()
   assert set(('grant','revoke','policy','stats','publish','week')).issubset(set(op for n,op in rpc_calls))
   assert all(op in {'status','terms','held','heldDates','week'} for n,op in rpc_calls if n!=1)
   print('PASS account separation, policy, RPCs, no attendance in observed network payloads')
  except Exception:
   print('ERROR',errors,rpc_calls[-12:])
   for pg in [pg for c in b.contexts for pg in c.pages]:
    if pg:print(pg.locator('body').inner_text()[:750])
   raise
  finally:b.close()
if __name__=='__main__':
 # Build in a temp copy so the test cannot replace a user build.
 with tempfile.TemporaryDirectory(dir='.') as work:
  if os.getenv('FIELD_DIST_ZIP'):
   # Exercise the exact build in a fresh profile. Intercept ALL non-loopback traffic.
   folder=pathlib.Path(work)/'dist'
   with zipfile.ZipFile(os.environ['FIELD_DIST_ZIP']) as artifact:
    assert set(artifact.namelist())=={'192.png','512.png','app.webmanifest','index.html','_headers','app.js','style.css','sw.js'}
    artifact.extractall(folder)
   HOST=re.search(r'https://[a-z0-9]{20}\.supabase\.co',(folder/'_headers').read_text()).group()
   print('Testing exact distribution archive, network mocked')
  else:
   for folder in ['public','server']:shutil.copytree(folder,pathlib.Path(work)/folder)
   shutil.copy('build.mjs',work)
   subprocess.run(['node','build.mjs'],cwd=work,env={**os.environ,'SUPABASE_URL':HOST,'SUPABASE_PUBLISHABLE_KEY':'sb_publishable_no_real_credentials'},check=True)
  server=ThreadingHTTPServer(('127.0.0.1',8432),partial(Local,directory=work+'/dist'))
  Thread(target=server.serve_forever,daemon=True).start()
  proc=subprocess.Popen(['node','tests/bridge.cjs'],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
  try:
   assert proc.stdout.readline().strip()=='ready'
   exercise()
  finally:proc.stdin.close();proc.wait(timeout=15);server.shutdown();server.server_close()
