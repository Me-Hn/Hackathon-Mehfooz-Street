import { lazy, Suspense, useEffect, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Activity, ChevronDown, Clock3, FlaskConical, MapPin } from 'lucide-react'
import { MotionConfig, motion, useReducedMotion } from 'motion/react'
import { Preview } from './components/Preview'
import { Button } from '@/components/ui/button'

const Workspaces = lazy(() =>
  import('./components/Workspaces').then((module) => ({ default: module.Workspaces })),
)
const Rehearsal = lazy(() =>
  import('./components/Rehearsal').then((module) => ({ default: module.Rehearsal })),
)
const defaultRoute = import.meta.env.MODE === 'rehearsal' ? 'rehearsal' : 'preview'

const karachiTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Karachi',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

function LocalTime() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  return (
    <span className="local-time">
      <Clock3 size={15} aria-hidden="true" />
      <time dateTime={now.toISOString()}>{karachiTime.format(now)} PKT</time>
    </span>
  )
}

function SimulationInfo() {
  const reduceMotion = useReducedMotion()
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <Button variant="outline">
          <FlaskConical size={16} />
          Simulation Mode
          <ChevronDown size={14} />
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog" aria-describedby="simulation-description">
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
          >
            <FlaskConical className="text-primary" size={26} />
            <Dialog.Title className="mt-4 text-xl font-bold">Simulation Mode</Dialog.Title>
            <Dialog.Description
              id="simulation-description"
              className="my-3 text-sm leading-6 text-secondary-foreground"
            >
              This workspace is for fictional ambulance dispatch exercises. No emergency services are
              connected.
            </Dialog.Description>
            <div className="actions">
              <Dialog.Close asChild>
                <Button variant="outline">Close</Button>
              </Dialog.Close>
              <Dialog.Close asChild>
                <Button asChild><a href="#rehearsal">Open panel rehearsal</a></Button>
              </Dialog.Close>
            </div>
          </motion.div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export function App() {
  const [route, setRoute] = useState(() => location.hash.slice(1) || defaultRoute)
  useEffect(() => {
    const navigate = () => setRoute(location.hash.slice(1) || defaultRoute)
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  const preview = route === 'preview'
  const rehearsal = route === 'rehearsal'
  const title: Record<string, string> = {
    preview: 'Karachi response preview',
    rehearsal: 'Panel rehearsal',
    dispatcher: 'Dispatch console',
    driver: 'Driver workspace',
    citizen: 'Citizen response',
    moderator: 'Report moderation',
    hospital: 'Hospital handoff',
    blood: 'Request blood',
    donate: 'Donate blood',
  }
  return (
    <MotionConfig reducedMotion="user">
      <header className="masthead">
        <a href="#preview" className="brand" aria-label="Mehfooz map preview">
          <span className="brand-mark">
            <Activity size={26} strokeWidth={2.5} />
          </span>
          <span>
            Mehfooz<small>Safer Streets</small>
          </span>
        </a>
        <div className="header-actions">
          <SimulationInfo />
          <a className="text-link" href={preview ? '#workspace' : '#preview'}>
            {preview ? 'Staff workspace' : 'Map preview'}
          </a>
          <a className="text-link blood-link" href="#blood">Blood help</a>
          <a className="workspace-link" href="#citizen">
            Request help <span aria-hidden="true">→</span>
          </a>
        </div>
      </header>
      <main>
        <div className="console-heading">
          <div>
            <p className="location">
              <MapPin size={15} />
              Karachi, Pakistan
            </p>
            <h1>{title[route.split('/')[0]] || 'Operations workspace'}</h1>
            {preview && <p className="page-description">Follow a fictional ambulance from assignment to pickup and hospital handoff.</p>}
          </div>
          <LocalTime />
        </div>
        {preview ? (
          <>
            <div className="rehearsal-entry">
              <Button variant="outline" asChild><a href="#rehearsal">Open panel rehearsal</a></Button>
            </div>
            <Preview />
          </>
        ) : rehearsal ? (
          <Suspense fallback={<p role="status">Loading rehearsal…</p>}>
            <Rehearsal />
          </Suspense>
        ) : (
          <Suspense fallback={<p role="status">Loading workspace…</p>}>
            <Workspaces route={route} />
          </Suspense>
        )}
      </main>
    </MotionConfig>
  )
}
