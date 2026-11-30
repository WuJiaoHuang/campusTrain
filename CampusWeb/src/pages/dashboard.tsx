import { useQuery } from '@tanstack/react-query'
import { ArrowRight, BookOpen, ClipboardList, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import { trainings } from '../api/campus'
import type { Training } from '../api/types'
import { TrainingCard } from '../components/training'
import { Badge, Button, Empty, Heading, QueryStatus, Section } from '../components/ui'
import { useAssistant } from '../lib/assistant'
import { enrollmentAvailability, roleNames } from '../lib/presentation'
import { useEnrollments, useProfile } from '../lib/query'
import { useAuth } from '../stores/auth'
import { LearningRow } from './learning'

export function DashboardPage() {
  const account = useAuth((state) => state.login)!
  const profile = useProfile()
  const enrollments = useEnrollments()
  const learning = enrollments.data?.filter((item) => item.status === 1)
  const ids = learning?.map((item) => item.trainingId)
  const available = useQuery({
    queryKey: ['campus', 'available', ids],
    enabled: Boolean(ids),
    queryFn: async ({ signal }) => {
      const items: Training[] = []
      let page = 1
      let pages = 1
      while (page <= pages && items.length < 3) {
        const result = await trainings(page, undefined, 1, signal)
        pages = result.pages ?? Math.ceil(result.total / result.size)
        items.push(...result.records.filter((item) => !ids?.includes(item.id) && enrollmentAvailability(item) === '可报名'))
        page += 1
      }
      return items.slice(0, 3)
    },
  })
  const show = useAssistant()
  return <>
    <Heading title={`你好，${profile.data?.nickname || account.username}`} description="继续学习，或发现下一门感兴趣的培训。"
      action={<Badge tone="violet">{roleNames[account.role] ?? account.role}</Badge>} />
    <div className="overview">
      <section className="surface overview-learning">
        <div className="overview-body">
          <span className="tile-icon"><BookOpen size={23} /></span>
          <h2>我的学习</h2>
          <p>{learning ? `当前有 ${learning.length} 门有效报名的培训。` : '查看当前培训和学习进度。'}</p>
          <Link className="button primary" to="/learning">查看学习进度 <ArrowRight size={16} /></Link>
        </div>
        <div className="study-pattern" aria-hidden="true"><BookOpen size={102} strokeWidth={1.15} /></div>
      </section>
      <section className="surface overview-assistant">
        <span className="tile-icon"><Sparkles size={22} /></span>
        <h2>AI 学习助手</h2>
        <p>查课程、问报名规则，或了解你的学习进度。</p>
        <Button onClick={() => show()}><Sparkles size={16} /> 打开助手</Button>
      </section>
    </div>
    <Section title="继续学习" action={<Link className="section-link" to="/enrollments"><ClipboardList size={16} /> 我的报名</Link>}>
      <QueryStatus pending={enrollments.isPending} error={enrollments.error} retry={() => void enrollments.refetch()} />
      {learning && (learning.length ? <div className="surface">
        {learning.slice(0, 3).map((record) => <LearningRow key={record.enrollmentId} record={record} />)}
      </div> : <Empty text="暂时没有正在学习的课程。" action={<Link to="/trainings">浏览课程</Link>} />)}
    </Section>
    <Section title="可报名课程" action={<Link className="section-link" to="/trainings">浏览课程中心 <ArrowRight size={16} /></Link>}>
      {ids && <QueryStatus pending={available.isPending} error={available.error} retry={() => void available.refetch()} />}
      {available.data && (available.data.length ? <div className="training-grid">
        {available.data.map((item) => <TrainingCard key={item.id} training={item} />)}
      </div> : <Empty text="目前没有可报名的新培训。" />)}
    </Section>
  </>
}

export function ProfilePage() {
  const profile = useProfile()
  const details = profile.data
  return <>
    <Heading title="个人中心" description="查看当前 CampusTrain 账号和角色。" />
    <QueryStatus pending={profile.isPending} error={profile.error} retry={() => void profile.refetch()} />
    {details && <section className="surface padded profile">
      <div className="profile-title"><span className="avatar big">{(details.nickname || details.username).slice(0, 1)}</span>
        <div><h2>{details.nickname || details.username}</h2><p>{details.username}</p></div>
      </div>
      <dl>
        <div><dt>用户编号</dt><dd>{details.id}</dd></div>
        <div><dt>用户名</dt><dd>{details.username}</dd></div>
        <div><dt>昵称</dt><dd>{details.nickname || '未设置'}</dd></div>
        <div><dt>角色</dt><dd>{roleNames[details.role] ?? details.role}</dd></div>
        <div><dt>账号状态</dt><dd>{details.status === 1 ? '已启用' : '已停用'}</dd></div>
      </dl>
    </section>}
  </>
}
