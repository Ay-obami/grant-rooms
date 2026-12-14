import {deployment} from './deployment.mjs'
import {getWalletSnapshot,refreshWallet,connectWallet,disconnectWallet,watchWallet} from './adena.mjs'
import {gnot} from './onyx-workspace.mjs'

export function mountWallet(header) {
  if (document.getElementById('wallet-strip')) return
  const panel = document.createElement('section')
  panel.id = 'wallet-strip'
  panel.className = 'wallet-strip'
  panel.setAttribute('aria-label', 'Wallet status')
  panel.innerHTML = `
    <div class="wallet-strip-inner">
      <div class="wallet-identity">
        <span class="wallet-indicator" aria-hidden="true"></span>
        <div><strong id="wallet-state">Checking wallet…</strong><p id="wallet-detail" role="status"></p><code id="wallet-address" hidden></code></div>
      </div>
      <div class="wallet-actions">
        <div class="wallet-balance" id="wallet-balance" hidden></div>
        <button type="button" id="wallet-copy" hidden>Copy address</button>
        <button type="button" id="wallet-connect" class="button-primary" data-wallet-action="connect">Connect wallet</button>
        <button type="button" id="wallet-refresh" data-wallet-action="refresh" hidden>Refresh wallet status</button>
        <button type="button" id="wallet-disconnect" hidden>Disconnect wallet</button>
        <a class="button button-outline" data-wallet-action="install" href="https://docs.gno.land/users/third-party-wallets/" hidden>Install Adena</a>
      </div>
    </div>`
  header.after(panel)

  const q = id => document.getElementById(id)
  const connect = document.querySelectorAll('[data-wallet-action="connect"]')
  const refresh = document.querySelectorAll('[data-wallet-action="refresh"]')
  const install = document.querySelectorAll('[data-wallet-action="install"]')
  const guideError = q('program-wallet-error')
  let working = false
  const network = deployment.chainId === 'gnoland-1' ? 'Mainnet' : deployment.chainId === 'onyx-1' ? 'Onyx testnet' : 'Local network'

  function paint(state) {
    panel.dataset.state = state.state
    const labels = {
      connected:'Wallet connected', locked:'Wallet locked', disconnected:'Wallet not connected',
      missing:'Adena unavailable', 'wrong-network':'Wrong network', checking:'Checking wallet…',
      connecting:'Waiting for Adena approval…', error:'Wallet unavailable',
    }
    const details = {
      connected:network,
      locked:'Choose Connect wallet and unlock Adena when it opens.',
      missing:'Install Adena or enable its access to this site. Then refresh wallet status.',
      'wrong-network':'Switch Adena to ' + network + ', then choose Connect wallet.',
      checking:'', connecting:'Open the Adena window to unlock or approve the connection.',
      disconnected:state.manual ? 'Disconnected from Grant Rooms. Connect when you’re ready.' :
        state.message?.startsWith('Adena accepted') ? state.message : 'Connect Adena to continue.',
    }
    q('wallet-state').textContent = labels[state.state] || 'Wallet unavailable'
    q('wallet-detail').textContent = details[state.state] ?? state.message ?? ''
    q('wallet-address').hidden = !state.address
    q('wallet-address').textContent = state.address || ''
    q('wallet-address').title = state.address || ''
    q('wallet-copy').hidden = !state.address
    q('wallet-disconnect').hidden = !state.address && state.state !== 'locked'
    q('wallet-disconnect').disabled = working
    q('wallet-balance').hidden = state.state !== 'connected'
    q('wallet-balance').textContent = state.native == null
      ? (state.balanceChecking ? 'Checking balance…' : 'Balance unavailable')
      : gnot(state.native) + (deployment.chainId === 'onyx-1' ? ' test GNOT' : ' GNOT') + (state.balanceChecking ? ' (refreshing)' : '')

    const showConnect = ['checking','disconnected','connecting','locked','wrong-network','error'].includes(state.state)
    for (const button of connect) {
      button.hidden = !showConnect
      button.disabled = working || state.state === 'connecting'
    }
    for (const button of refresh) {
      button.hidden = showConnect
      button.disabled = working
    }
    for (const link of install) link.hidden = state.state !== 'missing'
    if (state.state === 'connected' && guideError) guideError.textContent = ''
  }

  async function run(action) {
    if (working) return
    working = true
    if (guideError) guideError.textContent = ''
    paint(getWalletSnapshot())
    let failure
    try { await action() } catch (error) { failure = error.message }
    finally {
      working = false
      paint(getWalletSnapshot())
      if (failure) {
        q('wallet-detail').textContent = failure
        if (guideError) guideError.textContent = failure
      }
    }
  }
  window.addEventListener('grant-wallet-state', e => paint(e.detail))
  for (const button of connect) button.onclick = () => run(connectWallet)
  for (const button of refresh) button.onclick = () => run(() => refreshWallet({force:true}))
  q('wallet-disconnect').onclick = () => run(disconnectWallet)
  q('wallet-copy').onclick = async () => {
    const address = getWalletSnapshot().address
    if (!address) return
    try {
      await navigator.clipboard.writeText(address)
      q('wallet-copy').textContent = 'Copied'
      setTimeout(() => { q('wallet-copy').textContent = 'Copy address' }, 1600)
    } catch { q('wallet-detail').textContent = 'Select the address to copy it.' }
  }
  paint(getWalletSnapshot())
  watchWallet()
}
