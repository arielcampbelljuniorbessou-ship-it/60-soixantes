import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Check, Send, X } from 'lucide-react'

import {
  calculateCategoryAverage,
  calculateFinalAverage,
  noteRequise,
  type Grade,
} from './calculations'
import {
  parseChatInput,
  type ChatAnswers,
  type ChatField,
  type ParsedChatInput,
} from './parser'

interface ChatMessage {
  role: 'assistant' | 'user'
  text: string
}

type ChatStage = 'collecting' | 'summary' | 'result' | 'correcting'

const questionText: Record<ChatField, string> = {
  target: 'Quelle moyenne cible souhaites-tu atteindre ?',
  cc: 'Quelles sont tes notes de contrôle continu ? Tu peux donner une liste, une moyenne avec le nombre de notes, ou répondre « aucune note ».',
  ex: 'Quelles sont tes notes d’examen ? Tu peux donner une liste, une moyenne avec le nombre de notes, ou répondre « aucune note ».',
  next: 'Le prochain devoir est-il un CC ou un examen ? Précise le barème (10 ou 20) et le coefficient si besoin.',
  weights: 'Quels poids veux-tu utiliser pour CC et examen ? Par défaut : 40/60.',
}

function nextQuestion(answers: ChatAnswers): ChatField | null {
  if (answers.cible === undefined) return 'target'
  if (answers.cc === undefined) return 'cc'
  if (answers.ex === undefined) return 'ex'
  if (answers.prochaine === undefined) return 'next'
  if (answers.wCC === undefined || answers.wEX === undefined) return 'weights'
  return null
}

