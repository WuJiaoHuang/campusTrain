import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { Login } from '../api/types'

interface AuthState {
  login: Login | null
  notice: string
  signIn: (login: Login) => void
  signOut: (notice?: string) => void
}

export const useAuth = create<AuthState>()(persist(
  (set) => ({
    login: null,
    notice: '',
    signIn: (login) => set({ login, notice: '' }),
    signOut: (notice = '') => set({ login: null, notice }),
  }),
  {
    name: 'campusweb.auth',
    storage: createJSONStorage(() => sessionStorage),
    partialize: ({ login }) => ({ login }),
  },
))
