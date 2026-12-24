# Mehfooz – Safer Streets
## Recommended technology stack for the 12-hour Karachi hackathon

**Demo goal** — A citizen requests help, a dispatcher assigns an ambulance, and the citizen sees it approach the pickup pin along a road. After pickup, the destination hospital receives an estimated arrival time and can confirm readiness.

## Core stack

| Area | Technology | What we’ll use it for |
| --- | --- | --- |
| Frontend | React + Vite + TypeScript | Build one web app with views for citizens, dispatchers, drivers, hospital staff and moderators. |
| Styling | Tailwind CSS | Create responsive layouts for phones and dashboard screens. |
| UI components | shadcn/ui | Build request forms, confirmation dialogs, status badges and dispatch tables. |
| Icons | Lucide React | Mark ambulances, hospitals, alerts and actions. |
| UI animation | Motion for React (Framer Motion) | Animate status changes and incoming alerts. |
| Client state | Zustand | Keep the active incident, assignment and latest position in sync across components. |
| Backend | Node.js + Fastify + TypeScript | Expose REST endpoints for reports, assignments, status changes and hospital acknowledgments. |
| Real-time events | Socket.IO server + socket.io-client | Send location and dispatch updates to authorized viewers of each incident. |
| Database | PostgreSQL hosted on Supabase | Store users, providers, ambulances, incidents, reports, assignments, hospitals and status history. |
| Spatial queries | PostGIS | Find nearby available ambulances and flag possible duplicate reports by location and time. |
| Authentication | Supabase Auth | Sign in demo users. The backend checks their roles and incident access. |
| Interactive map | MapLibre GL JS | Display the pickup pin, route, moving ambulance, destination and remaining distance. |
| Basemap | OpenStreetMap-based map tiles and style | Supply Karachi streets and labels. Choose a compatible tile provider and display its required attribution. |
| Road routing | OSRM (Open Source Routing Machine) | Calculate road geometry, distance and estimated travel time for each trip leg. |
| Frontend hosting | Vercel | Serve the React app. |
| Containerization | Docker | Package the Fastify API, Socket.IO server and demo simulator in one backend container. |
| Backend hosting | Railway | Deploy the backend from its Dockerfile. |

## Development and deployment

1. **Set up Docker at the start.** Add a minimal backend `Dockerfile` and `.dockerignore`. Exclude local dependencies and environment files. Build the image and check that the container responds at `GET /health`.
2. **Run the frontend locally.** Start React with Vite for hot reload. Point the API and Socket.IO clients at the published backend port.
3. **Use hosted Supabase from day one.** Connect to PostgreSQL with PostGIS and Supabase Auth. Skip the local database container. Keep database credentials in backend environment variables.
4. **Test before the demo.** Deploy the frontend to Vercel and the backend container to Railway. Verify that a dispatch update reaches a second browser session over Socket.IO.

## How live tracking works

1. **Set the pickup point.** Use the browser Geolocation API with permission or let the citizen place a pin manually. Collect an entrance or landmark.
2. **Assign an ambulance.** PostGIS shortlists nearby available vehicles. Compare road travel times with OSRM. If a provider declines, offer the case to the next provider. Show “Accepted” only after confirmation.
3. **Move the ambulance.** In simulation mode, the server advances along a saved Karachi route and sends a timestamped position every two seconds through Socket.IO. MapLibre smoothly moves the marker between updates.
4. **Switch destinations after pickup.** The first route ends at the citizen’s pin. The second ends at the selected hospital. Send that hospital the ETA and a fictional patient summary, then show its acknowledgment to dispatch.
5. **Handle interruptions.** Show the last update time. If updates stop, mark the position as stale. On reconnection, fetch the current incident and location before resuming.

**Demo assumptions** — Use fictional records and label the simulation clearly. The dashboards communicate live. Vehicle positions are simulated and ETAs use route estimates without live traffic. Save both route responses before presenting so the demo can continue if routing is unavailable.

## Optional 3D and animation tools

| Technology | When to use it |
| --- | --- |
| MapLibre GL JS camera and building layers | Start with a tilted map. Add 3D buildings only if the chosen tiles include suitable building data for the demo area. |
| Three.js | Add a custom 3D ambulance model after the standard marker works. |
| React Three Fiber (R3F) | Use with Three.js for a standalone React scene, such as a rotating ambulance on the landing page. |
| GSAP | Skip for the MVP unless a specific animation needs more control than Motion provides. |

## Demo checklist

- [ ] Open the citizen, dispatch and hospital views in separate sessions.
- [ ] Demonstrate a busy provider followed by a confirmed assignment.
- [ ] Flag nearby duplicate reports for review and allow a separate incident to be recorded.
- [ ] Let moderators review suspicious reports without blocking urgent dispatch.
- [ ] Show the moving ambulance, highlighted route, remaining distance and ETA.
- [ ] Confirm the hospital receives the pre-arrival alert and can acknowledge it.
