import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, UsersRound } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import * as api from '../api/campus'
import { Badge, Empty, Heading, Pagination, QueryStatus } from '../components/ui'
import { shortDate } from '../lib/presentation'
import { useTraining } from '../lib/query'
import { useAuth } from '../stores/auth'

export function RosterPage() {
  const account = useAuth((state) => state.login)
  const id = useParams().id
  if (!account || !['TEACHER', 'ADMIN'].includes(account.role)) return <Empty text="此页面适用于教师和管理员。" />
  if (id && (!Number.isSafeInteger(Number(id)) || Number(id) <= 0)) return <Empty text="培训编号无效。" />
  if (id) return <Roster key={id} id={Number(id)} />
  return <TrainingPicker teacherId={account.role === 'TEACHER' ? account.userId : undefined} />
}

function TrainingPicker({ teacherId }: { teacherId?: number }) {
  const [page, setPage] = useState(1)
  const query = useQuery({
    queryKey: ['campus', 'roster-trainings', teacherId, page],
    queryFn: ({ signal }) => api.trainings(page, undefined, undefined, signal, teacherId),
  })
  return <>
    <Heading title="培训报名名单" description="选择培训，查看当前报名记录。" />
    <QueryStatus pending={query.isPending} error={query.error} retry={() => void query.refetch()} />
    {query.data && (query.data.records.length ? <>
      <div className="surface roster-list">{query.data.records.map((training) => <div className="roster-row" key={training.id}>
        <UsersRound size={18} /><Link to={`/rosters/${training.id}`}>{training.title}</Link>
      </div>)}</div>
      <Pagination page={page} pages={query.data.pages || Math.ceil(query.data.total / query.data.size)} select={setPage} />
    </> : <Empty text="暂无可查看报名名单的培训。" />)}
  </>
}

function Roster({ id }: { id: number }) {
  const [page, setPage] = useState(1)
  const training = useTraining(id)
  const query = useQuery({
    queryKey: ['campus', 'roster', id, page],
    queryFn: ({ signal }) => api.trainingRoster(id, page, signal),
  })
  return <>
    <Link to="/rosters" className="back-link"><ArrowLeft size={16} /> 培训报名名单</Link>
    <Heading title={training.data?.title ?? `培训 #${id}`} />
    <QueryStatus pending={query.isPending} error={query.error} retry={() => void query.refetch()} />
    {query.data && (query.data.records.length ? <>
      <div className="surface roster-list">{query.data.records.map((record) => <div className="roster-row" key={record.enrollmentId}>
        <UsersRound size={18} /><strong>学生 #{record.userId}</strong>
        <span className="muted">报名 #{record.enrollmentId} · {shortDate(record.enrollTime)}</span>
        <Badge tone={record.status === 1 ? 'green' : ''}>{record.status === 1 ? '有效报名' : '已取消'}</Badge>
      </div>)}</div>
      <Pagination page={page} pages={query.data.pages || Math.ceil(query.data.total / query.data.size)} select={setPage} />
    </> : <Empty text="这门培训暂无报名记录。" />)}
  </>
}