function formatNumber(value: number): string {
  return value.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function formatNotes(notes: readonly Grade[]): string {
  if (notes.length === 0) return 'aucune note'
  if (
    notes.length > 1
    && notes.every(([value, coefficient = 1]) => value === notes[0][0] && coefficient === 1)
  ) {
    return `${notes.length} notes de ${formatNumber(notes[0][0])}`
  }
  return notes.map(([value, coefficient = 1]) =>
    coefficient === 1 ? formatNumber(value) : `${formatNumber(value)} coef ${formatNumber(coefficient)}`,
  ).join(', ')
}

function summaryText(answers: ChatAnswers): string {
  const category = answers.prochaine === 'cc' ? 'CC' : 'examen'
  return `Je comprends : CC = ${formatNotes(answers.cc ?? [])} ; EX = ${formatNotes(answers.ex ?? [])} ; cible = ${formatNumber(answers.cible ?? 0)} ; prochain = ${category} sur ${answers.bareme ?? 20}, coef ${formatNumber(answers.coefProchain ?? 1)} ; poids CC/EX = ${Math.round((answers.wCC ?? 0.4) * 100)}/${Math.round((answers.wEX ?? 0.6) * 100)} %.`
}

function quickReplies(field: ChatField): string[] {
  switch (field) {
    case 'target':
      return ['12', '14', '16', '18', '20']
    case 'cc':
    case 'ex':
      return ['10', '12', '14', '16', '18', 'Aucune note']
    case 'next':
      return ['CC sur 20', 'CC sur 10', 'Examen']
    case 'weights':
      return ['40/60', '50/50']
  }
}

function GradeCalculatorChat() {
  const [isOpen, setIsOpen] = useState(false)
  const [stage, setStage] = useState<ChatStage>('collecting')
  const [answers, setAnswers] = useState<ChatAnswers>({})
  const [pendingAverage, setPendingAverage] = useState<ParsedChatInput['pendingAverage']>()
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: 'assistant', text: `Bonjour ! Je peux calculer la note nécessaire, sans IA ni appel réseau.\n${questionText.target}` },
  ])
  const [input, setInput] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const messagesRef = useRef<HTMLDivElement>(null)
  const launcherRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (isOpen) inputRef.current?.focus()
  }, [isOpen])

  useEffect(() => {
    if (isOpen && messagesRef.current) {
      messagesRef.current.scrollTop = messagesRef.current.scrollHeight
    }
  }, [isOpen, messages])

  useEffect(() => {
    if (!isOpen) return
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false)
        launcherRef.current?.focus()
      }
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [isOpen])

  function addAssistantMessage(text: string) {
    setMessages((current) => [...current, { role: 'assistant', text }])
  }

  function processAnswer(text: string) {
    setInput('')
    const expected = pendingAverage?.field ?? nextQuestion(answers)
    const parsed = parseChatInput(text, expected ?? undefined, pendingAverage)
    setMessages((current) => [...current, { role: 'user', text }])

    if (parsed.error) {
      addAssistantMessage(`${parsed.error}\n${expected ? questionText[expected] : ''}`.trim())
      return
    }

    const nextAnswers: ChatAnswers = { ...answers, ...parsed.updates }
    if (parsed.updates.prochaine !== undefined) {
      nextAnswers.bareme = parsed.updates.bareme ?? answers.bareme ?? 20
      nextAnswers.coefProchain = parsed.updates.coefProchain ?? answers.coefProchain ?? 1
    }

    if (parsed.clarification) {
      setAnswers(nextAnswers)
      const currentPendingAverage = parsed.pendingAverage ?? pendingAverage
      setPendingAverage(currentPendingAverage)
      if (currentPendingAverage) {
        addAssistantMessage(parsed.clarification)
        return
      }
      const currentField = nextQuestion(nextAnswers) ?? expected
      addAssistantMessage(`${parsed.clarification}\n${currentField ? questionText[currentField] : ''}`.trim())
      return
    }
    if (Object.keys(parsed.updates).length === 0) {
      addAssistantMessage(`Je n’ai pas identifié cette information. ${expected ? questionText[expected] : ''}`.trim())
      return
    }

    setAnswers(nextAnswers)
    setPendingAverage(undefined)

    const nextField = nextQuestion(nextAnswers)
    if (nextField) {
      addAssistantMessage(questionText[nextField])
    } else {
      setStage('summary')
      addAssistantMessage(summaryText(nextAnswers))
    }
  }

  function submitAnswer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const answer = input.trim()
    if (!answer) return
    setInput('')
    processAnswer(answer)
  }

  function editField(field: ChatField) {
    const nextAnswers = { ...answers }
    if (field === 'target') nextAnswers.cible = undefined
    if (field === 'cc') nextAnswers.cc = undefined
    if (field === 'ex') nextAnswers.ex = undefined
    if (field === 'next') {
      nextAnswers.prochaine = undefined
      nextAnswers.bareme = undefined
      nextAnswers.coefProchain = undefined
    }
    if (field === 'weights') {
      nextAnswers.wCC = undefined
      nextAnswers.wEX = undefined
    }
    setAnswers(nextAnswers)
    setPendingAverage(undefined)
    setStage('collecting')
    addAssistantMessage(questionText[field])
  }

  function confirmCalculation() {
    if (
      answers.cible === undefined
      || answers.cc === undefined
      || answers.ex === undefined
      || answers.prochaine === undefined
      || answers.wCC === undefined
      || answers.wEX === undefined
    ) return

    try {
      const required = noteRequise({
        cible: answers.cible,
        cc: answers.cc,
        ex: answers.ex,
        prochaine: answers.prochaine,
        coefProchain: answers.coefProchain ?? 1,
        wCC: answers.wCC,
        wEX: answers.wEX,
        bareme: answers.bareme ?? 20,
      })
      const nextGrade: Grade = [required.noteRequise, answers.coefProchain ?? 1]
      const ccAfter = answers.prochaine === 'cc' ? [...answers.cc, nextGrade] : answers.cc
      const exAfter = answers.prochaine === 'ex' ? [...answers.ex, nextGrade] : answers.ex
      const finalAverage = calculateFinalAverage(ccAfter, exAfter, answers.wCC, answers.wEX)
      const ccAverage = calculateCategoryAverage(ccAfter)
      const exAverage = calculateCategoryAverage(exAfter)

      let resultText: string
      if (required.dejaAtteint) {
        const zeroGrade: Grade = [0, answers.coefProchain ?? 1]
        const ccAtZero = answers.prochaine === 'cc' ? [...answers.cc, zeroGrade] : answers.cc
        const exAtZero = answers.prochaine === 'ex' ? [...answers.ex, zeroGrade] : answers.ex
        const minimumAverage = calculateFinalAverage(ccAtZero, exAtZero, answers.wCC, answers.wEX)
        const ccAtZeroAverage = calculateCategoryAverage(ccAtZero)
        const exAtZeroAverage = calculateCategoryAverage(exAtZero)
        resultText = `La cible est déjà atteinte quelle que soit la note. Même avec 0/${answers.bareme ?? 20} au prochain devoir, la moyenne finale serait ${formatNumber(minimumAverage)}/20 (CC ${formatNumber(ccAtZeroAverage)}, EX ${formatNumber(exAtZeroAverage)}).`
      } else if (!required.faisable) {
        const maximumGrade: Grade = [answers.bareme ?? 20, answers.coefProchain ?? 1]
        const ccAtMaximum = answers.prochaine === 'cc' ? [...answers.cc, maximumGrade] : answers.cc
        const exAtMaximum = answers.prochaine === 'ex' ? [...answers.ex, maximumGrade] : answers.ex
        const maximumAverage = calculateFinalAverage(ccAtMaximum, exAtMaximum, answers.wCC, answers.wEX)
        const maximumCcAverage = calculateCategoryAverage(ccAtMaximum)
        const maximumExAverage = calculateCategoryAverage(exAtMaximum)
        resultText = `La cible est inatteignable : il faudrait ${formatNumber(required.noteRequise)}/${answers.bareme ?? 20}. Avec ${answers.bareme ?? 20}/${answers.bareme ?? 20}, CC = ${formatNumber(maximumCcAverage)}, EX = ${formatNumber(maximumExAverage)} et la moyenne finale maximale serait ${formatNumber(maximumAverage)}/20.`
      } else {
        resultText = `Il te faut ${formatNumber(required.noteRequise)}/${answers.bareme ?? 20} au prochain devoir. Vérification avec cette note : moyenne CC = ${formatNumber(ccAverage)}, moyenne EX = ${formatNumber(exAverage)}, moyenne finale = ${formatNumber(finalAverage)}/20 (cible ${formatNumber(answers.cible)}).`
      }

      setStage('result')
      addAssistantMessage(resultText)
    } catch (error) {
      if (!(error instanceof Error)) throw error
      addAssistantMessage(error.message)
    }
  }

  function startNewCalculation() {
    setAnswers({})
    setPendingAverage(undefined)
    setStage('collecting')
    setInput('')
    addAssistantMessage(`Nouveau calcul.\n${questionText.target}`)
  }

  const field = nextQuestion(answers)

  return (
    <>
      {isOpen && (
        <aside id="grade-chat-panel" className="grade-chat-panel" aria-labelledby="grade-chat-title">
          <header className="grade-chat-header">
            <div>
              <span className="eyebrow">CALCUL SANS IA</span>
              <h2 id="grade-chat-title">Calcul de moyenne</h2>
            </div>
            <button type="button" className="grade-chat-close" onClick={() => {
              setIsOpen(false)
              launcherRef.current?.focus()
            }} aria-label="Fermer le chat">
              <X size={19} aria-hidden="true" />
            </button>
          </header>

          <div className="grade-chat-messages" role="log" aria-live="polite" aria-relevant="additions" ref={messagesRef}>
            {messages.map((message, index) => (
              <p className={`grade-chat-message ${message.role}`} key={`${index}-${message.role}`}>
                {message.text}
              </p>
            ))}
          </div>

          {stage === 'summary' && (
            <div className="grade-chat-actions">
              <button type="button" className="primary-button" onClick={confirmCalculation}>
                <Check size={17} aria-hidden="true" />
                Confirmer
              </button>
              <button type="button" className="secondary-button" onClick={() => {
                setStage('correcting')
                addAssistantMessage('Quelle information souhaites-tu corriger ?')
              }}>
                Corriger
              </button>
            </div>
          )}

          {stage === 'correcting' && (
            <div className="grade-chat-corrections" aria-label="Choisir l’information à corriger">
              {([
                ['target', 'Cible'],
                ['cc', 'Notes CC'],
                ['ex', 'Notes examen'],
                ['next', 'Prochain devoir'],
                ['weights', 'Poids CC/EX'],
              ] as const).map(([answerField, label]) => (
                <button key={answerField} type="button" className="quick-reply" onClick={() => editField(answerField)}>
                  {label}
                </button>
              ))}
              <button type="button" className="quick-reply" onClick={() => {
                setStage('summary')
                addAssistantMessage(summaryText(answers))
              }}>
                Retour
              </button>
            </div>
          )}

          {stage === 'result' && (
            <div className="grade-chat-actions">
              <button type="button" className="primary-button" onClick={startNewCalculation}>Nouveau calcul</button>
              <button type="button" className="secondary-button" onClick={() => {
                setStage('summary')
                addAssistantMessage(summaryText(answers))
              }}>
                Retour
              </button>
            </div>
          )}

          {stage === 'collecting' && field && (
            <>
              <div className="grade-chat-quick-replies" aria-label="Réponses rapides">
                {quickReplies(field).map((reply) => (
                  <button key={reply} type="button" className="quick-reply" onClick={() => processAnswer(reply)}>
                    {reply}
                  </button>
                ))}
              </div>
              <form className="grade-chat-form" onSubmit={submitAnswer}>
                <label className="visually-hidden" htmlFor="grade-chat-input">Ta réponse</label>
                <input
                  id="grade-chat-input"
                  ref={inputRef}
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  placeholder="Écris ta réponse…"
                  autoComplete="off"
                />
                <button type="submit" className="primary-button" aria-label="Envoyer la réponse" disabled={!input.trim()}>
                  <Send size={17} aria-hidden="true" />
                </button>
              </form>
            </>
          )}
        </aside>
      )}

      <button
        type="button"
        ref={launcherRef}
        className="grade-chat-launcher primary-button"
        aria-label={isOpen ? 'Fermer le chat' : 'Calculer une moyenne'}
        aria-expanded={isOpen}
        aria-controls={isOpen ? 'grade-chat-panel' : undefined}
        onClick={() => setIsOpen((open) => !open)}
      >
        {isOpen
          ? <X size={18} aria-hidden="true" />
          : <img className="grade-chat-launcher-icon" src="/chatbot.png" alt="" aria-hidden="true" />}
      </button>
    </>
  )
}

export default GradeCalculatorChat
