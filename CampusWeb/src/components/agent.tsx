import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowUp, BookOpen, CircleCheck, FileText, History, LoaderCircle, Pencil, Plus, ShieldCheck, Sparkles, Trash2, Wrench } from 'lucide-react'
import type { AgentResponse, PendingAction } from '../api/types'
import { actionState, deleteSession, newSession, pendingAction, recheckAction, recoverOperation, renameSession, resolveAction, selectSession, sendMessage, setDraft, useChat, type Message, type Session } from '../stores/chat'
import { Badge, Button, ConfirmDialog, Notice } from './ui'

const prompts = [
  '帮我推荐可以报名的 Java 课程。',
  '查询我的报名记录。',
  '查看我的课程学习进度。',
  '报名培训需要满足什么条件？',
  '如何取消已经报名的课程？',
]
const MessageMarkdown = lazy(() => import('./markdown'))
const toolNames: Record<string, string> = {
  search_trainings: '搜索培训课程', get_training_detail: '查询培训详情',
  get_training_catalog: '查询课程目录', get_my_enrollments: '查询报名记录',
  get_training_progress: '查询学习进度', get_chapter_progress: '查询章节进度',
  get_lesson_progress: '查询课时进度', search_knowledge: '检索培训知识库',
  create_enrollment: '申请创建报名', cancel_enrollment: '申请取消报名',
}
const outcomes = {
  submitting: '正在执行', executing: '正在执行', checking: '正在核实…', verified: '业务状态已核实',
  confirmed: '已确认，等待恢复',
  rejected: '已拒绝操作', failed: '操作执行失败', expired: '确认已过期', uncertain: '操作结果待核实',
}

function localSource(path: string) {
  return path.split(/[\\/]/).filter(Boolean).at(-1)
}
function ResponseDetails({ response }: { response: AgentResponse }) {
  return <div className="response-details">
    {!!response.tool_calls.length && <details><summary><Wrench size={15} /> 工具调用意图 <span>{response.tool_calls.length}</span></summary>
      {response.tool_calls.map((call, index) => <div className="tool-detail" key={call.id ?? index}>
        <strong>{toolNames[call.name] ?? call.name}</strong> <code>{call.name}</code>
        <pre>{JSON.stringify(call.args, null, 2)}</pre>
      </div>)}
    </details>}
    {!!response.citations.length && <details><summary><FileText size={15} /> 知识库来源 <span>{response.citations.length}</span></summary>
      {response.citations.map((citation, index) => <article key={index} className="citation">
        <strong>{citation.heading_path}</strong>
        <small>{localSource(citation.source_path)}{typeof citation.distance === 'number' && ` · 向量距离 ${citation.distance.toFixed(4)}`}</small>
        <p>{citation.text}</p>
        {!!citation.source_refs.length && <ul>{citation.source_refs.map((reference) => <li key={reference}>{localSource(reference)}</li>)}</ul>}
      </article>)}
    </details>}
  </div>
}

function PendingActionCard({ session, action, busy }: { session: Session; action: PendingAction; busy: boolean }) {
  const creating = action.operation === 'create_enrollment'
  const state = actionState(session, action)
  const trainingId = creating ? action.training_id : action.enrollment.trainingId
  const title = creating ? action.training.title : action.enrollment.trainingTitle ?? `培训 #${trainingId}`
  const before = action.before_enrollment
  return <div className="pending-card" aria-label="操作确认">
    <div className="spread"><strong><ShieldCheck size={18} /> {creating ? '报名课程' : '取消报名'}</strong>
      <Badge tone={state === 'verified' ? 'green' : 'violet'}>{state ? outcomes[state] : '等待确认'}</Badge>
    </div>
    <h3>{title}</h3>
    {creating && action.training.description && <p>{action.training.description}</p>}
    <dl><div><dt>培训 ID</dt><dd>{trainingId}</dd></div>
      {!creating && <div><dt>报名记录 ID</dt><dd>{action.enrollment.enrollmentId}</dd></div>}
      <div><dt>变更前</dt><dd>{before ? before.status === 1 ? '有效报名' : '已取消' : '暂无报名'}</dd></div>
    </dl>
    {!state && <div className="actions">
      <Button disabled={busy} onClick={() => void resolveAction(session.id, action, false)}>拒绝操作</Button>
      <Button className="primary" disabled={busy} onClick={() => void resolveAction(session.id, action, true)}>{creating ? '确认报名' : '确认取消'}</Button>
    </div>}
    {state === 'confirmed' && <div className="actions">
      <Button className="primary" disabled={busy} onClick={() => void resolveAction(session.id, action, true)}>继续执行</Button>
    </div>}
    {state === 'uncertain' && <div className="actions">
      <Button onClick={() => void recheckAction(session.id, action)}>核实报名状态</Button>
    </div>}
    <details className="technical"><summary>操作详情</summary><code>{action.operation_id}</code></details>
  </div>
}

function ChatMessage({ message, session, busy }: { message: Message; session: Session; busy: boolean }) {
  const response = message.response
  const action = response?.pending_action
  if (message.role === 'user') return <article className="chat-message user"><p>{message.text}</p></article>
  return <article className="chat-message assistant">
    <div className="assistant-name"><Sparkles size={15} /> CampusTrain 助手</div>
    <div className="markdown"><Suspense fallback={<p>{message.text}</p>}><MessageMarkdown text={message.text} /></Suspense></div>
    {response && <ResponseDetails response={response} />}
    {action && <PendingActionCard session={session} action={action} busy={busy} />}
  </article>
}

