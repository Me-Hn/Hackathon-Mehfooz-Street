import type { Coordinate, Route } from './routing.js';

const pickup: Coordinate = [67.04, 24.88];
const hospital: Coordinate = [67.049, 24.887];
const hospitalPath: Coordinate[] = [pickup, [67.042, 24.883], [67.046, 24.884], hospital];
const paths: Coordinate[][] = [
  [[67.03, 24.87], [67.031, 24.873], [67.035, 24.875], [67.038, 24.879], pickup],
  [[67.081, 24.921], [67.073, 24.916], [67.061, 24.906], [67.054, 24.894], [67.047, 24.887], pickup],
  hospitalPath,
  hospitalPath.slice().reverse(),
];

function nearby(a: Coordinate, b: Coordinate) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.0015;
}

export function savedDemoRoute(from: Coordinate, to: Coordinate): Route | null {
  const path = paths.find((points) => nearby(points[0], from) && nearby(points[points.length - 1], to));
  if (!path) {
    return null;
  }
  return { source: 'FIXTURE', points: [from, ...path.slice(1, -1), to], durationSeconds: null, distanceMetres: null };
}
