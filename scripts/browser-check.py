"""Read-only Chrome workflow checks. Requires requests and websocket-client."""
import base64, json, os, pathlib, socket, subprocess, sys, tempfile, time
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
browser=None
with tempfile.TemporaryDirectory(prefix='grant-browser-') as profile:
    try:
        browser=subprocess.Popen([os.getenv('CHROME','google-chrome'),'--headless=new','--disable-gpu','--disable-extensions','--no-first-run','--no-default-browser-check','--remote-debugging-port='+str(debug),'--remote-allow-origins=*','--user-data-dir='+profile,'about:blank'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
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
            until("!document.querySelector('#program-view').hidden && document.querySelector('#program-rooms').children.length>=3",35)
            assert evaljs("!document.querySelector('#inbox-room-label').hidden")
            load('governance.html')
            assert evaljs("!document.querySelector('#control-panel').hidden")
            # This is a simulated Adena account response, not the real wallet extension.
            evaljs("window.adena={GetAccount:async()=>({code:0,data:{chainId:'wrong-chain',address:"+json.dumps(fixture['owner'])+"}})}")
            blocked=evaljs("(async()=>{try{await (await import('./onyx-workspace.mjs')).walletAccount();return false}catch(e){return e.message.includes('Switch Adena')}})()")
            assert blocked
            print('PASS V2 browser recovery after reload, indexed dashboard, feature gates and wrong-network wallet rejection (simulated wallet response)',flush=True)
        if '--public-v2' in sys.argv:
            load('dashboard.html?program=1')
            until("!document.querySelector('#program-view').hidden && document.querySelector('#program-rooms').children.length>=3",60)
            assert 'Campus Innovation Grants' in evaljs("document.querySelector('#program-title').textContent")
            assert '3.5 GNOT' in evaljs("document.querySelector('#program-rooms').textContent")
            proof=evaljs("(async()=>{const p=await import('./onyx-payments.mjs');const invoice=await p.readInvoice('2');const receipt=await p.readSettlement('2');const hash=await p.settlementTransaction(receipt);return {invoice,receipt,hash}})()")
            assert proof['invoice']['state']=='paid',proof
            assert proof['receipt']['amount']=='500000',proof
            assert proof['hash']=='QOuy5okLecoJe0eGzDmHfPipCJQoZ4wJwK7Jj2UXSeY=',proof
            print('PASS actual public V2 browser RPC, 3-room dashboard and exact invoice 2 settlement hash',flush=True)
        if '--full-testnet' in sys.argv:
            # Simulate Onyx preflight and Adena. The stub records the request and cancels it.
            signer = 'g1zdu6egnzcx2dcqazmhu24ktycj73yh23fsgjx7'
            call('Page.addScriptToEvaluateOnNewDocument', {'source': '''
                const address = %s
                window.adena = {
                    GetAccount: async () => ({code: 0, data: {address, chainId: 'onyx-1'}}),
                    AddEstablish: async () => ({code: 1, type: 'ALREADY_CONNECTED'}),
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
                        : '10000000ugnot'
                    return Response.json({result: {response: {ResponseBase: {Error: null, Data: btoa(JSON.stringify(value))}}}})
                }
            ''' % json.dumps(signer)})
            load('setup.html')
            until("document.querySelector('[name=owner]').value === " + json.dumps(signer))
            assert evaljs("document.querySelector('#qa-name-help').hidden")
            assert evaljs("!document.querySelector('#add-one').hidden && !document.querySelector('#room-advanced').hidden")
            assert evaljs("document.querySelector('.release-preview-banner').textContent.includes('Use test GNOT only')")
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
            evaljs("document.querySelector('[data-role=vendor]').click()")
            assert evaljs("!document.querySelector('#vendor-view').hidden && !document.querySelector('#payment-wallet').disabled")
            evaljs("document.querySelector('#connect-payment').click()")
            until("document.querySelector('#vendor-form [name=issuer]').value === " + json.dumps(signer))
            load('governance.html')
            assert evaljs("!document.querySelector('#control-panel').hidden")
            evaljs("document.querySelector('#connect').click()")
            until("document.querySelector('#action-form [name=signer]').value === " + json.dumps(signer))
            print('PASS Onyx preview reaches Adena with a normal program name and exposes room, invoice and governance controls',flush=True)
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
            assert evaljs("!!document.querySelector('.release-preview-banner')")
            evaljs("document.querySelector('.rpc-health-control').click()")
            until("document.querySelector('.rpc-health-status').dataset.state==='error'",20)
            load('governance.html')
            assert evaljs("document.querySelector('#release-status').textContent.toLowerCase().includes('review only')")
            assert evaljs("(async()=>{const m=await import('./onyx-workspace.mjs');try{await m.signOnyx({});return false}catch(e){return e.message.includes('read-only')}})()")
            print('PASS offline preview hides unverified program totals, preserves read-only signing lock, and reports network failure',flush=True)
        assert not errors,errors
        print('PASS no uncaught JavaScript exceptions',flush=True)
        ws.close()
    finally:
        if browser:
            browser.terminate()
            try:browser.wait(timeout=5)
            except subprocess.TimeoutExpired:browser.kill()
        server.terminate();server.wait(timeout=5)
