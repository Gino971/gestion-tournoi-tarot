import { showConfirmation } from '../lib/confirmation.js'
import { clone, signature, optimizePlan, exchange, encounters, itinerary, isMort, encounterPlan, summarizeTableVisits } from './core.js'
import { createTrackingSheetsPdf } from './print-pdf.js'
import { initLibrary, readLibrary, writeLibrary } from './library.js'

const STORE = 'gestion_rotation_tools_v1'
const MOVEMENT_POLICY = 'balance-special-visits-first-v1'
export function initRotationTools (api) {
  const $ = id=>document.getElementById(id)
  const header = document.querySelector('body > header')
  if (typeof ResizeObserver !== 'undefined') {
    const layoutObserver = new ResizeObserver(entries => {
      for (const { target } of entries) {
        const height = `${target.getBoundingClientRect().height}px`
        if (target === header) document.documentElement.style.setProperty('--gestion-header-height', height)
        else target.closest('.screen')?.style.setProperty(target.matches('.screen-command-bar') ? '--command-bar-height' : '--reader-command-height', height)
      }
    })
    if (header) layoutObserver.observe(header)
    document.querySelectorAll('.screen-command-bar, #arb-reader .secondary-command-bar').forEach(bar => layoutObserver.observe(bar))
  }
  let history = null, selection = null, dragged = null, committing = false
  try {history = JSON.parse(localStorage.getItem(STORE) || 'null')} catch {}
  const persist = ()=>{localStorage.setItem(STORE, JSON.stringify(history))}
  const report = error=>api.notify(error.message || String(error))
  const run = fn=>async event=>{try {await fn(event)} catch (error){await report(error)}}
  function prepare (rotations) {
    if (!rotations || !Object.keys(rotations).length) return rotations
    const input = signature(rotations), key = api.context()
    const fixed = api.fixedPrefix()
    const improve = (plan, prefix, protectedPrefix = 0) => ({
      ...plan,
      ...optimizePlan(encounterPlan(plan, api.serpentinRound()), prefix, protectedPrefix)
    })
    const isSpecial = plan => Object.values(encounterPlan(plan, api.serpentinRound())).some(tables => tables.some(table => table.joueurs.some(isMort) || table.joueurs.length !== 4))
    // Update automatic plans, keeping played rounds and manual edits intact.
    if (history?.key === key && history.movementPolicy !== MOVEMENT_POLICY && api.mode() !== 'exclu' && !history.undo.length && !history.redo.length && isSpecial(history.current)) {
      const previous = signature(history.current)
      history.current = improve(history.current, Math.max(1, fixed), fixed)
      history.original = clone(history.current)
      history.movementPolicy = MOVEMENT_POLICY
      persist()
      if (input === previous) return clone(history.current)
    }
    if (history?.key === key && signature(history.current) === input) return rotations
    if (history?.key === key && signature(history.source) === input) return clone(history.current)
    // New movement/roster/round count: retain already edited prefix only when
    // it derives from the exact same initial source and tournament context.
    let source = clone(rotations), current = clone(rotations), original, undo = [], redo = []
    const special = isSpecial(current)
    if (special && api.mode() !== 'exclu') current = improve(current, Math.max(1, fixed), fixed)
    original = clone(current)
    if (history?.key === key) {
      const oldKeys = Object.keys(history.source), keys = Object.keys(source)
      const shared = Math.min(oldKeys.length, keys.length)
      if (shared && signature(Object.fromEntries(keys.slice(0, shared).map((k, i)=>[k, source[k]]))) === signature(Object.fromEntries(oldKeys.slice(0, shared).map(k=>[k, history.source[k]])))) {
        for (let i = 0;i < shared;i++) current[keys[i]] = clone(history.current[oldKeys[i]])
        if (special && keys.length > shared) current = improve(current, shared, shared)
        const adapt = snapshot => {
          let result = clone(original)
          for (let i = 0;i < shared;i++) result[keys[i]] = clone(snapshot[oldKeys[i]])
          if (special && keys.length > shared) result = improve(result, shared, shared)
          return result
        }
        original = adapt(history.original)
        undo = history.undo.map(adapt);redo = history.redo.map(adapt)
      }
    }
    history = { key, source, original, current: clone(current), undo, redo, movementPolicy: MOVEMENT_POLICY }
    persist()
    return current
  }
  async function commit (next, action = 'exchange') {
    if (committing) return
    committing = true
    try { await applyCommit(next, action) } finally { committing = false }
  }
  async function applyCommit (next, action) {
    const before = api.get()
    const keys = Object.keys(before)
    const changed = keys.flatMap((key, i)=>signature({ [key]: before[key] }) !== signature({ [key]: next[key] }) ? [i] : [])
    if (!changed.length) return
    await api.assertEditable(changed)
    const previous = clone(history)
    if (action === 'undo') {history.redo.push(clone(before));history.undo.pop()}
    else if (action === 'redo') {history.undo.push(clone(before));history.redo.pop()}
    else {history.undo.push(clone(before));history.redo = []}
    history.current = clone(next)
    try {persist()} catch (error){history = previous;throw error}
    selection = null
    api.set(clone(next))
    await api.refresh()
    render()
  }
  async function select (round, name) {
    if (!selection || selection.round !== round || selection.name === name) {selection = { round, name };decorate();return}
    await commit(exchange(api.get(), round, selection.name, name))
  }
  function decorate () {
    const rotations = api.get()
    if (!rotations) return
    const result = $('rotations-result'), sections = [...result.querySelectorAll('.rotation-block')]
    const regular = encounterPlan(rotations, api.serpentinRound())
    const stats = encounters(regular), regularKeys = Object.keys(regular)
    sections.forEach((section, round)=>{
      const heading = section.querySelector('h3')
      if (heading && !heading.querySelector('.rt-repeat')) {
        const summary = document.createElement('span');summary.className = 'rt-repeat';summary.textContent = regularKeys.includes(Object.keys(rotations)[round]) ? ` · ${stats.totals[regularKeys.indexOf(Object.keys(rotations)[round])]} répétition(s) cumulée(s)` : ' · Serpentin : hors récapitulatif';heading.append(summary)
      }
      section.querySelectorAll('.table-card').forEach((card, tableIndex)=>{
        const table = Object.values(rotations)[round]?.[tableIndex]
        if (!table) return
        const seats = ['.table-seat-north', '.table-seat-south', '.table-seat-east', '.table-seat-west', '.table-seat-exemption']
        table.joueurs.forEach((player, index)=>{
          const seat = card.querySelector(seats[index])
          if (!seat || isMort(player)) return
          seat.tabIndex = 0;seat.setAttribute('role', 'button');seat.setAttribute('aria-label', `Échanger ${player.nom}, manche ${round + 1}`)
          const selected = selection?.round === round && selection.name === player.nom
          seat.classList.toggle('rt-selected', selected);seat.setAttribute('aria-pressed', String(selected));seat.draggable = true
          seat.onclick = run(()=>select(round, player.nom))
          seat.onkeydown = run(event=>{if (['Enter', ' '].includes(event.key)){event.preventDefault();return select(round, player.nom)}})
          seat.ondragstart = event=>{dragged = { round, name: player.nom };event.dataTransfer.setData('text/plain', player.nom)}
          seat.ondragover = event=>{if (dragged?.round === round)event.preventDefault()}
          seat.ondrop = run(async event=>{event.preventDefault();const from = dragged;dragged = null;if (from?.round === round && from.name !== player.nom) await commit(exchange(api.get(), round, from.name, player.nom))})
          seat.ondragend = ()=>{dragged = null}
        })
      })
    })
  }
  function render () {
    const rotations = api.visible()
    const sheets = api.sheets?.() || { rotations, exclusions: api.exclusions() }
    $('rt-undo').disabled = !history?.undo?.length
    $('rt-redo').disabled = !history?.redo?.length
    $('rt-reset').disabled = !history || signature(history.current) === signature(history.original)
    const names = [...new Set([...(api.players() || []).filter(n=>!isMort({ nom: n })), ...Object.values(rotations || {}).flatMap(ts=>ts.flatMap(t=>t.joueurs.filter(p=>!isMort(p)).map(p=>p.nom)))])].sort((a, b)=>a.localeCompare(b, 'fr'))
    const selected = $('rt-player').value
    $('rt-player').replaceChildren(new Option('Tous les joueurs', ''))
    names.forEach(name=>$('rt-player').append(new Option(name, name)))
    if (names.includes(selected))$('rt-player').value = selected
    $('rt-itineraries').replaceChildren();$('rt-encounters').replaceChildren()
    if ((!rotations || !Object.keys(rotations).length) && !history?.current) { $('rt-summary').textContent = 'Préparez un tirage ou une composition pour consulter les rencontres.';return }
    const planned = api.get() || history?.current || {}
    const encounterRounds = encounterPlan(planned, api.serpentinRound())
    const stats = encounters(encounterRounds)
    const repetitions = stats.totals.at(-1) || 0
    $('rt-summary').textContent = `${repetitions} répétition${repetitions > 1 ? 's' : ''}`
    const visits = summarizeTableVisits(stats.stats, names)
    for (const [kind, size] of [['three', 3], ['five', 5]]) {
      const card = document.createElement('article');card.className = 'rt-card'
      const heading = document.createElement('h3');heading.textContent = `Tables à ${size}`;card.append(heading)
      for (const group of visits[kind]) {
        const line = document.createElement('p')
        line.textContent = `${group.players} joueur${group.players > 1 ? 's' : ''} ${group.players > 1 ? 'jouent' : 'joue'} ${group.times} fois à ${size}`
        card.append(line)
      }
      $('rt-encounters').append(card)
    }
    for (const name of names.filter(n=>!$('rt-player').value || n === $('rt-player').value)) {
      const card = document.createElement('article');card.className = 'rt-card'
      const heading = document.createElement('h3');heading.textContent = name;card.append(heading)
      for (const position of itinerary(sheets.rotations || {}, name, sheets.exclusions)) {
        const row = document.createElement('p');row.textContent = `${position.round} : ${position.excluded ? 'Exclu' : position.pending ? 'À définir' : `Table ${position.table} · ${position.seat}`}`;card.append(row)
      }
      $('rt-itineraries').append(card)
    }
    decorate()
  }
  async function pdf () {
    const sheets = api.sheets?.(true) || { rotations: api.visible(), exclusions: api.exclusions() }
    const rotations = sheets.rotations
    if (!rotations || !Object.keys(rotations).length) throw new Error('Préparez le plan de table avant de créer les fiches.')
    const desktop = !!window.electronAPI
    // Reserve the browser tab during the click, before asynchronous PDF generation.
    const viewer = desktop ? null : window.open('about:blank', '_blank')
    if (!desktop && !viewer) throw new Error('Autorisez l’ouverture d’un nouvel onglet pour afficher les fiches PDF.')
    if (viewer) viewer.opener = null
    try {
      const names = [...$('rt-player').options].map(o=>o.value).filter(Boolean)
      const selected = $('rt-player').value
      const bytes = await createTrackingSheetsPdf({ rotations, names, count: names.length, rounds: Object.keys(rotations).length, exclusions: sheets.exclusions }, selected ? names.indexOf(selected) + 1 : 0)
      if (desktop) {
        if (!window.electronAPI.openTrackingPDF) throw new Error('Fermez puis relancez l’application mise à jour pour ouvrir les fiches PDF.')
        await window.electronAPI.openTrackingPDF(bytes, selected ? 'fiche-joueur.pdf' : 'fiches-joueurs.pdf')
      } else {
        const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
        viewer.location.replace(url)
        setTimeout(() => URL.revokeObjectURL(url), 300000)
      }
      showConfirmation()
    } catch (error) {
      viewer?.close()
      throw error
    }
  }
  $('rt-player').onchange = render
  $('rt-prev').onclick = ()=>{const el = $('rt-player');el.selectedIndex = Math.max(1, el.selectedIndex - 1);render()}
  $('rt-next').onclick = ()=>{const el = $('rt-player');el.selectedIndex = Math.min(el.options.length - 1, el.selectedIndex + 1);render()}
  $('rt-undo').onclick = run(()=>history?.undo.length && commit(clone(history.undo.at(-1)), 'undo'))
  $('rt-redo').onclick = run(()=>history?.redo.length && commit(clone(history.redo.at(-1)), 'redo'))
  $('rt-reset').onclick = run(()=>history && commit(clone(history.original), 'reset'))
  $('rt-pdf').onclick = run(event=>{event.preventDefault();return pdf()})
  document.querySelectorAll('nav button[data-screen="rencontres"],nav button[data-screen="parcours"]').forEach(button=>button.addEventListener('click', run(async ()=>{await api.refreshPlan();render()})))
  initLibrary({ button: document.querySelector('[data-screen="arbitrage"]'), panel: $('screen-arbitrage'), notify: api.notify, confirm: api.confirm })
  return {
    prepare, render,
    reset (){history = null;localStorage.removeItem(STORE)},
    async export (){return { history, library: await readLibrary() }},
    async restore (data){if (data?.library) await writeLibrary(data.library);history = null;localStorage.removeItem(STORE);if (data?.history?.current && data.history.source && Array.isArray(data.history.undo) && Array.isArray(data.history.redo)){history = clone(data.history);persist()}}
  }
}
