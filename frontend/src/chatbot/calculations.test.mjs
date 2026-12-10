import assert from 'node:assert/strict'
import test from 'node:test'

import { calculateFinalAverage, noteRequise } from './calculations.ts'
import { parseChatInput } from './parser.ts'

function assertVerifiedTarget(input) {
  const result = noteRequise(input)
  const nextGrade = [result.noteRequise, input.coefProchain ?? 1]
  const cc = input.prochaine === 'cc' ? [...input.cc, nextGrade] : input.cc
  const ex = input.prochaine === 'ex' ? [...input.ex, nextGrade] : input.ex
  const finalAverage = calculateFinalAverage(cc, ex, input.wCC, input.wEX)
  assert.ok(Math.abs(finalAverage - input.cible) <= 0.01)
  return result
}

test('calculates the required CC grade and verifies the target', () => {
  const result = assertVerifiedTarget({
    cible: 16,
    cc: [[14.25, 1], [14.25, 1], [14.25, 1]],
    ex: [[17, 1]],
    prochaine: 'cc',
  })
  assert.equal(result.noteRequise, 15.25)
  assert.equal(result.faisable, true)
})

test('reports an unreachable target while the theoretical grade verifies it', () => {
  const result = assertVerifiedTarget({
    cible: 16,
    cc: [[14.25, 1], [14.25, 1], [14.25, 1]],
    ex: [[12, 1]],
    prochaine: 'ex',
  })
  assert.equal(result.noteRequise, 22.33)
  assert.equal(result.faisable, false)
})

test('detects a target already reached', () => {
  const result = assertVerifiedTarget({
    cible: 10,
    cc: [[18, 1]],
    ex: [[18, 1]],
    prochaine: 'cc',
  })
  assert.equal(result.dejaAtteint, true)
})

test('supports weighted grades within a category', () => {
  const result = assertVerifiedTarget({
    cible: 14,
    cc: [[10, 2], [14, 1]],
    ex: [[15, 1]],
    prochaine: 'cc',
  })
  assert.equal(result.noteRequise, 16)
})

test('allows existing grades on 20 when the next assessment is on 10', () => {
  const result = noteRequise({
    cible: 16,
    cc: [[14, 1]],
    ex: [[17, 1]],
    prochaine: 'cc',
    bareme: 10,
  })
  assert.equal(result.faisable, false)
  assert.ok(result.noteRequise > 10)
})

test('requires grades in the other category', () => {
  assert.throws(
    () => noteRequise({ cible: 14, cc: [], ex: [], prochaine: 'cc' }),
    { message: "Il manque les notes de l'autre catégorie" },
  )
})

test('accepts comma decimals and rejects invalid grades and coefficients', () => {
  const comma = parseChatInput('14,25', 'cc').updates.cc
  const point = parseChatInput('14.25', 'cc').updates.cc
  assert.deepEqual(comma, point)

  assert.throws(
    () => noteRequise({ cible: 14, cc: [[25, 1]], ex: [[15, 1]], prochaine: 'cc' }),
    /comprise entre 0 et 20/,
  )
  assert.throws(
    () => noteRequise({ cible: 14, cc: [[12, 0]], ex: [[15, 1]], prochaine: 'cc' }),
    /coefficient doit être supérieur à 0/,
  )
})

test('parses a free French sentence without mixing categories', () => {
  const parsed = parseChatInput(
    "J'ai 14,25 de moyenne en CC sur 3 notes, 17 à l'examen. Je veux 16. Prochain CC.",
    'target',
  )
  assert.equal(parsed.updates.cible, 16)
  assert.deepEqual(parsed.updates.cc, [[14.25, 1], [14.25, 1], [14.25, 1]])
  assert.deepEqual(parsed.updates.ex, [[17, 1]])
  assert.equal(parsed.updates.prochaine, 'cc')
})

test('parses coefficients and asks before guessing ambiguous information', () => {
  const note = parseChatInput('12 coef 2', 'cc')
  assert.deepEqual(note.updates.cc, [[12, 2]])

  const missingCount = parseChatInput('moyenne 14,25 en CC', 'target')
  assert.equal(missingCount.pendingAverage?.value, 14.25)
  const completedAverage = parseChatInput('3 notes', 'cc', missingCount.pendingAverage)
  assert.deepEqual(completedAverage.updates.cc, [[14.25, 1], [14.25, 1], [14.25, 1]])

  const missingCategory = parseChatInput('moyenne 14,25', 'target')
  const missingCategoryWithCount = parseChatInput('moyenne 14,25 sur 3 notes', 'target')
  const selectedCategory = parseChatInput('CC', 'target', missingCategoryWithCount.pendingAverage)
  assert.deepEqual(selectedCategory.updates.cc, [[14.25, 1], [14.25, 1], [14.25, 1]])

  const selectedCategoryWithoutCount = parseChatInput('CC', 'target', missingCategory.pendingAverage)
  const completedUnassignedAverage = parseChatInput('3 notes', 'cc', selectedCategoryWithoutCount.pendingAverage)
  assert.deepEqual(completedUnassignedAverage.updates.cc, [[14.25, 1], [14.25, 1], [14.25, 1]])

  const average = parseChatInput('moyenne 14,25 sur 3 notes', 'target')
  assert.match(average.clarification, /CC ou les examens/)

  const next = parseChatInput('prochain CC ou examen', 'next')
  assert.match(next.clarification, /Précise si/)
})

test('parses next-assessment settings and modifiable category weights', () => {
  const next = parseChatInput('CC sur 10 coef 2', 'next')
  assert.equal(next.updates.prochaine, 'cc')
  assert.equal(next.updates.bareme, 10)
  assert.equal(next.updates.coefProchain, 2)

  const weights = parseChatInput('50/50', 'weights')
  assert.equal(weights.updates.wCC, 0.5)
  assert.equal(weights.updates.wEX, 0.5)

  const defaults = parseChatInput('par défaut', 'weights')
  assert.equal(defaults.updates.wCC, 0.4)
  assert.equal(defaults.updates.wEX, 0.6)
})
