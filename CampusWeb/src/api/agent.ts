import { agent } from './clients'
import type { AgentResponse } from './types'

export async function chat(session_id: string, message: string) {
  return (await agent.post<AgentResponse>('/chat', { session_id, message })).data
}
export async function confirm(session_id: string, operation_id: string, approved: boolean) {
  return (await agent.post<AgentResponse>('/confirm', { session_id, operation_id, approved })).data
}
