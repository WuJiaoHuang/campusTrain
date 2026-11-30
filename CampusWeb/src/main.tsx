import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import { ChatPanel } from './components/agent'
import { ProtectedLayout } from './components/layout'
import { Empty, Heading } from './components/ui'
import { queryClient } from './lib/query'
import { DashboardPage, ProfilePage } from './pages/dashboard'
import { LearningDetailPage, LearningPage } from './pages/learning'
import { LoginPage } from './pages/login'
import { RosterPage } from './pages/rosters'
import { EnrollmentPage, TrainingDetailPage, TrainingListPage } from './pages/training'
import { useAuth } from './stores/auth'
import './styles.css'

useAuth.subscribe((state, previous) => {
  if (state.login?.token !== previous.login?.token) queryClient.clear()
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<ProtectedLayout />}>
            <Route index element={<DashboardPage />} />
            <Route path="trainings" element={<TrainingListPage />} />
            <Route path="trainings/:id" element={<TrainingDetailPage />} />
            <Route path="enrollments" element={<EnrollmentPage />} />
            <Route path="learning" element={<LearningPage />} />
            <Route path="learning/:id" element={<LearningDetailPage />} />
            <Route path="assistant" element={<><Heading title="AI 学习助手" /><ChatPanel /></>} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="rosters" element={<RosterPage />} />
            <Route path="rosters/:id" element={<RosterPage />} />
            <Route path="*" element={<Empty text="找不到此页面。" action={<Link to="/">返回学习首页</Link>} />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
