# AGENTS.md

`pi-input` is a shared user-input library for Pi extensions: command
tokenization, routing/dispatch, help/usage and argument completions. It is not a
Pi extension itself. It ships source TypeScript — no build step.

## Commands

- Tests: `npm test` (Vitest). Single file:
  `npx vitest run __tests__/route.test.ts`; single test: add `-t "name"`.
- Typecheck: `npm run typecheck` (`tsc --noEmit`, covers `src/` and
  `__tests__/`).
- Lint: `npm run lint` (`oxlint --deny-warnings`).
- Format TypeScript/JS: `npm run fmt` / `npm run fmt:check` (`oxfmt`, tabs,
  width 80). Markdown and JSON/YAML use Prettier: `npm run fmt:md`,
  `npm run fmt:json`; checks are `npm run lint:md` (also runs markdownlint) and
  `npm run lint:json`.
- Pre-commit runs lint-staged via Husky. `prepublishOnly` runs tests then
  typecheck.
- `.github/workflows/ci.yml` is a shared caller synced from `node-repo-tooling`;
  edit the workflow there, not here. Releases/versions are managed through
  `node-repo-tooling`; never hand-edit the version in `package.json`.

## Toolchain constraints

- ESM (`"type": "module"`), strict TypeScript with `exactOptionalPropertyTypes`
  and `noUncheckedIndexedAccess`. Relative imports include the `.ts` extension
  (`allowImportingTsExtensions`).
- Only `./command` is exported (`src/command/index.ts`); there is no root
  barrel. Tests self-import `pi-input/command` (`__tests__/exports.test.ts`) to
  pin the exports map.
- Dependencies are Node stdlib plus Pi packages only. `@earendil-works/pi-tui`
  is a type-only peer for the completion item shape; don't add packages to avoid
  small local code.
- Pi's reference tokenizer lives in the `/root/pi` checkout
  (`packages/coding-agent/src/core/prompt-templates.ts`, `parseCommandArgs`).

## Architecture

- `src/command/index.ts` is the exact public re-export list; each module's
  header comment states its contract. Keep new public API out unless
  intentionally exported there.
- `src/internal/parse.ts` is the private quote-aware tokenizer (`scan`,
  `escape`, `unescape`), shared by router and completions. Its token texts must
  stay identical to pi's `parseCommandArgs`; `__tests__/parse.test.ts` pins
  parity against a frozen copy and corpus.
- One grammar drives all surfaces: `router.ts` routes, `matching.ts`
  selects/descends, `judge.ts` decides refusals and reserved words, `flags.ts`
  parses flags, `derive.ts` derives addresses/forms, `help.ts` renders,
  `completions.ts` walks. Reuse these predicates/accessors rather than
  duplicating grammar; `__tests__/completions-oracle.test.ts` asserts every
  offered completion routes to an actionable state.
- `route` is pure; `dispatch` awaits the leaf handler and always returns a
  `Route` so callers own notices. Handler and completion-supplier keys are
  leaf-rule paths (`cookies/list`), derived from literal rule ids. Rendered
  addresses/grammar derive from the typed match, never from rule ids.
- `defineCommand` validates the whole tree and deep-freezes it; `defineGroup`
  preserves literal ids for path types. Spec shapes/types are in `spec.ts`,
  route types in `route.ts`.

## Docs and tests

- `README.md` owns what the package is, install/wiring, quickstart, authoring
  vocabulary and exports. `src/command/README.md` owns exact edge behavior
  (tokenizer grammar, refusals, claim semantics, error routes, help/completion
  mechanics). When behavior changes, update the reference for edge rules and
  keep root README at the short-invariant level.
- Tests live in `__tests__/`; shared engine fixtures are in `specs.ts`,
  consumer-shaped scenarios in `fixtures.test.ts`, and offer-sweep/matrix
  helpers in `helpers.ts`.
