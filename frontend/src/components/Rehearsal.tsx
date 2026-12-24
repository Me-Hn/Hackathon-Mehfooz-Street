import { useEffect, useState } from 'react'
import { RotateCcw, Route } from 'lucide-react'
import { demoHospital, demoPickup, hospitalPath, measurePath, type Point } from '@/lib/trip'
import { MapView } from './MapView'
import { Button } from './ui/button'

const pickupPath: Point[] = [
  [67.081, 24.921], [67.073, 24.916], [67.061, 24.906], [67.054, 24.894], [67.047, 24.887], demoPickup,
]
const pickupLine = measurePath(pickupPath)
const hospitalLine = measurePath(hospitalPath)
const frames = 6

const steps = [
  { role: 'Citizen', action: 'Request an ambulance', result: 'Medical request received at the Karachi pickup pin.' },
  { role: 'Provider A', action: 'Mark provider busy', result: 'Provider A is busy. Dispatch offers the same case to Provider B.' },
  { role: 'Provider B', action: 'Accept the offer', result: 'Provider B accepted. The citizen can see the confirmed assignment.' },
  { role: 'Dispatch', action: 'Start pickup trip', result: 'The ambulance reached the pickup pin.', travel: 'Ambulance en route to pickup' },
  { role: 'Dispatch', action: 'Confirm pickup', result: 'Patient pickup confirmed.' },
  { role: 'Dispatch', action: 'Send hospital alert', result: 'Demo Hospital received the pre-arrival alert with a fictional ETA of 4 minutes.' },
  { role: 'Hospital', action: 'Acknowledge alert', result: 'Demo Hospital acknowledged the incoming patient.' },
  { role: 'Hospital', action: 'Confirm readiness', result: 'Demo Hospital is ready to receive the patient.' },
  { role: 'Dispatch', action: 'Start hospital trip', result: 'The ambulance reached Demo Hospital.', travel: 'Ambulance en route to hospital' },
  { role: 'Dispatch', action: 'Confirm hospital arrival', result: 'Arrival at Demo Hospital confirmed.' },
  { role: 'Dispatch', action: 'Close incident', result: 'Incident closed. The ambulance is available again.' },
]

type Run = { completed: number; frame: number; moving: boolean }
const initialRun: Run = { completed: 0, frame: 0, moving: false }

export function Rehearsal() {
  const [run, setRun] = useState(initialRun)
  const { completed, frame, moving } = run
  const next = steps[completed]
  const last = steps[completed - 1]
  const hospitalLeg = completed >= 5
  const path = hospitalLeg ? hospitalPath : pickupPath
  const line = hospitalLeg ? hospitalLine : pickupLine
  const ambulance = completed < 3 ? undefined : line.at(line.total * frame / frames)
  const result = moving ? next.travel : last?.result ?? 'Ready for a medical request at the pickup pin.'

  useEffect(() => {
    if (!moving) return
    const timer = window.setTimeout(() => {
      const arrived = frame + 1 === frames
      setRun({ completed: completed + Number(arrived), frame: frame + 1, moving: !arrived })
    }, 2000)
    return () => window.clearTimeout(timer)
  }, [moving, completed, frame])

  function advance() {
    if (!next || moving) return
    if (next.travel) setRun({ completed, frame: 0, moving: true })
    else setRun({ ...run, completed: completed + 1, frame: completed === 4 ? 0 : frame })
  }

  return (
    <>
      <p className="rehearsal-note">Fictional walkthrough. No sign-in or connected services required.</p>
      <div className="workspace rehearsal-workspace">
        <section className="queue" aria-label="Rehearsal controls">
          <div className="panel-heading">
            <h2>Karachi medical response</h2>
          </div>
          <div className="case-summary">
            <div className="case-meta"><span>DEMO–001</span><span>{completed} of {steps.length} complete</span></div>
            <h3>{next ? next.role : 'Rehearsal complete'}</h3>
            <p role="status">{result}</p>
          </div>
          <div className="case-actions">
            {next && <Button disabled={moving} onClick={advance}>{moving ? 'Trip in progress…' : next.action}</Button>}
            <Button variant={next ? 'outline' : 'default'} disabled={!completed && !moving} onClick={() => setRun(initialRun)}>
              <RotateCcw size={15} /> Reset rehearsal
            </Button>
          </div>
          {completed > 0 && (
            <ol className="rehearsal-history" aria-label="Completed actions">
              {steps.slice(0, completed).reverse().map((step) => (
                <li key={step.action}><strong>{step.role}</strong><span>{step.result}</span></li>
              ))}
            </ol>
          )}
        </section>
        <section className="response">
          <div className="panel-heading"><h2><Route />{hospitalLeg ? 'Hospital route' : 'Pickup route'}</h2></div>
          <MapView pickup={demoPickup} destination={demoHospital} ambulance={ambulance}
            path={path} nextPath={hospitalLeg ? undefined : hospitalPath} />
          <div className="map-info">
            <span>Fictional route geometry</span>
            {ambulance && <span>Vehicle · {ambulance[1].toFixed(5)}, {ambulance[0].toFixed(5)}</span>}
          </div>
        </section>
      </div>
    </>
  )
}
