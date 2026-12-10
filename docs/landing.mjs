const switcher = document.querySelector('.switcher')
const tabs = [...switcher.querySelectorAll('button')]
const panels = tabs.map(tab => document.getElementById(tab.getAttribute('aria-controls')))

function showTab(index) {
  tabs.forEach((tab, i) => {
    tab.setAttribute('aria-selected', String(i === index))
    tab.tabIndex = i === index ? 0 : -1
    panels[i].hidden = i !== index
  })
}

switcher.setAttribute('role', 'tablist')
tabs.forEach((tab, index) => {
  tab.setAttribute('role', 'tab')
  panels[index].setAttribute('role', 'tabpanel')
  panels[index].setAttribute('aria-labelledby', tab.id)
  panels[index].tabIndex = 0
  tab.addEventListener('click', () => showTab(index))
  tab.addEventListener('keydown', event => {
    const options = {
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }
    if (!(event.key in options)) return
    event.preventDefault()
    showTab(options[event.key])
    tabs[options[event.key]].focus()
  })
})
showTab(0)
switcher.hidden = false
