// A single accessory key keeps the iPhone numeric keyboard for signed scores.
export function initIphoneScoreSign (win = window) {
  if (!/iPhone|iPod/.test(win.navigator.userAgent)) return
  const doc = win.document
  if (doc.getElementById('iphone-score-sign')) return
  const button = doc.createElement('button')
  button.id = 'iphone-score-sign'
  button.type = 'button'
  button.textContent = '±'
  button.title = 'Changer le signe du score'
  button.setAttribute('aria-label', button.title)
  button.disabled = true
  doc.body.classList.add('iphone-score-sign-enabled')
  const titles = new Map()
  for (const screen of ['feuille', 'soiree']) {
    const heading = doc.querySelector(`#screen-${screen} > .screen-command-bar h2`)
    if (!heading) continue
    const group = doc.createElement('div')
    group.className = 'iphone-score-title'
    heading.replaceWith(group)
    group.append(heading)
    titles.set(screen, group)
  }
  if (!titles.size) return
  titles.get('feuille')?.append(button)
  let input = null
  const editable = element => element?.matches?.('input.saisie-input, input.manual-manche-input') && !element.disabled && !element.readOnly
  doc.addEventListener('focusin', event => {
    input = editable(event.target) ? event.target : null
    button.disabled = !input
    if (input) {
      const screen = input.closest('.screen')?.id.replace('screen-', '')
      titles.get(screen)?.append(button)
    }
  })
  doc.addEventListener('focusout', () => {
    win.queueMicrotask(() => {
      if (!editable(doc.activeElement)) { input = null;button.disabled = true }
    })
  })
  // Retain focus and the numeric keyboard when the accessory is touched.
  button.addEventListener('pointerdown', event => event.preventDefault())
  button.addEventListener('mousedown', event => event.preventDefault())
  button.addEventListener('click', () => {
    if (!editable(input) || !input.isConnected) { button.disabled = true;return }
    const value = input.value.trim()
    input.value = value.startsWith('-') ? value.slice(1) : `-${value || '0'}`
    input.dispatchEvent(new win.Event('input', { bubbles: true }))
    input.dispatchEvent(new win.Event('change', { bubbles: true }))
    input.focus({ preventScroll: true })
    if (value === '') input.setSelectionRange(1, 2)
    else input.setSelectionRange(input.value.length, input.value.length)
  })
  doc.addEventListener('click', event => {
    const screen = event.target.closest('nav [data-screen]')?.dataset.screen
    if (titles.has(screen)) {
      titles.get(screen).append(button)
      input = null
      button.disabled = true
    }
  })
}
