import type { Grade, NextCategory } from './calculations.ts'

export type ChatField = 'target' | 'cc' | 'ex' | 'next' | 'weights'

export interface ChatAnswers {
  cible?: number
  cc?: Grade[]
  ex?: Grade[]
  prochaine?: NextCategory
  bareme?: 10 | 20
  coefProchain?: number
  wCC?: number
  wEX?: number
}

export interface ParsedChatInput {
  updates: Partial<ChatAnswers>
  clarification?: string
  error?: string
  pendingAverage?: { field?: 'cc' | 'ex'; value: number; count?: number }
}

const numberPattern = '\\d+(?:[.,]\\d+)?'
const gradeTokenPattern = `${numberPattern}(?:\\s*coef(?:ficient)?\\s*(?:de\\s*)?${numberPattern})?`
const gradeSequencePattern = `${gradeTokenPattern}(?:\\s*[,;]\\s*${gradeTokenPattern})*`
const ccPattern = /\b(?:cc|contr[oô]les?\s+continus?)\b/i
const exPattern = /\b(?:ex|examens?)\b/i

function toNumber(value: string): number {
  return Number(value.replace(',', '.'))
}

function parseGradeList(value: string): Grade[] | string {
  if (/\d+,\d+,\d+/.test(value) && !/\d+,\s+\d+/.test(value)) {
    return 'Séparez les notes par une virgule suivie d’une espace, ou par un point-virgule.'
  }

  const cleaned = value
    .replace(/\b(?:sur|pour)\s+\d+\s+notes?\b/gi, ' ')
    .replace(/\b(?:notes?|moyenne|en|de|du|des|à|a|l|le|la|cc|ex|examens?|contr[oô]les?\s+continus?)\b/gi, ' ')
  const pattern = new RegExp(
    `(${numberPattern})(?:\\s*coef(?:ficient)?\\s*(?:de\\s*)?(${numberPattern}))?`,
    'gi',
  )
  const notes: Grade[] = []
  for (const match of cleaned.matchAll(pattern)) {
    const valueNumber = toNumber(match[1])
    const coefficient = match[2] ? toNumber(match[2]) : 1
    if (!Number.isFinite(valueNumber) || valueNumber < 0 || valueNumber > 20) {
      return 'Les notes doivent être comprises entre 0 et 20.'
    }
    if (!Number.isFinite(coefficient) || coefficient <= 0) {
      return 'Le coefficient de chaque note doit être supérieur à 0.'
    }
    notes.push([valueNumber, coefficient])
  }
  return notes
}

