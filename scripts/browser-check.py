"""Read-only Chrome workflow checks. Requires requests and websocket-client."""
import base64, json, os, pathlib, shutil, signal, socket, subprocess, sys, tempfile, time
from contextlib import contextmanager
import requests, websocket
root=pathlib.Path(__file__).resolve().parents[1]
def port():
    with socket.socket() as s:
        s.bind(('127.0.0.1',0));return s.getsockname()[1]
http,debug=port(),port()
server=subprocess.Popen([sys.executable,'-m','http.server',str(http),'--bind','127.0.0.1','--directory',os.getenv('GRANT_DOCS_ROOT',str(root/'docs'))],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
for _ in range(50):
    try:
        if requests.get(f'http://127.0.0.1:{http}/index.html',timeout=1).ok:break
    except requests.RequestException:pass
    time.sleep(.1)
else:raise RuntimeError('HTTP server did not start')
@contextmanager
def isolated_profile():
    profile=tempfile.mkdtemp(prefix='grant-browser-')
    try:
        yield profile
    finally:
        # Chrome subprocesses may finish writing after the parent exits.
        # Retry transient cleanup errors, but never conceal persistent failures.
        for attempt in range(8):
            try:
                shutil.rmtree(profile)
                break
            except FileNotFoundError:
                if not os.path.exists(profile):break
                if attempt==7:raise
            except OSError:
                if attempt==7:raise
            time.sleep(.25*(attempt+1))
browser=None
ws=None
with isolated_profile() as profile:
    try:
        browser=subprocess.Popen([os.getenv('CHROME','google-chrome'),'--headless=new','--disable-gpu','--disable-extensions','--no-first-run','--no-default-browser-check','--remote-debugging-port='+str(debug),'--remote-allow-origins=*','--user-data-dir='+profile,'about:blank'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,start_new_session=os.name!='nt')
        for _ in range(80):
            try:
                pages=[page for page in requests.get(f'http://127.0.0.1:{debug}/json/list',timeout=1).json() if page.get('type')=='page']
                if pages:break
            except requests.RequestException:pass
            time.sleep(.15)
        else:raise RuntimeError('Chrome did not start')
        ws=websocket.create_connection(pages[0]['webSocketDebuggerUrl'],timeout=20)
        sequence=0; errors=[]
        def call(method,params=None):
            global sequence
            sequence+=1;mid=sequence
            ws.send(json.dumps({'id':mid,'method':method,'params':params or {}}))
            while True:
                item=json.loads(ws.recv())
                if item.get('method')=='Runtime.exceptionThrown':
                    errors.append(item['params']['exceptionDetails'].get('text','exception'))
                if item.get('id')==mid:
                    if 'error' in item:raise RuntimeError(item['error'])
                    return item.get('result',{})
        def evaljs(expr):
            response=call('Runtime.evaluate',{'expression':expr,'returnByValue':True,'awaitPromise':True})
            if 'exceptionDetails' in response:raise RuntimeError(response['exceptionDetails'])
            return response.get('result',{}).get('value')
        def until(expr,timeout=15):
            end=time.monotonic()+timeout
            while time.monotonic()<end:
                if evaljs(expr):return
                time.sleep(.15)
            raise AssertionError(f'Timed out: {expr}; page={evaljs("[location.href,document.title,document.body?.innerText.slice(0,1400)]")}; errors={errors}')
        def load(path):
            call('Page.navigate',{'url':f'http://127.0.0.1:{http}/{path}'})
            until("document.readyState==='complete' && !!document.querySelector('#theme-select')")
        call('Runtime.enable');call('Page.enable')
        screenshot_dir=os.getenv('GRANT_SCREENSHOTS')
        for width in ([] if '--skip-layout' in sys.argv else [320,375,768,1440]):
            call('Emulation.setDeviceMetricsOverride',{'width':width,'height':900,'deviceScaleFactor':1,'mobile':width<600})
            for path in ['index.html','dashboard.html','setup.html','payments.html','governance.html']:
                load(path)
                for theme in ['dark','light']:
                    evaljs("document.querySelector('#theme-select').value='"+theme+"';document.querySelector('#theme-select').dispatchEvent(new Event('change'))")
                    until("document.documentElement.dataset.theme==='"+theme+"'")
                    size=evaljs("({page:document.documentElement.scrollWidth,viewport:innerWidth,theme:document.documentElement.dataset.theme})")
                    assert size['page']<=size['viewport']+2,(path,width,theme,size)
                    if screenshot_dir and width in [375,1440]:
                        out=pathlib.Path(screenshot_dir);out.mkdir(parents=True,exist_ok=True)
                        (out/f'{path}-{width}-{theme}.png').write_bytes(base64.b64decode(call('Page.captureScreenshot',{'format':'png'})['data']))
                print(f'PASS {path} at {width}px in light and dark',flush=True)
        load('dashboard.html')
        if '--skip-layout' not in sys.argv: assert evaljs("document.documentElement.dataset.theme==='light'")
        evaljs("document.querySelector('#theme-select').value='system';document.querySelector('#theme-select').dispatchEvent(new Event('change'))")
        load('setup.html')
        assert evaljs("document.querySelector('#theme-select').value==='system'")
        if '--live' in sys.argv:
            load('dashboard.html?program=1')
            until("!document.querySelector('#program-view').hidden && document.querySelector('#program-rooms').children.length>=2",35)
            assert 'OAU Campus Grants' in evaljs("document.querySelector('#program-title').textContent")
            assert evaljs("document.querySelector('#metrics').children.length===4")
            evaljs("document.querySelector('#invoice-filter input').value='1';document.querySelector('#invoice-filter').requestSubmit()")
            until("document.querySelector('#invoices').children.length>0",70)
            assert 'AV-104' in evaljs("document.querySelector('#invoices').textContent")
            load('setup.html?program=1')
            until("document.querySelector('#program-state').textContent.includes('Confirmed')",40)
            assert evaljs("document.querySelectorAll('.room-card').length")>=2
            load('payments.html?invoice=1&room=1&role=manager')
            until("!document.querySelector('#invoice-card').hidden && !document.querySelector('#receipt-card').hidden",45)
            assert 'Paid' in evaljs("document.querySelector('#invoice-state').textContent")
            print('PASS live Onyx program, room discovery, invoice inbox, restoration and paid receipt',flush=True)
        if '--v2' in sys.argv:
            fixture=json.loads((pathlib.Path(os.environ['GRANT_DOCS_ROOT'])/'v2-test-fixture.json').read_text())
            load('setup.html')
            # A real local transaction already committed, but the browser never received its hash.
            evaljs("localStorage.setItem('grant-rooms/local-v2/funder',"+json.dumps(json.dumps(fixture['workspace']))+");true")
            load('setup.html')
            until("document.querySelector('#program-state').textContent.includes('Confirmed')",35)
            assert '#'+fixture['program'] in evaljs("document.querySelector('#program-state').textContent")
            assert evaljs("JSON.parse(localStorage.getItem('grant-rooms/local-v2/funder')).pending===null")
            assert evaljs("!document.querySelector('#batch-rooms').hidden")
            load('payments.html')
            evaljs("localStorage.setItem('grant-rooms/local-v2/payments',"+json.dumps(json.dumps(fixture['payment']))+");true")
            load('payments.html')
            until("document.querySelector('#action-state').textContent.includes('Confirmed')",35)
            assert evaljs("JSON.parse(localStorage.getItem('grant-rooms/local-v2/payments')).action===null")
            load('dashboard.html?program='+fixture['program'])
            until("!document.querySelector('#program-view').hidden && document.querySelector('#program-rooms').children.length===2",35)
            assert evaljs("!document.querySelector('#inbox-room-label').hidden")
            load('governance.html')
            assert evaljs("!document.querySelector('#control-panel').hidden")
            # This is a simulated Adena account response, not the real wallet extension.
            evaljs("window.adena={GetAccount:async()=>({code:0,data:{chainId:'wrong-chain',address:"+json.dumps(fixture['owner'])+"}})}")
            blocked=evaljs("(async()=>{try{await (await import('./onyx-workspace.mjs')).walletAccount();return false}catch(e){return e.message.includes('Switch Adena')}})()")
            assert blocked
            print('PASS V2 browser recovery after reload, indexed dashboard, feature gates and wrong-network wallet rejection (simulated wallet response)',flush=True)
            load('dashboard.html')
            def connect_local(address):
                evaljs("window.adena={GetAccount:async()=>({code:0,data:{chainId:'dev',address:"+json.dumps(address)+"}})};(async()=>{await (await import('./adena.mjs')).refreshWallet({force:true});return true})()")
            connect_local(fixture['blue'])
            until("!document.querySelector('#role-workspace').hidden && [...document.querySelectorAll('#managed-rooms-records a')].some(a=>a.getAttribute('href')==='./dashboard.html?room="+fixture['room']+"')",55)
            assert evaljs("!document.querySelector('#manual-lookup').open")
            connect_local(fixture['owner'])
            until("[...document.querySelectorAll('#owned-programs-records a')].some(a=>a.getAttribute('href')==='./setup.html?program="+fixture['program']+"')",55)
            until("document.querySelector('#vendor-invoices-records').textContent.includes('REQUEST-01')",55)
            evaljs("window.adena.GetAccount=async()=>({code:1000,type:'NOT_CONNECTED'});(async()=>{await (await import('./adena.mjs')).refreshWallet({force:true});return true})()")
            assert evaljs("document.querySelector('#role-workspace').hidden && !document.querySelector('#managed-rooms-records').children.length && !document.querySelector('#owned-programs-records').children.length")
            print('PASS role records load from the connected address and are cleared on disconnect',flush=True)
        if '--public-v2' in sys.argv:
            load('index.html')
            destination = evaljs("document.querySelector('.actions a.secondary').getAttribute('href')")
            assert destination == './dashboard.html?program=6&case=campus'
            load(destination.removeprefix('./'))
            until("!document.querySelector('#program-view').hidden && document.querySelector('#program-rooms').children.length===2",60)
            assert 'Campus Innovation Grants' in evaljs("document.querySelector('#program-title').textContent")
            room_names = evaljs("[...document.querySelectorAll('#program-rooms h3')].map(room=>room.textContent)")
            assert room_names == ['Campus Events Grant · #10', 'Student Research Grant · #11'], room_names
            proof=evaljs("(async()=>{const p=await import('./onyx-payments.mjs');const invoice=await p.readInvoice('2');const receipt=await p.readSettlement('2');const hash=await p.settlementTransaction(receipt);return {invoice,receipt,hash}})()")
            assert proof['invoice']['state']=='paid',proof
            assert proof['receipt']['amount']=='500000',proof
            assert proof['hash']=='QOuy5okLecoJe0eGzDmHfPipCJQoZ4wJwK7Jj2UXSeY=',proof
            assert evaljs("!document.querySelector('#campus-invoice').hidden")
            case_invoice = evaljs("document.querySelector('#campus-invoice a').getAttribute('href')")
            assert case_invoice == './payments.html?invoice=9', case_invoice
            load(case_invoice.removeprefix('./'))
            until("document.querySelector('#invoice-heading').textContent.includes('AV-RENTAL-001')",45)
            invoice = evaljs("(async()=>{const p=await import('./onyx-payments.mjs');return await p.readInvoice('9')})()")
            assert invoice['room']=='g1hc8ucvux8vmwjae9ccwzvqkkc3846cdmphn8gp' and invoice['amount']=='1000000', invoice
            load('payments.html?invoice=2')
            until("document.querySelector('#invoice-state').textContent==='Paid on Onyx' && !document.querySelector('#receipt-card').hidden",60)
            assert evaljs("document.querySelector('#native-receipt').getAttribute('href').endsWith('grantviews:receipt/2')")
            print('PASS the public invoice link opens the current Onyx receipt directly',flush=True)
            print('PASS actual public V2 browser RPC, 3-room dashboard and exact invoice 2 settlement hash',flush=True)
        if '--live-role-workspace' in sys.argv:
            # Use known public Onyx addresses as mocked wallet identity. No approvals or broadcasts.
            load('dashboard.html')
            def connect_public(address):
                evaljs("window.adena={GetAccount:async()=>({code:0,data:{chainId:'onyx-1',address:"+json.dumps(address)+"}})};(async()=>{await (await import('./adena.mjs')).refreshWallet({force:true});return true})()")
            connect_public('g1q5grmzdvwd8fz9mltdrdylxdsfjm3uajjs2s0w')
            until("!document.querySelector('#role-workspace').hidden && document.querySelector('#managed-rooms-records').textContent.includes('TRAIN-TEST-001')",80)
            until("document.querySelector('#owned-programs-records').textContent.includes('Research Innovation Fund')",80)
            assert evaljs("[...document.querySelectorAll('#managed-rooms-records a')].some(a=>a.getAttribute('href')==='./payments.html?invoice=8&room=7&role=manager')")
            target=evaljs("[...document.querySelectorAll('#owned-programs-records a')].find(a=>a.getAttribute('href')==='./governance.html?program=4&as=owner').getAttribute('href')")
            connect_public('g13c6w4ssnu7ja3jemkxq05ct7qfc96gfuqqfn9a')
            until("document.querySelector('#vendor-invoices-records').textContent.includes('TRAIN-TEST-001')",80)
            assert evaljs("!document.querySelector('#owned-programs-records').textContent.includes('Research Innovation Fund')")
            evaljs("document.querySelector('#wallet-connect').click()")
            until("document.querySelector('#role-workspace').hidden && document.querySelector('#wallet-address').hidden")
            assert evaljs("!document.querySelector('#managed-rooms-records').children.length && !document.querySelector('#vendor-invoices-records').children.length")
            assert evaljs("document.querySelector('#filter').elements.owner.value===''" )
            load(target.removeprefix('./'))
            assert evaljs("document.querySelector('#action-form').elements.id.value==='4' && [...document.querySelector('#action-form').elements.operation.options].every(o=>o.value.includes('ProgramOwner'))")
            load('dashboard.html?room=7')
            until("!document.querySelector('#inbox-section').hidden && document.querySelector('#invoices').textContent.includes('TRAIN-TEST-001')",70)
            assert evaljs("document.querySelector('#role-workspace').hidden && document.querySelector('#manage-program').hidden")
            evaljs("localStorage.setItem('grant-rooms/onyx-v2/payments',JSON.stringify({action:{hash:'saved-pending-record'}}));true")
            load('payments.html?invoice=1')
            until("!document.querySelector('#receipt-card').hidden",60)
            assert evaljs("!document.querySelector('#wallet-strip') && document.querySelector('.role-controls').hidden")
            assert evaljs("JSON.parse(localStorage.getItem('grant-rooms/onyx-v2/payments')).action.hash==='saved-pending-record'")
            evaljs("localStorage.removeItem('grant-rooms/onyx-v2/payments');true")
            print('PASS live room and invoice discovery, multi-role wallet switch, scoped governance, and isolated public receipt',flush=True)
        if '--premium-qa' in sys.argv:
            # Read-only acceptance: no extension interaction, no signing, no broadcast.
            load('setup.html?program=2')
            until("document.querySelector('#program-state').textContent.includes('#2')",45)
            assert evaljs("document.querySelector('#workspace-title').textContent")=='Adena QA Test'
            assert evaljs("document.querySelector('#connect').hidden")
            assert evaljs("document.querySelector('#save-state').hidden")
            assert evaljs("document.querySelector('#add-one').hidden && document.querySelector('#room-advanced').hidden")
            assert evaljs("!document.querySelector('#room-release-note').hidden")
            assert evaljs("!document.querySelector('#program-link').hidden")
            assert evaljs("document.querySelector('#pending').hidden")
            assert evaljs("!document.body.innerText.includes('The wallet bar shows your current account')")
            assert evaljs("!document.querySelector('.settings-menu').open")
            load('setup.html?program=2')
            until("document.querySelector('#program-state').textContent.includes('#2')",30)
            assert evaljs("document.querySelector('#workspace-title').textContent")=='Adena QA Test'
            print('PASS confirmed program restoration, concise copy, conditional controls and preview restrictions',flush=True)
            load('payments.html?invoice=2&room=1&role=manager')
            until("!document.querySelector('#receipt-card').hidden",60)
            assert evaljs("document.querySelector('#review-payment').hidden")
            assert evaljs("document.querySelector('#payment-wallet').disabled")
            assert evaljs("document.querySelector('#payment-cli').hidden")
            assert evaljs("document.querySelector('#invoice-state').textContent")=='Paid on Onyx'
            load('governance.html')
            assert evaljs("document.querySelector('#control-panel').hidden")
            assert evaljs("document.querySelector('#release-status').textContent.includes('not available for signing')")
            print('PASS real paid invoice display and honest restricted governance controls',flush=True)
            for width in [320,375,768,1440]:
                call('Emulation.setDeviceMetricsOverride',{'width':width,'height':900,'deviceScaleFactor':1,'mobile':width<600})
                load('setup.html')
                evaljs("document.querySelector('.settings-menu').open=true")
                bounds=evaljs("(()=>{const r=document.querySelector('.settings-panel').getBoundingClientRect();return {left:r.left,right:r.right,view:innerWidth}})()")
                assert bounds['left']>=-2 and bounds['right']<=bounds['view']+2,bounds
                evaljs("document.querySelector('.settings-menu').open=false")
                evaljs("document.querySelector('.program-switch details').open=true")
                assert evaljs("document.documentElement.scrollWidth<=innerWidth+2")
            print('PASS settings and program-switch disclosure on all four viewport widths',flush=True)
        if '--release-candidate' in sys.argv:
            # Review-only tests in a disposable profile; no wallet signing or broadcasting.
            load('setup.html')
            assert evaljs("!document.querySelector('#qa-name-help') || document.querySelector('#qa-name-help').hidden")
            assert evaljs("!!document.querySelector('.network-indicator') && !document.querySelector('.network-access-note')")
            assert evaljs("!document.querySelector('#add-one').hidden")
            assert evaljs("document.querySelector('#sign-cli').hidden")
            evaljs("(()=>{const f=document.querySelector('#workspace-form');for(const [k,v] of Object.entries({programName:'Community Innovation Grants',template:'campus',owner:'g13c6w4ssnu7ja3jemkxq05ct7qfc96gfuqqfn9a'})){f.elements[k].value=v;f.elements[k].dispatchEvent(new Event('input'))}document.querySelector('#program-action').click()})()")
            assert evaljs("document.querySelector('#review').open")
            assert evaljs("document.querySelector('#review-details').textContent.includes('Community Innovation Grants')")
            assert evaljs("!document.querySelector('#pending').hidden===false")
            evaljs("document.querySelector('#cancel').click()")
            assert evaljs("!document.querySelector('#review').open")
            evaljs("document.querySelector('#add-one').click()")
            assert evaljs("document.querySelectorAll('.room-card').length===1")
            print('PASS normal program names, room draft, transaction review and cancel without signing',flush=True)
            load('payments.html?role=vendor')
            evaljs("document.querySelector('[data-role=vendor]').click()")
            assert evaljs("!document.querySelector('#vendor-view').hidden")
            assert evaljs("document.querySelector('#payment-cli').hidden")
            assert evaljs("document.querySelector('#payment-release-note').hidden")
            load('governance.html')
            assert evaljs("!document.querySelector('#control-panel').hidden")
            assert evaljs("document.querySelector('#action-form').elements.operation.options.length===16")
            groups=evaljs("Array.from(document.querySelectorAll('#action-form select[name=operation] optgroup')).map(g=>({label:g.label,values:Array.from(g.children).map(o=>o.value)}))")
            assert groups==[{"label":"Program ownership","values":["ProposeProgramOwner","AcceptProgramOwner","CancelProgramOwnerProposal"]},{"label":"Room management","values":["ProposeManager","AcceptManager","CancelManagerProposal"]},{"label":"Spending controls","values":["FreezeRoom","UnfreezeRoom"]},{"label":"Invoice approvals","values":["SetApprovalThreshold","ApproveInvoice","RevokeInvoiceApproval"]},{"label":"Room closure and recovery","values":["RequestRoomClose","ApproveRoomClose","CancelRoomClose","CloseRoom","SweepClosedRoom"]}],groups
            assert evaljs("document.querySelector('#action-form').elements.operation.value")=="FreezeRoom"
            evaljs("document.querySelector('#action-form').elements.operation.value='AcceptProgramOwner';document.querySelector('#action-form').elements.operation.dispatchEvent(new Event('change'))")
            assert evaljs("document.querySelector('#id-label').textContent.includes('Program ID') && document.querySelector('#extra-label').hidden")
            assert evaljs("document.querySelector('#cli').hidden")
            evaljs("document.querySelector('#action-form').elements.operation.value='SetApprovalThreshold';document.querySelector('#action-form').elements.operation.dispatchEvent(new Event('change'))")
            assert evaljs("document.querySelector('#extra-label').textContent.includes('Threshold')")
            assert evaljs("!document.querySelector('#extra-label').hidden")
            print('PASS invoice and all sixteen governance controls visible, contextual inputs and Adena-only signing',flush=True)
        if '--batch-ux' in sys.argv:
            # Disposable local workspace: no extension, no signatures, no broadcast.
            load('setup.html')
            key='grant-rooms/onyx-v2/funder'
            owner='g13c6w4ssnu7ja3jemkxq05ct7qfc96gfuqqfn9a'
            manager='g1q5grmzdvwd8fz9mltdrdylxdsfjm3uajjs2s0w'
            base={'programName':'Research Innovation Fund','template':'foundation','owner':owner,'programId':'4','programHash':'','rooms':[],'used':[],'pending':None}
            def inject(rooms):
                fixture={**base,'rooms':rooms}
                evaljs("localStorage.setItem("+json.dumps(key)+","+json.dumps(json.dumps(fixture))+");window.dispatchEvent(new StorageEvent('storage',{key:"+json.dumps(key)+"}))")
            drafts=[{'name':'Room '+str(i),'team':'Research Team','manager':manager,'allocation':'2','deposit':''} for i in range(1,5)]
            inject(drafts)
            assert evaljs("!document.querySelector('#bulk-workflow').hidden && !document.querySelector('#create-batch-panel').hidden && !document.querySelector('#room-advanced').open")
            assert evaljs("document.querySelector('#batch-rooms').textContent")=='Review next 3 rooms'
            assert '2 wallet approvals' in evaljs("document.querySelector('#create-batch-summary').textContent")
            evaljs("document.querySelector('#batch-rooms').click()")
            assert evaljs("document.querySelector('#review').open")
            assert '3 of 4 selected rooms' in evaljs("document.querySelector('#review-details').textContent")
            assert '6 test GNOT' in evaljs("document.querySelector('#review-details').textContent")
            evaljs("document.querySelector('#cancel').click()")
            treasury=['g1rzeqevnjq3xpw8x4ep7569ywa6ytsa3ptg9wuv','g1ynh46az25qr4z3xe4qlvltx0xz0rk83h94qjsx']
            rooms=[{**drafts[i],'id':str(i+5),'allocation':str(i+2),'treasury':treasury[i],'funded':'0','available':'0'} for i in range(2)]
            inject(rooms)
            assert '5 test GNOT' in evaljs("document.querySelector('#fund-batch-summary').textContent")
            assert evaljs("document.querySelector('#batch-fund').textContent")=='Review funding for 2 rooms'
            evaljs("document.querySelector('#batch-fund').click()")
            assert evaljs("document.querySelector('#review').open")
            assert 'Total treasury deposit5 test GNOT' in evaljs("document.querySelector('#review-details').textContent")
            evaljs("document.querySelector('#cancel').click()")
            assert evaljs("Array.from(document.querySelectorAll('input[name=deposit]')).map(n=>n.value)")==['2','3']
            evaljs("(()=>{const n=document.querySelector('input[name=deposit]');n.value='1';n.dispatchEvent(new Event('input'))})()")
            assert '4 test GNOT' in evaljs("document.querySelector('#fund-batch-summary').textContent")
            evaljs("(()=>{const n=document.querySelectorAll('input[name=deposit]')[1];n.value='';n.dispatchEvent(new Event('input'))})()")
            assert '1 other room(s) not included' in evaljs("document.querySelector('#fund-batch-summary').textContent")
            for width in [320,375,768,1440]:
                call('Emulation.setDeviceMetricsOverride',{'width':width,'height':900,'deviceScaleFactor':1,'mobile':width<600})
                for theme in ['light','dark']:
                    evaljs("document.querySelector('#theme-select').value='"+theme+"';document.querySelector('#theme-select').dispatchEvent(new Event('change'))")
                    assert evaljs("document.documentElement.scrollWidth<=innerWidth+2")
                    assert evaljs("(()=>{const n=document.querySelector('#batch-fund');const r=n.getBoundingClientRect();return r.width>0&&r.left>=0&&r.right<=innerWidth+2})()")
            inject([{**r,'funded':str((i+2)*1000000),'available':str((i+2)*1000000),'deposit':''} for i,r in enumerate(rooms)])
            assert evaljs("document.querySelector('#fund-batch-panel').hidden && Array.from(document.querySelectorAll('.deposit')).every(n=>n.hidden)")
            assert 'fully funded' in evaljs("document.querySelector('#bulk-overview').textContent")
            destination = evaljs("document.querySelector('.open-vendor-link').getAttribute('href')")
            assert evaljs("!document.querySelector('.copy-vendor-link').hidden")
            evaljs("localStorage.removeItem("+json.dumps(key)+");window.dispatchEvent(new StorageEvent('storage',{key:"+json.dumps(key)+"}))")
            load(destination.removeprefix('./'))
            assert evaljs("document.querySelector('#vendor-form').elements.grantRoom.value==='5'")
            assert evaljs("document.querySelector('#vendor-form').elements.treasury.value") == treasury[0]
            assert evaljs("!document.querySelector('#vendor-view').hidden")
            print('PASS batch funding and prefilled vendor handoff; 8 responsive/theme layouts; no signing',flush=True)
        if '--payment-guidance' in sys.argv:
            # Actual Onyx records, read only; no wallet signatures or broadcasts.
            for invoice,room,expected in [('6','5','This invoice is voided'),('7','5','Payment already confirmed')]:
                load(f'payments.html?invoice={invoice}&room={room}&role=manager')
                until("!document.querySelector('#invoice-card').hidden && document.querySelector('#manager-note').textContent.includes("+json.dumps(expected)+")",60)
                assert evaljs("document.querySelector('#review-payment').hidden && !document.querySelector('#invoice-action-area').hidden")
                for width in [320,375,768,1440]:
                    call('Emulation.setDeviceMetricsOverride',{'width':width,'height':900,'deviceScaleFactor':1,'mobile':width<600})
                    for theme in ['light','dark']:
                        evaljs("document.querySelector('#theme-select').value='"+theme+"';document.querySelector('#theme-select').dispatchEvent(new Event('change'))")
                        assert evaljs("document.documentElement.scrollWidth<=innerWidth+2")
                        assert evaljs("(()=>{const n=document.querySelector('#manager-note');const r=n.getBoundingClientRect();return r.width>0&&r.left>=0&&r.right<=innerWidth+2&&n.closest('#invoice-action-area')!==null})()")
            print('PASS live paid/voided invoice guidance, payment controls hidden and 16 responsive/theme layouts',flush=True)
        if '--network-switch' in sys.argv:
            # No extension, no signatures, no broadcast. Check actual navigation and isolation.
            for width in [320,375,768,1440]:
                call('Emulation.setDeviceMetricsOverride',{'width':width,'height':900,'deviceScaleFactor':1,'mobile':width<600})
                load('setup.html')
                assert evaljs("document.querySelector('#network-select').value==='onyx'")
                evaljs("document.querySelector('#network-select').value='mainnet';document.querySelector('#network-select').dispatchEvent(new Event('change'))")
                until("location.pathname.endsWith('/mainnet.html') && document.readyState==='complete' && !!document.querySelector('#network-select')")
                assert evaljs("document.querySelector('#network-select').value==='mainnet'")
                assert evaljs("document.documentElement.scrollWidth<=innerWidth+2")
                assert evaljs("!document.querySelector('#workspace-form') && !document.querySelector('#sign-wallet') && !document.querySelector('#invoice-card')")
                assert evaljs("(async()=>{const {deployment:d}=await import('./deployment.mjs');return d.chainId==='gnoland-1' && !d.signingEnabled && !d.realm && !d.vendor && !d.ledgerWeb})()")
                assert evaljs("(async()=>{try{(await import('./onyx-workspace.mjs')).assertSigningEnabled();return false}catch(e){return /read-only/.test(e.message)}})()")
                for theme in ['dark','light']:
                    evaljs("document.querySelector('#theme-select').value='"+theme+"';document.querySelector('#theme-select').dispatchEvent(new Event('change'))")
                    until("document.documentElement.dataset.theme==='"+theme+"'")
                    assert evaljs("document.documentElement.scrollWidth<=innerWidth+2")
                evaljs("document.querySelector('#network-select').value='onyx';document.querySelector('#network-select').dispatchEvent(new Event('change'))")
                until("location.pathname.endsWith('/setup.html') && document.readyState==='complete' && !!document.querySelector('#network-select')")
                assert evaljs("document.querySelector('#network-select').value==='onyx'")
                assert evaljs("(async()=>{const {deployment:d}=await import('./deployment.mjs');return d.chainId==='onyx-1' && d.signingEnabled && !!d.realm})()")
            print('PASS network selector round trips, mainnet signing lock, isolated deployment config and 8 mainnet theme/viewport layouts',flush=True)
        if '--full-testnet' in sys.argv:
            load('setup.html')
            for state, expected in [('missing','Install Adena'),('locked','unlock Adena'),('wrong-network','Switch Adena')]:
                detail = json.dumps({'state':state})
                result = evaljs("(()=>{window.dispatchEvent(new CustomEvent('grant-wallet-state',{detail:"+detail+"}));return document.querySelector('#program-wallet-instruction').textContent})()")
                assert expected in result,(state,result)
            evaljs("localStorage.removeItem('grant-rooms/onyx-v2/funder');true")
            load('governance.html?room=5&approve=7')
            assert evaljs("(()=>{const f=document.querySelector('#action-form').elements;return f.operation.value==='ApproveInvoice' && f.id.value==='5' && f.extra.value==='7'})()")
            # Simulate Onyx preflight and Adena. The stub records the request and cancels it.
            signer = 'g1zdu6egnzcx2dcqazmhu24ktycj73yh23fsgjx7'
            call('Page.addScriptToEvaluateOnNewDocument', {'source': '''
                const address = %s
                let connected = false
                window.testWalletLocked = location.pathname.endsWith('/setup.html')
                window.connectionRequests = 0
                window.accountReads = 0
                window.denyConnection = false
                window.lockedConnectionRequests = 0
                window.adena = {
                    GetAccount: async () => {
                        window.accountReads++
                        return window.testWalletLocked ? {code: 2000, type: 'WALLET_LOCKED'}
                            : connected ? {code: 0, data: {address, chainId: 'onyx-1'}} : {code: 1000, type: 'NOT_CONNECTED'}
                    },
                    AddEstablish: async () => {
                        window.connectionRequests++
                        if (window.testWalletLocked) window.lockedConnectionRequests++
                        if (window.denyConnection) return {code: 4000, type: 'CONNECTION_REJECTED', message: 'Adena window closed.'}
                        window.testWalletLocked = false
                        connected = true
                        return {code: 0}
                    },
                    DoContract: async request => {
                        window.testWalletRequest = request
                        return {code: 4000, type: 'TRANSACTION_REJECTED'}
                    },
                }
                const realFetch = window.fetch.bind(window)
                window.fetch = async (input, options) => {
                    const url = new URL(input, location.href)
                    if (url.origin === location.origin) return realFetch(input, options)
                    if (url.pathname === '/status') return Response.json({result: {
                        node_info: {network: 'onyx-1'},
                        sync_info: {latest_block_height: '99999999', latest_block_time: new Date().toISOString(), catching_up: false},
                    }})
                    const path = JSON.parse(url.searchParams.get('path'))
                    const value = path === 'vm/qpkgmeta_json'
                        ? {status: 'live', path: atob(JSON.parse(url.searchParams.get('data')))}
                        : '0ugnot'
                    return Response.json({result: {response: {ResponseBase: {Error: null, Data: btoa(JSON.stringify(value))}}}})
                }
            ''' % json.dumps(signer)})
            draft = {'programName':'','template':'ecosystem','owner':signer,'programId':'','programHash':'','rooms':[],'used':[],'pending':None}
            evaljs("localStorage.setItem('grant-rooms/onyx-v2/funder',"+json.dumps(json.dumps(draft))+");true")
            load('setup.html?new=1')
            until("document.querySelector('#wallet-strip').dataset.state==='locked'")
            assert evaljs("!document.querySelector('#program-connect-wallet').hidden && document.querySelector('#wallet-refresh').hidden")
            assert evaljs("getComputedStyle(document.querySelector('#program-owner-field')).display==='none' && document.querySelector('[name=owner]').value===''")
            assert evaljs("document.querySelector('#program-action').disabled && document.querySelector('#save-state').hidden && !document.querySelector('#add-one').disabled")
            assert evaljs("JSON.parse(localStorage.getItem('grant-rooms/onyx-v2/funder')).owner === "+json.dumps(signer))
            evaljs("window.denyConnection=true;document.querySelector('#program-connect-wallet').click()")
            until("document.querySelector('#program-wallet-error').textContent.includes('Adena window closed')")
            assert evaljs("window.lockedConnectionRequests===1 && document.querySelector('#wallet-strip').dataset.state==='locked'")
            evaljs("window.denyConnection=false;document.querySelector('#program-connect-wallet').click()")
            until("document.querySelector('[name=owner]').value === " + json.dumps(signer))
            until("!document.querySelector('#program-refresh-wallet').disabled")
            assert evaljs("window.connectionRequests===2 && window.lockedConnectionRequests===2 && document.querySelector('#program-connect-wallet').textContent==='Disconnect wallet'")
            evaljs("document.querySelector('#program-refresh-wallet').click()")
            until("!document.querySelector('#program-refresh-wallet').disabled")
            assert evaljs("window.connectionRequests===2")
            until("!document.querySelector('#program-get-funds').hidden && document.querySelector('#program-wallet-instruction').textContent.includes('request test GNOT')")
            assert evaljs("!document.querySelector('#qa-name-help') || document.querySelector('#qa-name-help').hidden")
            assert evaljs("!document.querySelector('#add-one').hidden && !document.querySelector('#room-advanced').hidden")
            assert evaljs("document.querySelector('#network-select').value === 'onyx' && !document.querySelector('.release-preview-banner')")
            evaljs("(()=>{const name=document.querySelector('[name=programName]');name.value='Campus Grants';name.dispatchEvent(new Event('input'));document.querySelector('#program-action').click()})()")
            until("document.querySelector('#review').open")
            evaljs("document.querySelector('#sign-wallet').click()")
            until("window.testWalletRequest && document.querySelector('#notice').textContent.includes('Approval canceled')")
            request = evaljs('window.testWalletRequest')
            assert request['networkInfo']['chainId'] == 'onyx-1', request
            message = request['messages'][0]['value']
            assert message['func'] == 'CreateProgramOnce' and message['args'][0] == 'Campus Grants', request
            assert evaljs("document.querySelector('#pending').hidden")
            load('payments.html')
            until("document.querySelector('#wallet-strip').dataset.state==='disconnected'")
            evaljs("document.querySelector('#wallet-connect').click()")
            until("document.querySelector('#wallet-strip').dataset.state==='connected'")
            evaljs("document.querySelector('[data-role=vendor]').click()")
            assert evaljs("!document.querySelector('#vendor-view').hidden && !document.querySelector('#payment-wallet').disabled")
            evaljs("document.querySelector('#connect-payment').click()")
            until("document.querySelector('#vendor-form [name=issuer]').value === " + json.dumps(signer))
            load('governance.html')
            until("document.querySelector('#wallet-strip').dataset.state==='disconnected'")
            evaljs("document.querySelector('#wallet-connect').click()")
            until("document.querySelector('#wallet-strip').dataset.state==='connected'")
            assert evaljs("!document.querySelector('#control-panel').hidden")
            evaljs("document.querySelector('#connect').click()")
            until("document.querySelector('#action-form [name=signer]').value === " + json.dumps(signer))
            print('PASS connection sends Adena an unlock request even when locked; cancellation, retry, and refresh behave independently',flush=True)
            assert evaljs("document.querySelector('#wallet-connect').textContent==='Disconnect wallet' && !document.querySelector('#wallet-disconnect')")
            evaljs("document.querySelector('#wallet-connect').click()")
            until("document.querySelector('#wallet-state').textContent==='Wallet not connected'")
            assert evaljs("document.querySelector('#wallet-address').hidden && document.querySelector('#wallet-balance').hidden && document.querySelector('#wallet-connect').textContent==='Connect wallet'")
            assert evaljs("localStorage.getItem('grant-rooms/wallet-disconnected')==='1'")
            assert evaljs("localStorage.getItem('grant-rooms/onyx-v2/funder').includes('Campus Grants')")
            assert evaljs("(async()=>{const m=await import('./adena.mjs');const old=window.accountReads;await m.refreshWallet({force:true});try{await m.requestContract({});return false}catch(e){return old===window.accountReads && e.message.includes('Connect wallet')}})()")
            load('dashboard.html')
            until("document.querySelector('#wallet-state').textContent==='Wallet not connected'")
            assert evaljs("window.accountReads===0 && document.querySelector('#role-workspace').hidden && !document.querySelector('#wallet-connect').hidden")
            evaljs("document.querySelector('#wallet-connect').click()")
            until("document.querySelector('#wallet-strip').dataset.state==='connected'")
            assert evaljs("window.connectionRequests===1 && localStorage.getItem('grant-rooms/wallet-disconnected')===null && document.querySelector('#wallet-connect').textContent==='Disconnect wallet'")
            print('PASS disconnect persists across pages, preserves drafts, blocks signing and resumes only after explicit reconnect',flush=True)

        if '--release-upgrade' in sys.argv:
            load('setup.html')
            evaljs("localStorage.clear();localStorage.setItem('grant-rooms/onyx-v2-wallet-qa/funder',JSON.stringify({programName:'Saved before upgrade',template:'campus',owner:'',programId:'',programHash:'',rooms:[],used:[],pending:null}));true")
            load('setup.html')
            until("document.querySelector('[name=programName]').value==='Saved before upgrade'")
            print('PASS draft saved before the release is restored',flush=True)
        if '--premium-offline' in sys.argv:
            # Deliberately simulate RPC failure in this disposable browser only.
            call('Page.addScriptToEvaluateOnNewDocument',{'source':"window.fetch=async()=>{throw Error('Simulated RPC outage')};"})
            load('dashboard.html?program=1')
            until("document.querySelector('#notice').textContent.startsWith('Onyx network unavailable.')",20)
            assert evaljs("document.querySelector('#program-view').hidden && document.querySelector('#export').disabled")
            assert evaljs("document.querySelector('#program-lookup').elements.program.value==='1'")
            assert evaljs("!document.querySelector('#program-lookup button').disabled")
            print('PASS simulated outage: clear failure notice, no invented totals, retryable program lookup',flush=True)
        if '--offline-preview' in sys.argv:
            # Deterministic simulated outage, not a live chain test.
            call('Page.addScriptToEvaluateOnNewDocument',{'source':"window.fetch=async()=>{throw Error('Simulated RPC outage')};"})
            load('dashboard.html?program=1')
            until("document.querySelector('#notice').textContent.includes('Onyx network unavailable')",20)
            assert evaljs("document.querySelector('#program-view').hidden")
            assert evaljs("document.querySelector('#export').disabled")
            assert evaljs("!!document.querySelector('.network-access-note')")
            evaljs("document.querySelector('.rpc-health-control').click()")
            until("document.querySelector('.rpc-health-status').dataset.state==='error'",20)
            load('governance.html')
            assert evaljs("document.querySelector('#release-status').textContent.toLowerCase().includes('review only')")
            assert evaljs("(async()=>{const m=await import('./onyx-workspace.mjs');try{await m.signOnyx({});return false}catch(e){return e.message.includes('read-only')}})()")
            print('PASS offline preview hides unverified program totals, preserves read-only signing lock, and reports network failure',flush=True)
        assert not errors,errors
        print('PASS no uncaught JavaScript exceptions',flush=True)
    finally:
        if ws is not None:
            try:
                # Gracefully close Chrome and its profile before forced cleanup.
                ws.send(json.dumps({'id':2147483647,'method':'Browser.close'}))
            except (OSError,websocket.WebSocketException):pass
            finally:ws.close()
        if browser:
            try:browser.wait(timeout=5)
            except subprocess.TimeoutExpired:
                browser.terminate()
                try:browser.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    browser.kill();browser.wait(timeout=5)
            if os.name!='nt':
                # Only the isolated Chrome process group created by this test.
                try:os.killpg(browser.pid,signal.SIGTERM)
                except ProcessLookupError:pass
        server.terminate();server.wait(timeout=5)
