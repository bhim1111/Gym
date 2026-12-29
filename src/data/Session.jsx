import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api.js'
import { money } from '../lib/format.js'
import { sampleSession } from './mockData.js'

// Opened as a plain file there is no server, so the page shows the sample data and says so.
export const isSample = window.location.protocol === 'file:'

const SessionContext = createContext(null)
export const useSession = () => useContext(SessionContext)

export function SessionProvider({ loading, failed, signedOut, children }) {
  const [state, setState] = useState(isSample ? { session: sampleSession } : { loading: true })

  const refresh = useCallback(async () => {
    if (isSample) return
    try {
      setState({ session: await api('session/') })
    } catch {
      setState({ failed: true })
    }
  }, [])

  useEffect(() => {
    refresh()
    const onSignedOut = () => setState({ session: { user: null } })
    window.addEventListener('signed-out', onSignedOut)
    return () => window.removeEventListener('signed-out', onSignedOut)
  }, [refresh])

  const { session } = state
  const value = useMemo(() => session?.user && {
    ...session,
    money,
    is: (...roles) => roles.includes(session.user.role),
    refresh,
    signOut: async () => { await api('logout/', { method: 'POST' }); refresh() },
  }, [session, refresh])

  if (state.loading) return loading
  if (state.failed) return failed(refresh)
  if (!value) return signedOut((next) => setState({ session: next }))
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}
