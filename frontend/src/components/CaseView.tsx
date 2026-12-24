import { useEffect, useRef, useState } from 'react'
import { Radio, Route as RouteIcon } from 'lucide-react'
import { caseLink, type API } from '@/lib/api'
import { useAction, useResource } from '@/lib/hooks'
import { useTracking } from '@/lib/tracking'
import { demoHospital, demoHospitalId, human, measurePath, shortId, type Point } from '@/lib/trip'
import { Notice, Refresh } from './Controls'
import { Button } from './ui/button'
import { MapView } from './MapView'
import { MobileSheet } from './MobileSheet'
import { HandoffForm, type Handoff } from './Hospital'

type Case = { id: string; status: string; category: string; longitude: number; latitude: number }
type Props = { api: API; role: string; id: string; startDispatch: boolean; trackingLink?: string }
export function CaseView(props: Props) {
  const incident = useResource<Case>(props.api, '/incidents/' + props.id)
  const [finalStatus, setFinalStatus] = useState<string>()
  const status = finalStatus ?? incident.data?.status
  if (status === 'CLOSED' || status === 'CANCELLED') {
    return (
      <section className="list-panel" role="status">
        <h2>{props.role === 'citizen' ? human(status) : 'Incident ' + status.toLowerCase()}</h2>
        <p>Case {shortId(props.id)} {status === 'CLOSED' ? 'is complete.' : 'was cancelled.'}</p>
        <a href={'#' + props.role}>Return to workspace</a>
      </section>
    )
  }
  if (!incident.data)
    return (
      <section className="list-panel">
        <Notice>{incident.error || 'Loading authorized incident…'}</Notice>
        <Refresh busy={incident.loading} onClick={incident.refresh} />
      </section>
    )
  return <CaseDetail {...props} incident={incident.data} finish={setFinalStatus} />
}
function CaseDetail({ api, role, id, incident, startDispatch, trackingLink, finish }: Props & {
  incident: Case
  finish: (status: string) => void
}) {
  const staff = role === 'dispatcher' || role === 'driver'
  const base = '/incidents/' + id
  const handoff = useResource<Handoff>(api, staff ? base + '/handoff' : null)
  const tracking = useTracking(api, id, handoff.refresh)
  const { snapshot } = tracking
  const [now, setNow] = useState(Date.now)
  const [outcome, setOutcome] = useState('')
  const [routeMessage, setRouteMessage] = useState('')
  const [copied, setCopied] = useState(false)
  const action = useAction(),
    sent = useRef(false)
  const status = snapshot?.status ?? incident.status
  useEffect(() => {
    if (status === 'CLOSED' || status === 'CANCELLED') finish(status)
  }, [status, finish])
  const hospitalLeg = status === 'TO_HOSPITAL' || status === 'ARRIVED'
  async function dispatch() {
    const result = await api.request<{ outcome: string }>(base + '/dispatch', 'POST')
    setOutcome(result.outcome)
    tracking.refresh()
  }
  useEffect(() => {
    if (startDispatch && role === 'citizen' && !sent.current) {
      sent.current = true
      history.replaceState(null, '', trackingLink ?? caseLink('citizen', id))
      void action.run(dispatch)
    }
  }, [startDispatch, id, role])
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const currentLeg = snapshot?.leg === (hospitalLeg ? 'HOSPITAL' : 'PICKUP')
  const route = currentLeg && snapshot?.routeState === 'AVAILABLE' ? snapshot.route : null
  const pos = currentLeg ? snapshot?.position : null
  const coord: Point | undefined = pos ? [pos.longitude, pos.latitude] : undefined
  const age = pos ? Math.max(0, Math.floor((now - Date.parse(pos.recordedAt)) / 1000)) : null
  const path = route?.points
  const line = path?.length ? measurePath(path) : null
  const fraction = line?.total && coord ? 1 - line.along(coord) / line.total : 1
  const eta =
    route?.source === 'OSRM' && route.durationSeconds != null
      ? Math.ceil((route.durationSeconds * fraction) / 60) + ' min estimated'
      : 'Unknown'
  const distance =
    route?.distanceMetres != null ? ((route.distanceMetres * fraction) / 1000).toFixed(1) + ' km' : 'Unknown'
  const waiting = status === 'REQUESTED' || status === 'SEARCHING'
  const next: Record<string, [string, string]> = {
    ASSIGNED: ['EN_ROUTE', 'Start pickup trip'],
    EN_ROUTE: ['PICKED_UP', 'Confirm pickup'],
    TO_HOSPITAL: ['ARRIVED', 'Arrived at hospital'],
    ARRIVED: ['CLOSED', 'Close incident'],
  }
  const transition = next[status]
  const sync = async () => {
    tracking.refresh()
    await handoff.refresh()
  }
  if (tracking.denied)
    return (
      <section className="list-panel">
        <Notice>{tracking.error}</Notice>
        <a href={'#' + role}>Return to workspace</a>
      </section>
    )
  return (
    <>
      <div className="workspace">
        <MobileSheet label="Incident details">
          <section className="queue">
            <div className="panel-heading">
              <h2>Incident {shortId(id)}</h2>
            </div>
            <div className="case-summary">
              <div className="case-meta">
                <span className="tag critical">{human(incident.category)}</span>
              </div>
              <h3>{role === 'citizen' && status === 'REQUESTED' ? 'Report received' : human(status)}</h3>
              <p>
                Pickup · {incident.latitude.toFixed(5)}, {incident.longitude.toFixed(5)}
              </p>
              <p className="meta">
                Incident ID <code>{id}</code>
              </p>
              {staff && snapshot?.assignment?.accepted && (
                <a href={caseLink('driver', id)}>Assigned driver link</a>
              )}
              <div className="status-line" data-connected={tracking.connection === 'Connected'}>
                <Radio size={16} />
                {tracking.connection}
              </div>
              <Notice>{tracking.error}</Notice>
              <dl className="telemetry">
                <div>
                  <dt>Assignment</dt>
                  <dd>{snapshot?.assignment?.accepted ? 'Accepted' : waiting ? 'Unconfirmed' : '—'}</dd>
                </div>
                <div>
                  <dt>Remaining distance</dt>
                  <dd>{distance}</dd>
                </div>
                <div>
                  <dt>ETA</dt>
                  <dd>{eta}</dd>
                </div>
                <div>
                  <dt>Last position</dt>
                  <dd>
                    {age === null
                      ? 'No position'
                      : age + ' s ago' + (age >= 8 || snapshot?.positionState === 'STALE' ? ' · Stale' : '')}
                  </dd>
                </div>
              </dl>
              <Refresh busy={action.busy} onClick={() => void sync()} />
            </div>
            <div className="case-actions">
              {trackingLink && (
                <Button variant="outline" disabled={action.busy} onClick={() =>
                  void action.run(async () => {
                    await navigator.clipboard.writeText(new URL(trackingLink, location.href).href)
                    setCopied(true)
                  })
                }>
                  {copied ? 'Private link copied' : 'Copy private tracking link'}
                </Button>
              )}
              {role === 'citizen' && waiting && (
                <>
                  <p>
                    {outcome === 'NO_AVAILABLE_AMBULANCE'
                      ? 'No available ambulance'
                      : outcome === 'AWAITING_PROVIDER'
                        ? 'Awaiting provider confirmation'
                        : 'Dispatch can be requested or rechecked.'}
                  </p>
                  <Button disabled={action.busy} onClick={() => void action.run(dispatch)}>
                    Request or retry dispatch
                  </Button>
                </>
              )}
              {staff && snapshot?.assignment?.accepted && (
                <>
                  {transition && (
                    <Button
                      disabled={action.busy}
                      onClick={() =>
                        void action.run(async () => {
                          await api.request(base + '/status', 'POST', { status: transition[0] })
                          if (transition[0] === 'CLOSED') finish('CLOSED')
                          else await sync()
                        }, sync)
                      }
                    >
                      {transition[1]}
                    </Button>
                  )}
                  {['ASSIGNED', 'EN_ROUTE', 'TO_HOSPITAL'].includes(status) && (
                    <Button
                      variant="outline"
                      disabled={action.busy}
                      onClick={() =>
                        void action.run(async () => {
                          const running = snapshot.active
                          const reply = await api.request<{ routeState: string } | undefined>(
                            base + '/tracking/simulation',
                            running ? 'DELETE' : 'POST',
                          )
                          setRouteMessage(
                            reply?.routeState === 'UNAVAILABLE' ? 'Route unavailable for this leg.' : '',
                          )
                          tracking.refresh()
                        }, sync)
                      }
                    >
                      {snapshot.active ? 'Stop simulation' : 'Start simulation'}
                    </Button>
                  )}
                </>
              )}
              <Notice>{action.message || routeMessage}</Notice>
            </div>
          </section>
        </MobileSheet>
        <section className="response">
          <div className="panel-heading">
            <h2>
              <RouteIcon />
              {hospitalLeg ? 'Hospital route' : 'Pickup route'}
            </h2>
          </div>
          <MapView
            pickup={[incident.longitude, incident.latitude]}
            ambulance={coord}
            path={path}
            destination={
              snapshot?.leg === 'HOSPITAL' && path?.length
                ? path[path.length - 1]
                : handoff.data?.hospitalId === demoHospitalId
                  ? demoHospital
                  : undefined
            }
          />
          <div className="map-info">
            <span>
              {route?.source === 'FIXTURE'
                ? 'Fictional route geometry'
                : route
                  ? 'OSRM estimate · No live traffic'
                  : 'Route unavailable'}
            </span>
            <span>
              {coord
                ? 'Vehicle · ' + coord[1].toFixed(5) + ', ' + coord[0].toFixed(5)
                : 'Vehicle position unavailable'}
            </span>
          </div>
        </section>
      </div>
      {staff && (
        <>
          <Notice>{handoff.error}</Notice>
          {handoff.data && (
            <section className="list-panel">
              <h2>Hospital response</h2>
              <p>{handoff.data.hospitalId === demoHospitalId ? 'Demo Hospital' : handoff.data.hospitalId}</p>
              <p>
                {handoff.data.acknowledgedAt ? 'Acknowledged' : 'Sent'} · Readiness{' '}
                {human(handoff.data.readiness)}
              </p>
            </section>
          )}
          {['PICKED_UP', 'TO_HOSPITAL'].includes(status) && snapshot?.assignment?.accepted && (
            <HandoffForm
              key={handoff.data?.alertId}
              api={api}
              id={id}
              current={handoff.data}
              updated={() => {
                setRouteMessage('')
                void sync()
              }}
            />
          )}
        </>
      )}
    </>
  )
}
