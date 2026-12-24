import { useState } from 'react'
import { Check, LocateFixed, MapPin } from 'lucide-react'
import { MapView } from './MapView'
import { MobileSheet } from './MobileSheet'
import { Notice } from './Controls'
import { Button } from './ui/button'
import type { Point } from '@/lib/trip'
import { guestCaseLink, type API } from '@/lib/api'
import { useAction, useIntent } from '@/lib/hooks'

export function Citizen({ api }: { api: API }) {
  const [coord, setCoord] = useState(['', ''])
  const [category, setCategory] = useState('MEDICAL')
  const [landmark, setLandmark] = useState('')
  const [notes, setNotes] = useState('')
  const [geo, setGeo] = useState('')
  const key = useIntent(),
    action = useAction()
  const point = coord.map(Number) as Point
  const valid = coord.every((v) => v.trim()) && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90
  function pick(p: Point) {
    setCoord(p.map((v) => v.toFixed(6)))
    setGeo('Pickup pin updated.')
  }
  function locate() {
    if (!navigator.geolocation) {
      setGeo('Location unavailable. Choose a map point or enter coordinates.')
      return
    }
    setGeo('Locating…')
    navigator.geolocation.getCurrentPosition(
      (p) => pick([p.coords.longitude, p.coords.latitude]),
      () => setGeo('Location unavailable. Choose a map point or enter coordinates.'),
      { timeout: 10000 },
    )
  }
  return (
    <div className="workspace citizen-layout">
      <MobileSheet label="Pickup details">
        <form
          className="form-card citizen-form"
          onSubmit={(e) => {
            e.preventDefault()
            if (!valid) {
              action.setMessage('Choose a pickup point.')
              return
            }
            void action.run(async () => {
              const body = {
                category,
                longitude: point[0],
                latitude: point[1],
                ...(landmark.trim() && { landmark: landmark.trim() }),
                ...(notes.trim() && { notes: notes.trim() }),
              }
              const trackingKey = key(body)
              const receipt = await api.request<{ incidentId: string }>('/reports', 'POST', body, trackingKey)
              location.hash = guestCaseLink(receipt.incidentId, trackingKey) + '/dispatch'
            })
          }}
        >
          <div className="citizen-intro">
            <span className="step-label">Ambulance request</span>
            <h2>Tell us where to reach you</h2>
            <p>Choose your pickup point on the map, then add details that help the crew find you.</p>
          </div>
          <div className="pickup-status" data-ready={valid} aria-live="polite">
            {valid ? <Check size={18} aria-hidden="true" /> : <MapPin size={18} aria-hidden="true" />}
            <span>{valid ? 'Pickup point selected' : 'Pickup point needed'}</span>
          </div>
          <Button variant="outline" type="button" onClick={locate}>
            <LocateFixed size={17} aria-hidden="true" />
            Use my current location
          </Button>
          {geo && <p className="field-help" role="status">{geo}</p>}
          <label>
            Emergency type
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="MEDICAL">Ambulance / medical</option>
              <option value="ROAD_ACCIDENT">Road accident</option>
              <option value="OTHER">Other help</option>
            </select>
          </label>
          <label>
            Nearby landmark or entrance (optional)
            <input
              maxLength={160}
              value={landmark}
              onChange={(e) => setLandmark(e.target.value)}
              placeholder="e.g. main gate, building name"
            />
          </label>
          <label>
            Details for the response team (optional)
            <textarea maxLength={280} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything important to know before arrival" />
          </label>
          <details className="coordinate-details">
            <summary>Enter coordinates manually</summary>
            <p>Use this if the map or location button is unavailable.</p>
            <div className="fields">
              {['Longitude', 'Latitude'].map((label, i) => (
                <label key={label}>
                  {label}
                  <input
                    type="number"
                    step="any"
                    min={i ? -90 : -180}
                    max={i ? 90 : 180}
                    value={coord[i]}
                    onChange={(e) => setCoord(coord.map((v, j) => (i === j ? e.target.value : v)))}
                  />
                </label>
              ))}
            </div>
          </details>
          <Button className="citizen-submit" disabled={action.busy}>{action.busy ? 'Sending request…' : 'Request ambulance'}</Button>
          <p className="simulation-note">Simulation only. No emergency services are connected.</p>
          <p className="field-help">After sending, you will get a private link to follow this request.</p>
          <Notice>{action.message}</Notice>
        </form>
      </MobileSheet>
      <section className="response">
        <div className="panel-heading citizen-map-heading">
          <div>
            <span className="step-label">Pickup location</span>
            <h2>Tap the map to place your pin</h2>
          </div>
        </div>
        <MapView pickup={valid ? point : undefined} onPick={pick} />
        <p className="map-info">Check the pin carefully before sending your request.</p>
      </section>
    </div>
  )
}
