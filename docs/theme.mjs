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
  const header = document.querySelector('.masthead-inner, .nav-inner')
  if (!header) return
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
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount)
else mount()
