import { create } from 'zustand'
import { chat, confirm, operationStatus } from '../api/agent'
import { allEnrollments } from '../api/campus'
import type { AgentResponse, PendingAction } from '../api/types'
import { refreshBusiness } from '../lib/query'
import { useAuth } from './auth'

type Result = 'submitting' | 'checking' | 'confirmed' | 'executing' | 'verified' | 'rejected' | 'failed' | 'expired' | 'uncertain'
const operationResults: Partial<Record<NonNullable<AgentResponse['operation_result']>['status'], Result>> = {
  CONFIRMED: 'confirmed', EXECUTING: 'executing', SUCCEEDED: 'verified',
  FAILED: 'failed', REJECTED: 'rejected', EXPIRED: 'expired', UNCERTAIN: 'uncertain',
}
export interface Message {
  id: string
  text: string
  role: 'user' | 'assistant'
  response?: AgentResponse
}
export interface Session {
  id: string
  title: string
  messages: Message[]
  results: Record<string, Result>
}
interface ChatState {
  active: string | null
  sessions: Session[]
  busy: Record<string, boolean>
  errors: Record<string, string>
  drafts: Record<string, string>
}
const initial: ChatState = { active: null, sessions: [], busy: {}, errors: {}, drafts: {} }
export const useChat = create<ChatState>(() => initial)
const storageKey = (id: number) => `campusweb.chat.${id}`
let owner = useAuth.getState().login?.userId

function restore() {
  if (owner === undefined) return initial
  try {
    const raw = localStorage.getItem(storageKey(owner))
    if (!raw) return initial
    const saved = JSON.parse(raw) as Pick<ChatState, 'active' | 'sessions'>
    return {
      ...initial,
      active: saved.active,
      sessions: saved.sessions.map((session) => ({
        ...session,
        results: Object.fromEntries(Object.entries(session.results).map(([id, value]) => [
          id, value === 'submitting' || value === 'checking' ? 'uncertain' : value,
        ])),
      })),
    }
  } catch {
    return initial
  }
}

useChat.setState(restore())
useChat.subscribe(({ active, sessions }, previous) => {
  if (owner === undefined || (active === previous.active && sessions === previous.sessions)) return
  try {
    localStorage.setItem(storageKey(owner), JSON.stringify({ active, sessions }))
  } catch {
    // Chat stays available in memory when the browser disables local storage.
  }
})
useAuth.subscribe((state, previous) => {
  if (state.login?.token === previous.login?.token) return
  if (owner !== undefined) {
    try {
      localStorage.removeItem(storageKey(owner))
    } catch {
      // In-memory state is cleared even when storage is unavailable.
    }
  }
  owner = state.login?.userId
  useChat.setState(restore())
})
window.addEventListener('storage', (event) => {
  if (owner !== undefined && event.key === storageKey(owner) && event.newValue === null) {
    useChat.setState(initial)
    useAuth.getState().signOut()
  }
})

export function newSession() {
  const id = crypto.randomUUID()
  useChat.setState((state) => ({
    active: id,
    sessions: [{ id, title: '新会话', messages: [], results: {} }, ...state.sessions],
  }))
  return id
}
export const selectSession = (active: string) => useChat.setState({ active })
export const setDraft = (id: string, text: string) =>
  useChat.setState((state) => ({ drafts: { ...state.drafts, [id]: text } }))

function editSession(id: string, edit: (session: Session) => Session) {
  useChat.setState((state) => ({ sessions: state.sessions.map((session) => session.id === id ? edit(session) : session) }))
}
export function renameSession(id: string, title: string) {
  editSession(id, (session) => ({ ...session, title }))
}
export function deleteSession(id: string) {
  useChat.setState((state) => {
    if (state.busy[id]) return state
    const sessions = state.sessions.filter((session) => session.id !== id)
    return { sessions, active: state.active === id ? sessions[0]?.id ?? null : state.active }
  })
}
function append(id: string, message: Omit<Message, 'id'>) {
  editSession(id, (session) => ({
    ...session,
    title: session.messages.length === 0 && session.title === '新会话' && message.role === 'user'
      ? message.text.trim().slice(0, 30)
      : session.title,
    messages: [...session.messages, { ...message, id: crypto.randomUUID() }],
  }))
}
function setBusy(id: string, busy: boolean) {
  useChat.setState((state) => ({ busy: { ...state.busy, [id]: busy } }))
}
function setError(id: string, error: string) {
  useChat.setState((state) => ({ errors: { ...state.errors, [id]: error } }))
}
function setResult(id: string, operationId: string, result?: Result) {
  editSession(id, (session) => {
    const results = { ...session.results }
    if (result) results[operationId] = result
    else delete results[operationId]
    return { ...session, results }
  })
}
function requestOwner() {
  return useAuth.getState().login?.token
}
export function actionState(session: Session, action: PendingAction) {
  return session.results[action.operation_id] ?? (action.status && operationResults[action.status])
}

