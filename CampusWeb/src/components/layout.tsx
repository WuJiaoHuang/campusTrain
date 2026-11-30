import { useState, type FormEvent } from 'react'
import { BookOpen, ChevronDown, ClipboardList, Gauge, House, LogOut, Menu, Search, Sparkles, UserRound, UsersRound } from 'lucide-react'
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { AssistantContext } from '../lib/assistant'
import { useProfile } from '../lib/query'
import { useAuth } from '../stores/auth'
import { newSession, pendingAction, setDraft, useChat } from '../stores/chat'
import { ChatPanel } from './agent'
import { Brand, Button, Drawer } from './ui'

const navigation = [
  { to: '/', title: '学习首页', icon: House },
  { to: '/trainings', title: '课程中心', icon: BookOpen },
  { to: '/enrollments', title: '我的报名', icon: ClipboardList },
  { to: '/learning', title: '学习进度', icon: Gauge },
  { to: '/assistant', title: 'AI 学习助手', icon: Sparkles },
  { to: '/profile', title: '个人中心', icon: UserRound },
]
function useNavigation() {
  const role = useAuth((state) => state.login?.role)
  return role === 'ADMIN' || role === 'TEACHER'
    ? [...navigation, { to: '/rosters', title: '培训报名名单', icon: UsersRound }]
    : navigation
}
function Navigation({ close }: { close?: () => void }) {
  const entries = useNavigation()
  return <nav className="nav-list" aria-label="主导航">{entries.map(({ to, title, icon: Icon }) =>
    <NavLink end={to === '/'} key={to} to={to} onClick={close}><Icon size={18} /><span>{title}</span></NavLink>)}</nav>
}
export function ProtectedLayout() {
  const login = useAuth((state) => state.login)
  const location = useLocation()
  if (!login) return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />
  return <AppLayout key={login.userId} />
}
function AppLayout() {
  const [panel, setPanel] = useState(false)
  const [nav, setNav] = useState(false)
  const [search, setSearch] = useState('')
  const location = useLocation()
  const navigate = useNavigate()
  const account = useAuth((state) => state.login)!
  const signOut = useAuth((state) => state.signOut)
  const profile = useProfile()
  const entries = useNavigation()
  const name = profile.data?.nickname || account.username
  const current = entries.find(({ to }) => to === location.pathname || (to !== '/' && location.pathname.startsWith(to + '/')))
  function openAssistant(draft?: string) {
    if (draft) {
      const { active, sessions, busy } = useChat.getState()
      const id = !active || busy[active] || pendingAction(sessions.find((item) => item.id === active)) ? newSession() : active
      setDraft(id, draft)
    }
    if (location.pathname !== '/assistant') setPanel(true)
  }
  function find(event: FormEvent) {
    event.preventDefault()
    navigate(search.trim() ? `/trainings?title=${encodeURIComponent(search.trim())}` : '/trainings')
    setSearch('')
  }
  return <AssistantContext.Provider value={openAssistant}>
    <div className="app-shell">
      <a className="skip-link" href="#main-content">跳转到主要内容</a>
      <aside className="sidebar">
        <Link className="brand-link" to="/"><Brand /></Link>
        <Navigation />
      </aside>
      <div className="app-body">
        <header className="topbar">
          <Button className="icon mobile-menu" aria-label="展开导航" onClick={() => setNav(true)}><Menu size={21} /></Button>
          <span className="breadcrumb">{current?.title ?? 'CampusTrain'}</span>
          <form className="top-search" onSubmit={find}>
            <label className="search-field"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} aria-label="全局课程搜索" placeholder="搜索课程" /></label>
          </form>
          <Link to="/trainings" className="button icon mobile-search" aria-label="搜索课程"><Search size={17} /></Link>
          {location.pathname !== '/assistant' && <Button className="header-ai" aria-label="打开 AI 助手" onClick={() => openAssistant()}><Sparkles size={17} /><span>AI 助手</span></Button>}
          <details className="user-menu">
            <summary aria-label="账号菜单"><span className="avatar">{name.slice(0, 1)}</span><span className="username">{name}</span><ChevronDown size={14} /></summary>
            <div>
              <Link to="/profile" onClick={(event) => event.currentTarget.closest('details')?.removeAttribute('open')}><UserRound size={16} />个人中心</Link>
              <Button onClick={() => signOut()}><LogOut size={16} />退出登录</Button>
            </div>
          </details>
        </header>
        <main id="main-content" className={`page ${location.pathname === '/assistant' ? 'assistant-page' : ''}`}><Outlet /></main>
      </div>
    </div>
    {nav && <Drawer title="CampusTrain" className="mobile-nav" onClose={() => setNav(false)}><Navigation close={() => setNav(false)} /></Drawer>}
    {panel && <Drawer title="AI 学习助手" onClose={() => setPanel(false)}>
      <Link className="full-chat-link" to="/assistant" onClick={() => setPanel(false)}>在完整页面打开</Link>
      <ChatPanel compact />
    </Drawer>}
  </AssistantContext.Provider>
}
