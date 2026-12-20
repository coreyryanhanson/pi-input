# Changelog

## [Unreleased]

## [0.1.1] - 2026-12-20

### Fixed

- Corrected the package license from MIT to AGPL-3.0-only.

## [0.1.0] - 2026-12-20

### Added

- **Initial release of `pi-input`** — shared user-input handling for pi
  extensions: command tokenization, dispatch, help and usage.
- **`pi-input/command`: declarative command specs** (`defineCommand`,
  `defineGroup`) — five match kinds (`words`, `word-prefix`, `choice`,
  `fallback`, `bare`), payload slots (including `fixed`/`free`/`glyph` choice
  options), `--`-separated flags with exclusive sets, a freeform tail, `--help`
  at every tier, and path-typed handler dispatch (`Handlers`) whose leaf-path
  union derives from rule ids. Rules are checked by role: a family rule (`sub`)
  never runs, a `bare` rule answers empty input, and a payload field on either
  is a type error at the authoring site; `SubRule`, `BareRule` and `LeafRule`
  are exported.
- **`route` and `dispatch`: routing is pure and notices stay caller-owned** —
  error routes carry the rejecting site's route path and grammar form, so a
  wording override can rebuild the pointer and the usage sentence. `renderRoute`
  renders help and error notices by default; `helpText`, `usageLine`, `pointer`
  and `describeCommand` expose the same spec-derived surfaces, with addresses
  and grammar derived from the typed match (so pointers and usage lines route
  back) and caller-owned summaries, details, notes and flag descriptions;
  `reservedLiterals` exposes the tree-scoped reserved vocabulary. Renderer and
  notice-route paths are type-checked (`CommandNodePaths`), so a mistyped path
  literal fails to compile.
- **`argumentCompletions(command, suppliers?)`** — branch selectors, choice
  options, declared flags and `--help` complete themselves from the spec;
  suppliers are keyed by leaf-rule path (`CompletionSuppliers`) and answer only
  free-form payload positions, with every emitted value the completed line so
  far.
- **Declaration-time validation and the quote-aware tokenizer** — structural
  invariants throw at `defineCommand`; argument text is split and unquoted with
  pi's command-argument grammar.
