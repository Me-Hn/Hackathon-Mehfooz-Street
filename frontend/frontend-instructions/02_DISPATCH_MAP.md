# 02 — Karachi dispatch map

Use the approved foundation to build the dispatch canvas with fictional fixtures.

## Implementation

- Make MapLibre GL JS the main dispatch surface. Use an OpenStreetMap-based style with visible attribution. Give the map most of the desktop layout and keep the incident controls reachable in a compact mobile sheet.
- Show the pickup pin, ambulance, road route and destination from a fixture matching the backend's tracking shape. Distinguish route legs and marker types. Keep the active incident, next action, ETA, distance and age of position easy to scan.
- Use tabular numerals with explicit units. Label the simulation and any fixture geometry. Show unknown ETA and unavailable map or route states with a readable incident summary.
- Keep the map usable when surrounding panels resize and clean up its resources when the view unmounts.

## Acceptance criteria

- [ ] At desktop and phone widths, route, markers, attribution and essential controls remain visible and usable without overlaps.
- [ ] Keyboard users can reach operational controls. Missing route, position or map tiles produce understandable feedback.

Follow [the workflow](00_WORKFLOW.md) and stop for review.
