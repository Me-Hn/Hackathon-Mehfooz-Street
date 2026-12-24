import { useState } from 'react'
import { LocateFixed } from 'lucide-react'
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
          className="form-card"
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
          <h2>Request help</h2>
          <label>
            Emergency type
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="MEDICAL">Ambulance / medical</option>
              <option value="ROAD_ACCIDENT">Road accident</option>
              <option value="OTHER">Other help</option>
            </select>
          </label>
          <label>
            Landmark or entrance (optional)
            <input
              maxLength={160}
              value={landmark}
              onChange={(e) => setLandmark(e.target.value)}
            />
          </label>
          <label>
            Notes (optional)
            <textarea maxLength={280} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
          <div className="fields">
            {['Longitude', 'Latitude'].map((label, i) => (
              <label key={label}>
                {label}
                <input
                  type="number"
                  step="any"
                  required
                  min={i ? -90 : -180}
                  max={i ? 90 : 180}
                  value={coord[i]}
                  onChange={(e) => setCoord(coord.map((v, j) => (i === j ? e.target.value : v)))}
                />
              </label>
            ))}
          </div>
          <Button variant="outline" type="button" onClick={locate}>
            <LocateFixed size={16} />
            Use my location
          </Button>
          <Notice>{geo}</Notice>
          <Button disabled={action.busy}>{action.busy ? 'Sending report…' : 'Send report'}</Button>
          <Notice>{action.message}</Notice>
        </form>
      </MobileSheet>
      <section className="response">
        <div className="panel-heading">
          <h2>Choose pickup point</h2>
        </div>
        <MapView pickup={valid ? point : undefined} onPick={pick} />
        <p className="map-info">Select a point on the map or enter its coordinates.</p>
      </section>
    </div>
  )
}
