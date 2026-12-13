# JalSetu v3 — "My area" live map + guided flood simulation

Date: 2026-12-13 · Status: draft, awaiting approval · Deadline 21:30 IST (≈ 9 h from 12:30)
Builds on: `2026-12-13-jalsetu-design.md` (v2, shipped at https://jalsetu-delta-five.vercel.app).

## 1. Intent

Turn JalSetu from a single report form into a two-way local situation tool: people **report** what
is happening (existing flow) and their reports **update a shared picture of their area**; anyone
can open **My area** to see what is happening around them, get a personal area report and, if they
are in danger, a safe route that spreads people across different safe spots. Because judges are
not in Patna, a **guided simulation** of the September 2026 Ganga flood lets them live through every
feature. A Remotion-made video explains it. Same scoring goals as v2 (problem alignment and code
quality first), plus the user's explicit asks: three.js effects, more animation, realism, no panic.

## 2. Decisions taken with the user

- Data: **C** — simulation-first; real reports update only the reporter's own map (stored in the
  browser); a shared Firebase live map is **phase 2, only if time remains**.
- Tabs: **My area** (map, default) and **Report** (existing flow + "Add to the map").
- Verification rule (proposed, accepted): **≥ 3 independent reports of the same hazard type within
  500 m and 2 h → Verified (green ✓)**; otherwise **Unconfirmed (orange ?)**. Official notices are
  verified by source.
- Safe spots: simulation = fictional relief points (labelled); live = OSM schools/higher public
  buildings labelled "possible safe place — not an official shelter".
- Routes: avoid danger zones, spread users across spots/alternatives; show other people's dots.
- Trusted sources: live = news markers from trusted outlets' RSS (outlet stamp + link); official
  notices only in the simulation as labelled samples.
- Video: Remotion, ~90 s, from real screen captures of the simulation + captions.
- Builder's technical calls (accepted): MapLibre GL + OpenFreeMap tiles (no key) + three.js
  custom layer; OpenRouteService for live routes (user supplies a free key); Firebase phase 2.

## 3. Goals / non-goals / anti-goals

**Goals**

1. Tab switcher (My area | Report), keyboard and screen-reader accessible, remembers last tab.
2. My area map of Patna district with: report markers that pop in; hover/tap description card
   (type, time ago, summary, photo thumbnail, ✓ Verified / ? Unconfirmed / 🏛 Official / 📰 News,
   source link); danger zones as a semi-transparent red animated ripple (three.js) over clustered
   verified reports; safe spots; routes.
3. Outside-bounds notice on load when the user's location (if shared) or nothing is known:
   "You're outside Patna district — live features won't apply. Run the simulation to see how it
   works." Shown once, dismissible; uses the existing on-device boundary check.
4. **Generate my area report** (needs location): level for the user's spot (rule-based from
   nearby reports and zones), nearby reports summary, what to do (existing step library), nearest
   safe spot and a route. If the user is inside or near a danger zone → prompt "Report your
   situation" (switches to Report with location prefilled) and offer the route.
5. Report tab: unchanged flow; after a result, "Add to the map" (optional photo already attached,
   re-encoded without EXIF). Phase 1 stores it in the browser (localStorage) and shows it on the
   user's map marked Unconfirmed.
6. **Simulation** (button on the outside-bounds notice and in My area): a ~3-minute scripted,
   guided walkthrough of a Danapur–Gandhi Ghat flood night: rain intensifies, river rises,
   reports pop up across the map (some photos), clusters turn Verified, a danger ripple spreads,
   an official-style notice pop-up and a news marker appear, the user's area level rises, an
   urgent card asks them to report, they get steps and a safe route, other people's dots move
   along different routes, the user reaches the safe spot, calm end card. Step captions explain
   each feature to judges; controls: Play/Pause, Next, Back, Skip, speed 1×/2×. Persistent
   "SIMULATION — not a real event" badge; nothing is sent to Gemini or the network.
7. Animations: marker pop (scale 0.9→1 + fade, 220 ms ease-out), card enter, ripple (three.js
   shader, slow 4–6 s loop, low-alpha red), route draw-on (dash animation), people dots moving,
   rain overlay in the simulation (subtle). All respect `prefers-reduced-motion` (static fills,
   no movement).