function categoryNotes(
  text: string,
  field: 'cc' | 'ex',
  expected?: ChatField,
  pendingAverage?: ParsedChatInput['pendingAverage'],
): { notes?: Grade[]; clarification?: string; error?: string; pendingAverage?: ParsedChatInput['pendingAverage'] } {
  if (pendingAverage?.field === field) {
    const pendingCount = /^\s*(\d+)\s*(?:notes?)?\s*$/i.exec(text)
    if (pendingCount) {
      const count = Number(pendingCount[1])
      if (!Number.isInteger(count) || count <= 0 || count > 1000) {
        return { error: 'Le nombre de notes doit être compris entre 1 et 1000.' }
      }
      return { notes: Array.from({ length: count }, () => [pendingAverage.value, 1] as Grade) }
    }
  }

  const nextPhrase = /prochain(?:e)?(?:\s+(?:devoir|note))?[^.!?]*(?:cc|contr[oô]le\s+continu|examen|ex)\b/i.test(text)
  const includesNoteDetails = /\b(?:moyenne|notes?)\b/i.test(text)
  if ((expected === 'next' || nextPhrase) && !includesNoteDetails) return {}

  const categoryPattern = field === 'cc' ? ccPattern : exPattern
  const categoryMatch = categoryPattern.exec(text)
  const isExpected = expected === field
  if (expected === 'weights') return {}
  if (!categoryMatch && !isExpected) return {}

  const averageMatch = new RegExp(
    `(?:moyenne\\s*(?:de\\s*)?(${numberPattern})|(${numberPattern})\\s+de\\s+moyenne)`,
    'i',
  ).exec(text)
  const categoryMatches = [
    { field: 'cc' as const, match: ccPattern.exec(text) },
    { field: 'ex' as const, match: exPattern.exec(text) },
  ].filter((entry) => entry.match !== null)
  const nearestCategory = averageMatch
    ? categoryMatches.sort((left, right) =>
      Math.abs((left.match?.index ?? 0) - averageMatch.index)
      - Math.abs((right.match?.index ?? 0) - averageMatch.index),
    )[0]?.field
    : undefined
  const averageHasCategory = nearestCategory === field
  const countMatch = /\b(?:sur|pour)\s+(\d+)\s+notes?\b/i.exec(text)

  if (averageMatch && (averageHasCategory || (isExpected && categoryMatches.length === 0))) {
    const average = toNumber(averageMatch[1] ?? averageMatch[2])
    if (average < 0 || average > 20) {
      return { error: 'La moyenne doit être comprise entre 0 et 20.' }
    }
    if (!countMatch) {
      return {
        clarification: 'Combien de notes représente cette moyenne ?',
        pendingAverage: { field, value: average },
      }
    }
    const count = Number(countMatch[1])
    if (!Number.isInteger(count) || count <= 0 || count > 1000) {
      return { error: 'Le nombre de notes doit être compris entre 1 et 1000.' }
    }
    return { notes: Array.from({ length: count }, () => [average, 1] as Grade) }
  }

  if (/\b(?:aucune?|pas encore|z[eé]ro)\s*(?:note)?s?\b/i.test(text) && (categoryMatch || isExpected)) {
    return { notes: [] }
  }

  let noteText = ''
  if (categoryMatch) {
    const before = text.slice(0, categoryMatch.index)
      .replace(/\s+(?:en|à|a|pour)\s+(?:l['’]?)?$/i, '')
      .trim()
    const after = text.slice(categoryMatch.index + categoryMatch[0].length)
      .replace(/^\s*(?:notes?)?\s*[:=]?\s*/i, '')
    const leadingValues = after.match(new RegExp(`^(${gradeSequencePattern})`))
    const trailingValues = before.match(new RegExp(`(${gradeSequencePattern})\\s*$`))
    noteText = leadingValues?.[1] ?? trailingValues?.[1] ?? ''
  } else {
    noteText = text
  }

  const notes = parseGradeList(noteText)
  if (typeof notes === 'string') return { clarification: notes }
  if (notes.length === 0) {
    return { clarification: field === 'cc'
      ? 'Indiquez les notes de CC, une moyenne avec son nombre de notes, ou « aucune note ».'
      : 'Indiquez les notes d’examen, une moyenne avec son nombre de notes, ou « aucune note ».' }
  }
  return { notes }
}

function parseTarget(text: string, expected?: ChatField): number | undefined {
  const explicit = new RegExp(
    `(?:cible|objectif|je veux|pour avoir|atteindre|viser)\\s*(?:une moyenne de\\s*)?(${numberPattern})`,
    'i',
  ).exec(text)
  if (explicit) return toNumber(explicit[1])
  if (expected === 'target' && new RegExp(`^\\s*${numberPattern}\\s*$`).test(text)) {
    return toNumber(text.trim())
  }
  return undefined
}

function parseNext(text: string, expected?: ChatField): {
  prochaine?: NextCategory
  bareme?: 10 | 20
  coefProchain?: number
  clarification?: string
} {
  const phrase = /prochain(?:e)?(?:\s+(?:devoir|note))?([^.!?]*)/i.exec(text)
  const scope = phrase?.[1] ?? (expected === 'next' ? text : '')
  const mentions = [...scope.matchAll(/\b(cc|contr[oô]le\s+continu|examen|ex)\b/gi)]
  const categories = new Set(mentions.map((match) => /^(?:cc|contr)/i.test(match[1]) ? 'cc' : 'ex'))
  if (categories.size > 1) {
    return {
      clarification: 'Précise si le prochain devoir est un CC ou un examen.',
    }
  }
  const categoryText = mentions[0]?.[1]
  const prochaine = categoryText
    ? /^(?:cc|contr)/i.test(categoryText) ? 'cc' : 'ex'
    : undefined
  const scaleMatch = /\bsur\s*(10|20)\b/i.exec(text)
  const coefficientMatch = new RegExp(
    `\\bcoef(?:ficient)?\\s*(?:de|=|:)?\\s*(${numberPattern})`,
    'i',
  ).exec(text)

  return {
    prochaine,
    bareme: scaleMatch ? Number(scaleMatch[1]) as 10 | 20 : undefined,
    coefProchain: coefficientMatch ? toNumber(coefficientMatch[1]) : undefined,
  }
}

function parseWeights(text: string, expected?: ChatField): { wCC?: number; wEX?: number; error?: string } {
  if (expected !== 'weights' && !/\bpoids?\b/i.test(text)) return {}
  if (expected === 'weights' && /\b(?:par d[eé]faut|valeurs par d[eé]faut)\b/i.test(text)) {
    return { wCC: 0.4, wEX: 0.6 }
  }

  const percentages = [...text.matchAll(new RegExp(`(${numberPattern})\\s*%`, 'g'))]
  let values = percentages.length >= 2
    ? [toNumber(percentages[0][1]), toNumber(percentages[1][1])]
    : null
  if (!values) {
    const ratio = new RegExp(`(${numberPattern})\\s*[/|]\\s*(${numberPattern})`).exec(text)
      ?? (expected === 'weights' ? new RegExp(`^\\s*(${numberPattern})\\s+(${numberPattern})\\s*$`).exec(text) : null)
    if (ratio) values = [toNumber(ratio[1]), toNumber(ratio[2])]
  }
  if (!values) return { error: 'Indiquez les poids sous la forme 40/60 ou 40 % et 60 %.' }

  const total = values[0] + values[1]
  if (values.some((value) => value <= 0) || (Math.abs(total - 100) > 1e-9 && Math.abs(total - 1) > 1e-9)) {
    return { error: 'Les poids CC et examen doivent être positifs et totaliser 100 %.' }
  }
  const divisor = total > 1 ? 100 : 1
  return { wCC: values[0] / divisor, wEX: values[1] / divisor }
}

export function parseChatInput(
  text: string,
  expected?: ChatField,
  pendingAverage?: ParsedChatInput['pendingAverage'],
): ParsedChatInput {
  const updates: Partial<ChatAnswers> = {}
  if (pendingAverage && pendingAverage.field === undefined) {
    const hasCC = ccPattern.test(text)
    const hasExam = exPattern.test(text)
    if (hasCC && hasExam) {
      return { updates, clarification: 'Cette moyenne concerne-t-elle les CC ou les examens ?', pendingAverage }
    }
    if (!hasCC && !hasExam) {
      return { updates, clarification: 'Indique si cette moyenne concerne les CC ou les examens.', pendingAverage }
    }
    const field = hasCC ? 'cc' : 'ex'
    const countMatch = /\b(\d+)\s+notes?\b/i.exec(text)
    const count = countMatch ? Number(countMatch[1]) : pendingAverage.count
    if (count !== undefined) {
      if (!Number.isInteger(count) || count <= 0 || count > 1000) {
        return { updates, error: 'Le nombre de notes doit être compris entre 1 et 1000.' }
      }
      updates[field] = Array.from({ length: count }, () => [pendingAverage.value, 1] as Grade)
      return { updates }
    }
    return {
      updates,
      clarification: 'Combien de notes représente cette moyenne ?',
      pendingAverage: { field, value: pendingAverage.value },
    }
  }

  const cible = parseTarget(text, expected)
  if (cible !== undefined) {
    if (cible < 0 || cible > 20) {
      return { updates, error: 'La moyenne cible doit être comprise entre 0 et 20.' }
    }
    updates.cible = cible
  }

  let clarification: string | undefined
  let nextPendingAverage: ParsedChatInput['pendingAverage']
  for (const field of ['cc', 'ex'] as const) {
    const parsed = categoryNotes(text, field, expected, pendingAverage)
    if (parsed.error) return { updates, error: parsed.error }
    if (parsed.notes) updates[field] = parsed.notes
    if (parsed.clarification) clarification = parsed.clarification
    if (parsed.pendingAverage) nextPendingAverage = parsed.pendingAverage
  }

  const next = parseNext(text, expected)
  if (next.clarification) clarification = next.clarification
  if (next.coefProchain !== undefined && next.coefProchain <= 0) {
    return { updates, error: 'Le coefficient du prochain devoir doit être supérieur à 0.' }
  }
  if (next.prochaine !== undefined) updates.prochaine = next.prochaine
  if (next.bareme !== undefined) updates.bareme = next.bareme
  if (next.coefProchain !== undefined) updates.coefProchain = next.coefProchain

  const weights = parseWeights(text, expected)
  if (weights.error) return { updates, error: weights.error }
  if (weights.wCC !== undefined) updates.wCC = weights.wCC
  if (weights.wEX !== undefined) updates.wEX = weights.wEX

  const unassignedAverage = new RegExp(
    `(?:moyenne\\s*(?:de\\s*)?(${numberPattern})|(${numberPattern})\\s+de\\s+moyenne)`,
    'i',
  ).exec(text)
  if (
    unassignedAverage
    && !ccPattern.test(text)
    && !exPattern.test(text)
    && expected !== 'cc'
    && expected !== 'ex'
  ) {
    const average = toNumber(unassignedAverage[1] ?? unassignedAverage[2])
    if (average < 0 || average > 20) {
      return { updates, error: 'La moyenne doit être comprise entre 0 et 20.' }
    }
    const countMatch = /\b(?:sur|pour)\s+(\d+)\s+notes?\b/i.exec(text)
    const count = countMatch ? Number(countMatch[1]) : undefined
    if (count !== undefined && (!Number.isInteger(count) || count <= 0 || count > 1000)) {
      return { updates, error: 'Le nombre de notes doit être compris entre 1 et 1000.' }
    }
    clarification = count !== undefined
      ? 'Cette moyenne concerne-t-elle les CC ou les examens ?'
      : 'Cette moyenne concerne-t-elle les CC ou les examens, et combien de notes représente-t-elle ?'
    nextPendingAverage = {
      value: average,
      count,
    }
  }

  return { updates, clarification, pendingAverage: nextPendingAverage }
}
