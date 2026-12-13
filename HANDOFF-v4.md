# JalSetu v4 — handoff (13 Dec 2026, ~16:00 IST; deadline 21:30 IST)

Repo: github.com/Ishaan377/jalsetu (submission repo, branch `main` only). Live: https://jalsetu-delta-five.vercel.app
(Vercel team claude-divas, project jalsetu; deploy from this folder with `vercel deploy --prod --yes`).
Backups: git tag `v2-report-form` (single-page version) and Desktop\jalsetu-v2-backup.zip.
Design for this round: docs/superpowers/specs/2026-12-13-jalsetu-v4-design.md (user-approved).
Secrets: .env.local (GEMINI_API_KEY, GEMINI_MODEL=gemini-3.5-flash-lite, GEMINI_FALLBACK_MODEL=gemini-3.1-flash-lite,
ORS_API_KEY). "more gemini api.txt" = backup keys, gitignored — use only manually, no auto key rotation (ToS).
Vercel env has only the 3 GEMINI_* vars. Upstash Redis is NOT connected to this Vercel project yet
(user thought they set it up; `vercel env ls` shows no KV_/UPSTASH_ vars) — ask the user to connect it to project "jalsetu".

## Done
- Merged the jalsetu-v2 handoff (two tabs, Leaflet + three.js map, 10-step sim, NDMA SACHET alerts, shared reports
  API with Upstash) into this repo; 184 tests passed at that commit.
- WIP (uncommitted until this handoff commit; NOT yet compiling — see below):
  - Regions: added 'india' catch-all (src/core/regions.ts); Patna + Udupi stay "fully set up".
  - Shared reports never keep free text. Pins show a Gemini-written bilingual `title` only if stamped by the server
    (src/server/mapToken.ts: signTitle/verifyTitle/titleSecret, HMAC), or a fixed preset ('water' | 'help',
    PRESET_TITLES in src/core/live.ts). StoredReport/PublicReport: `text` -> `title: Bi | null`.
  - Gemini schema + prompt: new fields map_title {en,hi} (≤60 chars), is_genuine, not_genuine_reason
    (src/core/schema.ts, types.ts, server/gemini.ts); demo JSONs and test fixtures updated.
  - handler returns `mapToken` for genuine reports; api/analyze.ts, api/reports.ts and vite.config.ts dev routes wired;
    client api returns mapToken; main.ts stores it and sends title+token on "Add to the map"; refuses non-genuine.
  - tests/unit/live.test.ts updated (signed titles, presets, India region) and passing.

## To finish immediately (build is broken)
1. Add string key `notGenuine` to BOTH en and hi tables in src/core/areaText.ts, e.g.
   en: 'This report can't go on the shared map: {why}' / hi: 'यह रिपोर्ट साझा नक्शे पर नहीं जा सकती: {why}'.
2. In src/main.ts renderAddToMap: the new `!d.record.is_genuine ? note : added ? … : s.fix ? … : null` chain —
   check it parses/prettier, then `npx tsc --noEmit`, `npm run check`, `npx playwright test --trace off`
   (e2e sampleRecord in tests/e2e/app.spec.ts needs map_title/is_genuine/not_genuine_reason fields added).
3. Verify region 'india' everywhere RegionId is switched on (area.ts region chips, alerts forRegion: india = no
   keyword filter / all alerts, myReports).

## Still to do (approved design, priority order)
1. Map-first layout (src/ui/views/area.ts render + styles.css): map fills viewport (desktop: side panel; phone: map
   top ~58vh + panel below); calmer basemap (CARTO light_all raster; add basemaps.cartocdn.com to CSP img-src in
   vercel.json); map legend as an always-visible compact overlay; GPS follow control on the map (start/stop, accuracy
   ring, re-centre). Map pans anywhere in India; refetch reports/alerts by region at map centre (regionAt ?? 'india').
2. Pin cards: title in UI language (done via title), time ago, distance from user, "N people reported", status badge.
3. My area report (renderReport in area.ts): status + reason, nearest danger distance + compass direction, official
   alerts count, rain forecast (src/core/conditions.ts rainUrl/summariseRain), steps, nearest safe spot + route.
4. Simulation realism (src/ui/sim/flood.ts + area.ts): night clock HUD, Gandhi Ghat gauge rising past 48.60 m danger
   mark, rain intensity, Hinglish/Hindi reports appearing progressively, zones spreading along the river, official
   notice, urgent alert, spread routes; auto-play with captions, pause/skip; always labelled "Simulation — not real".
   On phones keep the map visible during the sim (captions as an overlay, not above the map).
5. News markers: Google News RSS works (GDELT is blocked/rate-limited):
   https://news.google.com/rss/search?q=(flood+OR+waterlogging)+(Patna+OR+Bihar)+when:7d&hl=en-IN&gl=IN&ceid=IN:en
   Server function /api/news: keep titles matching flood|waterlog|inundat|heavy rain AND a place from a small
   place->coords table (Patna localities, Bihar districts, Udupi/Manipal, big Indian cities); cache 30 min; marker
   origin 'news', label "News mention — not verified", link to article. Register in vercel.json.
6. Deploy: commit, push, `vercel deploy --prod --yes`; then signed-out check on phone viewport; update README.
7. Still open from Taste gate: marketing-site rules only (user may say "close the Taste check" →
   node "C:\Users\Ishaan SM\.claude\skills\design-taste-frontend\scripts\gate.mjs" --done "<their words>").

## Facts for the user's questions
- Verification is rule-based, not Gemini: ≥3 different devices, same kind, within 500 m and 2 h, or official alert.
- Gemini free tier is enough: map, simulation, checklist and demos make no Gemini calls.

## Design-check findings to fix (Impeccable hook, src/styles.css from the merged v2 handoff)
- L1754 and L1794: one-sided accent border on a rounded box (side-tab). Use a full border, a tint or a leading label.
- L2020: thick accent border on a rounded card. Drop the border or the radius.
