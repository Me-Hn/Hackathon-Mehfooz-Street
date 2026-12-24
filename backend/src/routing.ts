export type Coordinate = [longitude: number, latitude: number];
export type Route = {
  source: 'OSRM' | 'FIXTURE';
  points: Coordinate[];
  durationSeconds: number | null;
  distanceMetres: number | null;
};

function isCoordinate(value: unknown): value is Coordinate {
  return Array.isArray(value) && value.length === 2
    && typeof value[0] === 'number' && Math.abs(value[0]) <= 180
    && typeof value[1] === 'number' && Math.abs(value[1]) <= 90;
}

type Candidate = {
  ambulance_id: string;
  longitude: number;
  latitude: number;
  pickup_longitude: number;
  pickup_latitude: number;
};

export function createRouting(baseUrl?: string) {
  const base = URL.parse(baseUrl ?? '');
  const enabled = base && ['https:', 'http:'].includes(base.protocol) && !base.username && !base.password
    && !base.search && !base.hash;

  async function osrm(path: string, query: Record<string, string>) {
    if (!enabled) {
      return null;
    }
    const url = `${base.href.replace(/[/]+$/, '')}/${path}?${new URLSearchParams(query)}`;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2500), redirect: 'error' });
      return response.ok ? await response.json() : null;
    } catch {
      return null;
    }
  }

  async function rankAmbulances(candidates: Candidate[]): Promise<string[]> {
    if (candidates.length < 2) {
      return candidates.map(({ ambulance_id }) => ambulance_id);
    }
    const first = candidates[0];
    const sources = candidates.map(({ longitude, latitude }) => `${longitude},${latitude}`);
    const pickup = `${first.pickup_longitude},${first.pickup_latitude}`;
    const response = await osrm(`table/v1/driving/${[...sources, pickup].join(';')}`, {
      sources: sources.map((_, index) => index).join(';'),
      destinations: String(sources.length),
      annotations: 'duration',
    });
    const times = response?.code === 'Ok' ? response.durations : null;
    if (!Array.isArray(times) || times.length !== candidates.length) {
      return candidates.map(({ ambulance_id }) => ambulance_id);
    }
    const ranked = candidates.map(({ ambulance_id }, index) => {
      const seconds = times[index]?.[0];
      const duration = typeof seconds === 'number' && Number.isFinite(seconds) && seconds >= 0 ? seconds : Infinity;
      return { ambulance_id, duration };
    });
    ranked.sort((a, b) => a.duration - b.duration);
    return ranked.map(({ ambulance_id }) => ambulance_id);
  }

  async function route(from: Coordinate, to: Coordinate): Promise<Route | null> {
    const response = await osrm(`route/v1/driving/${from.join(',')};${to.join(',')}`, {
      overview: 'full', geometries: 'geojson', steps: 'false',
    });
    const result = response?.code === 'Ok' ? response.routes?.[0] : null;
    const points = result?.geometry?.coordinates;
    if (result?.geometry?.type !== 'LineString' || !Array.isArray(points)
        || points.length < 2 || points.length > 10000 || !points.every(isCoordinate)
        || !Number.isFinite(result.distance) || result.distance < 0
        || !Number.isFinite(result.duration) || result.duration < 0) {
      return null;
    }
    return { source: 'OSRM', points, durationSeconds: result.duration, distanceMetres: result.distance };
  }

  return { rankAmbulances, route };
}

export type DispatchCandidates = Parameters<ReturnType<typeof createRouting>['rankAmbulances']>[0];