8. Live news markers (stretch within phase 1): server function fetches 2–3 trusted outlets' RSS
   for "Patna flood/waterlogging", Gemini extracts locality → geocode by a fixed Patna locality
   table; cached 15 min. Shown with outlet name + link, labelled "News report".
9. Remotion explainer video (~90 s, 1080×1920 or 1920×1080): title, problem, tabs, simulation
   beats, honesty features, close. Rendered locally, uploaded by the user; not committed.
10. Phase 2 (only if time): Firebase Firestore shared reports with realtime listeners, server-side
    validation via the existing function, rate limits, Gemini image check (no faces/IDs), auto
    expiry after 6 h.

**Non-goals:** accounts, push notifications, turn-by-turn voice navigation, real government feeds,
other districts, moderation dashboard.

**Anti-goals:** anything that reads as a real alarm during the simulation; flashing/sirens;
presenting simulated notices, shelters or routes as real; routes through danger zones; showing
people's exact live positions (people dots are simulated only); publishing photos with faces or
the reporter's identity; claiming "Verified" from a single report.

## 4. Constraints

- Keep everything v2 shipped working (tests stay green; Report flow unchanged).
- Repo < 10 MB, one branch, no secrets in git; ORS key server-side only (`ORS_API_KEY`).
- Bundle: map + three.js lazy-loaded when My area opens (target main JS still ~60 KB gz).
- OpenFreeMap style `https://tiles.openfreemap.org/styles/liberty` (attribution shown); CSP
  updated for tiles/fonts/sprites hosts and ORS (via our function, so no browser host needed).
- Free tiers only: ORS 2,000 routes/day; Gemini as now.

## 5. Approaches (map/effects stack)

|       | Option                                                                       | Trade-off                                                               | Verdict    |
| ----- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ---------- |
| A     | Keep Leaflet, draw ripples with a separate three.js canvas synced to Leaflet | No 3D camera link, drift on zoom/pan                                    | Rejected   |
| **B** | **MapLibre GL JS + three.js custom layer (shared WebGL context)**            | **Smooth vector map, three.js meshes in map coordinates, one renderer** | **Chosen** |
| C     | deck.gl                                                                      | Heavy, not three.js (user asked for three.js)                           | Rejected   |

Data approaches: see §2 (user chose C).

## 6. Design

### 6.1 Data model (`src/core/area/`)

```
AreaReport { id, lat, lng, hazard: HazardType, summary: Bi|string, at: epoch ms,
             source: 'user'|'official'|'news'|'sim', photoUrl?: string, outlet?: {name,url},
             level: Level }   // level from assessUrgency for user reports
Cluster   { hazard, center, radiusM, reports[], verified: boolean }
SafeSpot  { id, name, lat, lng, kind: 'relief'|'school'|'high_ground', official: boolean, capacityHint?: never }
```

Pure, tested functions: `clusterReports(reports, now)` (same hazard, ≤ 500 m, ≤ 2 h, ≥ 3 independent →
verified; official → verified), `dangerZones(clusters)` (verified clusters with level ≥ high →
circle/hull polygons), `areaLevel(point, reports, zones)`, `buildAreaReport(point, …)`,
`assignRoute(userId, spots, alternatives)` (deterministic spread: hash of id → spot/alternative,
capacity-weighted round robin), `isNear(point, zone, m)`.

### 6.2 Map (`src/ui/map/`)

MapLibre map, Patna bounds; layers: zones (three.js ripple custom layer), routes (line layer with
dash animation), safe spots (symbols), reports (HTML markers for crisp pop animation + accessible
buttons). Card on hover (pointer) / tap (touch) / Enter (keyboard); one card at a time.

### 6.3 Simulation (`src/sim/`)

A timeline of events (`t` seconds → event) driving the same store as live mode: add report, add
notice, set rain intensity, raise water level (zone radius), user state change, route assign,
people dots start. A step list with caption text (en/hi) and the event range it covers; controls
seek by steps. Data hand-made, fictional, but placed on real Patna localities (Danapur, Digha,
Gandhi Ghat, Kankarbagh, Rajendra Nagar), echoing the Sept 2026 flood. Routes in the simulation are
precomputed polylines stored in the repo (no ORS calls), so it works offline and for judges.