export function pendingAction(session: Session | undefined) {
  return session?.messages.findLast((message) => {
    const action = message.response?.pending_action
    if (!action) return false
    const state = actionState(session, action)
    return state === undefined || state === 'confirmed'
  })?.response?.pending_action
}

function displayResponse(id: string, response: AgentResponse, recovered = false) {
  const session = useChat.getState().sessions.find((entry) => entry.id === id)
  const action = response.pending_action
  const existing = action && session?.messages.some((message) =>
    message.response?.pending_action?.operation_id === action.operation_id,
  )
  const result = response.operation_result
  if (result) {
    const state = operationResults[result.status]
    if (state || (recovered && result.status === 'PREPARED')) setResult(id, result.operation_id, state)
  }
  append(id, { role: 'assistant', text: response.answer, response: existing ? { ...response, pending_action: undefined } : response })
}

export async function sendMessage(id: string, text: string) {
  const state = useChat.getState()
  const session = state.sessions.find((entry) => entry.id === id)
  const token = requestOwner()
  if (!token || !session || state.busy[id] || pendingAction(session) || !text.trim()) return
  setBusy(id, true)
  setError(id, '')
  append(id, { role: 'user', text })
  setDraft(id, '')
  try {
    const response = await chat(id, text)
    if (requestOwner() !== token) return
    if (response.session_id !== id) throw new Error('助手返回了其他会话的响应，请重新发送。')
    displayResponse(id, response)
  } catch (error) {
    if (requestOwner() === token) {
      setDraft(id, text)
      setError(id, `${error instanceof Error ? error.message : '请求失败'} 可检查状态后手动重试。`)
    }
  } finally {
    if (requestOwner() === token) setBusy(id, false)
  }
}

async function observeOutcome(action: PendingAction) {
  const records = await allEnrollments()
  if (action.operation === 'create_enrollment') {
    return records.some((record) => record.trainingId === action.training_id && record.status === 1)
  }
  return records.some((record) => record.enrollmentId === action.enrollment.enrollmentId && record.status === 0)
}

export async function resolveAction(id: string, action: PendingAction, approved: boolean) {
  const { sessions, busy } = useChat.getState()
  const session = sessions.find((item) => item.id === id)
  const token = requestOwner()
  if (!token || !session || busy[id] || pendingAction(session)?.operation_id !== action.operation_id) return
  if (!approved && actionState(session, action) === 'confirmed') return
  setBusy(id, true)
  setResult(id, action.operation_id, 'submitting')
  setError(id, '')
  let outcome: Result = 'uncertain'
  try {
    const response = await confirm(id, action.operation_id, approved)
    if (requestOwner() !== token) return
    if (response.session_id !== id) throw new Error('确认响应的会话不匹配。')
    const result = response.operation_result
    if (result && result.operation_id !== action.operation_id) throw new Error('确认响应的操作编号不匹配。')
    append(id, { role: 'assistant', text: response.answer, response })
    if (result) outcome = operationResults[result.status] ?? 'uncertain'
    if (!result && !approved && !response.pending_action) outcome = 'rejected'
    if (approved && (!result || result.status === 'SUCCEEDED') && !response.pending_action) {
      outcome = 'uncertain'
      if (await observeOutcome(action)) outcome = 'verified'
    }
  } catch (error) {
    if (requestOwner() === token) {
      setError(id, `${error instanceof Error ? error.message : '确认请求异常'} 请查看报名记录或核实状态。`)
    }
  } finally {
    if (requestOwner() === token) {
      setResult(id, action.operation_id, outcome)
      void refreshBusiness()
      setBusy(id, false)
    }
  }
}

export async function recoverOperation(id: string) {
  const token = requestOwner()
  if (!token || useChat.getState().busy[id]) return
  setBusy(id, true)
  setError(id, '')
  try {
    const response = await operationStatus(id)
    if (requestOwner() !== token) return
    if (response.session_id !== id) throw new Error('操作状态的会话不匹配。')
    displayResponse(id, response, true)
    void refreshBusiness()
  } catch (error) {
    if (requestOwner() === token) setError(id, error instanceof Error ? error.message : '无法读取操作状态。')
  } finally {
    if (requestOwner() === token) setBusy(id, false)
  }
}

export async function recheckAction(id: string, action: PendingAction) {
  const state = useChat.getState()
  const session = state.sessions.find((item) => item.id === id)
  const token = requestOwner()
  if (!token || state.busy[id] || session?.results[action.operation_id] !== 'uncertain') return
  setBusy(id, true)
  setResult(id, action.operation_id, 'checking')
  try {
    const observed = await observeOutcome(action)
    if (requestOwner() === token) {
      append(id, { role: 'assistant', text: observed
        ? 'Java 报名记录已显示目标状态，本次操作结果仍待核实。'
        : 'Java 报名记录尚未显示目标状态，本次操作结果仍待核实。' })
    }
  } catch {
    if (requestOwner() === token) setError(id, '暂时无法读取报名状态，请稍后核实。')
  } finally {
    if (requestOwner() === token) {
      setResult(id, action.operation_id, 'uncertain')
      void refreshBusiness()
      setBusy(id, false)
    }
  }
}
