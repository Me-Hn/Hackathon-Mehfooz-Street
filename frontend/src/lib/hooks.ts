import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, errorText, type API } from './api'

export function useResource<T>(api: API, path: string | null) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const version = useRef(0)
  const refresh = useCallback(async () => {
    const id = ++version.current
    if (!path) {
      setData(null)
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    try {
      const result = await api.request<T>(path)
      if (id === version.current) setData(result)
    } catch (e) {
      if (id === version.current) {
        setData(null)
        setError(errorText(e))
      }
    } finally {
      if (id === version.current) setLoading(false)
    }
  }, [api, path])
  useEffect(() => {
    setData(null)
    void refresh()
    return () => {
      version.current++
    }
  }, [refresh])
  return { data, loading, error, refresh }
}
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const lock = useRef(false)
  async function run(action: () => Promise<void>, reconcile?: () => Promise<void>) {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setMessage('')
    try {
      await action()
    } catch (e) {
      setMessage(errorText(e))
      if (e instanceof ApiError && [403, 404, 409].includes(e.status)) await reconcile?.()
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  return { busy, message, setMessage, run }
}
// Reuse the original key after a lost response. Editing the payload starts a new intent.
export function useIntent() {
  const last = useRef({ payload: '', key: '' })
  return (body: object) => {
    const payload = JSON.stringify(body)
    if (last.current.payload !== payload) last.current = { payload, key: crypto.randomUUID() }
    return last.current.key
  }
}
