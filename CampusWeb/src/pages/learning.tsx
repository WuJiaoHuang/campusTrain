import { ArrowLeft, ArrowRight, BookOpen, Sparkles } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { CourseCatalog, Progress } from '../components/training'
import { Button, Empty, Heading, QueryStatus, Section } from '../components/ui'
import { useAssistant } from '../lib/assistant'
import { useCatalog, useEnrollments, useProgress, useTraining } from '../lib/query'
import type { Enrollment } from '../api/types'

export function LearningRow({ record }: { record: Enrollment }) {
  const query = useProgress(record.trainingId)
  return <article className="learning-row">
    <span className="tile-icon"><BookOpen size={20} /></span>
    <div><Link to={`/learning/${record.trainingId}`}>{record.trainingTitle ?? `培训 #${record.trainingId}`}</Link>
      <QueryStatus pending={query.isPending} error={query.error} retry={() => void query.refetch()} />
      {query.data && <Progress summary={query.data} />}
    </div>
    <Link aria-label={`查看${record.trainingTitle ?? '培训'}进度`} to={`/learning/${record.trainingId}`} className="button icon"><ArrowRight size={17} /></Link>
  </article>
}
export function LearningPage() {
  const query = useEnrollments()
  const learning = query.data?.filter((item) => item.status === 1)
  const open = useAssistant()
  return <>
    <Heading title="学习进度" description="查看每门已报名培训的学习完成度。" action={<Button onClick={() => open('请查看我的课程学习进度。')}><Sparkles size={17} /> 问 AI</Button>} />
    <QueryStatus pending={query.isPending} error={query.error} retry={() => void query.refetch()} />
    {learning && (learning.length ? <div className="surface">{learning.map((record) => <LearningRow key={record.enrollmentId} record={record} />)}</div>
      : <Empty text="报名培训后即可查看学习进度。" action={<Link to="/trainings">前往课程中心</Link>} />)}
  </>
}
export function LearningDetailPage() {
  const id = Number(useParams().id)
  if (!Number.isSafeInteger(id) || id <= 0) return <Empty text="培训编号无效。" />
  return <LearningDetail id={id} />
}
function LearningDetail({ id }: { id: number }) {
  const detail = useTraining(id)
  const catalog = useCatalog(id)
  const progress = useProgress(id)
  const open = useAssistant()
  return <>
    <Link className="back-link" to="/learning"><ArrowLeft size={16} /> 学习进度</Link>
    <Heading title={detail.data?.title ?? '培训学习进度'} action={detail.data && <Button onClick={() => open(`请查看《${detail.data.title}》（培训 ID ${id}）的学习进度。`)}><Sparkles size={16} /> 问 AI</Button>} />
    <QueryStatus pending={detail.isPending} error={detail.error} retry={() => void detail.refetch()} />
    <section className="surface padded"><h2>培训完成度</h2>
      <QueryStatus pending={progress.isPending} error={progress.error} retry={() => void progress.refetch()} />
      {progress.data && <Progress summary={progress.data} />}
    </section>
    <Section title="章节与课时">
      <QueryStatus pending={catalog.isPending} error={catalog.error} retry={() => void catalog.refetch()} />
      {catalog.data && <CourseCatalog catalog={catalog.data} learning={progress.isSuccess} />}
    </Section>
  </>
}
