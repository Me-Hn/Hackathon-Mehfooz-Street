# 06 — Live tracking and assigned driver view

Connect the citizen and dispatch tracking views to the backend and add the assigned driver's mobile controls.

## Implementation

- Load `GET /incidents/:id/tracking`, authenticate Socket.IO with the access token, and use `incident:subscribe` with the incident UUID and an acknowledgment. Apply the scoped `incident:update` snapshots. Keep the active case, assignment, latest position and connection state in Zustand as needed across views.
- On reconnect, use the current token, fetch a fresh snapshot and resubscribe. Unsubscribe and clear old state when switching incidents or sessions. Prevent responses for the previous incident or an older position from overwriting the current view.
- Move the MapLibre marker along the available route between updates. Show connection state, last update, stale and no-position states. Keep fixture ETA unknown and label OSRM ETA as estimated. Respect reduced motion.
- Open an authorized incident for the assigned driver using an existing source or approved demo case link. Expose valid transitions through `POST /incidents/:id/status`, including `EN_ROUTE` and `PICKED_UP`. Use the backend's existing simulation controls for authorized demo staff.

## Acceptance criteria

- [ ] Citizen and assigned staff see the same moving ambulance in separate sessions. An unrelated account cannot subscribe.
- [ ] Disconnection shows a stale or disconnected state. Recovery resumes from a fresh snapshot. Wrong-case events and updates after sign-out are ignored.
- [ ] The assigned driver can confirm pickup from a phone. A rejected or duplicate transition leaves the UI aligned with server state.

Follow [the workflow](00_WORKFLOW.md) and stop for review.
