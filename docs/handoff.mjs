export function vendorInvoiceURL(roomId, treasury) {
  return './payments.html?' + new URLSearchParams({role:'vendor', room:roomId, treasury})
}

export function isPublicInvoice(search) {
  return search.has('invoice') && !['funder', 'manager', 'vendor'].includes(search.get('role'))
}

export function managerInvoiceURL(invoiceId, roomId) {
  const params = new URLSearchParams({invoice:invoiceId})
  if (roomId) {
    params.set('room', roomId)
    params.set('role', 'manager')
  }
  return './payments.html?' + params
}

export async function copyLink(href, feedback, confirmation) {
  try {
    await navigator.clipboard.writeText(new URL(href, location.href).href)
    feedback.textContent = confirmation
  } catch {
    feedback.textContent = 'Open the link and copy it from your address bar.'
  }
}
