# Changelog

## [Unreleased]

- Added the quote-aware command tokenizer (`parseCommand`) that backs
  `pi-input/command`: whitespace splitting, `"…"`/`'…'` quoting with escape
  support, unterminated-quote recovery, and pi-conformant token shape, pinned by
  the fixture table ported from pi's `parseCommandArgs` tests.
- Scaffolded the package: exports map, strict tsconfig, vitest, and the
  `node-repo-tooling` toolchain (synced configs and pre-commit hook, exact tool
  pins, shared CI caller, central release flow).
