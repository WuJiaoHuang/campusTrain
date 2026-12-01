export interface Identity {
  userId: number
  username: string
  role: string
}
export interface Login extends Identity {
  token: string
  tokenType: string
  expiresIn: number
}
export interface Profile {
  id: number
  username: string
  nickname: string | null
  role: string
  status: number
  createTime: string
  updateTime: string
}
export interface Page<T> {
  records: T[]
  total: number
  current: number
  size: number
  pages: number
}
export interface Training {
  id: number
  title: string
  description: string | null
  coverUrl: string | null
  teacherId: number | null
  capacity: number | null
  enrolledCount: number | null
  status: number
  enrollStartTime: string | null
  enrollEndTime: string | null
  startTime: string | null
  endTime: string | null
}
export interface Lesson {
  id: number
  title: string
  lessonType: number
  sort: number
  videoDuration: number | null
  videoObjectKey: string | null
}
export interface Chapter {
  id: number
  title: string
  sort: number
  lessons: Lesson[]
}
export interface Catalog {
  trainingId: number
  trainingTitle: string
  courses: {
    id: number
    title: string
    description: string | null
    sort: number
    chapters: Chapter[]
  }[]
}
export interface Enrollment {
  enrollmentId: number
  userId: number
  trainingId: number
  trainingTitle: string | null
  status: 0 | 1
  enrollTime: string | null
  createTime: string
}
export interface LearningSummary {
  totalLessons: number
  completedLessons: number
  progressRatio: number
}
export interface LessonProgress {
  lessonId: number
  progressSeconds: number
  durationSeconds: number
  completed: boolean
  lastLearnTime: string | null
}
export interface LearningStart {
  lessonId: number
  trainingId: number
  videoDuration: number
  playUrl: string
  playUrlExpireAt: string
  resumePositionSeconds: number
  completed: boolean
}
export interface ToolCall {
  name: string
  args: Record<string, unknown>
  id?: string
  type?: string
}
export interface Citation {
  text: string
  distance: number | null
  source_path: string
  heading_path: string
  source_refs: string[]
}
interface ActionBase {
  operation_id: string
  status?: 'PREPARED' | 'CONFIRMED' | 'EXECUTING'
  created_at?: string
}
export type PendingAction = ActionBase & (
  | { operation: 'create_enrollment'; tool_name: 'create_enrollment'; arguments: { training_id: number }; training_id: number; training: Training; before_enrollment: Enrollment | null }
  | { operation: 'cancel_enrollment'; tool_name: 'cancel_enrollment'; arguments: { enrollment_id: number }; enrollment: Enrollment; before_enrollment: Enrollment }
)
export interface AgentResponse {
  answer: string
  session_id: string
  tool_calls: ToolCall[]
  citations: Citation[]
  status?: 'pending_confirmation'
  pending_action?: PendingAction
  operation_result?: {
    operation_id: string
    status: 'PREPARED' | 'CONFIRMED' | 'EXECUTING' | 'SUCCEEDED' | 'FAILED' | 'REJECTED' | 'EXPIRED' | 'UNCERTAIN'
  }
}
