import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { buildDashboard } from './buildDashboard.js'
import { api } from '../lib/api.js'
import { sampleData } from './mockData.js'
import { isSample } from './Session.jsx'

const DashboardContext = createContext(null)
export const useDashboard = () => useContext(DashboardContext)
export const DashboardProvider = DashboardContext.Provider

export function useDashboardData() {
  const [state, setState] = useState(() => (isSample ? { data: buildDashboard(sampleData) } : {}))

  const load = useCallback(async () => {
    if (isSample) return
    setState({})
    try {
      setState({ data: buildDashboard(await api('dashboard/')) })
    } catch (error) {
      console.error(error)
      setState({ error: true })
    }
  }, [])

  useEffect(() => { load() }, [load])
  return { ...state, reload: load }
}
