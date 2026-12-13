// Visite de découverte : seules les commandes de navigation sont actionnées.
const steps = [
  ['joueurs', '#saisie-joueur-express', 'Bienvenue ! Ajoutez vos joueurs', 'Saisissez un nom puis cliquez sur Ajouter. Cochez ensuite les personnes présentes dans la liste générale. Cette visite explique les commandes sans créer de joueurs ni modifier vos données.'],
  ['joueurs', '#nb-parties', 'Choisissez le format', 'Réglez le nombre de manches avec les boutons + et −. Vérifiez les parties par manche et la répartition des tables proposée pour votre effectif.'],
  ['joueurs', '#btn-tirage', 'Préparez les placements', 'Tirage au sort répartit les joueurs et prépare les rotations. Attention : relancer un tirage efface les scores et les brouillons. Le guide ne lance jamais ce tirage.'],
  ['plan', 'nav [data-screen="plan"]', 'Consultez le plan', 'Retrouvez ici les placements par manche. En vue tables, deux clics sur des joueurs permettent de permuter leurs places. Les manches contenant des scores sont protégées.'],
  ['parcours', 'nav [data-screen="parcours"]', 'Distribuez les fiches', 'Choisissez Tous les joueurs puis Ouvrir les fiches PDF. Imprimez le document depuis votre lecteur PDF pour distribuer les parcours.'],
  ['feuille', 'nav [data-screen="feuille"]', 'Saisissez les scores', 'Sélectionnez la bonne manche, puis saisissez le score de l’attaquant : les défenseurs sont calculés automatiquement. La coche verte valide toutes les tables. Les brouillons seuls ne sont pas encore des résultats validés.'],
  ['timer', 'nav [data-screen="timer"]', 'Suivez le temps', 'Lancez le minuteur pour la manche. Les raccourcis proposent plusieurs durées. Le bouton clignote en rouge lorsque le temps est écoulé.'],
  ['soiree', 'nav [data-screen="soiree"]', 'Terminez le tournoi', 'Contrôlez la date, les totaux et les gains. Après validation de toutes les manches, utilisez la coche verte de fin de tournoi pour enregistrer les résultats.'],
  ['recap', 'nav [data-screen="recap"]', 'Retrouvez les résultats', 'Cliquez sur une date du récapitulatif pour consulter un tournoi enregistré. Classement affiche le cumul annuel.'],
  ['arbitrage', 'nav [data-screen="arbitrage"]', 'Consultez les règles', 'Recherchez dans les fascicules d’arbitrage. Gérer la bibliothèque permet de gérer vos documents.'],
  [null, '#btn-sauvegarde', 'Conservez une sauvegarde', 'La sauvegarde générale exporte vos données dans un fichier JSON. Il n’y a pas de synchronisation automatique entre appareils. Restauration permet de reprendre ce fichier sur un autre appareil.'],
  ['aide', '#guided-tour-start', 'Vous êtes prêt', 'Retrouvez les explications détaillées dans Aide. Le bouton Guide permet de relancer les bulles à tout moment. Fermer, Terminer ou la touche Échap désactive la visite.']
]
const toggle = document.getElementById('guided-tour-toggle')
const start = document.getElementById('guided-tour-start')
const dialog = document.createElement('dialog')
dialog.className = 'guided-tour'
dialog.setAttribute('aria-labelledby', 'guided-tour-title')
dialog.setAttribute('aria-describedby', 'guided-tour-text')
dialog.innerHTML = `<div class="guided-tour-spot" aria-hidden="true"></div><section class="guided-tour-card"><button type="button" class="guided-tour-close" aria-label="Fermer et désactiver la visite guidée">Fermer ×</button><p class="guided-tour-progress"></p><h2 id="guided-tour-title"></h2><p id="guided-tour-text"></p><div class="guided-tour-actions"><button type="button" class="guided-tour-prev">Précédent</button><button type="button" class="guided-tour-next">Suivant</button></div><small>Échap pour désactiver • Aucune donnée modifiée</small></section>`
document.body.append(dialog)
const card = dialog.querySelector('.guided-tour-card')
const spot = dialog.querySelector('.guided-tour-spot')
const prev = dialog.querySelector('.guided-tour-prev')
const next = dialog.querySelector('.guided-tour-next')
let index = 0
let target = null
let returnFocus = null
let originalScreen = null
function remember (enabled) {
  toggle.setAttribute('aria-pressed', String(enabled))
  toggle.title = enabled ? 'Désactiver la visite guidée' : 'Activer la visite guidée'
  try { localStorage.setItem('tarot_guided_tour', JSON.stringify({ enabled, index })) } catch (_) {}
}
function position () {
  if (!dialog.open) return
  const r = target?.getBoundingClientRect()
  const visible = r && r.width > 0 && r.height > 0
  spot.hidden = !visible
  if (visible) {
    Object.assign(spot.style, { left: `${r.left - 4}px`, top: `${r.top - 4}px`, width: `${r.width + 8}px`, height: `${r.height + 8}px` })
  }
  const margin = 12
  const width = card.getBoundingClientRect().width
  const height = card.getBoundingClientRect().height
  const left = visible ? Math.max(margin, Math.min(r.left, innerWidth - width - margin)) : Math.max(margin, (innerWidth - width) / 2)
  let top = visible ? r.bottom + 16 : margin
  if (top + height > innerHeight - margin) top = visible ? r.top - height - 16 : margin
  top = Math.max(margin, Math.min(top, innerHeight - height - margin))
  Object.assign(card.style, { left: `${left}px`, top: `${top}px` })
}
function render () {
  const [screen, selector, title, text] = steps[index]
  if (screen) document.querySelector(`nav [data-screen="${screen}"]`)?.click()
  target = document.querySelector(selector)
  target?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
  dialog.querySelector('.guided-tour-progress').textContent = `Étape ${index + 1} sur ${steps.length}`
  dialog.querySelector('h2').textContent = title
  dialog.querySelector('#guided-tour-text').textContent = text
  prev.disabled = index === 0
  next.textContent = index === steps.length - 1 ? 'Terminer' : 'Suivant'
  remember(true)
  position()
  requestAnimationFrame(position)
  next.focus({ preventScroll: true })
}
function begin (resume = false, trigger = toggle) {
  if (dialog.open) return
  returnFocus = trigger
  originalScreen = document.querySelector('nav button.active[data-screen]')?.dataset.screen
  if (!resume) index = 0
  dialog.showModal()
  render()
}
function stop () {
  dialog.close()
  remember(false)
  if (originalScreen) document.querySelector(`nav [data-screen="${originalScreen}"]`)?.click()
  if (returnFocus?.getClientRects().length) returnFocus.focus({ preventScroll: true })
  else toggle.focus({ preventScroll: true })
}
toggle.addEventListener('click', () => dialog.open ? stop() : begin())
start.addEventListener('click', () => begin(false, start))
dialog.querySelector('.guided-tour-close').addEventListener('click', stop)
dialog.addEventListener('cancel', event => { event.preventDefault(); stop() })
prev.addEventListener('click', () => { if (index > 0) { index--; render() } })
next.addEventListener('click', () => { if (index === steps.length - 1) stop(); else { index++; render() } })
window.addEventListener('resize', position)
window.addEventListener('scroll', position, true)
try {
  const saved = JSON.parse(localStorage.getItem('tarot_guided_tour') || 'null')
  if (saved?.enabled) {
    index = Number.isInteger(saved.index) ? Math.max(0, Math.min(saved.index, steps.length - 1)) : 0
    window.addEventListener('load', () => begin(true), { once: true })
  }
} catch (_) {}
