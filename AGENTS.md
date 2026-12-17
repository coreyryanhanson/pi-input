# AGENTS.md

Shared library for pi extensions (`/root/pi-input`), published to npm as
`pi-input`. Sibling of `pi-tool-masking`; never a dependency of it in either
direction.

Scope is settled. The package ships `./command`, with the tokenizer shared
internally from `src/internal/parse.ts` (no exports-map entry); `./ui` (picker
engine and presets) is parked pending re-admission. The contracts are
`README.md`'s; the migration plan lives in
[PLAN-pi-input-migration.md](PLAN-pi-input-migration.md).

The package's seam is **user input**: everything that turns what the user typed
or selected into structured data a handler can act on — tokenizing, dispatch,
help, pickers. Input-side interpretation is in seam. Output-side rendering is
admitted only as a deterministic default generalized from the spec, under the
same admission bar — never bespoke prose.

## Rules

- **Dependencies:** the node stdlib plus pi packages. This library serves the Pi
  ecosystem only and never aims beyond it, so a pi package becomes an ordinary
  peer with its first real import (already peers `@earendil-works/pi-tui`,
  type-only for the completion item shape) — no optional peers, no structural
  shims invented to avoid them.
- **Versions:** bumped only with
  [node-repo-tooling](https://github.com/coreyryanhanson/node-repo-tooling);
  never hand-edit the version in `package.json`, and keep version numbers out of
  the docs.
- Source-only TypeScript: no build step; consumers compile the source.
- Compile clean under `exactOptionalPropertyTypes` + `noUncheckedIndexedAccess`
  (every consumer uses those quirks).
- No root barrel: consumers import a subpath (`pi-input/command`; `pi-input/ui`
  once it lands).
- Never a dependency between `pi-input` and `pi-tool-masking` in either
  direction.
- No upstream requests: pi aims to be minimal. Use its primitives as the floor
  and extend them locally.

## Admission rule

A new subpath is admitted only when it is user-input handling **and** has ≥3
repos of literal duplication, passes a no-lock-in check against portal and host,
and comes with a call-site census. The seam test comes first: duplication
counting is only ever the second gate. Error and notice vocabulary stays
caller-owned; only structural helpers (pointer, usage, level, route `reason`
codes) are shared. A deterministic default renderer generalized from the spec is
admitted under this bar; wording stays caller-owned (overrides win, defaults are
the fallback).

## Where common libraries can be found

| Path                      | What's there                                                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `/root/pi`                | pi monorepo checkout — `parseCommandArgs` (`packages/coding-agent/src/core/prompt-templates.ts`), `getAgentDir()`, `SettingsManager` |
| `/root/pi-lean-dimension` | pi-lean-portal / pi-lean-host packages (portal + host consumers)                                                                     |
| `/root/masking`           | pi-tool-masking and pi-tbox                                                                                                          |
| `/root/kb/gnubrain`       | gnubrain consumer                                                                                                                    |
