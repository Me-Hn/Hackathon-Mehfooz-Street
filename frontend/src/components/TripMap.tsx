import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Ambulance, Hospital, MapPin, LocateFixed } from 'lucide-react'
import maplibregl, { type Map as StreetMap } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { demoPickup, measurePath, type Point } from '@/lib/trip'

type Props = {
  pickup?: Point
  destination?: Point
  ambulance?: Point
  path?: Point[]
  nextPath?: Point[]
  onPick?: (point: Point) => void
}
const noPoints: Point[] = []
const icons = { pickup: MapPin, ambulance: Ambulance, hospital: Hospital }

function Pin({
  map,
  kind,
  point,
  path,
}: {
  map: StreetMap
  kind: keyof typeof icons
  point: Point
  path: Point[]
}) {
  const [element] = useState(() => document.createElement('div'))
  const marker = useRef<maplibregl.Marker | null>(null)
  const initial = useRef(point)
  const [lon, lat] = point
  const previousPath = useRef('')
  const geometry = kind === 'ambulance' ? JSON.stringify(path) : '[]'
  useEffect(() => {
    element.className = 'map-pin ' + kind
    element.setAttribute('role', 'img')
    element.setAttribute('aria-label', kind)
    marker.current = new maplibregl.Marker({ element }).setLngLat(initial.current).addTo(map)
    return () => {
      marker.current?.remove()
      marker.current = null
    }
  }, [map, element, kind])
  useEffect(() => {
    const pin = marker.current
    if (!pin) return
    const before = pin.getLngLat()
    const samePath = previousPath.current === geometry
    previousPath.current = geometry
    const points: Point[] = JSON.parse(geometry)
    if (points.length > 1) {
      const direction = measurePath(points)
      const distance = direction.along([lon, lat])
      const from = direction.at(Math.max(0, distance - 0.00001))
      const to = direction.at(Math.min(direction.total, distance + 0.00001))
      const heading = Math.atan2((to[0] - from[0]) * Math.cos(lat * Math.PI / 180), to[1] - from[1])
      element.style.setProperty('--heading', heading + 'rad')
    }
    if (
      kind !== 'ambulance' ||
      !samePath ||
      points.length < 2 ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      pin.setLngLat([lon, lat])
      return
    }
    const line = measurePath(points)
    const start = line.along([before.lng, before.lat]),
      end = line.along([lon, lat])
    const started = performance.now()
    let frame = 0
    function move(now: number) {
      const t = Math.min(1, (now - started) / 1800)
      pin!.setLngLat(t === 1 ? [lon, lat] : line.at(start + (end - start) * t))
      if (t < 1) frame = requestAnimationFrame(move)
    }
    frame = requestAnimationFrame(move)
    return () => cancelAnimationFrame(frame)
  }, [lon, lat, geometry, kind, element])
  const Icon = icons[kind]
  return createPortal(<Icon size={19} aria-hidden="true" />, element)
}

function line(points: Point[]): GeoJSON.FeatureCollection<GeoJSON.LineString> {
  return {
    type: 'FeatureCollection',
    features:
      points.length < 2
        ? []
        : [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: points } }],
  }
}

