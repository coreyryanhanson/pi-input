# AGENTS.md

Shared library for pi extensions (`/root/pi-input`), published to npm as
`pi-input`. Sibling of `pi-tool-masking`; never a dependency of it in either
direction.

Scope is settled. The package ships `./command`, with the tokenizer shared
internally from `src/internal/parse.ts` (no exports-map entry). The contracts
are `README.md`'s.

The package's seam is **user input**: everything that turns what the user typed
or selected into structured data a handler can act on — tokenizing, dispatch,
help, pickers. Input-side interpretation is in seam. Output-side rendering is
only a deterministic default generalized from the spec — never bespoke prose.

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
- **Docs ownership:** root `README.md` answers what the package is, how to
  install and wire it, a complete quickstart, the authoring vocabulary needed to
  declare a working command, and an index of exports; examples and recipes live
  there. It states guarantees as short invariants and links to the reference for
  behavior at edges; it does not reproduce tie-breaking order, exemption
  matrices, refusal lists, or corner cases. `src/command/README.md` owns exact
  edge behavior: if a rule needs more than a sentence in root, it belongs there.
- No root barrel: consumers import a subpath (`pi-input/command`; `pi-input/ui`
  once it lands).
- Never a dependency between `pi-input` and `pi-tool-masking` in either
  direction.
- No upstream requests: pi aims to be minimal. Use its primitives as the floor
  and extend them locally.

## Where common libraries can be found

| Path                      | What's there                                                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `/root/pi`                | pi monorepo checkout — `parseCommandArgs` (`packages/coding-agent/src/core/prompt-templates.ts`), `getAgentDir()`, `SettingsManager` |
| `/root/pi-lean-dimension` | pi-lean-portal / pi-lean-host packages (portal + host consumers)                                                                     |
| `/root/masking`           | pi-tool-masking and pi-tbox                                                                                                          |
| `/root/kb/gnubrain`       | gnubrain consumer                                                                                                                    |
