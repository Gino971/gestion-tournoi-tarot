import { initIphoneFixedCommands } from './iphone-fixed-commands.js?v=1.1.23'

// Each score page keeps its own sign key in the title; it never moves with focus.
export function initIphoneScoreSign (win = window) {
  if (!/iPhone|iPod/.test(win.navigator.userAgent)) return
  const doc = win.document
  if (doc.querySelector('[data-score-sign]')) return
  doc.body.classList.add('iphone-score-sign-enabled')
  const buttons = new Map()
  let input = null
  const editable = element => element?.matches?.('input.saisie-input, input.manual-manche-input') && !element.disabled && !element.readOnly
  const screenOf = element => element?.closest('.screen')?.id.replace('screen-', '')
  for (const screen of ['feuille', 'soiree']) {
    const heading = doc.querySelector(`#screen-${screen} > .screen-command-bar h2`)
    if (!heading) continue
    let group = heading.parentElement
    if (!group.classList.contains('screen-title')) {
      group = doc.createElement('div')
      heading.replaceWith(group)
      group.append(heading)
    }
    group.classList.add('iphone-score-title')
    const button = doc.createElement('button')
    button.id = screen === 'feuille' ? 'iphone-score-sign' : 'iphone-score-sign-soiree'
    button.dataset.scoreSign = screen
    button.type = 'button'
    button.textContent = '±'
    button.title = 'Changer le signe du score'
    button.setAttribute('aria-label', button.title)
    button.disabled = true
    group.append(button)
    buttons.set(screen, button)
    // Prevent focus loss so iOS retains its numeric keyboard.
    button.addEventListener('pointerdown', event => event.preventDefault())
    button.addEventListener('mousedown', event => event.preventDefault())
    button.addEventListener('click', () => {
      if (!editable(input) || !input.isConnected || screenOf(input) !== screen) return
      const value = input.value.trim()
      input.value = value.startsWith('-') ? value.slice(1) : `-${value || '0'}`
      input.dispatchEvent(new win.Event('input', { bubbles: true }))
      input.dispatchEvent(new win.Event('change', { bubbles: true }))
      input.focus({ preventScroll: true })
      if (value === '') input.setSelectionRange(1, 2)
      else input.setSelectionRange(input.value.length, input.value.length)
    })
  }
  const update = () => {
    input = editable(doc.activeElement) ? doc.activeElement : null
    for (const [screen, button] of buttons) button.disabled = !input || screenOf(input) !== screen
  }
  initIphoneFixedCommands(win)
  doc.addEventListener('focusin', update)
  doc.addEventListener('focusout', () => win.queueMicrotask(update))
}
