// Safari can pan the visual viewport when its keyboard opens. Follow that viewport
// explicitly: ordinary sticky positioning follows only the document scroll.
export function initIphoneFixedCommands (win) {
  const doc = win.document
  const header = doc.querySelector('body > header')
  const entries = ['feuille', 'soiree'].map(name => {
    const screen = doc.getElementById(`screen-${name}`)
    const bar = screen?.querySelector(':scope > .screen-command-bar')
    if (!bar) return null
    const spacer = doc.createElement('div')
    spacer.className = 'iphone-command-spacer'
    spacer.hidden = true
    bar.before(spacer)
    return { screen, bar, spacer }
  }).filter(Boolean)
  const update = () => {
    if (!doc.body) return
    const viewportTop = win.visualViewport?.offsetTop || 0
    const headerBottom = header?.getBoundingClientRect().bottom || 0
    for (const { screen, bar, spacer } of entries) {
      const active = !screen.classList.contains('hidden')
      spacer.hidden = !active
      if (!active) {
        for (const prop of ['position', 'top', 'left', 'width']) bar.style.removeProperty(prop)
        continue
      }
      const rect = screen.getBoundingClientRect()
      bar.style.position = 'fixed'
      bar.style.top = `${Math.max(viewportTop, headerBottom) + 4}px`
      bar.style.left = `${rect.left}px`
      bar.style.width = `${rect.width}px`
      const margin = parseFloat(win.getComputedStyle(bar).marginBottom) || 0
      spacer.style.height = `${bar.getBoundingClientRect().height + margin}px`
    }
  }
  let pending = false
  const schedule = () => {
    if (pending) return
    pending = true
    const frame = win.requestAnimationFrame?.bind(win) || (fn => win.setTimeout(fn, 0))
    frame(() => { pending = false;update() })
  }
  const observer = new win.MutationObserver(schedule)
  for (const { screen } of entries) observer.observe(screen, { attributes: true, attributeFilter: ['class'] })
  if (win.ResizeObserver) {
    const sizes = new win.ResizeObserver(schedule)
    for (const { bar } of entries) sizes.observe(bar)
    if (header) sizes.observe(header)
  }
  win.addEventListener('scroll', schedule, { passive: true })
  win.addEventListener('resize', schedule)
  win.visualViewport?.addEventListener('scroll', schedule)
  win.visualViewport?.addEventListener('resize', schedule)
  update()
}
