# Design

World: **Field-ready** (chosen by the user, 2026-12-13). A sturdy official field form, not an app.

- **Theme:** light only — warm paper (#fbf8f1) with near-black ink (#17191c); the use scene is outdoors daylight on cheap screens.
- **Accent:** deep river blue (#0b4f6c) for primary actions and links only.
- **Urgency bands:** solid, labelled, full-width — Critical #a3141a on white text, High #b8540b, Moderate #8a6a00 on #fff4cc, Low #1f6b3a, Needs info #4a5058. Always text + colour.
- **Emergency red** (#c41a1a) is reserved for Call 112.
- **Type:** Mukta (Ek Type, OFL) for both Latin and Devanagari, self-hosted, subsets load per script; 17px base, weights 400/600/700. Instrument Sans was dealt by Taste but dropped: Impeccable flags it as an overused face.
- **Shape:** 6px radius, 1.5px ink borders on controls; results read as one document separated by ink rules, not stacked cards. Masthead in deep river navy (#0d2f3f).
- **Controls:** segmented controls for single choices (Yes / No / Not sure, who is reporting), a real switch for location (opt-in, can be turned off), phone-directory rows for contacts.
- **Icons:** authored inline SVG, 2px stroke, round caps (src/ui/icons.ts). No emoji as icons.
- **Motion:** press feedback scale(0.97) at 160ms, strong ease-out cubic-bezier(0.23,1,0.32,1), hover effects only on fine pointers, switch thumb stretches while pressed; nothing animates under prefers-reduced-motion.
