import { calculRotationsRainbow } from '../rotations.js'

export const FIXED_EXCLUSION_POLICY = 'first-excluded-replacement-v1'
const normal = name => String(name || '').trim().toLocaleLowerCase('fr')
const copy = value => JSON.parse(JSON.stringify(value))

// The first excluded player has no route. Every other player keeps a nominal
// route for the entire tournament; replacements never modify that route.
export function createExcludedBasePlan (fullTirage, firstExcluded, rounds) {
  const players = fullTirage.map((p, index) => typeof p === 'string' ? { nom: p, numero: index + 1 } : { ...p })
  const active = players.filter(p => normal(p.nom) !== normal(firstExcluded))
  if (!firstExcluded || active.length !== players.length - 1 || active.length < 4 || active.length % 4) throw new Error('Le mode exclu exige un joueur remplaçant et des tables complètes de quatre joueurs.')
  return calculRotationsRainbow(active, rounds, false)
}

export function applyFixedExclusions (basePlan, replacement, exclusions = []) {
  const result = copy(basePlan)
  for (const [index, tables] of Object.values(result).entries()) {
    const excluded = exclusions[index]
    if (!excluded || normal(excluded) === normal(replacement.nom)) continue
    let matches = 0
    for (const table of tables) table.joueurs = table.joueurs.map(player => {
      if (normal(player.nom) !== normal(excluded)) return player
      matches++
      // Seat metadata stays at the same position; identity belongs to the replacement.
      return { ...player, nom: replacement.nom, numero: replacement.numero, id: replacement.id }
    })
    if (matches !== 1) throw new Error(`Impossible de retrouver la place de ${excluded} pour la manche ${index + 1}.`)
  }
  return result
}

export function replacementNotice (basePlan, replacementName, excluded, roundIndex) {
  if (!excluded || normal(excluded) === normal(replacementName)) return ''
  const tables = Object.values(basePlan || {})[roundIndex] || []
  for (const table of tables) {
    const seat = table.joueurs.findIndex(p => normal(p.nom) === normal(excluded))
    if (seat >= 0) return `${replacementName} remplace ${excluded} · ${['N', 'S', 'E', 'O'][seat]}${table.table}. ${excluded} est exclu pour cette manche.`
  }
  return ''
}

// Keep a manually edited route nominal, so the next exclusion cannot erase it.
export function nominalFromActualPlan (actualPlan, firstExcluded, exclusions, fullTirage) {
  const result = copy(actualPlan)
  for (const [index, tables] of Object.values(result).entries()) {
    const excluded = exclusions[index]
    if (!excluded || normal(excluded) === normal(firstExcluded)) continue
    const original = fullTirage.find(player => normal(player.nom) === normal(excluded))
    if (!original) continue
    for (const table of tables) table.joueurs = table.joueurs.map(player => normal(player.nom) === normal(firstExcluded) ? { ...player, nom: original.nom, numero: original.numero, id: original.id } : player)
  }
  return result
}
