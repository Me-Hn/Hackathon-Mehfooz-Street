import { useEffect, useMemo, useRef, useState } from 'react'
import { createStore, useStore } from 'zustand'
import { ApiError, errorText, type API } from './api'
import type { Snapshot } from './trip'

type State = { snapshot: Snapshot | null; connection: string; error: string; denied: boolean }
const phases = [
  'REQUESTED',
  'SEARCHING',
  'ASSIGNED',
  'EN_ROUTE',
  'PICKED_UP',
  'TO_HOSPITAL',
  'ARRIVED',
  'CLOSED',
  'CANCELLED',
]
export function useTracking(api: API, id: string, onHandoff: () => void) {
  const store = useMemo(
    () => createStore<State>(() => ({ snapshot: null, connection: 'Connecting', error: '', denied: false })),
    [api, id],
  )
  const state = useStore(store)
  const [revision, setRevision] = useState(0)
  const refresh = useRef<() => void>(() => {})
  useEffect(() => {
    let alive = true,
      generation = 0,
      received = 0,
      request = 0
    const path = '/incidents/' + id + '/tracking'
    const socket = api.socket()
    function apply(next: Snapshot) {
      if (!alive || next.incidentId !== id) return
      const old = store.getState().snapshot
      if (old && phases.indexOf(next.status) < phases.indexOf(old.status)) return
      if (
        old?.position &&
        next.position &&
        next.leg === old.leg &&
        Date.parse(next.position.recordedAt) < Date.parse(old.position.recordedAt)
      )
        return
      store.setState({ snapshot: next, error: '', denied: false })
    }
    async function read(version: number) {
      const order = received
      const current = ++request
      try {
        const snapshot = await api.request<Snapshot>(path)
        if (alive && version === generation && order === received && current === request) apply(snapshot)
      } catch (e) {
        if (alive && version === generation && order === received && current === request)
          store.setState({
            error: errorText(e),
            ...(e instanceof ApiError &&
              [401, 403, 404].includes(e.status) && { snapshot: null, denied: true }),
          })
      }
    }
    void read(generation)
    socket.on('connect', async () => {
      const version = ++generation
      await read(version)
      if (!alive || version !== generation || !socket.connected) return
      const order = received
      try {
        const result = await socket.timeout(7000).emitWithAck('incident:subscribe', id)
        if (!alive || version !== generation) return
        if (!result.ok) {
          store.setState({
            snapshot: null,
            error: 'Incident subscription denied.',
            connection: 'Denied',
            denied: true,
          })
          return
        }
        if (order === received) apply(result.snapshot)
        store.setState({ connection: 'Connected' })
        onHandoff()
      } catch {
        if (alive && version === generation)
          store.setState({
            connection: 'Disconnected',
            error: 'Subscription timed out. Refresh to reconnect.',
          })
      }
    })
    socket.on('incident:update', (event) => {
      if (event.incidentId === id && alive) {
        received++
        apply(event.snapshot)
      }
    })
    socket.on('incident:handoff', (event) => {
      if (alive && event.incidentId === id) onHandoff()
    })
    function offline() {
      if (alive) store.setState({ connection: 'Disconnected' })
    }
    socket.on('disconnect', () => {
      generation++
      offline()
    })
    socket.on('connect_error', offline)
    // The backend removes staff from the room when their assignment ends.
    // Recheck scope on return and periodically for a desk left open.
    const reconcile = () => {
      if (!document.hidden) void read(generation)
    }
    window.addEventListener('focus', reconcile)
    const timer = window.setInterval(reconcile, 30000)
    refresh.current = () => {
      const { connection } = store.getState()
      if (connection === 'Disconnected' || connection === 'Denied') setRevision((n) => n + 1)
      else void read(generation)
    }
    socket.connect()
    return () => {
      alive = false
      refresh.current = () => {}
      window.clearInterval(timer)
      window.removeEventListener('focus', reconcile)
      socket.emit('incident:unsubscribe', id)
      socket.removeAllListeners()
      socket.disconnect()
    }
  }, [api, id, revision, store, onHandoff])
  return { ...state, refresh: () => refresh.current() }
}
