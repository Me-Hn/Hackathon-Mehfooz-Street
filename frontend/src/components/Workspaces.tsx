import { useEffect, useMemo, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { auth, guestApi, guestCaseLink, guestReportingAvailable, sessionApi, type Viewer } from '@/lib/api'
import { useAction, useResource } from '@/lib/hooks'
import { uuidPattern } from '@/lib/trip'
import { Citizen } from './Citizen'
import { Dispatcher } from './Dispatcher'
import { Moderation } from './ReviewQueues'
import { HospitalConsole } from './Hospital'
import { CaseView } from './CaseView'
import { Notice, OpenCase, Refresh } from './Controls'
import { Button } from './ui/button'
import { BloodRequests, DonorWorkspace } from './Blood'

const names: Record<string, string> = {
  citizen: 'Citizen',
  dispatcher: 'Dispatch',
  driver: 'Driver',
  hospital: 'Hospital',
  moderator: 'Moderation',
  blood: 'Request blood',
  donate: 'Donate',
}
function roles(viewer: Viewer) {
  const list: string[] = []
  if (viewer.providers.some((p) => p.role === 'DISPATCHER')) list.push('dispatcher')
  if (viewer.providers.some((p) => p.role === 'DRIVER')) list.push('driver')
  if (viewer.hospitals.length) list.push('hospital')
  if (viewer.role === 'MODERATOR') list.push('moderator')
  if (viewer.role === 'CITIZEN') list.push('citizen', 'blood', 'donate')
  return list
}

const incidentIdPattern = new RegExp('^' + uuidPattern + '$')
const guestKeyPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

function GuestWorkspace({ route }: { route: string }) {
  const [, id, mode, key, command] = route.split('/')
  const api = useMemo(() => guestApi(key), [key])
  if (!guestReportingAvailable) return <Notice>Reporting service configuration is missing.</Notice>
  if (route === 'citizen') return <Citizen api={api} />
  if (mode !== 'guest' || !incidentIdPattern.test(id ?? '') || !guestKeyPattern.test(key ?? '')) {
    return <Notice>Open the private tracking link from your report.</Notice>
  }
  return (
    <CaseView
      key={id + '/' + key}
      id={id.toLowerCase()}
      role="citizen"
      api={api}
      startDispatch={command === 'dispatch'}
      trackingLink={guestCaseLink(id, key)}
    />
  )
}
function Login() {
  const [email, setEmail] = useState(''),
    [password, setPassword] = useState('')
  const action = useAction()
  if (!auth)
    return (
      <section className="form-card">
        <h2>Sign-in configuration needed</h2>
        <p>The workspace needs the public API origin, Supabase URL and publishable key.</p>
        <a href="#preview">Open fictional map preview →</a>
      </section>
    )
  return (
    <form
      className="form-card login"
      onSubmit={(e) => {
        e.preventDefault()
        void action.run(async () => {
          const result = await auth!.signInWithPassword({ email: email.trim(), password })
          if (result.error) throw result.error
        })
      }}
    >
      <h2>Sign in to your workspace</h2>
      <label>
        Email
        <input
          autoComplete="username"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>
      <label>
        Password
        <input
          autoComplete="current-password"
          type="password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      <Button disabled={action.busy}>Sign in</Button>
      <Notice>{action.message}</Notice>
    </form>
  )
}
function Authorized({ session, route }: { session: Session; route: string }) {
  const api = useMemo(() => sessionApi(session.user.id), [session.user.id, session.access_token])
  const profile = useResource<Viewer>(api, '/auth/me')
  const action = useAction()
  const [requested, id, command] = route.split('/')
  const available = profile.data ? roles(profile.data) : []
  const role = requested === 'workspace' ? available[0] : requested
  const valid =
    available.includes(role) &&
    (!id ||
      (['citizen', 'dispatcher', 'driver'].includes(role) && incidentIdPattern.test(id)))
  return (
    <>
      <nav className="role-nav" aria-label="Your workspaces">
        {available.map((r) => (
          <a key={r} href={'#' + r} aria-current={role === r ? 'page' : undefined}>
            {names[r]}
          </a>
        ))}
        <Button
          variant="outline"
          disabled={action.busy}
          onClick={() =>
            void action.run(async () => {
              const { error } = await auth!.signOut({ scope: 'local' })
              if (error) throw error
              location.hash = 'workspace'
            })
          }
        >
          Sign out
        </Button>
      </nav>
      <Notice>{action.message}</Notice>
      {!profile.data ? (
        <section className="list-panel">
          <Notice>{profile.error || 'Checking workspace access…'}</Notice>
          <Refresh busy={profile.loading} onClick={profile.refresh} />
        </section>
      ) : !valid ? (
        <Notice>Access denied or invalid incident link. Choose an authorized workspace above.</Notice>
      ) : id ? (
        <CaseView
          key={role + '/' + id}
          id={id.toLowerCase()}
          role={role}
          api={api}
          startDispatch={command === 'dispatch'}
        />
      ) : role === 'citizen' ? (
        <a href="#citizen">Request help</a>
      ) : role === 'blood' ? (
        <BloodRequests api={api} />
      ) : role === 'donate' ? (
        <DonorWorkspace api={api} />
      ) : role === 'dispatcher' ? (
        <Dispatcher api={api} />
      ) : role === 'driver' ? (
        <OpenCase role="driver" />
      ) : role === 'hospital' ? (
        <HospitalConsole api={api} viewer={profile.data} />
      ) : (
        <Moderation api={api} />
      )}
    </>
  )
}
export function Workspaces({ route }: { route: string }) {
  if (route === 'citizen' || (route.startsWith('citizen/') && route.split('/')[2] === 'guest')) {
    return <GuestWorkspace route={route} />
  }
  return <SignedInWorkspaces route={route} />
}

function SignedInWorkspaces({ route }: { route: string }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(Boolean(auth))
  useEffect(() => {
    if (!auth) return
    const { data } = auth.onAuthStateChange((_event, next) => {
      setSession(next)
      setLoading(false)
    })
    return () => data.subscription.unsubscribe()
  }, [])
  useEffect(() => {
    if (!session?.expires_at) return
    const delay = session.expires_at * 1000 - Date.now()
    const timer = setTimeout(() => setSession(null), Math.max(0, delay))
    return () => clearTimeout(timer)
  }, [session])
  if (loading) return <Notice>Restoring session…</Notice>
  return session ? <Authorized key={session.user.id} route={route} session={session} /> : <Login />
}
