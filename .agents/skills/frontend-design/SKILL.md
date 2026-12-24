---
name: frontend-design
description: Design, build, or review Mehfooz – Safer Streets frontend screens with a civic emergency-operations aesthetic—including the live Karachi dispatch map, citizen request flow, driver/ambulance tracking, hospital pre-arrival console, moderator review queue, and optional 3D ambulance showcase.
---

# Mehfooz – Safer Streets: Frontend Design Skill

Read [Mehfooz Tech Stack](../../../Mehfooz_Tech_Stack.md) before planning or building. Apply these rules to every screen, component, and refactor.

## 1. Anti-AI-Slop Mandate (Strict)

Never generate generic SaaS or "AI dashboard" templates. Explicitly avoid:
- Purple/pink/cyan gradients, glowing neon borders, or dark-mode sci-fi HUD tropes.
- Uniform 4-column grids of identical KPI stat cards above a table.
- Heavy glassmorphism (`backdrop-blur-xl` everywhere), bloated rounded-3xl containers, or floating shadow cards stacked inside cards.
- Generic marketing hero copy, fake testimonials, or decorative pills/badges that carry no operational meaning.
- Center-aligned dashboard layouts. Operational screens are left-aligned, scannable, and high-density without clutter.

## 2. Visual Identity & Design Tokens

Build around a calm, authoritative civic emergency-response aesthetic inspired by real dispatch consoles and crisp wayfinding signage:
- **Primary Brand & Action:** `#312782` (deep indigo) — primary CTAs, active nav indicators, selected incident highlight, primary road route line.
- **Surfaces:** `#FFFFFF` (primary panels), `#F6F7FA` (subtle app canvas / table headers), `#EBEDF2` (hairline 1px borders). Use borders and whitespace for separation instead of drop shadows.
- **Text:** `#11131A` (primary ink), `#4A5060` (secondary metadata), `#6E7587` (muted labels / disabled).
- **Semantic Status (always paired with an icon or text label, never color alone):**
  - Active Emergency / Critical Alert / Duplicate Warning: `#E20613` (sharp red) with soft tint `#FDECEC` only for inline alert banners.
  - Confirmed / Accepted / Hospital Ready: `#0F766E` (deep teal) with tint `#E6F4F2`.
  - Pending / En Route / Estimated: `#B45309` (amber) with tint `#FEF3C7`.
  - Stale / Disconnected / Offline: `#475569` (slate) with dashed border or warning icon.
- **Typography:**
  - UI & Headings: `Inter` or `Plus Jakarta Sans` (tight tracking on titles: `-0.02em`).
  - Live Telemetry (ETAs, distances, coordinates, timestamps, incident IDs): `tabular-nums` (`font-variant-numeric: tabular-nums`) on every numeric readout so live Socket.IO ticks never cause layout jitter.
  - Keep units explicit (`2.4 km`, `6 min`, `14s ago`).
- **Spacing & Radius:**
  - Use a crisp `4px` base grid. Tight radii (`rounded-md` / `6px` for buttons and inputs, `rounded-lg` / `8px` for panels and sheets).

## 3. Core Stack & Component Discipline

- **Framework:** React + Vite + TypeScript.
- **Styling & Primitives:** Tailwind CSS + `shadcn/ui` + Lucide React. Customize `shadcn/ui` CSS variables to match the tokens above—never ship default black/gray shadcn unstyled. Give every icon-only button an `aria-label`.
- **State:** Keep active incident, assignment status, latest ambulance coordinate, and socket connection state synced via Zustand.
- **Animation (Motion for React):**
  - Animate only meaningful state transitions: new incoming incident row slide-in, assignment confirmation pulse, route-leg switch (Pickup → Hospital), and drawer open/close.
  - Duration: `150ms–260ms` with crisp ease-out curves. No bouncy springs on dispatch controls.
  - Respect `prefers-reduced-motion`.

