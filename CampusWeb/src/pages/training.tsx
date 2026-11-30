import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, BookOpen, CalendarDays, Search, Sparkles, UsersRound } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import * as api from '../api/campus'
import { CourseCatalog, EnrollmentButton, TrainingBadge, TrainingCard, TrainingCover } from '../components/training'
import { Badge, Button, Empty, Heading, Pagination, QueryStatus, Section } from '../components/ui'
import { useAssistant } from '../lib/assistant'
import { enrollmentAvailability, shortDate, trainingStates } from '../lib/presentation'
import { useCatalog, useEnrollments, useTraining } from '../lib/query'
import { useAuth } from '../stores/auth'

export function TrainingListPage() {
  const [params, setParams] = useSearchParams()
  const search = params.get('title') ?? ''
  const status = params.get('status') ?? ''
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1)
  const query = useQuery({ queryKey: ['campus', 'trainings', page, search, status],
    queryFn: ({ signal }) => api.trainings(page, search || undefined, status ? Number(status) : undefined, signal) })
  function update(values: Record<string, string>) {
    setParams((current) => {
      const next = new URLSearchParams(current)
      for (const [key, value] of Object.entries(values)) {
        if (value) next.set(key, value)
        else next.delete(key)
      }
      return next
    })
  }
  return <>
    <Heading title="课程中心" description="查找培训，查看报名时间和课程目录。" />
    <form className="filters" onSubmit={(event: FormEvent<HTMLFormElement>) => {
      event.preventDefault()
      update({ title: String(new FormData(event.currentTarget).get('title')).trim(), page: '' })
    }}>
      <label className="search-field"><Search size={18} /><input key={search} name="title" aria-label="课程名称" defaultValue={search} placeholder="搜索课程名称" /></label>
      <Button type="submit">搜索</Button>
      <label className="filter-select"><span className="sr-only">培训状态</span><select value={status} onChange={(event) => {
        const form = event.currentTarget.form
        const title = form ? String(new FormData(form).get('title') ?? '').trim() : search
        update({ status: event.target.value, title, page: '' })
      }}>
        <option value="">全部状态</option>
        {Object.entries(trainingStates).map(([value, name]) => <option value={value} key={value}>{name}</option>)}
      </select></label>
    </form>
    <QueryStatus pending={query.isPending} error={query.error} retry={() => void query.refetch()} />
    {query.data && <>
      <p className="result-count">共 {query.data.total} 门培训</p>
      {query.data.records.length ? <div className="training-grid">{query.data.records.map((item) => <TrainingCard key={item.id} training={item} />)}</div>
        : <Empty text="当前条件下没有课程。" action={<Button onClick={() => setParams({})}>清除筛选</Button>} />}
      <Pagination page={page} pages={query.data.pages ?? Math.ceil(query.data.total / query.data.size)} select={(value) => update({ page: String(value) })} />
    </>}
  </>
}

