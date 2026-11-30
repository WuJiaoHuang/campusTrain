import type { Training } from '../api/types'

export const trainingStates: Record<number, string> = {
  0: '待发布', 1: '报名中', 2: '进行中', 3: '已结束',
}
export const roleNames: Record<string, string> = { STUDENT: '学生', TEACHER: '教师', ADMIN: '管理员' }
export const shortDate = (value: string | null) => value ? value.slice(0, 10).replaceAll('-', '/') : '未设置'

function campusTime(value: string) {
  return Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(value) ? value : `${value}+08:00`)
}
export function enrollmentAvailability(training: Training, now = Date.now()) {
  if (training.status !== 1) return trainingStates[training.status] ?? '暂不可报名'
  if (training.enrollStartTime && now < campusTime(training.enrollStartTime)) return '报名未开始'
  if (training.enrollEndTime && now > campusTime(training.enrollEndTime)) return '报名已截止'
  if (training.capacity !== null && training.enrolledCount !== null && training.enrolledCount >= training.capacity) return '已满员'
  return '可报名'
}
