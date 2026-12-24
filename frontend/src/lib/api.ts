import { createClient } from '@supabase/supabase-js'
import { io } from 'socket.io-client'

const publicUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
const publicKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
export const apiOrigin = import.meta.env.VITE_API_URL?.trim().replace(/\/$/, '')
function validOrigin(input?: string) {
  if (!input) return false
  const url = URL.parse(input)
  return (
    !!url &&
    input.replace(/\/$/, '') === url.origin &&
    (url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)))
  )
}
export const auth =
  validOrigin(publicUrl) && validOrigin(apiOrigin) && publicKey
    ? createClient(publicUrl, publicKey, { auth: { detectSessionInUrl: false } }).auth
    : null
export const guestReportingAvailable = validOrigin(apiOrigin)
export type Viewer = {
  id: string
  role: 'CITIZEN' | 'MODERATOR'
  providers: { id: string; role: 'DISPATCHER' | 'DRIVER' }[]
  hospitals: string[]
}
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}
export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : 'Request failed. Please retry.'
function createApi(
  credentials: () => Promise<{ token?: string; guest?: string }>,
  onUnauthorized?: (token: string) => Promise<void>,
) {
  async function request<T>(path: string, method = 'GET', body?: object, key?: string): Promise<T> {
    const { token, guest } = await credentials()
    let response: Response
    try {
      response = await fetch(apiOrigin + path, {
        method,
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
        headers: {
          ...(token && { Authorization: 'Bearer ' + token }),
          ...(guest && { Authorization: 'Guest ' + guest }),
          ...(body && { 'Content-Type': 'application/json' }),
          ...(key && { 'Idempotency-Key': key }),
        },
        body: body ? JSON.stringify(body) : undefined,
      })
    } catch {
      throw new Error('The dispatch service could not be reached. Retry when the connection returns.')
    }
    if (!response.ok) {
      const problem = await response.json().catch(() => ({}))
      if (response.status === 401 && token) {
        await onUnauthorized?.(token)
      }
      const defaults: Record<number, string> = {
        401: 'Session expired.',
        403: 'Access denied.',
        409: 'The record changed. Refresh and try again.',
        503: 'Dispatch service unavailable.',
      }
      throw new ApiError(response.status, problem.message || defaults[response.status] || 'Request failed.')
    }
    return response.status === 204 ? (undefined as T) : response.json()
  }
  function socket() {
    return io(apiOrigin, {
      autoConnect: false,
      forceNew: true,
      auth: (callback) => {
        void credentials().then(
          (value) => callback(value),
          () => callback({ token: '' }),
        )
      },
    })
  }
  return { request, socket }
}
export function sessionApi(userId: string) {
  return createApi(async () => {
    const { data } = await auth!.getSession()
    if (data.session?.user.id !== userId) throw new ApiError(401, 'Session ended. Sign in again.')
    return { token: data.session.access_token }
  }, async (token) => {
    if ((await auth!.getSession()).data.session?.access_token === token) {
      await auth!.signOut({ scope: 'local' })
    }
  })
}
export function guestApi(guest?: string) {
  return createApi(async () => ({ guest }))
}
export type API = ReturnType<typeof sessionApi>
export function caseLink(role: string, id: string) {
  return '#' + role + '/' + encodeURIComponent(id)
}
export function guestCaseLink(id: string, key: string) {
  return caseLink('citizen', id) + '/guest/' + key
}