export function TrainingDetailPage() {
  const id = Number(useParams().id)
  if (!Number.isSafeInteger(id) || id <= 0) return <Empty text="培训编号无效。" action={<Link to="/trainings">返回课程中心</Link>} />
  return <TrainingDetail id={id} />
}
function TrainingDetail({ id }: { id: number }) {
  const detail = useTraining(id)
  const catalog = useCatalog(id)
  const enrollments = useEnrollments()
  const role = useAuth((state) => state.login?.role)
  const openAssistant = useAssistant()
  const item = detail.data
  const record = enrollments.data?.find((entry) => entry.trainingId === id)
  const active = record?.status === 1
  return <>
    <Link className="back-link" to="/trainings"><ArrowLeft size={16} /> 课程中心</Link>
    <QueryStatus pending={detail.isPending} error={detail.error} retry={() => void detail.refetch()} />
    {item && <>
      <article className="surface detail-hero">
        <TrainingCover training={item} />
        <div className="detail-text">
          <div className="actions"><TrainingBadge training={item} />{record && <Badge tone={active ? 'green' : ''}>{active ? '已报名' : '已取消报名'}</Badge>}</div>
          <h1>{item.title}</h1>
          {item.description && <p>{item.description}</p>}
          <div className="actions">
            {active && <Link className="button primary" to={`/learning/${id}`}><BookOpen size={16} /> 查看学习进度</Link>}
            {role === 'STUDENT' && enrollments.isSuccess && !active && <EnrollmentButton key={record?.status ?? 'new'} trainingId={id} title={item.title} label={record ? '重新报名' : '报名培训'} disabled={enrollmentAvailability(item) !== '可报名'} />}
            <Button onClick={() => openAssistant(`请介绍《${item.title}》（培训 ID ${item.id}），并告诉我是否可以报名。`)}><Sparkles size={16} /> 向 AI 咨询</Button>
          </div>
          <QueryStatus pending={enrollments.isPending} error={enrollments.error} retry={() => void enrollments.refetch()} />
        </div>
      </article>
      <div className="facts surface">
        <div><CalendarDays size={18} /><span>报名时间<strong>{shortDate(item.enrollStartTime)} — {shortDate(item.enrollEndTime)}</strong></span></div>
        <div><UsersRound size={18} /><span>报名人数<strong>{item.enrolledCount ?? '—'} / {item.capacity ?? '—'}</strong></span></div>
        {item.teacherId !== null && <div><BookOpen size={18} /><span>教师编号<strong>{item.teacherId}</strong></span></div>}
      </div>
      <Section title="课程目录">
        <QueryStatus pending={catalog.isPending} error={catalog.error} retry={() => void catalog.refetch()} />
        {catalog.data && <CourseCatalog catalog={catalog.data} />}
      </Section>
    </>}
  </>
}

export function EnrollmentPage() {
  const [status, setStatus] = useState<number | undefined>()
  const [page, setPage] = useState(1)
  const query = useQuery({ queryKey: ['campus', 'enrollments', page, status],
    queryFn: ({ signal }) => api.enrollmentPage(page, 10, status, signal) })
  const openAssistant = useAssistant()
  return <>
    <Heading title="我的报名" description="管理当前及历史报名记录。" action={<Button onClick={() => openAssistant('请查询我的报名记录。')}><Sparkles size={16} /> 问 AI</Button>} />
    <div className="tabs" aria-label="报名状态">{[{ label: '全部报名', value: undefined }, { label: '有效报名', value: 1 }, { label: '已取消报名', value: 0 }].map((tab) =>
      <Button aria-pressed={tab.value === status} key={tab.label} onClick={() => { setStatus(tab.value); setPage(1) }}>{tab.label}</Button>)}</div>
    <QueryStatus pending={query.isPending} error={query.error} retry={() => void query.refetch()} />
    {query.data && (query.data.records.length ? <>
      <div className="surface record-list">{query.data.records.map((record) => <article className="record" key={record.enrollmentId}>
        <span className="tile-icon"><BookOpen size={20} /></span>
        <div className="record-main"><Link to={`/trainings/${record.trainingId}`}>{record.trainingTitle ?? `培训 #${record.trainingId}`}</Link>
          <small>报名编号 {record.enrollmentId} · {shortDate(record.enrollTime)}</small></div>
        <Badge tone={record.status === 1 ? 'green' : ''}>{record.status === 1 ? '有效报名' : '已取消'}</Badge>
        <div className="actions">{record.status === 1
          ? <EnrollmentButton trainingId={record.trainingId} enrollmentId={record.enrollmentId} title={record.trainingTitle ?? `培训 #${record.trainingId}`} />
          : <Link className="button" to={`/trainings/${record.trainingId}`}>查看并重新报名</Link>}</div>
      </article>)}</div>
      <Pagination page={page} pages={query.data.pages ?? Math.ceil(query.data.total / query.data.size)} select={setPage} />
    </> : <Empty text="这个筛选条件下暂无报名记录。" action={<Link to="/trainings">浏览课程</Link>} />)}
  </>
}