### 6.4 Routing (live)

`POST /api/route` → ORS `driving-car`/`foot-walking` directions with `options.avoid_polygons` =
current danger zones, `alternative_routes` (target_count 3); server picks the assigned alternative.
Without an ORS key, live routing is hidden and the reason shown.

### 6.5 Calm design rules

Copy leads with the action; levels use the existing words; urgent card: one sentence of what is
happening, one action button; no sound; red only for zones and 112; the simulation badge never
disappears; end card shows "You reached a safer place" + recap.

## 7. Testing

Unit (Vitest): clustering/verification thresholds (2 vs 3 reports, 499 vs 501 m, 1 h 59 vs 2 h 01),
official auto-verify, zones, area level, area report, route spread (100 users → no spot > 40%),
simulation timeline ordering and step seek. E2E (Playwright): tab switch + a11y scan; outside
notice; simulation plays to the route step (marker count grows, verified badge appears, card on
hover, route visible); reduced-motion has no animation; Report → Add to the map shows the marker.

## 8. Order of work (cut line)

1. Core area logic + tests (1 h) 2. Tabs + MapLibre map + markers + cards (1.5 h)
2. three.js ripple layer + pop/route animations (1 h) 4. Simulation timeline + walkthrough (1.5 h)
3. Generate my area report + Add to the map (0.75 h) 6. Live routing via ORS (0.5 h)
4. Deploy + tests + screenshots (0.5 h) 8. Remotion video (1 h) 9. News markers (0.5 h)
5. Firebase shared mode (only if ≥ 1.5 h left).
   Cut order: Firebase → news markers → live ORS routing (simulation keeps precomputed routes) →
   rain overlay → people dots.

## 9. Needs from the user

- Free OpenRouteService key (openrouteservice.org → Sign up → Tokens), added to `.env.local` as
  `ORS_API_KEY=` (I'll copy it to Vercel the same way as the Gemini key).
- Later, if phase 2: a Firebase project.
- Upload the final video.

## 10. Left to the builder

Exact colours/opacity of the ripple, caption copy, simulation event timings, number of simulated
reports (~25–35), card layout, route line style, which RSS outlets (must be established national
outlets with public RSS).

## 11. Builder's calls after review (Claude's calls, not the user's)

- **Independence:** a report carries a `reporterId` (random per-browser id in localStorage; in
  phase 2 the Firebase anonymous uid). Reports from the same reporterId count once. In phase-1 live
  mode the user is the only reporter, so live markers stay Unconfirmed and the map says
  "Live reports are only on your device in this version" — Verified appears in the simulation and
  for official sources.
- **Live mode content:** own reports + news markers + a pre-baked snapshot of Patna safe-spot
  candidates (schools, colleges, public buildings on higher ground) extracted once from
  OpenStreetMap into `src/data/safe-spots.patna.json` (ODbL credited). No live Overpass calls.
- **Live routing:** avoid only zones the user is not inside (and only verified/official/news
  zones); if the start is inside a zone, route from the nearest point just outside it is NOT
  attempted — instead the route avoids the other zones and the card says "Move out of the red
  area carefully, away from the water, then follow the route". No ORS key → routing hidden with a
  one-line reason.
- **Simulation content:** fictional script authored by the builder, placed on real Patna
  localities, inspired by the documented Sept 2026 flood (see v2 §2); relief points fictional and
  labelled. English and Hindi captions.
- **Generate my area report:** rule-based and local (no Gemini), reusing core rules and the step
  library; nothing leaves the device.
- **Video:** a separate `video/` folder in the repo with its own package.json (Remotion), 1920×1080,
  captions only, no voiceover, no music (avoids licensing); output mp4 gitignored.
- **Photos on the map (phase 1):** the already re-encoded JPEG, downscaled to ≤ 640 px, stored as a
  data URL in IndexedDB (cap 20 reports); oldest dropped.
- **ORS key:** requested from the user; work proceeds without it and live routing turns on when the
  key is present.