## 4. MapLibre GL JS (Primary Live Canvas)

The live Karachi map is the centerpiece of the application, not a small widget inside a card:
- Give the map **65–75% of the viewport** on desktop dispatch screens, full-bleed on mobile citizen/driver views with a compact draggable bottom sheet.
- Visually separate the two trip legs:
  - **Leg 1 (Ambulance → Citizen Pickup):** solid `#312782` route line with subtle casing.
  - **Leg 2 (Citizen Pickup → Hospital):** dashed or secondary slate-indigo line until pickup is confirmed, then promote to primary.
- Use custom, high-contrast markers (distinct shapes for Citizen Pickup Pin, Moving Ambulance with heading rotation, and Hospital Destination).
- Smoothly interpolate ambulance marker movement between Socket.IO 2-second updates.
- Always keep OpenStreetMap / basemap attribution visible and unobstructed.
- Handle stale data explicitly: display `Last update: Xs ago` on every tracking view. If updates stop, mark the vehicle badge as **Stale** with a neutral/amber indicator rather than freezing silently.
- Clearly tag fictional/demo runs with a compact, honest **Simulation Mode** indicator in the header.

## 5. Three.js & React Three Fiber (Disciplined 3D Accent)

Use Three.js / React Three Fiber intentionally—never let it slow down or clutter dispatch operations:
- Restrict 3D to a **dedicated, non-blocking showcase** (e.g., an interactive rotating ambulance model on the landing/entry view or inside a collapsible vehicle-detail drawer).
- Lazy-load the R3F canvas, Three.js dependencies, and `.glb`/model assets in a separate async chunk (`React.lazy` + `Suspense`) with a crisp static SVG/card fallback.
- Art direction for the 3D scene: clean studio/daylight lighting matching the white/indigo UI, subtle ground contact shadow, slow deliberate turntable rotation, no distracting particle fields or dark cyberpunk neon grids.
- If WebGL fails or is disabled, the app, live map, and dispatch controls must remain 100% functional.

## 6. Role-by-Role Layout Blueprints

Build distinct, focused workspaces for each role rather than one bloated mega-dashboard:
- **Citizen View (Mobile-First):** Full-screen map to confirm/adjust pickup pin, compact bottom sheet with landmark/entrance input, one prominent `#312782` **Request Ambulance** button, and live approaching ETA card once assigned.
- **Dispatcher View (Desktop Console):** Split layout — slim top status bar (Simulation Mode badge + Socket status + active alert count), left/side compact incident queue panel (`340px–380px`) with status tabs and duplicate-report flags, and the full-bleed MapLibre Karachi canvas. Selected incident reveals a structured detail drawer with nearby PostGIS/OSRM ambulance options, decline/reassign flow, and confirmed status timeline.
- **Driver / Ambulance View:** High-contrast, large touch-target mobile view. Shows active leg destination, next action button (`Accept`, `Arrived at Pickup`, `Patient Onboard`, `Arrived at Hospital`), remaining distance/ETA in large `tabular-nums`.
- **Hospital View:** Clean incoming-cases list sorted by ETA. Each pre-arrival card highlights fictional patient summary, estimated arrival time, route origin, and a clear **Confirm Readiness** primary button.
- **Moderator View:** Separate focused review queue for flagged nearby duplicate or suspicious reports. Clearly shows distance/time proximity to existing incidents so moderators can merge, dismiss, or promote without ever blocking urgent dispatch.

## 7. Pre-Ship Visual Quality Check

Before finishing any screen, verify:
1. Does it look like a real civic operations tool rather than an AI-generated SaaS template?
2. Are `#312782`, white surfaces, hairline borders, and `#E20613` (alerts only) applied consistently?
3. Are all live numbers using `tabular-nums` with explicit units and update timestamps?
4. Does the map stay usable on both desktop and phone widths with zero overlapping controls?
5. Is Three.js fully isolated and lazy-loaded with a working fallback?