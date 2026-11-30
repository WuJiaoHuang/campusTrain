import axios, { type AxiosError } from 'axios'
import { useAuth } from '../stores/auth'

interface Envelope<T> {
  code: number
  message: string
  data: T
}
export class ApiError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message)
  }
}

export const campus = axios.create({ baseURL: '/api/campus', timeout: 15000 })
export const agent = axios.create({ baseURL: '/api/agent', timeout: 90000 })
for (const client of [campus, agent]) {
  client.interceptors.request.use((config) => {
    const token = useAuth.getState().login?.token
    if (token && config.url !== '/auth/login') config.headers.set('Authorization', `Bearer ${token}`)
    return config
  })
}

function expireCampusLogin(token: string | undefined) {
  const state = useAuth.getState()
  if (state.login && token === `Bearer ${state.login.token}`) {
    state.signOut('登录已失效，请重新登录。')
  }
}

campus.interceptors.response.use(undefined, (error: AxiosError<Partial<Envelope<unknown>>>) => {
  const status = error.response?.data?.code ?? error.response?.status
  if (status === 401 && error.config?.url !== '/auth/login') {
    expireCampusLogin(error.config?.headers.get('Authorization')?.toString())
  }
  return Promise.reject(new ApiError(
    error.response?.data?.message || transportMessage(error, '培训服务'), status,
  ))
})

agent.interceptors.response.use(undefined, (error: AxiosError<{ detail?: unknown }>) => {
  const detail = error.response?.data?.detail
  const token = error.config?.headers.get('Authorization')?.toString()
  if (error.response?.status === 401 && detail === 'JWT 无效'
      && token === `Bearer ${useAuth.getState().login?.token}`) {
    // Java owns the shared login. A signing configuration mismatch can affect only Agent.
    void campusGet('/auth/get/token-info').catch(() => undefined)
  }
  return Promise.reject(new ApiError(
    typeof detail === 'string' ? detail : transportMessage(error, 'AI 学习助手'),
    error.response?.status,
  ))
})

function transportMessage(error: AxiosError, service: string) {
  if (error.code === 'ECONNABORTED') return `${service}响应超时。`
  if (error.response?.status === 422) return '请求内容无效，请检查输入。'
  return `${service}暂时不可用，请稍后查看。`
}

function unwrap<T>(response: { data: Envelope<T>; config: { headers: { get: (key: string) => unknown }; url?: string } }) {
  const { data, config } = response
  if (data?.code === 401 && config.url !== '/auth/login') {
    expireCampusLogin(config.headers.get('Authorization')?.toString())
  }
  if (data?.code !== 200) throw new ApiError(data?.message || '培训服务响应异常。', data?.code)
  return data.data
}

export async function campusGet<T>(path: string, params?: object, signal?: AbortSignal) {
  return unwrap(await campus.get<Envelope<T>>(path, { params, signal }))
}
export async function campusPost<T>(path: string, body?: object) {
  return unwrap(await campus.post<Envelope<T>>(path, body))
}
