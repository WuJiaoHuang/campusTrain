import { createContext, useContext } from 'react'

export const AssistantContext = createContext<(draft?: string) => void>(() => undefined)
export const useAssistant = () => useContext(AssistantContext)
