# Changelog

## [Unreleased]

### Added

- `pi-input/command`: a declarative spec (`defineCommand`, with `defineGroup`
  declaring a sub under the same const-generic guarantee) becomes dispatch,
  help, usage, menus and error pointers — four match kinds (`words`,
  `word-prefix`, `fallback`, `bare`), the `--` flag invariant with required
  `=value` syntax and per-rule resolution, closed verb slots (`then` with
  optional subjects), `--help` at every tier, and path-typed handler dispatch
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
  `then` slot, no declared field the rule's shape never reads, an empty flag
  name (a bare `--` would resolve as the flag and the amputation would silently
  strip it), a bool flag named `help` (a bare `--help` token is a help request
  before flags resolve, so the flag is unreachable), a `--`-prefixed `then`
  value (no payload word can equal it), and an empty freeform label (it would
  read as an undeclared field). Nested violations name their route path.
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
