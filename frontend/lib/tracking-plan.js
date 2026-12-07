// The serpentin is the configured final round, not the last round generated so far.
export function trackingPlan (rotations, { serpentinRound = null, excluded = false, fixedExclusion = false, current = 0, validated = () => false } = {}) {
  if (!rotations) return null
  const entries = Object.entries(rotations)
  const numberOf = (key, index) => Number(key.match(/\d+/)?.[0]) || index + 1
  const hasSerpentin = Number.isInteger(serpentinRound) && serpentinRound >= 2
  if (hasSerpentin && !entries.some(([key], i) => numberOf(key, i) === serpentinRound)) {
    entries.push([`Rotation ${serpentinRound}`, []])
  }
  return Object.fromEntries(entries.map(([key, tables], i) => {
    let available = true
    if (excluded && !fixedExclusion) {
      available = i === current || (i < current && validated(key, i))
    } else if (hasSerpentin && numberOf(key, i) === serpentinRound) {
      const previous = entries.findIndex(([previousKey], index) => numberOf(previousKey, index) === serpentinRound - 1)
      available = previous >= 0 && validated(entries[previous][0], previous)
    }
    return [key, available ? tables : []]
  }))
}
