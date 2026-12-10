# Changelog

## [Unreleased]

### Added

- `pi-input/command`: a declarative spec (`defineCommand`) becomes dispatch,
  help, usage, menus and error pointers — four match kinds (`words`,
  `word-prefix`, `fallback`, `bare`), the `--` flag invariant with required
  `=value` syntax and per-rule resolution, closed verb slots (`then` with
  optional subjects), `--help` at every tier, and path-typed handler dispatch
  (`Handlers`) whose leaf-path union is derived from rule ids. Error routes
  carry the rejecting level's route path and a grammar `form` — the rejecting
  rule's, or the level's for `unknown-input` and `unknown-flag` — so callers
  overriding the wording can rebuild both the pointer and the usage sentence.
- The spec-derived renderers (`helpText`, `usageLine`, `menuLines`, `pointer`,
  `describe`, `reservedLiterals`): every rendered string derives from the typed
  match, not the rule id, so error pointers, usage lines and menu entries route
  back when typed, and `pointer` rejects a path no route can have.
- `argumentCompletions(command, suppliers?)` — the argument-completion callback
  for pi's `/command` machinery, derived from the spec: branch selectors, `then`
  enums, declared flags and `--help` complete themselves, and only free-form
  payload positions need suppliers. Suppliers are keyed by leaf-rule path
  (`CompletionSuppliers`, typed like `Handlers`) and receive the stripped
  partial plus a `CompletionSlot` (`position`, `words`, `flags`); candidates are
  offered only when committing them keeps the line routable, and every emitted
  value is the completed line so far, ready to splice over the prefix pi hands
  the callback. The callback is promise-returning and wires directly onto
  `RegisteredCommand.getArgumentCompletions`.
- The quote-aware tokenizer behind `pi-input/command`: whitespace splitting,
  `"…"`/`'…'` quoting with escape support, unterminated-quote recovery, and
  pi-conformant token shape, pinned in CI by a frozen port of pi's tokenizer and
  a generated exhaustive corpus.
- `defineCommand` asserts the structural invariants routing and rendering rely
  on and throws at declaration time: unique ids and selector words shaped for
  path joining and address rendering, a `fallback` declared last and unique per
  level, `sub` only on a `words` match, payload room for the rule's subject and
  `then` slot, and no declared field the rule's shape never reads. Nested
  violations name their route path.
