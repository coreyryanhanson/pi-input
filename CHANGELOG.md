# Changelog

## [Unreleased]

### Added

- `pi-input/command`: a declarative spec (`defineCommand`, with `defineGroup`
  declaring a sub under the same const-generic guarantee) becomes dispatch,
  help, usage, menus and error pointers — four match kinds (`words`,
  `word-prefix`, `fallback`, `bare`), the `--` flag invariant with required
  `=value` syntax and per-rule resolution, payload slots (`slots`, the exported
  `Slot` type — `word` and `choice` kinds with declared requiredness; an
  unfilled required slot refuses with the `missing` reason quoting the rule's
  grammar, `arity` is over-supply only, and the two keep distinct default
  sentences so a wording override never labels a missing word “too many
  arguments”), `--help` at every tier, and path-typed handler dispatch
  (`Handlers`) whose leaf-path union is derived from rule ids. Error routes
  carry the rejecting site's route path and a grammar `form` — the rejecting
  rule's, or the level's when no rule claimed the line — so callers overriding
  the wording can rebuild both the pointer and the usage sentence. The
  unknown-flag default message names the sibling rules whose addresses accept
  the offending token (up to three, each listed address accepting the token when
  typed back); past three it points at the level's help block.
- The spec-derived renderers (`helpText`, `usageLine`, `menuLines`, `pointer`,
  `describeCommand`, `reservedLiterals`): every rendered string derives from the
  typed match, not the rule id, so error pointers, usage lines and menu entries
  route back when typed, and `pointer` rejects a path no route can have.
- `argumentCompletions(command, suppliers?)` — the argument-completion callback
  for pi's `/command` machinery, derived from the spec: branch selectors,
  choice-slot options, declared flags and `--help` complete themselves, and only
  free-form payload positions need suppliers. Suppliers are keyed by leaf-rule
  path (`CompletionSuppliers`, typed like `Handlers`) and receive the stripped
  partial plus a `CompletionSlot` (`position`, `words`, `flags`, and `name` when
  the filled position reads a declared word slot); candidates are offered only
  when committing them keeps the line routable, and every emitted value is the
  completed line so far, ready to splice over the prefix pi hands the callback.
  The callback is promise-returning and wires directly onto
  `RegisteredCommand.getArgumentCompletions`.
- The quote-aware tokenizer behind `pi-input/command`: whitespace splitting,
  `"…"`/`'…'` quoting with escape support, unterminated-quote recovery, and
  pi-conformant token shape, pinned in CI by a frozen port of pi's tokenizer and
  a generated exhaustive corpus.
- `defineCommand` asserts the structural invariants routing and rendering rely
  on and throws at declaration time: unique ids and selector words shaped for
  path joining and address rendering, a `fallback` declared last and unique per
  level, `sub` only on a `words` match, the slot invariants (required slots a
  prefix, a choice slot last and single per rule, word-slot `name` hygiene, a
  word-prefix rule's required head word), no declared field the rule's shape
  never reads, an empty flag name (a bare `--` would resolve as the flag and the
  amputation would silently strip it), a bool flag named `help` (a bare `--help`
  token is a help request before flags resolve, so the flag is unreachable), a
  `--`-prefixed choice option (no payload word can equal it), a fallback whose
  first slot is a choice (the level's first token is claim territory and the
  completer offers that position through the supplier map alone, so the options
  would be invisible at best — declare the verbs as words rules), and an empty
  freeform label (it would read as an undeclared field). Nested violations name
  their route path.
- Reserved-word refusal at addressing time: a spec word captured in an
  unprefixed supplier slot is refused before any handler runs with a new
  `"reserved"` error reason (the `ErrorReason` union gains one member; the
  default wording is `unknown-input`'s, `reason` carries the distinction).
  Completions keep offering in the exempt slots, so a toolset named like a
  command word stays suggested and addressable.
- The `freeform` field on a rule (`freeform: { label }`): the raw remainder of
  the line after a fixed `--` separator becomes one declared text field — raw
  and literal (interior whitespace preserved, quotes and backslashes data, never
  re-tokenized into slots), flag-free inside (`--help` in the tail is text),
  rendered `… [-- <label>]` in usage lines, help and error forms. Declarable on
  `words`, `word-prefix`, `fallback` and `bare` rules — a `bare` rule declaring
  it is what makes the sole-word shape `/cmd -- body` route. Runs carry the tail
  as the handler input's `text` field (`undefined` without the separator, `""`
  when committed but empty); requiredness is the handler's. Argument completions
  fall silent past a committed separator — no candidate, including no file-path
  fallback, leaks into tail text. A `--` on a rule that does not declare
  `freeform` refuses with the `Unknown flag --.` sentence and the distinct
  `unclaimed-tail` reason at the site where the head terminates (a run's site,
  else the epilogue's level site); a `--help` only after the separator is tail
  text, so such a line refuses unless the rule declares `freeform`, where it
  runs with `text: "--help"`.
- The slot-derived help grammar: a rule's `Usage:` line renders its declared
  `slots` (`<name>` / `[<name>]` for word slots, `<a | b>` / `[a | b]` for
  choice slots, a word-prefix rule's slot 0 glued to the glyph), so a rule's
  help text and its routing cannot drift. Declared flags render in the `Flags:`
  block, never in the grammar; a word slot may declare `requires: N` to nest
  inside the preceding optional's brackets (`[<domain> [<name>]]`), render only
  — positional binding already guarantees the dependency.
