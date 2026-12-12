# pi-input — structured slots: the pre-migration rule-shape refactor

> Status: **Phase 0 is implemented.** The shape lives in `src/command/spec.ts`
> and is documented in `README.md`; the tests are the executable record of §11;
> git history holds the full original of this document. What remains here is
> what Phases 1–5 of [PLAN-pi-input-migration.md](PLAN-pi-input-migration.md)
> still need: the binding shape decisions (§2), the consumer-visible deltas to
> price (§4), the §8 coverage table, the reopen path (§9 item 7), and the
> deferred-capability ledger (§10). Section numbers are unchanged so the
> migration plan's cross-references stay valid.

## 1. Decision and sequencing

Done: the reshape ran inside pi-input before Phase 1 and before the first
publish; no consumer was touched. Snapshot capture in the four consumers, then
Phases 1–4, then the Phase 5 publish — one shape has ever shipped.

## 2. The shape

The interface (`Slot` union: `word` / `choice`, each with `optional` and, on
`word`, `requires`; `Rule.slots?` replacing `args`/`subject`/`then`/
`maxPositional`) is defined in `src/command/spec.ts` and documented in
`README.md`; `Route`, `Handler`, `Handlers`, `CommandPaths` and the rest of the
spec types are unchanged. `ErrorReason` gains `missing` (under-supply); `arity`
is over-supply only.

### 2.1 What the slot list replaced

`args` → the derived grammar; `maxPositional` → `slots.length`; `subject` → slot
order; `then: { enum, optional }` → a `choice` slot; requiredness in the `args`
prose → `optional` per slot.

### 2.2 Two deliberate narrowings (binding)

- **A choice slot must be the last slot**, and a rule declares at most one. An
  _optional_ choice anywhere but last is unrepresentable: a positional slot
  cannot be skipped, and nothing in the line distinguishes a taken optional verb
  from the next slot's data. Choice-last is what let the router drop its dynamic
  moving-slot reading; every consumer grammar already has the choice last.
  Relaxing later is a `validate` rule removal plus one judge case — a narrowing,
  not a lock-in.
- **`freeform` stays a field, not a slot.** The tail is the raw text after a
  `--` separator, never positional, never matched; folding it into the slot list
  would force a filter at every positional seam and buy nothing.

### 2.3 Word-prefix rules

The glyph-selected token is payload index 0 with the prefix stripped, and
`slots[0]` describes it (`+paint` →
`slots: [{ kind: "word", name: "toolset" }, …]`); rendering glues slot 0 to the
glyph (`+<toolset>`). The empty-subject refusal and the reserved-word exemption
are unchanged.

## 3. Derivation: the grammar rendered from the spec

Implemented in `derive.ts` (`grammarOf`, `formOf`); the render table and rules
are documented in `README.md`. Two decisions stay binding:

- **Flags do not enter the grammar.** `Usage:` lines carry positional grammar
  only; declared flags render in the `Flags:` block. Hand-written grammars
  claimed exclusivities the router never enforced (`[--chromium|--firefox]`); a
  flag named twice is the duplication this refactor deleted.
- **Level usage stays declared.** `Group.usage` is hand-written pipe-order
  prose; deriving it is out of scope.

## 4. Consumer-visible deltas to price

Routing internals are settled and tested; what the migration phases must price
per consumer:

1. **An unfilled required slot is the router's `missing` refusal** (default
   sentence `expectedFormMessage`) instead of running the handler with short
   `args`. Priced against each repo's required-slot row in the migration plan's
   §4; a `missing` refusal a row does not name is investigated, not absorbed.
2. **A reserved enum word in an earlier slot refuses as `reserved` at a partial
   line** where the dynamic index once exempted it. No consumer declares that
   shape; only pi-input's own suite repriced it.

## 5. Declaration-time invariants

Implemented in `validate.ts`; each numbered rule is enforced and tested.

## 6. Completion contract

