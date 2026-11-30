import { campusGet, campusPost } from './clients'
import type { Catalog, Enrollment, Identity, LearningStart, LearningSummary, LessonProgress, Login, Page, Profile, Training } from './types'

export const login = (username: string, password: string) => campusPost<Login>('/auth/login', { username, password })
export const identity = (signal?: AbortSignal) => campusGet<Identity>('/auth/get/token-info', undefined, signal)
export const profile = (id: number, signal?: AbortSignal) => campusGet<Profile>(`/user/get/${id}`, undefined, signal)
export const trainings = (pageNum = 1, title?: string, status?: number, signal?: AbortSignal, teacherId?: number) =>
  campusGet<Page<Training>>('/training/list/page', { pageNum, pageSize: 9, title, status, teacherId }, signal)
export const training = (id: number, signal?: AbortSignal) => campusGet<Training>(`/training/get/${id}`, undefined, signal)
export const catalog = (id: number, signal?: AbortSignal) => campusGet<Catalog>(`/training/get/catalog/${id}`, undefined, signal)
export const enrollmentPage = (page = 1, size = 10, status?: number, signal?: AbortSignal) =>
  campusGet<Page<Enrollment>>('/enrollment/list/mine', { page, size, status }, signal)
export async function allEnrollments(signal?: AbortSignal) {
  const first = await enrollmentPage(1, 100, undefined, signal)
  const records = [...first.records]
  for (let page = 2; records.length < first.total; page += 1) {
    const next = await enrollmentPage(page, 100, undefined, signal)
    if (!next.records.length || next.total !== first.total) throw new Error('报名记录已变化，请刷新后查看。')
    records.push(...next.records)
  }
  return records
}
export const enroll = (trainingId: number) => campusPost<number>('/enrollment/create', { trainingId })
export const cancel = (enrollmentId: number) => campusPost<null>(`/enrollment/cancel/${enrollmentId}`)
export const trainingProgress = (id: number, signal?: AbortSignal) =>
  campusGet<LearningSummary>(`/learning/get/training-progress/${id}`, undefined, signal)
export const chapterProgress = (id: number, signal?: AbortSignal) =>
  campusGet<LearningSummary>(`/learning/get/chapter-progress/${id}`, undefined, signal)
export const lessonProgress = (id: number, signal?: AbortSignal) =>
  campusGet<LessonProgress>(`/learning/get-progress/${id}`, undefined, signal)
export const completeLesson = (id: number) => campusPost<null>(`/learning/complete/${id}`)
export const startLesson = (id: number) => campusPost<LearningStart>(`/learning/start/${id}`)
export const reportLesson = (id: number, progressSeconds: number) =>
  campusPost<LessonProgress>(`/learning/report-progress/${id}`, { progressSeconds })
export const trainingRoster = (id: number, page: number, signal?: AbortSignal) =>
  campusGet<Page<Enrollment>>(`/enrollment/list/by-training/${id}`, { page, size: 10 }, signal)
