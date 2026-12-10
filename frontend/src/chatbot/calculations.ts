export type Grade = readonly [value: number, coefficient?: number]
export type NextCategory = 'cc' | 'ex'

export interface RequiredGradeInput {
  cible: number
  cc: readonly Grade[]
  ex: readonly Grade[]
  prochaine: NextCategory
  coefProchain?: number
  wCC?: number
  wEX?: number
  bareme?: number
}

export interface RequiredGradeResult {
  noteRequise: number
  faisable: boolean
  dejaAtteint: boolean
}

const TOLERANCE = 1e-9

function validateNotes(notes: readonly Grade[], bareme: number) {
  for (const [value, coefficient = 1] of notes) {
    if (!Number.isFinite(value) || value < 0 || value > bareme) {
      throw new RangeError(`Chaque note doit être comprise entre 0 et ${bareme}.`)
    }
    if (!Number.isFinite(coefficient) || coefficient <= 0) {
      throw new RangeError('Chaque coefficient doit être supérieur à 0.')
    }
  }
}

export function calculateCategoryAverage(notes: readonly Grade[]): number {
  const coefficientTotal = notes.reduce((total, [, coefficient = 1]) => total + coefficient, 0)
  if (coefficientTotal === 0) {
    throw new Error('Il manque les notes de cette catégorie.')
  }
  return notes.reduce(
    (total, [value, coefficient = 1]) => total + value * coefficient,
    0,
  ) / coefficientTotal
}

export function calculateFinalAverage(
  cc: readonly Grade[],
  ex: readonly Grade[],
  wCC = 0.4,
  wEX = 0.6,
): number {
  if (cc.length === 0 || ex.length === 0) {
    throw new Error("Il manque les notes de l'autre catégorie")
  }
  if (!Number.isFinite(wCC) || !Number.isFinite(wEX) || wCC <= 0 || wEX <= 0) {
    throw new RangeError('Les poids CC et examen doivent être supérieurs à 0.')
  }
  if (Math.abs(wCC + wEX - 1) > TOLERANCE) {
    throw new RangeError('Les poids CC et examen doivent totaliser 100 %.')
  }
  return wCC * calculateCategoryAverage(cc) + wEX * calculateCategoryAverage(ex)
}

export function noteRequise({
  cible,
  cc,
  ex,
  prochaine,
  coefProchain = 1,
  wCC = 0.4,
  wEX = 0.6,
  bareme = 20,
}: RequiredGradeInput): RequiredGradeResult {
  if (!Number.isFinite(bareme) || bareme <= 0) {
    throw new RangeError('Le barème doit être supérieur à 0.')
  }
  if (!Number.isFinite(cible) || cible < 0 || cible > 20) {
    throw new RangeError('La moyenne cible doit être comprise entre 0 et 20.')
  }
  if (!Number.isFinite(coefProchain) || coefProchain <= 0) {
    throw new RangeError('Le coefficient du prochain devoir doit être supérieur à 0.')
  }
  if (!Number.isFinite(wCC) || !Number.isFinite(wEX) || wCC <= 0 || wEX <= 0) {
    throw new RangeError('Les poids CC et examen doivent être supérieurs à 0.')
  }
  if (Math.abs(wCC + wEX - 1) > TOLERANCE) {
    throw new RangeError('Les poids CC et examen doivent totaliser 100 %.')
  }

  validateNotes(cc, 20)
  validateNotes(ex, 20)

  const targetNotes = prochaine === 'cc' ? cc : ex
  const otherNotes = prochaine === 'cc' ? ex : cc
  if (otherNotes.length === 0) {
    throw new Error("Il manque les notes de l'autre catégorie")
  }

  const targetWeight = prochaine === 'cc' ? wCC : wEX
  const otherWeight = prochaine === 'cc' ? wEX : wCC
  const targetCategoryAverage = (
    cible - otherWeight * calculateCategoryAverage(otherNotes)
  ) / targetWeight
  const coefficientTotal = targetNotes.reduce(
    (total, [, coefficient = 1]) => total + coefficient,
    0,
  )
  const weightedTotal = targetNotes.reduce(
    (total, [value, coefficient = 1]) => total + value * coefficient,
    0,
  )
  const rawGrade = (
    targetCategoryAverage * (coefficientTotal + coefProchain) - weightedTotal
  ) / coefProchain
  const roundedGrade = Math.round((rawGrade + Number.EPSILON) * 100) / 100
  const normalizedGrade = Math.abs(rawGrade) <= TOLERANCE
    ? 0
    : Math.abs(rawGrade - bareme) <= TOLERANCE
      ? bareme
      : rawGrade

  return {
    noteRequise: roundedGrade,
    faisable: normalizedGrade >= 0 && normalizedGrade <= bareme,
    dejaAtteint: rawGrade < -TOLERANCE,
  }
}