function SessionList({ sessions, active, compact }: { sessions: Session[]; active: string | null; compact: boolean }) {
  const [editing, setEditing] = useState<Session | null>(null)
  const [removing, setRemoving] = useState<Session | null>(null)
  const [title, setTitle] = useState('')
  const busy = useChat((state) => state.busy)
  function save(event: FormEvent) {
    event.preventDefault()
    if (!editing || !title.trim()) return
    renameSession(editing.id, title.trim())
    setEditing(null)
  }
  return <div className={`session-list ${compact ? 'compact' : ''}`}>
    <div className="spread"><strong><History size={16} /> 会话</strong><Button aria-label="新建会话" onClick={newSession}><Plus size={16} /> 新会话</Button></div>
    <div className="sessions">{sessions.map((session) => <div key={session.id} className={`session-row ${session.id === active ? 'selected' : ''}`}>
      {editing?.id === session.id ? <form onSubmit={save} className="session-edit">
        <input autoFocus aria-label="会话名称" maxLength={60} value={title} onChange={(event) => setTitle(event.target.value)} />
        <Button type="submit" className="icon" aria-label="保存名称" disabled={!title.trim()}><CircleCheck size={16} /></Button>
      </form> : <>
        <Button className="session-select" aria-current={session.id === active} onClick={() => selectSession(session.id)}>{session.title}</Button>
        <Button className="icon" aria-label="重命名会话" onClick={() => { setEditing(session); setTitle(session.title) }}><Pencil size={14} /></Button>
        <Button className="icon" aria-label="删除本地会话" disabled={busy[session.id]} onClick={() => setRemoving(session)}><Trash2 size={14} /></Button>
      </>}
    </div>)}</div>
    {removing && <ConfirmDialog title="删除本地会话？" description="此操作清除当前浏览器的展示记录。服务端工作流状态会继续保存。"
      label="删除本地会话" busy={false} onClose={() => setRemoving(null)}
      onConfirm={() => { deleteSession(removing.id); setRemoving(null) }} />}
  </div>
}

export function ChatPanel({ compact = false }: { compact?: boolean }) {
  const [showSessions, setShowSessions] = useState(false)
  const { active, sessions, busy, drafts, errors } = useChat()
  const session = sessions.find((item) => item.id === active)
  const waiting = active ? Boolean(busy[active]) : false
  const pending = pendingAction(session)
  const [emptyDraft, setEmptyDraft] = useState('')
  const draft = active ? drafts[active] ?? '' : emptyDraft
  const bottom = useRef<HTMLDivElement>(null)
  const count = session?.messages.length ?? 0
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'nearest' })
  }, [active, count, waiting])
  function send(text: string) {
    if (!text.trim()) return
    const id = active ?? newSession()
    setEmptyDraft('')
    void sendMessage(id, text.trim())
  }
  return <div className={`chat-layout ${compact ? 'chat-compact' : ''}`}>
    <aside className={`session-aside ${showSessions ? 'visible' : ''}`} aria-label="会话列表">
      <SessionList sessions={sessions} active={active} compact={compact} />
    </aside>
    <div className="chat-main">
      <div className="chat-header"><Sparkles size={17} /><strong>{session?.title ?? 'AI 学习助手'}</strong>
        <Button className="session-toggle" onClick={() => setShowSessions(!showSessions)} aria-expanded={showSessions}><History size={16} /> 会话</Button>
      </div>
      <div className="chat-scroll" role="log" aria-label="对话消息">
        {!count && <div className="chat-welcome">
          <span className="assistant-mark"><Sparkles size={25} /></span>
          <h2>今天想了解什么？</h2>
          <p>查找培训、了解报名规则，或回顾你的学习进度。</p>
          <div className="suggestions">{prompts.map((prompt) => <Button disabled={waiting} key={prompt} onClick={() => send(prompt)}><BookOpen size={15} />{prompt}</Button>)}</div>
        </div>}
        {session?.messages.map((message) => <ChatMessage key={message.id} message={message} session={session} busy={waiting} />)}
        {waiting && <div className="loading" role="status"><LoaderCircle className="spin" size={17} /> 正在处理请求</div>}
        {active && errors[active] && <Notice text={errors[active]} />}
        <div ref={bottom} />
      </div>
      <form className="composer" onSubmit={(event) => { event.preventDefault(); send(draft) }}>
        <div className="composer-field">
          <textarea aria-label="发送给学习助手的消息" placeholder={pending ? '请先在上方处理待确认操作' : '输入学习或培训问题…'}
            value={draft} maxLength={4000} disabled={Boolean(pending)}
            onChange={(event) => active ? setDraft(active, event.target.value) : setEmptyDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault()
                if (!waiting && !pending) send(draft)
              }
            }} />
          <Button type="submit" className="icon primary" aria-label="发送消息" disabled={waiting || Boolean(pending) || !draft.trim()}><ArrowUp size={20} /></Button>
        </div>
        <div className="composer-meta"><span>Enter 发送 · Shift + Enter 换行</span>
          {active && <Button className="text-button" disabled={waiting} onClick={() => {
            void recoverOperation(active)
          }}>找回待确认操作</Button>}
        </div>
      </form>
    </div>
  </div>
}
