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
