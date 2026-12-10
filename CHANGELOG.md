# Changelog

## [Unreleased]

### Added

- `argumentCompletions(command, suppliers?)` — the argument-completion callback
  for pi's `/command` machinery, derived from the spec: branch selectors, `then`
  enums, declared flags and `--help` complete themselves, and only free-form
  payload positions need suppliers. Free-form suppliers are keyed by leaf-rule
  path (`CompletionSuppliers`, typed like `Handlers`) and receive the stripped
  partial plus a `CompletionSlot` (`position`, `words`, `flags`); candidates
  pass through unfiltered — filtering is the vocabulary owner's job — and every
  emitted value is the completed line so far, ready to splice over the prefix pi
  hands the callback. The callback is promise-returning and wires directly onto
  `RegisteredCommand.getArgumentCompletions`.
- `defineCommand` rejects specs declaring fields their rule's shape never reads
  — `flags`/`then`/`subject`/`maxPositional`/`details` on a rule carrying `sub`,
  payload fields on a `bare` rule, a `then` slot without `args` or with an empty
  `enum`, `subject` without `then`, and misspelled field names — which would
  otherwise be silently ignored at run time. Nested violations name their route
  path.
- Rendered display text derives from the typed match, not the rule id: bare and
  fallback rules render as their level's address, a word-prefix rule as its
  prefix (usage via its `args` grammar), so every error pointer, usage line and
  menu entry routes back when typed. Rule ids stay internal identity (handler
  keys, route paths).
- `unknown-flag` is diagnosed before unknown-input at every level: flags carried
  into a level where no rule matched report `unknown-flag` (naming the flag)
  instead of the generic unknown-input error, and the unknown-input message uses
  the standard pointer wording (`Unknown input for /web. See: /web --help.`).
- `pointer` resolves its path against the spec like the other renderers: a
  malformed path throws instead of rendering a pointer to a nonexistent route.
- `defineCommand` validates the structural invariants routing relies on and
  throws at declaration time: id shape (non-empty, no `/` or whitespace), a
  `fallback` declared last and unique per level, a unique `bare` rule per level,
  `sub` only on a `words` match, and payload room for the rule's subject and
  `then` slot — specs the router could not honor would fail silently (dead
  rules, unreachable handlers) or crash in the help path.
- Added the `pi-input/command` router: a declarative spec (`defineCommand`)
  becomes dispatch, help, usage, menus and error pointers — four match kinds
  (`words`, `word-prefix`, `fallback`, `bare`), the `--` flag invariant with
  required `=value` syntax and per-rule resolution, closed verb slots (`then`
  with optional subjects), `--help` at every tier, the renderers (`helpText`,
  `usageLine`, `menuLines`, `pointer`, `describe`), `reservedLiterals`, and
  path-typed handler dispatch (`Handlers`) whose leaf-path union is derived from
  rule ids, and error routes that carry the rejecting level's route path.
- Added the quote-aware tokenizer behind `pi-input/command`: whitespace
  splitting, `"…"`/`'…'` quoting with escape support, unterminated-quote
  recovery, and pi-conformant token shape, pinned by the fixture table ported
  from pi's `parseCommandArgs` tests.
