# Changelog

## [Unreleased]

- Added the `pi-input/command` router: a declarative spec (`defineCommand`)
  becomes dispatch, help, usage, menus and error pointers — four match kinds
  (`words`, `word-prefix`, `fallback`, `bare`), the `--` flag invariant with
  required `=value` syntax and per-rule resolution, closed verb slots (`then`
  with optional subjects), `--help` at every tier, the renderers (`helpText`,
  `usageLine`, `menuLines`, `pointer`, `describe`), `reservedLiterals`, and
  path-typed handler dispatch (`Handlers`) whose leaf-path union is derived from
  rule ids. Pinned by an engine test matrix and the no-lock-in fixtures encoding
  pi-lean-host's `/api` grammar (oauth plain arm + init's ten value flags,
  bootstrap) and pi-tbox's `/tbox defaults` sub (`--global` on the write-scoped
  subcommands only).
- Added the quote-aware command tokenizer (`parseCommand`) that backs
  `pi-input/command`: whitespace splitting, `"…"`/`'…'` quoting with escape
  support, unterminated-quote recovery, and pi-conformant token shape, pinned by
  the fixture table ported from pi's `parseCommandArgs` tests.
- Scaffolded the package: exports map, strict tsconfig, vitest, and the
  `node-repo-tooling` toolchain (synced configs and pre-commit hook, exact tool
  pins, shared CI caller, central release flow).
