import { ReactNode, createContext, useContext } from 'react'

const MotionReplayContext = createContext(0)

export function MotionReplayProvider({
  children,
  value,
}: {
  children: ReactNode
  value: number
}) {
  return <MotionReplayContext.Provider value={value}>{children}</MotionReplayContext.Provider>
}

export function useMotionReplayKey() {
  return useContext(MotionReplayContext)
}
