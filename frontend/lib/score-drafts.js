const KEY = 'gestion_score_drafts_v1'
export function readScoreDrafts (storage = localStorage) {
  try { const data = JSON.parse(storage.getItem(KEY) || '{}');return data && !Array.isArray(data) && typeof data === 'object' ? data : {} } catch { return {} }
}
export function restoreScoreDrafts (data, storage = localStorage) { storage.setItem(KEY, JSON.stringify(data || {})) }
export function clearScoreDrafts (storage = localStorage) { storage.removeItem(KEY) }
export function saveScoreDraft (round, table, storage = localStorage) {
  const drafts = readScoreDrafts(storage)
  drafts[round] = drafts[round] || {}
  drafts[round][table.table] = JSON.parse(JSON.stringify({ ...table, draftRound: round }))
  restoreScoreDrafts(drafts, storage)
}
export function roundScoreDrafts (round, storage = localStorage) {
  return Object.values(readScoreDrafts(storage)[round] || {})
}
