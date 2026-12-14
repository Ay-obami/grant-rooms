import {deployment} from './deployment.mjs'

const query = new URLSearchParams(location.search)
const invoice = query.get('invoice')
const v2 = ['onyx-v2', 'onyx-v2-preview', 'onyx-v2-wallet-qa'].includes(deployment.version)

if (v2 && invoice !== null && query.get('edition') !== 'onyx-v2') {
  // The deployed Gnoweb links contain only the invoice number. Both realms reuse IDs.
  const main = document.querySelector('main')
  const heading = document.createElement('h1')
  heading.textContent = 'Choose an invoice edition'
  const description = document.createElement('p')
  description.textContent = 'This older link omits the grant deployment. The same invoice number can exist in both editions.'
  const actions = document.createElement('div')
  actions.className = 'panel-actions'
  const link = (text, href) => {
    const anchor = document.createElement('a')
    anchor.className = 'button button-outline'
    anchor.textContent = text
    anchor.href = href
    return anchor
  }
  if (/^[1-9]\d{0,18}$/.test(invoice) && BigInt(invoice) <= 9223372036854775807n) {
    const legacyLedger = 'https://onyx.testnets.gno.land/r/g1cjsgyp3wek577hftrt7fnn82srq0rehqhahvjc/grantviews'
    query.set('edition', 'onyx-v2')
    actions.append(link('Open Onyx V2 invoice', './payments.html?' + query),
      link('Open Onyx V1 invoice in Gnoweb', legacyLedger + ':invoice/' + invoice))
  } else {
    description.textContent = 'The invoice number in this link is invalid.'
  }
  actions.append(link('Invoices workspace', './payments.html'))
  main.replaceChildren(heading, description, actions)
} else {
  await import('./payments.mjs')
}
