# JalSetu · जलसेतु

[Open JalSetu](https://jalsetu-delta-five.vercel.app) · [Test results](https://github.com/Ishaan377/jalsetu/actions/workflows/ci.yml) · [Run locally](#run-locally)

## Chosen vertical

**Emergency response and disaster management** · Flooding and waterlogging in Patna, Bihar

A parent hears that children are stuck near a school. A neighbour forwards a screenshot about rising water. A relative in another city has to explain the situation over the phone. Which facts can they rely on? Who should they call? What should they say?

JalSetu helps residents, volunteers and relatives answer those questions in **Hindi or English**. They can check the area on a map, turn a report into a call script, or complete a checklist when the connection fails. The map covers India, with shortcuts for Patna and Udupi–Manipal. Patna is the pilot for district contacts and the flood simulation.

> JalSetu is an independent prototype. It cannot dispatch help. If life is at risk, call [112](https://patna.nic.in/) immediately.

## Try it without sharing an incident

1. Under **My area**, choose **Run the simulation**. Pause and press **Next** to see how reports become a zone. Step 7 asks how you are. Step 8 shows illustrative routes. **End simulation** returns to the live map.
2. Under **Report**, choose **Children stuck near school**. The result is **Critical**, with reasons and 112 first. Review the call script, then edit the message before sharing. The examples use recorded model output and cannot post to the map.
3. Switch to **हिंदी** to try the remote family example. For the offline path, let the page finish loading online, disconnect, reload, then choose **Report → Answer a checklist instead → Flood → People trapped → Yes**.

| My area                                                                           | Fictional flood                                                                              | Example routes                                                                              |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| ![Patna map with report and official alert counts](docs/screenshots/area-map.jpg) | ![Step six of the simulation with rising water near Danapur](docs/screenshots/flood-sim.jpg) | ![Fictional relief points with separate routes for neighbours](docs/screenshots/routes.jpg) |
| **Report an incident**                                                            | **Review the reasons**                                                                       | **Report for family in Hindi**                                                              |
| ![Report form for text, images and voice](docs/screenshots/input.jpg)             | ![Critical estimate with the evidence for each reason](docs/screenshots/result-critical.jpg) | ![Hindi example of reporting a call from a relative](docs/screenshots/hindi-remote.jpg)     |

More screens include the [forwarded message example](docs/screenshots/forwarded.jpg), [sourced safety steps](docs/screenshots/steps.jpg) and [editable report](docs/screenshots/report-share.jpg). Counts and forecasts in the screenshots are snapshots.

## Approach and logic

### From a message to a call

**Extract the facts.** A person can type in English, Hindi or Hinglish, attach a photo or screenshot, or record up to 60 seconds of audio. [Gemini](src/server/gemini.ts) returns structured fields with evidence. The [schema](src/core/schema.ts) distinguishes reported, forwarded, observed and unknown information. Forwarded claims stay visibly unconfirmed. The manual checklist produces the same record structure.

**Explain the estimate.** [Urgency rules](src/core/urgency.ts) run on the device. The highest matching rule sets the level and every match contributes a reason. A missing fact stays unknown. Important gaps make the estimate provisional and prompt [follow-up questions](src/core/questions.ts). Answers update the result immediately without another model request.

| Estimate          | Examples of rule inputs                                                                               |
| ----------------- | ----------------------------------------------------------------------------------------------------- |
| Critical          | People trapped, a person in the water, severe medical signs, fire or electricity near water or people |
| High              | Injury, a crash, people cut off or water rising where people are present                              |
| Moderate          | Blocked roads, supply needs or damage without a higher trigger                                        |
| Low               | Recognised hazard with no matching danger rule                                                        |
| Needs information | Too little detail to identify an emergency                                                            |

**Prepare the response.** [Contact matching](src/core/resources.ts) uses a dated directory. [Steps](src/core/actions.ts), a [call script](src/core/callScript.ts) and the [shareable report](src/core/report.ts) come from local rules and known details. The person can read the steps aloud, correct the text, include a location and choose WhatsApp, a short SMS, device sharing, copy or download.

### From nearby reports to a flood zone

- A shared report stays pending until **three distinct browser IDs** describe a compatible incident within **500 metres** of that report in one **two-hour window**. Repeated submissions from one ID count once. Flood, waterlogging and rescue reports form one group. “Verified” means this corroboration rule passed. Browser IDs cannot prove distinct identities.
- The [map logic](src/core/area.ts) groups corroborated water reports within 800 m of each other and estimates circular zones with at least a 400 m radius. **My area report** uses the map centre or the location the user chooses to follow. It shows whether the point is inside a zone, the distance and direction to the nearest zone, nearby reports and the next 24 hours of forecast rain.
- Nearby corroborated reports, a zone edge within 1 km, or active official alerts can raise a caution. State-wide alerts do not independently verify a street-level pin. News and rain never establish a zone or change an incident’s urgency. Missing report data is shown as unavailable.
- The [ten-step simulation](src/ui/sim/flood.ts) also illustrates a geographically matched official notice, a check-in and a grid-based A* route planner that spreads simulated residents across relief points. Its people, water readings, warnings, routes and relief points are fictional. It never writes to the shared map.

## How the solution works

A Vite and TypeScript browser app connects to four Vercel functions. The [core](src/core) holds the decision rules, [views](src/ui/views) handle presentation, and [server modules](src/server) isolate integrations.

| Endpoint                       | Responsibility                                                                                                                                     |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| [/api/analyze](api/analyze.ts) | Validate input, request structured Gemini output, check it with Zod and sign eligible bilingual pin titles.                                        |
| [/api/reports](api/reports.ts) | Store limited pin data in Redis and return corroborated reports plus a pending count. The live window is six hours with a 500-record cap.          |
| [/api/alerts](api/alerts.ts)   | Select [NDMA SACHET](https://sachet.ndma.gov.in/CapFeed) feeds by state, check public alert status and expiry, and cache responses.                |
| [/api/news](api/news.ts)       | Match recent [Akashvani](https://www.newsonair.gov.in/) headlines to approximate places and cache for 30 minutes. Pins link to the original story. |

### Security, privacy and efficiency

- Live analysis sends the submitted text and media to Gemini. Images are re-encoded locally. The selected GPS pin is excluded from analysis. [Open-Meteo](https://open-meteo.com/) receives coordinates rounded to two decimals for forecasts.
- Map sharing requires a separate action. Shared records include coordinates rounded to four decimals, type, severity, time, a hashed sender identifier and optionally a signed or preset title. Public results omit sender IDs, photos and report text. **My reports** retains up to 100 local summaries and locations. Removing them from the device does not retract a shared pin.
- The API limits analysis bodies to 4 MiB, checks origins and media types, and uses server-side keys. Per-instance limits allow 10 analyses per minute per IP and six map submissions per 10 minutes per IP and device. These limits are best effort. See [security headers](vercel.json).
- The [service worker](src/sw-template.js) caches static assets, excluding API responses and map tiles. WebGL loads only for effects. Static zones work without it. The interface supports keyboard navigation, text labels for urgency, read-aloud, language switching and reduced motion.

## Assumptions and limits

- Location and feed coverage are approximate. The app checks up to ten recent SACHET entries from the last 48 hours. News matching covers selected places. A quiet map cannot establish safety. Live feeds, map tiles and AI need internet.
- Local contacts come from the [Patna district website](https://patna.nic.in/) and [helpline directory](https://patna.nic.in/helpline/), checked 13 December 2026. The directory shows 25 January 2022. Outside the district only national contacts apply. Unknown locations prompt confirmation.
- Flood steps use [IMD guidance](https://mausam.imd.gov.in/raipur/docs/flood.pdf). The simulation uses the historical [Gandhi Ghat danger mark](https://wrd.bihar.gov.in/flood_bulletin/2024/30092024.pdf#page=6). No verified live shelter list is connected, so example paths and relief points appear only in simulation and must never be used for navigation.
- AI extraction, translations and reports may be wrong. Review details before sharing. The estimates are independent of official emergency assessments.

## Run locally

Use Node.js 22 and npm. Demos and the checklist work without API keys. The development server uses an in-memory report store when Redis is absent.

```sh
npm ci
npm run dev
```

For live analysis, copy [.env.example](.env.example) to `.env.local` and set `GEMINI_API_KEY`, `GEMINI_MODEL` (tested with `gemini-3.5-flash-lite`) and optionally `GEMINI_FALLBACK_MODEL` (`gemini-3.1-flash-lite`). Configure `REDIS_URL` for persistent sharing. Upstash REST credentials are also supported. Dedicated `REPORT_SALT` and `MAP_SIGNING_SECRET` are optional. Set these privately in Vercel before deploying. Keep local credentials out of Git.

## Testing

```sh
npm run check
npm run test:e2e -- --workers=3
```

The first command checks formatting (Prettier), runs strict lint, [209 unit tests](tests/unit) with a coverage gate (85% statements and lines, 80% branches on `src/core` and `src/server`; currently about 92%), TypeScript strict checks, the production build and load checks for all four functions. The [23 browser tests](tests/e2e) cover English and Hindi, offline reloads, map controls, GPS, simulation, privacy and axe accessibility checks. Local tests use Edge. [CI](.github/workflows/ci.yml) installs Chromium and runs on pushes to main.

## Credits

[MIT](LICENSE) covers the application code. [Mukta](public/fonts/OFL) is by Girish Dalvi and Ek Type. Map tiles and data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

The Patna district outline uses [geoBoundaries](https://www.geoboundaries.org/) IND ADM2, Pathways Data and lgdirectory.gov.in, ODbL 1.0. The state lookup uses DataMeet India via [geoBoundaries IND ADM1](https://www.geoboundaries.org/api/current/gbOpen/IND/ADM1/) and [GeoDataViewer](https://geodataviewer.com/datasets/boundaries/india-states-boundaries/) under [CC BY 2.5 India](https://creativecommons.org/licenses/by/2.5/in/). Simplified rings were flattened and rounded to four decimals for on-device feed selection.
