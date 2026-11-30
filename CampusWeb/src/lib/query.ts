import { QueryClient, useQuery } from '@tanstack/react-query'
import * as api from '../api/campus'
import { useAuth } from '../stores/auth'

export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 20_000 }, mutations: { retry: false } },
})

export function useProfile() {
  const id = useAuth((state) => state.login?.userId)
  return useQuery({ queryKey: ['profile', id], enabled: id !== undefined, queryFn: ({ signal }) => api.profile(id!, signal) })
}
export function useEnrollments() {
  return useQuery({ queryKey: ['campus', 'enrollments', 'all'], queryFn: ({ signal }) => api.allEnrollments(signal) })
}
export function useTraining(id: number) {
  return useQuery({ queryKey: ['campus', 'training', id], queryFn: ({ signal }) => api.training(id, signal) })
}
export function useCatalog(id: number) {
  return useQuery({ queryKey: ['campus', 'catalog', id], queryFn: ({ signal }) => api.catalog(id, signal) })
}
export function useProgress(id: number) {
  return useQuery({ queryKey: ['campus', 'progress', id], queryFn: ({ signal }) => api.trainingProgress(id, signal) })
}
export const refreshBusiness = () => queryClient.invalidateQueries({ queryKey: ['campus'] })
