# Design

World: **Field-ready** (chosen by the user, 2026-12-13). A sturdy official field form, not an app.

- **Theme:** light only — warm paper (#fbf8f1) with near-black ink (#17191c); the use scene is outdoors daylight on cheap screens.
- **Accent:** deep river blue (#0b4f6c) for primary actions and links only.
- **Urgency bands:** solid, labelled, full-width — Critical #a3141a on white text, High #b8540b, Moderate #8a6a00 on #fff4cc, Low #1f6b3a, Needs info #4a5058. Always text + colour.
- **Emergency red** (#c41a1a) is reserved for Call 112.
- **Type:** system sans stack with Noto Sans Devanagari / Nirmala UI for Hindi; 17px base, 1.2 ratio, weights 400/600/800. Tabular numerals for phone numbers.
- **Shape:** 10px radius cards, 2px ink borders on controls, offset soft shadows only on the sticky header.
- **Icons:** authored inline SVG, 2px stroke, round caps (src/ui/icons.ts). No emoji as icons.
- **Motion:** 150–200 ms state changes only; none under prefers-reduced-motion.
