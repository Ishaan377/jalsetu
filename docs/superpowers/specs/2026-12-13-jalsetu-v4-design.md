# JalSetu v4 — map-first, India-wide view, realistic simulation (short design, approved 15:15 IST)

Base: the user's jalsetu-v2 handoff (two tabs, Leaflet + three.js, sim, SACHET alerts, shared reports
via Upstash) merged into Ishaan377/jalsetu. Backup of v2-report-form: git tag `v2-report-form`.

Approved changes

1. Map-first layout: map fills the viewport (desktop side panel, phone bottom sheet); calmer basemap
   (CARTO Positron, OSM attribution); redesigned legend; live GPS follow with accuracy ring and
   re-centre; map pans anywhere in India.
2. Pins: the same Gemini analyze call also returns `map_title` {en, hi} (≤ 60 chars, neutral) and
   `is_genuine` + `reject_reason`; non-genuine reports are not shared. Cards: title in UI language,
   time ago, distance, "N people reported", status badge (✓ verified / ? unconfirmed / ★ official /
   news).
3. My area report: status + reason, nearest danger with distance and direction, official alerts,
   rain forecast, what to do (step library), nearest safe spot + route, Report button.
4. Simulation: a lived night — clock, Gandhi Ghat gauge rising past 48.60 m danger mark, rain
   intensity, bilingual Hinglish/Hindi reports appearing, zones spreading along the river, official
   notice, alert, routes spread across people; auto-play with captions; pause/skip; always labelled.
5. India-wide: official alerts from NDMA SACHET for the visible state; GDELT GEO news mentions
   (free, no key) labelled "News mention — not verified"; Patna-only features (verified helplines,
   district check, safe spots) say so elsewhere.
6. Shared reports in Upstash Redis (user set up); verification rule unchanged (3 devices, 500 m, 2 h,
   or official).
7. Extra Gemini keys: manual backups only (no automatic rotation — may breach Gemini API terms).

Calls left to the builder: exact colours, sim timings/copy, GDELT query terms and cache (15 min),
which panels collapse on phones.