export default function TripMap({
  pickup,
  destination,
  ambulance,
  path = noPoints,
  nextPath = noPoints,
  onPick,
}: Props) {
  const container = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<StreetMap | null>(null)
  const [warning, setWarning] = useState('')
  const [offset, setOffset] = useState(0)
  const pick = useRef(onPick)
  pick.current = onPick
  const boundsKey = JSON.stringify([pickup ?? demoPickup, ...(destination ? [destination] : []), ...path, ...nextPath])
  const currentPath = JSON.stringify(path),
    futurePath = JSON.stringify(nextPath)
  useEffect(() => {
    if (!container.current) return
    let canvas: StreetMap
    try {
      canvas = new maplibregl.Map({
        container: container.current,
        center: demoPickup,
        zoom: 13,
        attributionControl: false,
        style: {
          version: 8,
          sources: {
            streets: {
              type: 'raster',
              tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
              tileSize: 256,
              maxzoom: 19,
            },
            current: { type: 'geojson', data: line([]) },
            future: { type: 'geojson', data: line([]) },
          },
          layers: [
            { id: 'base', type: 'background', paint: { 'background-color': '#e9ece9' } },
            {
              id: 'streets',
              type: 'raster',
              source: 'streets',
              paint: { 'raster-saturation': -0.75, 'raster-opacity': 0.78 },
            },
            {
              id: 'future',
              type: 'line',
              source: 'future',
              paint: { 'line-color': '#475569', 'line-width': 4, 'line-dasharray': [2, 2] },
            },
            {
              id: 'outline',
              type: 'line',
              source: 'current',
              paint: { 'line-color': '#ffffff', 'line-width': 9 },
            },
            {
              id: 'current',
              type: 'line',
              source: 'current',
              layout: { 'line-join': 'round', 'line-cap': 'round' },
              paint: { 'line-color': '#312782', 'line-width': 5 },
            },
          ],
        },
      })
    } catch {
      setWarning('Map unavailable. Use the incident location details.')
      return
    }
    canvas.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    canvas.on('styledata', () => {
      if (canvas.getSource('current')) setMap(canvas)
    })
    canvas.on('error', () => setWarning('Street tiles unavailable. Location details remain available.'))
    canvas.on('click', (event) => pick.current?.([event.lngLat.lng, event.lngLat.lat]))
    return () => { canvas.remove() }
  }, [])
  useEffect(() => {
    map?.getSource<maplibregl.GeoJSONSource>('current')?.setData(line(JSON.parse(currentPath)))
    map?.getSource<maplibregl.GeoJSONSource>('future')?.setData(line(JSON.parse(futurePath)))
  }, [map, currentPath, futurePath])
  const fit = useCallback(() => {
    if (!map) return
    const points: Point[] = JSON.parse(boundsKey)
    const bounds = new maplibregl.LngLatBounds(points[0], points[0])
    points.forEach((p) => bounds.extend(p))
    map.fitBounds(bounds, {
      padding: { left: 36, right: 72, top: 40, bottom: 52 },
      maxZoom: 15,
      duration: 0,
    })
  }, [map, boundsKey])
  useEffect(() => {
    if (!map || !container.current) return
    fit()
    const observer = new ResizeObserver(() => {
      map.resize()
      fit()
    })
    observer.observe(container.current)
    return () => observer.disconnect()
  }, [map, fit])
  // Keep both symbols readable while the ambulance is at a stop.
  useEffect(() => {
    if (!map || !ambulance) return
    const separatePins = () => {
      const vehicle = map.project(ambulance)
      const stop = [pickup, destination].find(p => p && map.project(p).dist(vehicle) < 35)
      if (!stop) return setOffset(0)
      const target = map.project(stop)
      const direction = target.x > map.getContainer().clientWidth / 2 ? -1 : 1
      setOffset(target.x + direction * 40 - vehicle.x)
    }
    separatePins()
    map.on('move', separatePins)
    return () => { map.off('move', separatePins) }
  }, [map, ambulance, pickup, destination])
  return (
    <div className="map-block">
      <div className="map-wrap" style={{ '--vehicle-offset': offset + 'px' } as React.CSSProperties}>
        <div ref={container} className="street-map" aria-label="Karachi street map" />
        {map && (
          <>
            {pickup && <Pin map={map} kind="pickup" point={pickup} path={noPoints} />}
            {destination && <Pin map={map} kind="hospital" point={destination} path={noPoints} />}
            {ambulance && <Pin map={map} kind="ambulance" point={ambulance} path={path} />}
            <button className="fit-map" type="button" onClick={fit} aria-label="Fit route to map">
              <LocateFixed size={18} />
            </button>
          </>
        )}
        <a
          className="map-credit"
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noreferrer"
        >
          © OpenStreetMap contributors
        </a>
      </div>
      {warning && (
        <p role="status" className="map-warning">
          {warning}
        </p>
      )}
    </div>
  )
}
