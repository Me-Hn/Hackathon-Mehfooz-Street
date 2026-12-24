import { useEffect, useState } from 'react'
import { type API, type Viewer } from '@/lib/api'
import { useAction, useIntent, useResource } from '@/lib/hooks'
import { demoHospitalId, human, shortId, uuidPattern } from '@/lib/trip'
import { Notice, Refresh } from './Controls'
import { Button } from './ui/button'
import { HospitalBloodRequests } from './Blood'

export type Handoff = {
  alertId: string
  hospitalId: string
  sentAt: string
  estimatedArrivalAt: string | null
  acknowledgedAt: string | null
  readiness: string
}
export function HandoffForm({
  api,
  id,
  current,
  updated,
}: {
  api: API
  id: string
  current: Handoff | null
  updated: () => void
}) {
  const [hospital, setHospital] = useState(current?.hospitalId || demoHospitalId)
  const [summary, setSummary] = useState(''),
    [eta, setEta] = useState('')
  const action = useAction(),
    key = useIntent()
  return (
    <form
      className="form-card"
      onSubmit={(e) => {
        e.preventDefault()
        void action.run(async () => {
          const body = {
            hospitalId: hospital,
            ...(summary.trim() && { patientNeedsSummary: summary.trim() }),
            ...(eta && { estimatedArrivalAt: new Date(eta).toISOString() }),
          }
          await api.request('/incidents/' + id + '/handoff', 'POST', body, key(body))
          action.setMessage('Hospital alert sent.')
          updated()
        })
      }}
    >
      <h3>{current ? 'Update destination' : 'Hospital handoff'}</h3>
      <label>
        Destination hospital ID
        <input
          required
          pattern={uuidPattern}
          value={hospital}
          onChange={(e) => setHospital(e.target.value.trim())}
        />
      </label>
      {hospital === demoHospitalId && <p>Seeded destination · Demo Hospital</p>}
      <label>
        Estimated arrival (optional, local time)
        <input type="datetime-local" value={eta} onChange={(e) => setEta(e.target.value)} />
      </label>
      <label>
        Fictional patient needs (optional)
        <textarea maxLength={280} value={summary} onChange={(e) => setSummary(e.target.value)} />
      </label>
      <Button disabled={action.busy}>Send hospital alert</Button>
      <Notice>{action.message}</Notice>
    </form>
  )
}
type Alert = {
  id: string
  incident_id: string
  sent_at: string
  estimated_arrival_at: string | null
  acknowledged_at: string | null
  readiness: string
  patient_needs_summary: string | null
  superseded_at: string | null
}
function Inbox({ api, id }: { api: API; id: string }) {
  const base = '/hospitals/' + id + '/alerts'
  const queue = useResource<Alert[]>(api, base),
    action = useAction()
  const [connection, setConnection] = useState('Connecting')
  const refresh = queue.refresh
  useEffect(() => {
    let alive = true
    const socket = api.socket()
    socket.on('connect', async () => {
      try {
        const result = await socket.timeout(7000).emitWithAck('hospital:subscribe', id)
        if (!alive) return
        setConnection(result.ok ? 'Connected' : 'Subscription denied')
        void refresh()
      } catch {
        if (alive) setConnection('Disconnected')
      }
    })
    socket.on('hospital:alert', (event) => {
      if (alive && event.hospitalId === id) void refresh()
    })
    socket.on('disconnect', () => setConnection('Disconnected'))
    socket.on('connect_error', () => setConnection('Disconnected'))
    // Redirects notify the new hospital. Reconcile the previous inbox on return.
    const checkInbox = () => {
      if (!document.hidden) void refresh()
    }
    const timer = window.setInterval(checkInbox, 30000)
    window.addEventListener('focus', checkInbox)
    socket.connect()
    return () => {
      alive = false
      window.clearInterval(timer)
      window.removeEventListener('focus', checkInbox)
      socket.emit('hospital:unsubscribe', id)
      socket.removeAllListeners()
      socket.disconnect()
    }
  }, [api, id, refresh])
  const byEta = (alert: Alert) =>
    alert.estimated_arrival_at ? Date.parse(alert.estimated_arrival_at) : Infinity
  return (
    <section className="list-panel">
      <header>
        <h2>Incoming cases</h2>
        <Refresh busy={queue.loading} onClick={refresh} />
      </header>
      <p className="meta">Inbox updates · {connection}</p>
      <Notice>{queue.error || (queue.loading && 'Loading alerts…') || action.message}</Notice>
      {queue.data?.length === 0 && <p>No incoming cases.</p>}
      {queue.data
        ?.slice()
        .sort((a, b) => Number(!!a.superseded_at) - Number(!!b.superseded_at) || byEta(a) - byEta(b))
        .map((item) => (
          <article key={item.id}>
            <div className="case-meta">
              <span className="tag">
                {item.superseded_at ? 'Superseded' : item.acknowledged_at ? 'Acknowledged' : 'Sent'}
              </span>
              <span>{shortId(item.incident_id)}</span>
            </div>
            <h3>
              {item.estimated_arrival_at
                ? 'Estimated arrival ' +
                  new Date(item.estimated_arrival_at).toLocaleTimeString('en-GB', {
                    timeZone: 'Asia/Karachi',
                  }) +
                  ' PKT'
                : 'ETA unknown'}
            </h3>
            <p>{item.patient_needs_summary || 'No patient summary supplied.'}</p>
            <p>Readiness · {human(item.readiness)}</p>
            {!item.superseded_at && (
              <div className="actions">
                {[
                  ['', 'Acknowledge'],
                  ['READY', 'Confirm readiness'],
                  ['UNAVAILABLE', 'Unavailable'],
                  ['UNKNOWN', 'Unknown'],
                ].map(([readiness, label]) => (
                  <Button
                    key={label}
                    variant={readiness === 'READY' ? 'default' : 'outline'}
                    disabled={action.busy || (!readiness && !!item.acknowledged_at)}
                    onClick={() =>
                      void action.run(async () => {
                        await api.request(
                          base + '/' + item.id + '/acknowledgment',
                          'POST',
                          readiness ? { readiness } : {},
                        )
                        await refresh()
                      }, refresh)
                    }
                  >
                    {label}
                  </Button>
                ))}
              </div>
            )}
          </article>
        ))}
    </section>
  )
}
export function HospitalConsole({ api, viewer }: { api: API; viewer: Viewer }) {
  const [id, setId] = useState(viewer.hospitals[0])
  return (
    <>
      <label className="hospital-select">
        Receiving hospital
        <select value={id} onChange={(e) => setId(e.target.value)}>
          {viewer.hospitals.map((h) => (
            <option key={h} value={h}>
              {h === demoHospitalId ? 'Demo Hospital' : h}
            </option>
          ))}
        </select>
      </label>
      <Inbox key={id} id={id} api={api} />
      <HospitalBloodRequests key={'blood-' + id} hospitalId={id} api={api} />
    </>
  )
}
