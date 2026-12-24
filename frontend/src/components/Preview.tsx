import { useEffect, useState } from 'react'
import { Ambulance, ArrowDown, ArrowRight, Hospital, ListFilter, MapPin, Pause, Play, Route } from 'lucide-react'
import { MapView } from './MapView'
import { MobileSheet } from './MobileSheet'
import { Button } from './ui/button'
import { demoHospital, demoPickup, hospitalPath, previewSnapshot } from '@/lib/trip'

export function Preview() {
  const [hospital, setHospital] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [frame, setFrame] = useState(() => ({ step: 3, time: Date.now() }))
  const [now, setNow] = useState(Date.now)
  const snapshot = previewSnapshot(hospital, frame.step, new Date(frame.time).toISOString())
  const age = Math.max(0, Math.floor((now - frame.time) / 1000))
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(() => {
    if (!playing) return
    const timer = window.setTimeout(() => {
      setFrame({ step: frame.step + 1, time: Date.now() })
      if (frame.step === 11) setPlaying(false)
    }, 2000)
    return () => window.clearTimeout(timer)
  }, [playing, frame.step])
  function chooseLeg(next: boolean) {
    setPlaying(false)
    setHospital(next)
    setFrame({ step: 3, time: Date.now() })
  }
  return (
    <div className="workspace demo-workspace">
      <MobileSheet label="Incident details">
        <aside className="queue">
          <div className="panel-heading">
            <h2>
              <ListFilter />
              Incident queue
            </h2>
            <span className="count" aria-label="1 incident">1</span>
          </div>
          <div className="case-summary">
            <div className="case-meta">
              <span className="tag critical">Medical</span>
              <span>{snapshot.incidentId}</span>
            </div>
            <h3>Karachi pickup</h3>
            <p>Fictional case · No emergency services connected</p>
            <div className="status-line">
              <span className="dot" />
              {!snapshot.active ? (hospital ? 'At hospital' : 'At pickup') : hospital ? 'To hospital' : 'En route to pickup'}
            </div>
          </div>
          <div className="trip-list">
            <h4>Response sequence</h4>
            <p>
              <Ambulance />
              <span>
                DEMO-A1<small>Assigned ambulance</small>
              </span>
            </p>
            <ArrowDown className="connector" />
            <p>
              <MapPin />
              <span>
                Pickup entrance<small>24.8800° N, 67.0400° E</small>
              </span>
            </p>
            <ArrowDown className="connector" />
            <p>
              <Hospital />
              <span>
                Demo Hospital<small>24.8870° N, 67.0490° E</small>
              </span>
            </p>
          </div>
        </aside>
      </MobileSheet>
      <section className="response">
        <div className="panel-heading">
          <h2>
            <Route />
            Karachi response map
          </h2>
          <Button
            className="ml-auto min-h-9 px-3"
            onClick={() => {
              if (!snapshot.active) setFrame({ step: 0, time: Date.now() })
              setPlaying(!playing)
            }}
          >
            {playing ? <Pause size={14} /> : <Play size={14} />}
            {playing ? 'Pause' : snapshot.active ? 'Play trip' : 'Replay'}
          </Button>
        </div>
        <MapView
          pickup={demoPickup}
          destination={demoHospital}
          ambulance={snapshot.position ? [snapshot.position.longitude, snapshot.position.latitude] : undefined}
          path={snapshot.route?.points}
          nextPath={hospital ? undefined : hospitalPath}
        />
        <div className="map-info">
          <span>Fictional route · Last update {age} s ago{age >= 8 ? ' · Stale' : ''}</span>
          <span>ETA unknown · Distance unknown</span>
        </div>
        <div className="leg-controls">
          <span>Preview trip leg</span>
          <div className="switcher">
            {['Ambulance to pickup', 'Pickup to hospital'].map((label, i) => (
              <button
                key={label}
                aria-pressed={hospital === Boolean(i)}
                onClick={() => chooseLeg(Boolean(i))}
              >
                {label}
                <ArrowRight size={14} />
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  )
}
