import test from 'node:test'
import assert from 'node:assert/strict'
import { createExcludedBasePlan, applyFixedExclusions, replacementNotice, nominalFromActualPlan } from '../frontend/lib/fixed-exclusion.js'
import { trackingPlan } from '../frontend/lib/tracking-plan.js'
import { itinerary, signature } from '../frontend/rotation-tools/core.js'
import { applyFeuilleToScoresSoiree } from '../frontend/lib/saisie-simple.js'

for (const tables of [1, 2, 3, 4, 5, 7, 10]) {
  test(`${tables} tables: first excluded replaces only the current excluded player; nominal routes never change`, () => {
    const players = Array.from({ length: tables * 4 + 1 }, (_, i) => ({ nom: `Joueur ${i}`, numero: i + 1 }))
    const first = players[2], others = players.filter(p => p !== first)
    const base = createExcludedBasePlan(players, first.nom, 4)
    const before = signature(base)
    const exclusions = [first.nom, others[0].nom, others[1].nom]
    const plan = applyFixedExclusions(base, first, exclusions)
    for (const [round, roundsTables] of Object.values(plan).entries()) {
      const names = roundsTables.flatMap(t => t.joueurs.map(p => p.nom))
      assert.equal(names.length, tables * 4)
      assert.equal(new Set(names).size, names.length)
      assert.ok(!names.includes(exclusions[round] || first.nom))
      for (const [table, index] of roundsTables.map((t, i) => [t, i])) {
        table.joueurs.forEach((p, seat) => {
          const original = Object.values(base)[round][index].joueurs[seat]
          assert.equal(p.nom, original.nom === exclusions[round] ? first.nom : original.nom)
        })
      }
    }
    assert.equal(signature(base), before)
    assert.equal(signature(nominalFromActualPlan(plan, first.nom, exclusions, players)), before)
    assert.equal(itinerary(plan, others[0].nom, exclusions)[1].excluded, true)
    assert.equal(itinerary(plan, others[0].nom, exclusions)[2].short, itinerary(base, others[0].nom)[2].short)
    assert.ok(replacementNotice(base, first.nom, exclusions[1], 1).includes(`${first.nom} remplace ${exclusions[1]}`))
    const visible = trackingPlan(plan, { excluded: true, fixedExclusion: true, serpentinRound: 5 })
    for (const name of others.map(p => p.nom)) assert.equal(itinerary(visible, name, [first.nom]).slice(0, 4).filter(p => p.table || p.excluded).length >= 3, true)
    assert.deepEqual(visible['Rotation 5'], [])
  })
}

test('replacement scores follow the actual name; returning excluded players retain past scores', () => {
  const players = Array.from({ length: 9 }, (_, i)=>({ nom: `J${i}`, numero: i + 1 }))
  const exclusions = ['J0', 'J1', 'J2']
  const base = createExcludedBasePlan(players, 'J0', 3)
  const plan = applyFixedExclusions(base, players[0], exclusions)
  let scores = players.map(p=>[p.nom, 0])
  for (let index = 0;index < 3;index++) {
    const tables = Object.values(plan)[index]
    for (const table of tables) scores = applyFeuilleToScoresSoiree(scores, table.joueurs.map((p, i)=>[p.nom, [90, -30, -30, -30][i], [90, -30, -30, -30][i]]), 3, index)
    const row = scores.find(r=>r[0] === exclusions[index])
    while (row.length < 5)row.splice(row.length - 1, 0, 0)
    row[index + 1] = 180;row[row.length - 1] = row.slice(1, -1).reduce((a, b)=>a + b, 0)
  }
  assert.equal(scores.find(r=>r[0] === 'J0')[1], 180)
  assert.notEqual(scores.find(r=>r[0] === 'J0')[2], 180)
  assert.equal(scores.find(r=>r[0] === 'J1')[2], 180)
  assert.notEqual(scores.find(r=>r[0] === 'J1')[3], 180)
  assert.equal(scores.find(r=>r[0] === 'J2')[3], 180)
})
