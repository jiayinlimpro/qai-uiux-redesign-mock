# QAI prototype

A front-end prototype of the redesigned **QAI**, the AI-driven test automation desktop app for QA testers. It has real
React components, routing and state handling, with **fake data behind one data layer** that the real product replaces.
There is no test engine, no AI call and no server in this repo.

## Run it

Needs Node 20 or newer.

```
npm install
npm run dev      # http://localhost:5173
npm run test     # business rules and data-layer tests (Vitest)
npm run build    # type check + production build
```

## Branches

| Branch | What it is |
|---|---|
| `dev` | The QAI desktop app, working on one computer. The default branch. |
| `feature/qai-cloud` | `dev` plus **QAI Cloud**: sync between teammates, sign-in, the cloud website's pages (under `#/cloud`). Waiting for approval; it takes in every change from `dev`. |

## Start here

1. [`docs/14-handover.md`](docs/14-handover.md): what is real and what is fake, how to replace the data layer, every data
   function with its status (Stable, Shape to confirm, Mock), the open questions for the engine, and what to remove with
   the fake data.
2. [`docs/05-business-rules.md`](docs/05-business-rules.md) with [`src/lib`](src/lib): every rule (BR-…) and the tested
   function that implements it.
3. [`docs/07-data-model.md`](docs/07-data-model.md) with [`src/data/types.ts`](src/data/types.ts): every record and field.

Then, as needed: [`docs/screens/`](docs/screens) (one file per area: layout, actions, states),
[`docs/08-design-system.md`](docs/08-design-system.md), [`docs/12-decision-log.md`](docs/12-decision-log.md) (why each
choice was made, and what was rejected), and the screenshots in [`docs/reference/`](docs/reference). On the cloud
branch, [`docs/16-cloud.md`](docs/16-cloud.md) describes QAI Cloud. [`docs/00-README.md`](docs/00-README.md) lists
every doc.

## How the code is laid out

```
src/
  app/            router, app shells (sidebar, top bar), providers
  screens/        one folder per screen, named by screen ID (c-* = QAI Cloud pages, cloud branch)
  components/ui/  generic building blocks (button, chip, table, dialog…)
  components/     shared product pieces (status icons, step list, run dialog…)
  data/types.ts   the domain types
  data/api.ts     the only functions screens call (cloud.ts adds QAI Cloud on the cloud branch)
  data/mock/      the fake data and simulated engine behind api.ts (removed when the real data layer arrives)
  lib/            business rules as pure functions, each with its tests
```

## What is fake

- **All data** lives in the browser (local storage), seeded with sample projects. Global settings › Advanced ›
  Developer mode › Load sample data resets the projects.
- **Test runs** are simulated: timings, results and logs are generated; screenshots are grey placeholders.
- **AI** is not called: AI explore replies and AI verdicts are canned.
- **QAI Cloud** (cloud branch): every teammate's computer and the cloud are simulated in one browser. The dashed
  **Prototype** menu switches person, goes offline, loads demo scenarios; sign-in shows a stand-in for the company's
  login page.
- Everything demo-only is listed in `docs/14-handover.md` § 8 *Remove with the fake data*.

## Rules the code follows

Screens never import the fake data (only `data/api.ts`); business rules live in `src/lib`, tagged with their rule ID;
UI wording uses the glossary terms (`docs/02-glossary.md`); every screen has normal, empty, loading and error states;
accessibility is checked (labels, keyboard focus, contrast, never colour alone). The full list is in
[`CLAUDE.md`](CLAUDE.md), which is also the instruction file for the AI assistant that built the prototype.

## Checks

Every push runs the type check, the tests and the build on GitHub (`.github/workflows/checks.yml`).
