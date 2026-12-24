import { lazy, Suspense } from 'react'
import type { ComponentProps } from 'react'
const TripMap = lazy(() => import('./TripMap'))
export function MapView(props: ComponentProps<typeof TripMap>) {
  return (
    <Suspense fallback={<p className="map-loading">Loading Karachi map…</p>}>
      <TripMap {...props} />
    </Suspense>
  )
}
