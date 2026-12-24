export type Point = [number, number]
export type Route = {
  source: 'OSRM' | 'FIXTURE'
  points: Point[]
  durationSeconds: number | null
  distanceMetres: number | null
}
export type Snapshot = {
  incidentId: string
  status: string
  simulated: boolean
  assignment: { accepted: boolean } | null
  position: { longitude: number; latitude: number; recordedAt: string } | null
  positionState: 'SIMULATED' | 'STALE' | 'NO_POSITION'
  routeState: 'AVAILABLE' | 'UNAVAILABLE'
  route: Route | null
  leg: 'PICKUP' | 'HOSPITAL' | null
  active: boolean
  etaBasis: string
}
export const demoPickup: Point = [67.04, 24.88]
export const demoHospital: Point = [67.049, 24.887]
export const demoHospitalId = '30000000-0000-4000-8000-000000000001'
export const pickupPath: Point[] = [
  [67.03, 24.87],
  [67.031, 24.873],
  [67.035, 24.875],
  [67.038, 24.879],
  demoPickup,
]
export const hospitalPath: Point[] = [demoPickup, [67.042, 24.883], [67.046, 24.884], demoHospital]
export function previewSnapshot(hospital: boolean, step: number, recordedAt: string): Snapshot {
  const points = hospital ? hospitalPath : pickupPath
  const path = measurePath(points)
  const [longitude, latitude] = path.at(path.total * step / 12)
  return {
    incidentId: 'DEMO–001',
    status: hospital ? 'TO_HOSPITAL' : 'EN_ROUTE',
    assignment: { accepted: true },
    simulated: true,
    position: { longitude, latitude, recordedAt },
    positionState: 'SIMULATED',
    route: { source: 'FIXTURE', points, durationSeconds: null, distanceMetres: null },
    routeState: 'AVAILABLE',
    leg: hospital ? 'HOSPITAL' : 'PICKUP',
    active: step < 12,
    etaBasis: 'UNKNOWN',
  }
}
export const human = (value: string) =>
  value
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/^./, (letter) => letter.toUpperCase())
export const shortId = (id: string) => id.slice(-8).toUpperCase()
export const uuidPattern = '[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}'

// Project a sampled vehicle position onto the polyline to follow bends between updates.
export function measurePath(points: Point[]) {
  const cumulative = [0]
  const scale = Math.cos(((points[0]?.[1] ?? 0) * Math.PI) / 180)
  for (let i = 1; i < points.length; i++) {
    cumulative.push(
      cumulative[i - 1] +
        Math.hypot((points[i][0] - points[i - 1][0]) * scale, points[i][1] - points[i - 1][1]),
    )
  }
  const total = cumulative[cumulative.length - 1]
  function along(point: Point) {
    let nearest = Infinity,
      distance = 0
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1],
        b = points[i]
      const dx = (b[0] - a[0]) * scale,
        dy = b[1] - a[1]
      const x = (point[0] - a[0]) * scale,
        y = point[1] - a[1]
      const t = Math.max(0, Math.min(1, (x * dx + y * dy) / (dx * dx + dy * dy || 1)))
      const error = Math.hypot(x - dx * t, y - dy * t)
      if (error < nearest) {
        nearest = error
        distance = cumulative[i - 1] + t * (cumulative[i] - cumulative[i - 1])
      }
    }
    return distance
  }
  function at(distance: number): Point {
    const end = cumulative.findIndex((d, i) => i > 0 && d >= distance)
    if (end < 1) return points[points.length - 1]
    const a = points[end - 1],
      b = points[end]
    const t = (distance - cumulative[end - 1]) / (cumulative[end] - cumulative[end - 1] || 1)
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
  }
  return { along, at, total }
}
