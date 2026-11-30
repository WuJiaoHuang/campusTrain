import { useState } from 'react'
import { ArrowRight, BookOpen, Layers3, Sparkles } from 'lucide-react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { login } from '../api/campus'
import { Brand, Button, Notice } from '../components/ui'
import { useAuth } from '../stores/auth'

export function LoginPage() {
  const account = useAuth((state) => state.login)
  const notice = useAuth((state) => state.notice)
  const signIn = useAuth((state) => state.signIn)
  const location = useLocation()
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const from = location.state?.from
  const destination = typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/'
  const mutation = useMutation({
    mutationFn: () => login(username.trim(), password),
    onSuccess: (result) => {
      if (!result?.token || !result.userId) throw new Error('登录服务未返回有效身份。')
      signIn(result)
      navigate(destination, { replace: true })
    },
  })
  if (account) return <Navigate replace to={destination} />
  return <main className="login-page">
    <section className="login-main">
      <Brand />
      <div className="login-form">
        <h1>登录学习平台</h1>
        <p>使用你的 CampusTrain 账号继续。</p>
        <form onSubmit={(event) => { event.preventDefault(); if (!mutation.isPending && username.trim()) mutation.mutate() }}>
          {(mutation.error || notice) && <Notice text={mutation.error?.message ?? notice} />}
          <label>用户名<input required autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="输入用户名" /></label>
          <label>密码<input required type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="输入密码" /></label>
          <Button type="submit" className="primary" disabled={mutation.isPending || !username.trim() || !password}>{mutation.isPending ? '正在登录…' : '登录'}<ArrowRight size={17} /></Button>
        </form>
      </div>
    </section>
    <aside className="login-visual">
      <div className="login-illustration" aria-hidden="true"><div className="orbit one" /><div className="orbit two" />
        <div className="illustration-book"><BookOpen size={96} strokeWidth={1.2} /></div>
        <span className="illustration-spark"><Sparkles size={31} /></span>
        <span className="illustration-layers"><Layers3 size={31} /></span>
      </div>
      <div className="login-caption"><h2>从找到课程，到完成学习</h2><p>浏览培训、管理报名，遇到问题随时问 AI 助手。</p></div>
    </aside>
  </main>
}
