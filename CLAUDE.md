# CLAUDE.md — QAI front-end prototype

Read this file first in every session. Then read only the docs the current task needs.

## What this project is
A **front-end prototype of QAI**, an AI-driven test automation desktop app for QA testers.
This is a **full redesign built from scratch**. Do NOT reproduce the old QAI structure
(Upload / Openworld / Report / Graphs / Timeline). The old app is described in
`docs/reference/legacy-user-manual-v2.0.pdf` for context only.

The prototype must be something **developers can build on**: real components, real routing,
real state handling, with **fake data behind a data layer** that developers later replace.
There is **no test engine** in this repo: no browser automation, no AI calls.

## Stack (fixed unless the user says otherwise)
- React 18 + TypeScript (strict) + Vite
- React Router for screens
- Tailwind CSS with design tokens from `docs/08-design-system.md`; shadcn/ui-style components copied into `src/components/ui`
- Icons: lucide-react (stroke icons). No emoji anywhere in the UI.
- Runs in the browser. Must stay Electron-compatible: no server, no Node APIs in UI code.
- QAI Cloud (D91, `docs/16-cloud.md`) will have a server in the real product; the prototype fakes it behind `data/api.ts` like everything else.

## Folder structure (create and keep it)
```
src/
  app/            # router, app shell (sidebar, top bar), providers
  screens/        # one folder per screen ID (see docs/03-navigation.md)
  components/ui/  # generic UI primitives (button, chip, tabs, table, dialog...)
  components/     # shared product components (StatusDot, ResultRow, StepList...)
  data/
    types.ts      # domain types: exactly docs/07-data-model.md
    api.ts        # the ONLY functions screens may call (async, return domain types)
    mock/         # fixtures + in-memory store used by api.ts
  lib/            # pure helpers (sorting, status rules, formatting)
```

## Non-negotiable rules
1. **Screens never import from `data/mock/`.** They call `data/api.ts` only. All api functions are async and typed.
2. **Use the glossary terms exactly** (`docs/02-glossary.md`) in code names and UI copy. Never use legacy terms in the UI (Copilot Mode, Openworld, Planner/Generator/Healer, Parameterize, Pixel diffing, Broken, Allure, Categories-as-failure-types).
3. **Business rules live in `src/lib/` as pure, tested functions** (status, pass rate, AI vs script decision, sorting, filters), each tagged with its rule ID from `docs/05-business-rules.md` (e.g. `// BR-RUN-03`).
4. **Build only what the spec says.** Items in `docs/09-parked.md` are NOT built. If something is unclear or missing, stop and ask; do not invent features, fields or screens.
5. **One consistent fake dataset** (`docs/07-data-model.md` § Sample data). Counts shown anywhere must be computed from the data, never hard-coded.
6. Every screen implements its **states**: normal, empty, loading, error (see each screen doc).
7. **Accessibility:** real `<button>`/`<a>`/`<input>` with labels; icon-only buttons have `aria-label`; colour is never the only signal (status also has icon or text); visible focus; text contrast ≥ 4.5:1.
8. Small, reviewable changes. After each slice: run the app, check the slice's acceptance list in `docs/11-build-plan.md`, then stop and report.
9. If a decision changes, update the relevant doc AND add an entry to `docs/12-decision-log.md` in the same change.
10. **A result is a frozen record of what happened.** When a screen needs data the model doesn't hold, add an OPTIONAL field
    written when the result is created, and show "Not recorded" when it is empty. Human decisions on results
    (override, dismiss, known issue) are stored with who and when, never by changing or deleting data.
    Only ask when the choice changes product behaviour.

## Reading map
| Task | Read |
|---|---|
| Any task | `docs/00-README.md`, `docs/02-glossary.md` |
| App shell / routing | `docs/03-navigation.md` |
| A screen | `docs/screens/<file>.md` + rules it references in `docs/05-business-rules.md` |
| Data / api | `docs/07-data-model.md` |
| Styling | `docs/08-design-system.md` |
| What to build next | `docs/11-build-plan.md` |
| Cloud sync / QAI Cloud | `docs/16-cloud.md` + BR-SYNC (dashboard: § Dashboard + BR-DASH) |
| Replacing the mock with the real product | `docs/14-handover.md` + `docs/10-open-questions.md` |

## Items the developer decides
`docs/10-open-questions.md` lists questions still marked **Open (developer)**, **Open (IT / developer)** or
**Open (developer / ops)**: single sign-on values (#31), QAI Cloud rollback plans (#32), performance and availability
targets (#33, #34), and the password safety pass for short passwords (#35). When a task touches one of them, tell the
developer it is still open and ask them to decide; don't pick a value yourself. When they decide, write the answer in
that row (and in `docs/14-handover.md` § 4), and add a decision-log entry if it changes behaviour (rule 9).

## Commands
- `npm install` · `npm run dev` · `npm run build` · `npm run test` (Vitest for `src/lib`)
