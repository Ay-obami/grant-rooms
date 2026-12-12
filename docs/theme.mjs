import {deployment} from './deployment.mjs'
import {rpcClient} from './rpc-health.mjs'
import {mountWallet} from './wallet-ui.mjs'
const key = 'grant-rooms/theme'
const media = matchMedia('(prefers-color-scheme: dark)')
let preference = 'system'
try { const value = localStorage.getItem(key); if (['system', 'light', 'dark'].includes(value)) preference = value } catch {}
function apply() {
  const active = preference === 'system' ? (media.matches ? 'dark' : 'light') : preference
  document.documentElement.dataset.theme = active
  document.documentElement.style.colorScheme = active
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', active === 'dark' ? '#111121' : '#f7f7fc')
  const field = document.getElementById('theme-select')
  if (field) field.value = preference
}
apply()
media.addEventListener('change', apply)
window.addEventListener('storage', event => {
  if (event.key === key) { preference = ['system','light','dark'].includes(event.newValue) ? event.newValue : 'system'; apply() }
})
function mount() {
  if(deployment.signingEnabled===false||deployment.walletQA){
    const banner=document.createElement('aside')
    banner.className='release-preview-banner'
    banner.setAttribute('role','status')
    banner.textContent=deployment.walletQA?'Onyx V2 wallet QA: use a disposable testnet wallet. Only a new QA program may be signed; network fees apply. Never use real funds.':'Onyx V2 read-only preview. Testnet records only. Signing is disabled pending public verification.'
    document.body.prepend(banner)
  }
  const header = document.querySelector('.masthead-inner, .nav-inner')
  if (!header) return
  mountWallet(header.closest('header')||header)
  const label = document.createElement('label')
  label.className = 'theme-control'
  const span = document.createElement('span')
  span.textContent = 'Theme'
  const select = document.createElement('select')
  select.id = 'theme-select'
  select.setAttribute('aria-label', 'Color theme')
  for (const [value, text] of [['system','System'],['light','Light'],['dark','Dark']]) {
    const option = document.createElement('option'); option.value = value; option.textContent = text; select.append(option)
  }
  select.addEventListener('change', () => {
    preference = select.value
    try { localStorage.setItem(key, preference) } catch {}
    apply()
  })
  label.append(span, select); header.append(label); apply()
  const network=document.createElement('button')
  network.type='button'; network.className='rpc-health-control'
  network.textContent='Check network'
  network.title='Verify the Onyx chain, block freshness and package availability'
  const status=document.createElement('span')
  status.className='rpc-health-status';status.setAttribute('role','status')
  network.onclick=async()=>{
    network.disabled=true; status.textContent='Checking...'
    try{await rpcClient.select(true);status.textContent='Network verified';status.dataset.state='ready'}
    catch{status.textContent='Network unavailable or stale';status.dataset.state='error'}
    finally{network.disabled=false}
  }
  const health=document.createElement('div')
  health.className='rpc-health-group';health.append(network,status);header.append(health)
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount)
else mount()
