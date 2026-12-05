import test from 'node:test'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'
import { initIphoneScoreSign } from '../frontend/lib/iphone-score-sign.js'

test('one iPhone sign key toggles numeric scores and ignores locked fields', async () => {
  const dom = new JSDOM('<section id="screen-feuille" class="screen"><div class="screen-command-bar"><h2>Saisie scores</h2></div><input class="saisie-input" inputmode="decimal"><input class="manual-manche-input" inputmode="decimal"><input class="saisie-input" readonly><input id="name"></section>')
  const win = dom.window, doc = win.document
  Object.defineProperty(win.navigator, 'userAgent', { value: 'iPhone', configurable: true })
  initIphoneScoreSign(win);initIphoneScoreSign(win)
  const key = doc.getElementById('iphone-score-sign'), inputs = doc.querySelectorAll('input')
  assert.equal(doc.querySelectorAll('#iphone-score-sign').length, 1)
  assert.ok(key.closest('.iphone-score-title'))
  assert.ok(!key.hidden)
  assert.equal(key.closest('.screen-command-bar').style.position, 'fixed')
  assert.ok(!doc.querySelector('.iphone-command-spacer').hidden)
  assert.ok(key.disabled)
  let edits = 0
  inputs[0].addEventListener('input', () => edits++)
  inputs[0].value = '120';inputs[0].focus();key.click()
  assert.equal(inputs[0].value, '-120')
  assert.equal(doc.activeElement, inputs[0])
  assert.equal(inputs[0].inputMode, 'decimal')
  key.click();assert.equal(inputs[0].value, '120');assert.equal(edits, 2)
  inputs[1].focus();key.click()
  assert.equal(inputs[1].value, '-0')
  assert.equal(inputs[1].selectionStart, 1)
  inputs[2].focus();assert.ok(key.disabled)
  inputs[0].focus();inputs[0].blur()
  await new Promise(resolve => win.queueMicrotask(resolve))
  assert.ok(key.disabled)
  dom.window.close()
})
test('desktop and Android have no extra sign control', () => {
  const dom = new JSDOM('')
  initIphoneScoreSign(dom.window)
  assert.equal(dom.window.document.getElementById('iphone-score-sign'), null)
  dom.window.close()
})

test('fixed command band follows keyboard viewport panning and releases hidden pages', async () => {
  const { initIphoneFixedCommands } = await import('../frontend/lib/iphone-fixed-commands.js')
  const dom = new JSDOM('<header></header><section id="screen-feuille"><div class="screen-command-bar"></div></section>')
  const win = dom.window, doc = win.document
  const viewport = new win.EventTarget()
  viewport.offsetTop = 0
  Object.defineProperty(win, 'visualViewport', { value: viewport })
  doc.querySelector('header').getBoundingClientRect = () => ({ bottom: 60 })
  const screen = doc.getElementById('screen-feuille'), bar = screen.firstElementChild
  screen.getBoundingClientRect = () => ({ left: 12, width: 366 })
  bar.getBoundingClientRect = () => ({ height: 45 })
  initIphoneFixedCommands(win)
  assert.equal(bar.style.position, 'fixed')
  assert.equal(bar.style.top, '64px')
  assert.equal(doc.querySelector('.iphone-command-spacer').style.height, '45px')
  viewport.offsetTop = 150
  viewport.dispatchEvent(new win.Event('scroll'))
  await new Promise(resolve => win.setTimeout(resolve, 10))
  assert.equal(bar.style.top, '154px')
  screen.classList.add('hidden')
  await new Promise(resolve => win.setTimeout(resolve, 10))
  assert.ok(doc.querySelector('.iphone-command-spacer').hidden)
  assert.equal(bar.style.position, '')
  dom.window.close()
})

test('manual tournament entry has its own persistent sign key beside its title', async () => {
  const dom = new JSDOM('<section id="screen-feuille" class="screen hidden"><div class="screen-command-bar"><h2>Saisie scores</h2></div><input class="saisie-input"></section><section id="screen-soiree" class="screen"><div class="screen-header screen-command-bar"><div class="screen-title"><h2>Saisie tournoi</h2><button id="trash"></button></div></div><input class="manual-manche-input" inputmode="decimal"></section>')
  const win = dom.window, doc = win.document
  Object.defineProperty(win.navigator, 'userAgent', { value: 'iPhone' })
  initIphoneScoreSign(win)
  const key = doc.getElementById('iphone-score-sign-soiree'), field = doc.querySelector('.manual-manche-input')
  const parent = key.parentElement
  assert.ok(parent.classList.contains('screen-title'))
  assert.equal(parent.querySelector('h2').textContent, 'Saisie tournoi')
  assert.equal(key.closest('.screen-command-bar').style.position, 'fixed')
  field.value = '150';field.focus();key.click()
  assert.equal(field.value, '-150')
  assert.equal(field.inputMode, 'decimal')
  assert.equal(doc.activeElement, field)
  key.click();assert.equal(field.value, '150')
  field.blur();await new Promise(resolve => win.queueMicrotask(resolve))
  assert.equal(key.parentElement, parent)
  assert.ok(!key.hidden)
  assert.ok(key.disabled)
  dom.window.close()
})