`CompletionSlot` gained the optional `name` (the declared slot's name), typed
under `exactOptionalPropertyTypes` so it is omitted, never `undefined`.
Suppliers keep working on `position` alone.

## 7. Public-surface deltas

`+Slot`, `-RuleThen`, `missing` in `ErrorReason`, `arity` over-supply only;
renderer signatures unchanged; nothing has shipped, so none of it is breaking.

## 8. Coverage proof against the four consumers

Every grammar form the consumers declare today, and the slot list that renders
it. Sources: the migration plan's §7/§8.1/§13 sketches and the in-tree fixtures
built from consumer source. **This is the translation key for Phases 1–4:
translate each sketch rule through this table as it migrates.**

| consumer grammar                                                   | declaration                                                                | rendered                                                                                                                                            |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `all on \| off`                                                    | `words` + `[{choice: [on, off]}]`                                          | `all <on \| off>`                                                                                                                                   |
| `+<toolset> [on \| off]`                                           | `word-prefix` + `[{word: toolset}, {choice: [on, off], optional}]`         | `+<toolset> [on \| off]`                                                                                                                            |
| `group <name> [edit \| remove]`                                    | `fallback` + `[{word: name}, {choice: [edit, remove], optional}]`          | `group <name> [edit \| remove]`                                                                                                                     |
| `<name> [on \| off]`                                               | `fallback` + same slots as above                                           | `<name> [on \| off]`                                                                                                                                |
| `/web install [chromium \| firefox]`                               | `words` + `[{choice: [chromium, firefox], optional}]`                      | `install [chromium \| firefox]` — transitional: Phase 3 replaces it with `--chromium`/`--firefox` flags (portal edits 1 and 6 drop the choice slot) |
| `<name> on \| off` (required choice behind a required word)        | `fallback` + `[{word: name}, {choice: [on, off]}]`                         | `<name> <on \| off>`                                                                                                                                |
| `/kb tools [read \| write \| off]`                                 | `words` + `[{choice: [read, write, off], optional}]`                       | `tools [read \| write \| off]` — bare `/kb tools` runs (the tool-state print); the verbs reserve tree-wide (finding 6)                              |
| `<domain> [guide]`                                                 | `words` + `[{word: domain}, {word: guide, optional}]`                      | `<domain> [<guide>]`                                                                                                                                |
| `<domain> <spec>`                                                  | `words` + `[{word: domain}, {word: spec}]`                                 | `<domain> <spec>` — variadic today (`parts.slice(2).join(" ")`); the quoting change is priced in the migration plan's §4 host row                   |
| `<domain> [grant]` (host oauth plain arm)                          | `fallback` + `[{word: domain}, {word: grant, optional}]`                   | `<domain> [<grant>]`                                                                                                                                |
| `[file]`, `[domain]`, `<name>`                                     | one word slot; `optional` for the two bracketed forms                      | `[<file>]`, `[<domain>]`, `<name>`                                                                                                                  |
| `[domain [name]]`                                                  | `[{word: domain, optional}, {word: name, optional, requires: 1}]`          | `[<domain> [<name>]]`                                                                                                                               |
| tbox `solo`/`focus` target (`<group> \| +<toolset>`)               | `fallback` + `[{word: target}]` (payload-position `+` stays handler-owned) | `solo <target>` — the union display is priced                                                                                                       |
| menu-echo fallback (room without grammar; renders nothing today)   | `fallback` + `[{word: verb}]`                                              | `<verb>` (new text, priced)                                                                                                                         |
| `[--chromium \| --firefox]`, `[--delete]`, `[--force]`, `[--flat]` | `flags` only, grammar positional                                           | `Flags: --chromium, --firefox`                                                                                                                      |
| `list \| clear [--confirm] \| …`                                   | `Group.usage`, unchanged                                                   | unchanged                                                                                                                                           |
| `xx<toolset>` (glyph fixture)                                      | `word-prefix` + `[{word: toolset}]`                                        | `xx<toolset>`                                                                                                                                       |

Findings the table encodes:

1. `[domain [name]]` is the single nested-optional form in the consumers; it is
   declared structurally — `requires: 1` on the second word slot — so the
   rendered grammar derives from the slot list and cannot disagree with it (no
   `form` override exists).
2. Flags-in-grammar is discarded, per §3: the hand-written strings claimed an
   exclusivity (`[--chromium|--firefox]`) the spec never declares and the router
   never enforces. The `Flags:` block states what routing accepts.
3. Metavar presence is **declared** (`optional`), not inferred from the match
   kind. Cosmetic deltas the consumers will see, each priced: `<guide>` for
   `[guide]` — the brackets are now real — `<on \| off>` for a required choice,
   `on \| off` spaced for `on\|off` in every optional choice, `[<file>]`,
   `[<domain>]` and `[<grant>]` for `[file]`, `[domain]` and `[grant]`, and the
   dropped `[flags]` from `oauth init`.
4. The menu-echo fallback — a terminal `fallback` with room but no grammar
   today, rendering nothing in usage — declares one required `word` slot
   (required because a fallback fires only with words remaining), and its name
   is the convention **`verb`** in every consumer: slot names are user-visible,
   so per-repo spellings would render four different metavars for the same idea.
   The derived `<verb>` where today's usage line shows nothing is a priced
   grammar delta — suppressing it would leave the idiom's accepted input
   unstated in help.
5. tbox's `solo` and `focus` targets are one payload union today
   (`<group> | +<toolset>`, `SOLO_USAGE`/`FOCUS_USAGE`); routing keeps
   payload-position `+` handler-owned (migration §13.1), so the fallback
   declares one required `word` slot named **`target`** and renders
   `solo <target>`. The named union display is a priced grammar delta — the same
   suppression trade as finding 4.
6. `/kb tools [read \| write \| off]` (gnubrain) is a `words` rule with an
   optional choice: bare `/kb tools` runs (the tool-state print), a verb sets
   the state, a wrong one dies as `enum` — today's `TOOLS_USAGE` refusal class.
   The declaration reserves `read`, `write` and `off` tree-wide, so
   `/kb read on` — a KB named `read` — becomes the `reserved` refusal. That
   reservation is shape-independent, so its pricing home is the migration plan's
   §4 gnubrain row, not a slots delta.

## 9. Amendments to the migration plan

All seven were applied to the migration plan before Phase 1; only item 7 is
still operative, so only it is retained:

**Item 7 — a fired tbox checkpoint reopens Phase 0** — pi-input is editable
again, the spec gains the missing capability, Phase 1 re-runs from its snapshot,
and the checkpoint re-evaluates. One reopen is the expected bound; a second
firing is a rework signal for this plan, not another loop.

## 10. Deferred — additive, each priced when a consumer asks

- **per-slot descriptions** — optional field on the slot arms plus an
  `Arguments:` section in `helpText`'s leaf block; no consumer has per-parameter
  prose today.
- **typed slots (`int`, `parse`)** — `CommandArgs<C>` derived from `slots` and a
  third `Handler` type parameter; zero consumers have numeric arguments.
- **flag descriptions** — the prose home, so no phase stalls on it: tbox's
  grouped flag prose (`LIST_HELP`'s Views/Filters blocks) and host's per-flag
  lines (`verify`'s `--force`, …) re-home into each rule's `details` as its
  phase migrates — `details` already renders above the `Flags:` block — and the
  `Flags:` line stays a name list, group headings staying prose (consistent with
  §3's flags-in-grammar discard). A typed flag→text field is priced only when a
  consumer asks.
- **variable arity (list of files)** — `spread: "one" | "many"` on the last word
  slot: `positionalRoom` → `Infinity`, minimum 1 for `"one"`, supplier
  identified by slot `name`. Mutually exclusive with a `choice` (both are
  last-slot-only), and `"one"` makes the slot required.
- **nested optionals as structure** — `requires: depth` on a word slot and a
  bracket fold in `grammarOf`; landed in Phase 0 (it replaced the `form`
  override, which no longer exists).
- **derived level `usage`** — pipe-order composition over a group's rules;
  deferred as taste, not structure.

No slot field is precluded by the shape: adding one is an edit to a single arm.
Structural limits, accepted: a choice must be last, a spread must be last, one
freeform tail, positional payload never inherits from a level. Variadic non-last
words (`copy <src…> <dst>`) are not declarable; the handler can still bind
`args.at(-1)`.

## 11. Tests

The command, completions and fixtures suites live in the slot shape
(`helpers.ts` shared with them): an unfilled required slot refuses as `missing`,
over-supply as `arity`, and a reserved word captured in a positional slot as
`reserved`. The derivation table, the flag invariant, the required-prefix and
static-exemption routes, and the suite-equivalence consumer rows pin the shape;
`helpers.ts` derives the liveness probe depth from the spec.

## 12. Edit order inside pi-input

Landed; git history holds the order.

## 13. Gates

The gate list for every later phase: `npm test`, `npx tsc --noEmit`,
`npm run lint`, `npm run fmt:check`, `npm run lint:md`.

## 14. Out of scope

Unchanged: consumer edits and the publish, `./ui`, everything in §10, and the
flag invariant, freeform `--` contract, reserved-word exclusion and
route/renderer structure.
