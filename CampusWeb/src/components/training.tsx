import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowUpRight, BookOpen, Braces, CalendarDays, ChevronRight, Layers3, UsersRound } from 'lucide-react'
import { Link } from 'react-router-dom'
import * as api from '../api/campus'
import type { Catalog, Chapter, LearningSummary, Lesson, Training } from '../api/types'
import { ApiError } from '../api/clients'
import { enrollmentAvailability, shortDate } from '../lib/presentation'
import { refreshBusiness } from '../lib/query'
import { Badge, Button, ConfirmDialog, Empty, QueryStatus } from './ui'
import { VideoLesson } from './video-lesson'

const coverIcons = [BookOpen, Braces, Layers3]
export function TrainingCover({ training }: { training: Training }) {
  const index = training.id % coverIcons.length
  const Icon = coverIcons[index]
  return <div className={`training-cover cover-${index}`} aria-hidden="true"><div className="cover-grid" /><Icon size={35} strokeWidth={1.45} /></div>
}
export function TrainingBadge({ training }: { training: Training }) {
  const state = enrollmentAvailability(training)
  return <Badge tone={state === '可报名' ? 'green' : state === '进行中' ? 'violet' : ''}>{state}</Badge>
}
export function TrainingCard({ training }: { training: Training }) {
  return <Link className="training-card" to={`/trainings/${training.id}`}>
    <TrainingCover training={training} />
    <div className="training-card-body">
      <div className="spread"><TrainingBadge training={training} /><ArrowUpRight size={17} /></div>
      <h3>{training.title}</h3>
      {training.description && <p className="clamp">{training.description}</p>}
      <div className="training-meta">
        {training.teacherId !== null && <span>教师 #{training.teacherId}</span>}
        {training.capacity !== null && <span><UsersRound size={15} /> {training.enrolledCount ?? '—'} / {training.capacity}</span>}
        {training.enrollEndTime && <span><CalendarDays size={15} /> {shortDate(training.enrollEndTime)} 截止</span>}
      </div>
    </div>
  </Link>
}
export function Progress({ summary }: { summary: LearningSummary }) {
  const percent = Math.round(summary.progressRatio * 100)
  return <div className="progress">
    <div className="spread"><span>{summary.completedLessons} / {summary.totalLessons} 课时</span><strong>{percent}%</strong></div>
    <progress aria-label="学习完成度" max={1} value={summary.progressRatio} />
  </div>
}
export function EnrollmentButton({ trainingId, title, enrollmentId, label, disabled }: {
  trainingId: number; title: string; enrollmentId?: number; label?: string; disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const cancel = enrollmentId !== undefined
  const action = cancel ? '取消报名' : '报名'
  const mutation = useMutation({
    mutationFn: () => cancel ? api.cancel(enrollmentId) : api.enroll(trainingId),
    onSettled: () => refreshBusiness(),
    onSuccess: () => setOpen(false),
  })
  const error = mutation.error
  const uncertain = error && (!(error instanceof ApiError) || !error.status || error.status >= 500)
  return <>
    <Button className={cancel ? '' : 'primary'} disabled={disabled || mutation.isPending} onClick={() => {
      mutation.reset()
      setOpen(true)
    }}>{label ?? action}</Button>
    {open && <ConfirmDialog title={cancel ? '确认取消报名？' : '确认报名？'} description={title} label={cancel ? '确认取消报名' : '确认报名'}
      busy={mutation.isPending} error={uncertain ? '操作结果待核实，请查看我的报名。' : error?.message}
      onClose={() => setOpen(false)} onConfirm={() => { if (!mutation.isPending) mutation.mutate() }} />}
  </>
}
function LessonRow({ lesson, learning }: { lesson: Lesson; learning: boolean }) {
  const [open, setOpen] = useState(false)
  const query = useQuery({
    queryKey: ['campus', 'lesson', lesson.id], enabled: learning && open,
    queryFn: ({ signal }) => api.lessonProgress(lesson.id, signal),
  })
  const complete = useMutation({
    mutationFn: () => api.completeLesson(lesson.id),
    onSettled: () => refreshBusiness(),
  })
  if (!learning) return <div className="catalog-lesson"><BookOpen size={16} /><span>{lesson.title}</span><Badge>{lesson.lessonType === 0 ? '视频' : '图文'}</Badge></div>
  return <details className="lesson-details" data-lesson-id={lesson.id} onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary className="catalog-lesson"><ChevronRight size={15} /><span>{lesson.title}</span><Badge>{query.data?.completed ? '已完成' : lesson.lessonType === 0 ? '视频' : '图文'}</Badge></summary>
    <div className="lesson-content">
      <QueryStatus pending={query.isPending} error={query.error} retry={() => void query.refetch()} />
      {query.data && <div className="spread">
        <span>{query.data.completed ? '已完成' : lesson.lessonType === 0
          ? `已学 ${query.data.progressSeconds} / ${query.data.durationSeconds} 秒` : '待完成'}</span>
        {lesson.lessonType === 1 && !query.data.completed && <Button disabled={complete.isPending || Boolean(complete.error)} onClick={() => complete.mutate()}>标记完成</Button>}
      </div>}
      {complete.error && <QueryStatus pending={false} error={complete.error} />}
      {open && query.isSuccess && lesson.lessonType === 0 && (
        lesson.videoObjectKey && lesson.videoDuration ? <VideoLesson lessonId={lesson.id} /> : <p className="muted">暂无可播放的视频。</p>
      )}
    </div>
  </details>
}
function ChapterRow({ chapter, learning }: { chapter: Chapter; learning: boolean }) {
  const [open, setOpen] = useState(false)
  const query = useQuery({
    queryKey: ['campus', 'chapter', chapter.id], enabled: learning && open,
    queryFn: ({ signal }) => api.chapterProgress(chapter.id, signal),
  })
  return <details className="chapter" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary><ChevronRight size={16} /><strong>{chapter.title}</strong><span>{chapter.lessons.length} 课时</span></summary>
    {learning && <div className="chapter-progress">
      <QueryStatus pending={query.isPending} error={query.error} retry={() => void query.refetch()} />
      {query.data && <Progress summary={query.data} />}
    </div>}
    {chapter.lessons.map((lesson) => <LessonRow key={lesson.id} lesson={lesson} learning={learning} />)}
    {!chapter.lessons.length && <p className="muted lesson-content">本章暂无课时</p>}
  </details>
}
export function CourseCatalog({ catalog, learning = false }: { catalog: Catalog; learning?: boolean }) {
  if (!catalog.courses.length) return <Empty text="这门培训暂未发布课程目录。" />
  return <div className="catalog">{catalog.courses.map((course) => <article className="surface catalog-course" key={course.id}>
    <div className="catalog-title"><BookOpen size={19} /><div><h3>{course.title}</h3>{course.description && <p>{course.description}</p>}</div></div>
    {course.chapters.map((chapter) => <ChapterRow key={chapter.id} chapter={chapter} learning={learning} />)}
    {!course.chapters.length && <p className="muted">暂无章节</p>}
  </article>)}</div>
}
