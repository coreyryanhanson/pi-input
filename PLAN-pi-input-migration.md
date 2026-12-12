# pi-input — consumer migration plan (Phases 1–5)

> Self-contained execution plan for the four consumer migrations and the `0.1.0`
> publish; it carries everything needed to run them.

## 1. Current state

`pi-input` (`/root/pi-input`) is complete for `0.1.0` and exports only
`./command` (no root barrel, no `./parse` entry); its gates are green
(`npm test`, `npx tsc --noEmit`, lint, format). Executable spec fixtures for
`/api` and `/tbox defaults` live in `__tests__/fixtures.test.ts` — written from
consumer source, they are the working reference for the host and tbox specs in
Phases 1–2.

**Phase 0 supersedes the rule shape.**
[PLAN-pi-input-slots.md](PLAN-pi-input-slots.md) reworks the shape before Phase
1 (slots replace `args`/`subject`/`then`/`maxPositional`, and `--help` grammar
is derived), so every phase below is executed against that shape. Where this
document spells a rule with the old fields, the §7/§8.1/§13 sketches are the
**grammar reference** for each consumer — they say what to declare, not how —
and translate per the slots plan's §8 coverage table.

Consumers do **not** consume a published version during these phases: each
installs `pi-input` via a local file link to `/root/pi-input` (the
codevelop-with-links workflow `pi-tool-masking` uses). The linked copy tracks
every edit, so the API can still be reshaped during a migration without version
churn. `0.1.0` is published only after all four migrations survive (Phase 5).

## 2. Rules for every phase (read before touching a consumer)

1. **Behavior changes are closed sets.** After a migration, the diff of
   user-visible output against the pre-migration snapshot must equal that repo's
   row in §4 and nothing else. Any other mismatch means the migration (or the
   spec) is wrong — investigate before proceeding, never silently absorb a diff.
   The closed set is routing and menu/help **structure**; grammar text produced
   by slot derivation (bracketing, dropped flags-in-grammar, the echo fallback's
   rendered `<verb>`, the solo/focus union display collapsed to `<target>`) is
   priced changelog deltas, not failures. Required-slot refusals (`missing`, the
   slots plan's §4) are priced where the repo's row names them — each row lists
   the invocations that gain one — and a refusal the row does not name is
   investigated like any other mismatch. The one declared exception remains a
   rule that keeps a hand-written `form`.
2. **Snapshot before editing.** Capture today's real output for the invocation
   matrix named in each phase before changing anything. The snapshot is the
   acceptance oracle for rule 1. While capturing, confirm the row's
   required-slot-refusal list against the handlers' actual bounds — every matrix
   invocation that today reaches a handler with fewer words than the sketch's
   required prefix — and extend the row before diffing.
3. **Family-granular migration.** A command family routes through the spec only
   when all of its sub-levels migrate together. There is no `raw`/`rest` escape
   hatch; handlers receive structured `args`/`flags`, plus the single `text`
   field of a declared freeform tail (README, "Freeform tail") — a declared
   field with declared grammar, not a catch-all.
4. **Vocabulary stays caller-owned.** Error and notice wording lives in the
   consumer; the shared library owns structure only (pointers, usage lines,
   `reason` codes, `level`). Where §4 renames or generalizes a message, that is
   an accepted change to record in the changelog, not a license to rewrite
   surrounding prose.
5. **Consumer compile flags are load-bearing.** Consumers compile `pi-input`
   source with their own `tsc` under `exactOptionalPropertyTypes` +
   `noUncheckedIndexedAccess`. Do not weaken consumer tsconfigs to absorb
   migration errors. Optional spec fields are omitted, never passed as
   `undefined`.
6. **TypeScript precondition.** Every consumer bumps to TS `^7.0.2` or newer
   **before** its migration phase begins, as a standalone chore. Errors surfaced
   by the bump are fixed in the consumer repo first, not absorbed into the
   migration PR. (`pi-lean-dimension` sits on `^6.0.3` — a scaffold artifact,
   not a pin — and bumps first, ahead of Phases 2–3.)
7. **Do not edit `pi-input` mid-phase.** If a migration appears to need a new
   spec field, stop and report instead of patching the consumer around it. The
   one sanctioned checkpoint is after Phase 1 (tbox), per §6; when it fires,
   Phase 0 reopens per the slots plan's §9 item 7 rather than the phase
   stalling. The exception is that phase's fixture-mirror update in pi-input (§9
   edit 6): a test re-spelled to the consumer's migrated grammar is not a spec
   change.
8. **Gates are exact.** Run each phase's gate list in full. A phase is not done
   until its existing tests pass with only §4's changes.
9. **Changelog every user-visible change**, phrased under the §4 column named
   for the repo (`Added` / `Changed` / `Fixed`).
10. **No dependency between `pi-input` and `pi-tool-masking`** in either
    direction, and no new runtime dependencies anywhere: `pi-input` is stdlib
    plus pi peers only, consumers add nothing for this migration — one
    exception, the type-only `@earendil-works/pi-tui` peer that completions
    wiring requires.
11. **Scope guards.** `./ui` (pickers, `0.2.0`) stays out of scope: no `0.1.0`
    handler may depend on it, and consumers keep their local pickers. No
    upstream requests: pi's primitives are the floor, extended locally, never
    waited on. README tables stay manually synced (no generator).
12. **Completions ride every migration phase.** Each consumer wires
    `argumentCompletions` with real suppliers in its own phase, and gates the
    wiring with a consumer-side test asserting exact `value`/`label` lists for
    three prefixes per family — a bare position, a descended one, one
    flag-bearing. That test is the acceptance oracle for the wiring: the helper
    is pure, so the test needs no TUI, while rule 1's output-diff snapshot
    cannot see a TUI popup and would pass broken wiring unnoticed.

## 3. The contracts

### 3.1 Tokenizer (`src/command/parse.ts`, internal)

```ts
tokenize(raw: string): string[]; // internal to pi-input/command; no exports-map entry
```

- Whitespace delimits tokens; `"…"` and `'…'` quoting makes inner whitespace
  significant; a backslash immediately before the enclosing quote character
  escapes that quote (`"say \"hi\""` → `say "hi"`), and every other backslash,
  inside or outside quotes, is literal (`"C:\dir\file"` keeps its backslashes);
  quotes open only at token start, so `it's` stays whole.
- Unterminated quotes **recover**: the quote becomes literal text and the space
  still splits.
- Quotes never open mid-token, so a value cannot be quoted: `--code="a b"` is
  the value `"a` plus a stray positional `b"`.
- No `verb`/`args` split: the first token is matched like any word at the
  command's root level.
- Empty or whitespace-only input yields `[]`.

Measured grammar (conforms to pi's parser):

| input                                  | tokens                                         |
| -------------------------------------- | ---------------------------------------------- |
| `cookies import "/tmp/my cookies.txt"` | `["cookies", "import", "/tmp/my cookies.txt"]` |
| `"on" off`                             | `["on", "off"]`                                |
| `"a b` (unterminated)                  | `['"a', "b"]`                                  |
| `"a""b"`                               | `['a"b"']`                                     |
| `"C:\dir\file"`                        | `["C:\dir\file"]`                              |
| `"C:\"`                                | `['"C:\"']` (recovery keeps the text verbatim) |
| `"say \"hi\""`                         | `["say \"hi\""]`                               |
| `it's`                                 | `["it's"]`                                     |
| `a ""`                                 | `["a", ""]`                                    |

Conformance rule: for every input, `tokenize(raw)` deep-equals pi's
`parseCommandArgs(raw)` — including empty input, where both return `[]`. pi is
not a dependency and its exports map blocks deep imports, so parity is pinned in
CI by the frozen port of pi's tokenizer and the generated corpus in
`__tests__/parse.test.ts`; live comparison against pi itself stays out-of-band.

Consequence every consumer inherits: quote-stripping. Any payload that today's
splitters keep verbatim loses its matched surrounding quotes (`name "my kb"`
arrives as `my kb`, not `"my kb"`). Portal's row in §4 is the user-visible case;
host, tbox and gnubrain payloads ride the same change.

### 3.2 Spec API (`src/command/index.ts`)

The interface block below is superseded for **field spelling** by
[PLAN-pi-input-slots.md](PLAN-pi-input-slots.md) §2 (`slots` + `form` replace
`args`, `subject`, `then`, `maxPositional`). Its semantics all stand: match
kinds, the flag invariant, the freeform tail, routing, the handler contract and
renderer tiers. The old-field mentions in the Routing, Help renderers, Reserved
words and Enum slots sections below read under the same supersession.

```ts
type Match =
	| { kind: "words"; word: string } // this selector word, then up to maxPositional more (a sub is the multi-word mechanism)
	| { kind: "word-prefix"; prefix: string } // next word begins with prefix, e.g. "+"
	| { kind: "fallback" } // anything left at this level (after ≥1 word); with no fallback declared, unmatched words are an error
	| { kind: "bare" }; // zero words remain at this level

interface Rule {
	id: string;
	match: Match;
	args?: string; // grammar for help, e.g. "<domain> [guide]"
	summary?: string;
	details?: readonly string[];
	flags?: { known?: readonly string[]; values?: readonly string[] }; // known: bare bool flags; values: flags that require `--name=value`
	maxPositional?: number; // default 0; payload words allowed after `words`
	subject?: boolean; // the first payload word is a free-form subject; the enum slot, when present, follows it
	then?: { enum: readonly string[]; optional?: boolean }; // closed verb slot: validates the payload word after the subject (the trailing word when there is no subject)
	freeform?: { label: string }; // raw remainder of the line after `--`; the label is the grammar label rendered as `… [-- <label>]` (README, "Freeform tail")
	sub?: Group; // verb family nested under this rule (may end in a fallback)
}

interface Group {
	// the shape a rule's `sub` shares with the root: routing, help and reserved
	// literals read it; only the root carries a `name`
	usage: string; // grammar only, no "Usage: " prefix
	readonly rules: readonly Rule[];
	readonly notes?: readonly string[];
}

interface Command extends Group {
	name: string; // "tbox" | "api" | "web" | "kb"
}

/** Flag names are without the leading `--`. A bool flag maps to `true`; a
 *  value flag maps to its value without the `=` (`--code=abc` maps to
 *  `abc`). */
type Flags = ReadonlyMap<string, string | true>;
```

### The flag invariant

**Any token starting with `--` is a flag, never a positional or payload — the
one exception is declared, not silent: a freeform tail's contents are literal
text, and its separating `--` token is consumed as structure (README, "Freeform
tail").** Value flags carry their value inline (`--code=abc`), so no token after
a flag can ever be mistaken for a positional or a rule word:

1. Split off a freeform tail at the first `--` token — the separator is
   consumed, never a flag; the tail is set aside (the doom rule below decides
   its fate) — then check `words.includes("--help")` on the head **first**: a
   bare `--help` token in the head is help; a value can only carry the text
   `--help` via `=` (`--code=--help` is a value, not help). Drop those tokens
   before the rest of the pass.
2. A declared bool flag is recognized bare (`--confirm`).
3. A declared value flag must be `--name=value`; a bare `--name` is a
   missing-value error and `--name=` is an empty-value error.
4. Any other token starting with `--` is an unknown-flag error (reason
   `unknown-flag`); `--confirm=true` on a bool flag is likewise unknown.
5. The remainder are positionals.

No escape hatch: no short `-x` flags and no quoting exception — the tokenizer
strips quotes, so `"--x"` is the same token as `--x`. The `--` token is declared
structure, not an escape hatch: a rule that declares a freeform tail terminates
its structured grammar at the first `--` token, and every other `--` token dooms
the line — the refusal renders the `Unknown flag --.` sentence, reason
`unclaimed-tail`, at the site where the head terminates; the head's own judgment
errors win, and a `--help` in the head still renders help at every tier.
Consequences: flags may appear anywhere in the head; a payload token that starts
with `--` is unaddressable and fails loud (`Unknown flag`), never silently
routed as a value — the declared freeform tail is the one place `--`-prefixed
tokens are text, by contract. The invariant binds producers as well: every
emitter of flag syntax — help text, completion nudges, agent-tool hints — emits
the `=` form, so nothing teaches a grammar the router rejects. File paths (the
only realistic `--`-prefixed payload in the consumers) are addressed with the
`./name` convention or an absolute path; profile names cannot begin with `-`
once portal's regex is tightened (Phase 3), and domains and other name-shaped
payloads cannot begin with `-`. No quoting inside a value: quotes open only at
token start, so `--code="a b"` tokenizes as `--code="a` plus `b"` — the value is
everything after the first `=`, quotes included — and `--code="abc"` stores
`"abc"` with literal quotes. A value containing a space is expressible only by
quoting the whole flag token: `"--code=a b"` yields the value `a b`. Multi-word
payloads stay positional words.

The takeover is priced per consumer in §4: a line containing a `--` token
refuses after the migration per the doom rule above; where its pre-migration
outcome differed — a refusing site or reason shift, or a line that did not
refuse before — the row names it.

### Routing

```text
scan → split the token run at the first `--` token: the head is matched, the
       tail is set aside — the separator is consumed at the entry, never
       classified, and the tail never enters matching
     → note `--help` in the head (drop the token, remember the request)
     → ordered word match on the head's words
        → a remembered help request renders the deepest matched block — root
          usage, a sub's family block, or a matched rule's usage/`details`
          block — and stops, before flag resolution or arity checks
        → recurse into sub, carrying the separator's presence and the tail; zero
          words left
          at a level runs that level's `bare` rule, else menu/help; words left
          with no match run that level's `fallback`, else the unknown-input
          error (carried flags diagnosed first) → resolve the carried flags
          exactly once, against the rule that runs
        → a line that contained a `--` token refuses (`Unknown flag --.`)
          unless it ends in a freeform run, the head's own judgment error, or
          a head `--help` → Route
```

- There is no flag pass before matching. Flags are carried through recursion and
  resolve exactly once, against the rule that actually runs — the deepest match,
  never an intermediate sub-carrying rule — so `/web cookies remove x --confirm`
  resolves `--confirm` against `remove`'s declared set, not the flag-less
  `cookies` carrier.
- The matcher never sees a `--`-prefixed token: the separator is consumed at the
  entry and the tail is amputated before any rule is consulted. The remaining
  words are still matched to find the **level**, so `/web cookies --help`
  renders the `cookies` block rather than the top-level usage.
- With no words remaining at a level, that level's `bare` rule runs with
  `args: []` — the command's home behavior, not help. Where no `bare` rule is
  declared, the menu renders instead (the root menu at the top level, the family
  block at a sub).
- Flags-only input has zero remaining words and routes exactly like bare input,
  with the flags resolved against the bare rule; where no `bare` rule exists,
  they resolve against an empty declared set, so any flag is an unknown-flag
  error and only flag-free bare input reaches the menu. `--help` never reaches a
  bare rule: it is dropped in step 1, so `/web --help` renders usage even where
  a `bare` rule exists.
- A remembered help request wins over payload words and arity errors:
  `/web cookies import x --help` renders the `import` rule's block and does not
  run.
- Where words remain at a level and no rule matches, that level's `fallback`
  runs; a level with no `fallback` has no implicit outcome — the router returns
  the standard unknown-input error (`Unknown input for /api. See: /api --help.`,
  vocabulary caller-owned); flags present at that level are diagnosed first, as
  the unknown-flag error. A `fallback`'s payload is the unmatched words, bounded
  by its slots like any rule.
- The menu-echo idiom (unknown-subcommand status + menu) is declared, not built
  in: consumers declare a terminal `fallback` rule with one required positional
  word (a `word` slot named `verb`; slots plan §8 finding 4) whose handler
  renders `menuLines()` plus the status lines and the first unmatched word as
  the echo — words beyond it are an arity error.

```ts
type Route<Path = string> =
	| {
			kind: "run";
			path: Path;
			args: string[];
			flags: Flags;
			text: string | undefined;
	  } // `text` is the declared freeform tail: `undefined` unless the line carried `--` and the rule declares `freeform` ("" when the tail is committed but empty)
	| { kind: "help"; path: string; message: string; level: "info" }
	| {
			kind: "error";
			path: string;
			reason: ErrorReason;
			form: string; // the rejecting rule's grammar form, or the level's when no rule claimed the line
			message: string;
			level: "error";
	  };
```

The error arm carries a structural `reason`
(`"unknown-flag" | "unclaimed-tail" | "missing-value" | "empty-value" | "arity" | "missing" | "enum" | "empty-subject" | "unknown-input" | "reserved"`
— `arity` is over-supply, `missing` a short required prefix, the split the slots
plan's §4 makes caller-visible), the rejecting site's route-form `path` (`""` at
the command root; it may name an intermediate level, so it is typed `string`,
not the leaf-path union), and a default-rendered `message`; a consumer may
override the wording per reason without forking the router — the `path` field
rebuilds the pointer for overridden wording and lets dispatch branch per family.
This is also what lets a missing-value error say `use --code=<value>` instead of
a bare refusal. For `unknown-flag`, the default sentence may enumerate the
rejecting level's `words` siblings that accept the offending token
(`resolveFlags(sibling, [token])` succeeds; a `values` declarer counts only for
its `=value` form, a bool declarer never for `--name=value`), up to three, each
listed address itself a routable pointer replacing the trailing one; the
enumeration is sentence-shaped, not carried data — `Route` gains no field, and a
caller overriding the wording chooses its own replacement from the
`path`/`form`/`reason` the `Route` carries (the default `pointer` is exported
for the standard suffix); the sibling enumeration itself is the default
renderer's walk over the spec it already holds, not caller-reproducible without
the matcher internals.

- Rules are evaluated in order; first match wins. A matched `words` rule owns
  the outcome — success or its own arity/flag error — so a failing words rule
  never falls through to a later `fallback`; order is load-bearing for
  `fallback` rules (e.g. `/web profile <name>` runs last and only when no words
  rule matched).
- `match: "words"` is the only verb matcher: the selector word must match
  exactly, and the further words the rule's slots declare become the payload in
  `args`. A rule with no slots (the default) is a closed verb.
- `match: "word-prefix"` matches when the next word starts with `prefix`, e.g.
  the word `+paint` in `/tbox +paint`. The payload is that word with the prefix
  removed (`paint`), followed by any allowed extra words — the prefix is
  stripped once, here, and the stripped word is `args[0]`, described by the
  rule's `slots[0]`. A token that is only the prefix (`/tbox +`) has an empty
  subject and is refused with the rule's own form plus the standard pointer — it
  never reaches the handler as a zero-length subject. The kind covers rule
  position only: a prefix-shaped token passed as payload data
  (`solo +<toolset>`, `focus +<toolset>`) arrives intact and stays handler-owned
  semantics.
- `sub` is used when the next word is a **verb set** worth generating help for
  (`/web cookies`, `/web profile`, `/tbox defaults`, `/kb tools`); a sub may end
  with a `fallback` rule (`/web profile <name>`). A sub is a `Group` — `usage`,
  `rules` and `notes`, with no `name`: paths, help prefixes and handler lookups
  all derive from the carrying rule's `id`, so there is nothing to keep in sync.
  `defineCommand` asserts, at every level, that sibling rule ids are unique and
  `words` selectors are non-empty.
- `match: "bare"` matches only when no words remain at this level, so it cannot
  shadow, or be shadowed by, any word matcher regardless of position. It carries
  the home behavior: live status + menu at the top level, or a sub's bare alias.
  An alias rule has its own id and a one-line handler that delegates to the
  aliased verb's implementation — ids stay unique, so the handler record needs
  no aliasing mechanism. Separately, the slot list is an upper bound and its
  required prefix a lower bound: a rule whose slots are all optional (or that
  declares none) still runs on zero payload — bare `/web install` opens the
  dialog — while a required slot turns a short invocation into the router's
  `missing` refusal, named per repo in §4.
- Too many payload words is an arity error pointing at help.

### Handler contract

```ts
type Handler<Ctx, Path = string> = (
	ctx: Ctx,
	input: { path: Path; args: string[]; flags: Flags; text: string | undefined } // `text` is the declared freeform tail: requiredness is the handler's (narrow `text ?? ""`)
) => Promise<void>;
```

- `Ctx` is generic: consumers instantiate it with their own context type
  (`ExtensionCommandContext`), so the router stays usable from any handler shape
  without pinning one signature.
- Handlers are bound as `Record<Path, Handler<Ctx, Path>>`, and the router
  returns `Route<Path>`, so the dispatch site's `handlers[route.path]` stays a
  total lookup with no `undefined` branch. `defineCommand` is a const-generic
  helper that derives the path union from the spec, so a missing or extra
  handler is a **type error** at every level. Sub-groups are declared with
  `defineGroup`, the same const-generic helper scoped to a `Group`: it keeps the
  nested ids and match kinds literal so the derivation reaches paths like
  `cookies/import` — a sub declared as a plain const or annotated `: Group`
  widens them to `string` and silently loses the guarantee — and asserts the
  level at its own declaration. The derivation counts leaf rules only — a rule
  carrying a `sub` contributes its nested paths and never its own id, which no
  route ever targets. If a consumer's derivation proves fragile, the fallback is
  a hand-declared `type Path = "cookies/import" | …` plus a test that the spec
  and the union agree.
- Handlers are async, receive `ctx`, and may emit several messages through their
  own context; the router never dispatches on their behalf.
- Handlers never see raw text — no `raw`/`rest` field exists. The router takes
  the string pi hands `registerCommand`; from there every level receives
  structured `args`/`flags` only. The single exception is a declared freeform
  tail's `text` field — a declared field rendered in the grammar
  (`… -- <label>`), not a raw catch-all; every other payload stays a word array.

### Help renderers

All read the same spec:

- `helpText(command, path?)` — the per-family block (`/web cookies --help`),
  including flags, arity, summaries and `details`. When `path` resolves to a
  leaf rule, it renders that rule's block instead: its form, flags, arity and
  `details` — including for a matched `fallback` (tbox pins both:
  `mygroup --help` → `Usage: /tbox <group> on`, `list --help` →
  `/tbox list [--flat] [--active|--inactive]`). The path is the route form: rule
  ids `/`-joined without the command name (`cookies/remove`), omitted or `""`
  for the root — the same string `Route.path` and handler `input.path` carry, so
  a handler re-renders help for its own path directly.
- `usageLine(command, path?)` —
  `"Usage: /" + <display path derived from the route-form path> + " " + (the rule's form when path resolves to a rule, else the Command's usage)`
  for `<cmd> --help`.
- `menuLines(command)` — the bare-`/cmd` menu, one line per top-level rule that
  declares a `summary`. The home `bare` rule is the bare output, not a menu
  entry, and carries no summary; an echo `fallback` likewise stays out until it
  declares one. Menu membership is a visible spec decision; each family line
  carries a `--help` pointer.
- `pointer(command, path?)` — `See: /web cookies --help.` used by error strings
  (route-form path, derived to the display form).
- `describe(command)` — the `registerCommand` description. The grammar string
  lives in the spec, so the description and the help output cannot diverge.

Tiers: `<cmd> --help` is the one-line usage; bare `<cmd>` runs the command's
`bare` rule where one is declared, else the menu; `<cmd> <family> --help` is the
family block; a verb-level `--help` (`/web cookies import --help`) renders that
rule's usage/`details` block; every error ends with a pointer — except the
enumerated unknown-flag shape, where each listed address _is_ the pointer (the
capped shape keeps the level pointer). `--help` is universal in the head of the
line (any token position before a `--` separator). Bare `help` is never a
keyword: it stays a legal payload (`/api secrets help` queries the domain
`help`). For a sub-level, the renderers take the route path (`cookies`) to build
the usage line; `describeCommand(command)` applies to the root command only.

### Case policy

Case-strict is fixed: no folding option and no spec field. A mis-cased verb
falls through to the fallback/unknown rule, which is the current behavior in all
four consumers.

### Reserved words

Reservation is implicit in rule order: literal `words` rules declared before a
`fallback` match first, so `all on|off` shadows a KB literally named `all` with
no extra mechanism. For consumers that also reserve data names (tbox rejects
reserved group names, portal reserves profile names), `reservedLiterals(group)`
derives the set from the spec — the word ∪ enum set of the whole passed command:
the declared `words` plus every choice slot's `options` **anywhere in the passed
command's tree**. Reservation is per command and tree-wide: spec words and
supplied names are mutually exclusive — a caller passes the command's root and
gets the full set, because a supplied name is never a word the command's grammar
declares at any level (over-reservation fails loud; under-reservation fails
latent — the future word that is not in today's tree). The router enforces this
at addressing time — a reserved word captured in an unprefixed supplier slot is
a structural refusal before any handler runs; a prefixed subject token claims
its prefix rule and stays data; the consumer's write gate enforces the exclusion
at creation, unconditionally. The exclusion never crosses commands — each
command routes its own namespace — and covers words literals and enum values
only: flag names live in the `--`-namespaced token class a bare name cannot
occupy.

### Enum slots

Pre-slots spelling below: `then` is the slots plan's choice slot and `subject`
is slot order (§2 there); the semantics — required vs optional, the tri-state
zero-payload case, structural refusals — stand. The `then` field on any rule
that takes payload words validates a closed verb enum after the matched words:

- Without `subject`, the enum word is the trailing payload word: the
  first-payload slots (`all on|off` in gnubrain), where the enum is also the
  last word.
- With `subject: true`, the first payload word is a free-form subject the router
  never validates against the enum, and the enum, when present, is the word
  after it — the verb-last slots (`<group> [on|off]`,
  `group <name> [edit|remove]`, `<name> [on|off]`, `+<toolset> [on|off]`).
- The zero-payload case splits on whether `then` is required: a subject rule
  with no payload word runs the handler with `args: []` when `optional: true`,
  and is a required-slot refusal when `then` is required (bare `/kb <name>`);
  with exactly the subject and `optional: true`, the rule runs with the subject
  alone — the tri-state (bare `/tbox group <name>` and bare `/tbox +<toolset>`
  describe). A reshaped `group`-style sub carries no `subject`/`then`, so its
  zero payload renders the generated family block, not a handler run.
- `optional: true` admits the enum's absence (bare `/tbox +paint` describes;
  bare `/tbox group <name>` describes).
- The refusal is structural, not prose: the error quotes the rule's own form
  plus the standard pointer, so vocabulary stays caller-owned.
- Semantic validation never moves into the router: names like `<domain>`,
  `<name>`, `<guide>` are validated against live state and stay in handlers.
- tbox's `group` family needs no slot of its own: the reshaped `group` is a
  sub-level whose `list` shorthand is declared grammar — a `words` rule beside
  the name-capturing fallback, claimed before the fallback can capture it, and
  the handler's `name === "list"` branch dies with the switch.
  `group list <junk>` is an arity refusal (the `list` rule takes no payload);
  the enum-slot example of a genuinely trailing payload word is the
  `+<toolset> [on|off]` toggle, whose `on`/`off` follows the subject.

## 4. Behavior changes this forces

| Repo     | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Changelog                                            |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| tbox     | help constants → spec; guard → router checks; menu/description generated; the pointed `--global` misuse error becomes the spec-derived unknown-flag error — the known-on enumeration where a sibling accepts the flag (`show`/`restore --global` name `save` and `clear`), the generic sentence where none does (`--bogus`); toggle, `group <name> <junk>` and `group list <junk>` misuse errors become the generic enum refusals; group names may no longer be any `/tbox` command word (derived from the spec, tree-wide; the set additionally includes `show`, `save` and `clear`), and the router refuses such names at addressing time — legacy groups so named are unroutable, so uneditable and unremovable via commands (remedy: edit the groups file directly; see Breaking Changes), and no group can take a reserved name; bare `/tbox focus` renders the generated `focus` family block instead of `FOCUS_USAGE`; bare `/tbox group` renders the generated `group` family block instead of the `GROUP_USAGE` info notify; bare `/tbox +` (empty toolset subject) becomes the word-prefix grammar refusal instead of `No toolset ""`; flags-only bare-level input (`/tbox --bogus`) becomes the unknown-flag error instead of the help dump; top-level enum-only reserved words (`on`, `off`, `edit`, `remove`, `release`, `restore`) become the router's `reserved` refusal instead of the `Unknown subcommand` guard error — the guard's job moves into the shared verdict step, not into the handler; bare `/tbox all` and bare `/tbox solo` — required slots under the slots shape, usage `info` notifies today — become the required-slot `missing` refusal, flipping info → error (`focus` and `group` keep their family blocks: they are subs, and their toggle enums stay optional); `src/reserved.ts` is deleted (the set is derived from the spec) | `### Changed` + `### Breaking Changes`               |
| host     | add `/api --help`; drop the bare `help` alias (un-shadows a domain named `help`); unknown subcommand moves from the switch's default arm to a declared terminal `fallback` (same status + menu + echo, now spec-declared) and no-argument misfires (`/api on junk`) and payload words beyond the declared arity (`secrets`/`verify`/`delete` silently ignore a third word today) and words beyond an echoed unknown subcommand become arity errors, while lines short of a required slot (`verify`/`secrets`/`delete` with no domain reach the handler's usage `warning` today) become `missing` errors; pointers standardized; usage errors `warning` → `error`; oauth value flags move to `--flag=value` (`--code abc` → `--code=abc`) at the consumers _and_ the emitters — the `oauth-mint` escape-hatch hint, the paste and headless completion nudges and the `oauth` help strings re-emit `=` form, so nothing teaches the rejected space syntax; `bootstrap` becomes a sub (`bootstrap oauth <domain> <spec>`) whose bare-usage and unknown-mode outputs are preserved; bare multi-word specs are no longer re-joined, so a spec containing spaces must be quoted                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `### Fixed` + `### Changed`                          |
| portal   | quoting required for spaces in paths/names; `--confirm` becomes a flag and may appear anywhere; a flag-shaped token (`export --x`) becomes an unknown-flag error instead of silently naming the output file; profile names may no longer begin with `-` (`PROFILE_NAME_RE` tightened — a bug fix, accepted: a stored `defaultProfile` or existing profile whose name begins with `-` becomes invalid); profile names may no longer be any `/web` command word (tree-derived from the spec — e.g. `on`, `import` or `session` become illegal; accepted breaking change: portal validates at use time, so a stored profile whose name collides becomes invalid at use and a colliding `defaultProfile` errors at config load — users rename), and the router refuses such names at addressing time (`/web profile import` → `reserved`); the use-time check remains for programmatic callers and `defaultProfile`; install's engine choice becomes flags (`/web install --chromium\|--firefox` replaces the positional `[chromium\|firefox]` — flag names never reserve, so the two likeliest profile-name collisions stay legal; the positional form `install chromium`becomes unknown-input; exclusivity of the pair is handler-owned); three family help blocks; unknown verb and no-argument misfires (`/web on junk`) move from the switch's default arm to the declared terminal`fallback`, and words beyond the echoed unknown verb become arity errors (silently ignored today); `profile create`/`delete`/`clear` with no name reach the handler's usage warning today and become the required-slot `missing` refusal; bracket dumps → pointers;`browser-cookies.ts` "no quoting needed" comment flips                                                                                                                                                           | `### Added` + `### Changed` + `### Breaking Changes` |
| gnubrain | gains `--help`, unknown-flag errors and pointers; `USAGE`/`TOOLS_USAGE` → spec; wrong `on\|off` verbs become the generic enum refusal, missing ones the required-prefix `missing` refusal; the `tools` verbs reserve `read`/`write`/`off` tree-wide (derived from the spec like every declared word and enum value), so `/kb read on` — a KB named `read` — becomes the `reserved` refusal (a KB so named becomes unroutable; rename it); `dispatchKbCommand`'s input becomes pre-split tokens and its result vocabulary renames `severity` → `level` (exported-API break, no known external consumers)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `### Added` + `### Changed`                          |

Lockstep: host and portal ship in one `pi-lean-dimension` release, so the code
lands host-first but nothing is released until both sides are migrated.

Version policy: exact pins hold for the whole settle phase. A grammar or route
change is a five-repo release by design — the coupling keeps skew visible.
Relaxation to caret ranges is decided by human judgement once the API has
survived all consumer migrations, not by a mechanical rule.

## 5. Phase map

| Phase | Repo                            | Location                                     | Deliverable                                                                                                                    |
| ----- | ------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 0     | pi-input (slots refactor)       | `/root/pi-input`                             | rule shape reworked and `--help` grammar derived — PLAN-pi-input-slots.md                                                      |
| 1     | tbox (reference implementation) | `/root/masking` (`pi-tbox`)                  | one spec + handlers replace the help constants and switches; `src/reserved.ts` deleted; completions wiring (rule 12)           |
| 2     | host                            | `/root/pi-lean-dimension` (`pi-lean-host`)   | `/api` spec; `oauth` value flags → `=` form everywhere; `bootstrap` as a sub; completions wiring (rule 12)                     |
| 3     | portal                          | `/root/pi-lean-dimension` (`pi-lean-portal`) | `/web` spec with `cookies`/`profile` subs; `--confirm` as a flag; reserved names + profile regex; completions wiring (rule 12) |
| 4     | gnubrain                        | `/root/kb/gnubrain`                          | `/kb` spec; `dispatchKbCommand` takes tokens; `severity` → `level`; completions wiring (rule 12)                               |
| 5     | publish                         | `pi-input` + all consumers                   | publish `0.1.0`; consumers swap links for the exact-pinned version                                                             |

Host and portal ship in one `pi-lean-dimension` release (lockstep, §4): the code
lands host-first in Phase 2 and portal in Phase 3, but nothing is released until
both sides are migrated.

## 6. Phase 1 — tbox (reference implementation)

tbox is the richest consumer (`word-prefix`, two sub-levels, choice slots,
`fallback` ordering, `bare` aliases). It migrates first so the spec's limits are
discovered on one repo, not three.

### Pre-flight

1. Bump tbox's TypeScript to `^7.0.2`+; fix anything the bump surfaces as its
   own commit.
2. Install `pi-input` as a local file link to `/root/pi-input`.
3. Read the §13.1 tbox sketch and §4's tbox row.
4. Golden-output snapshot: today's output for ~30 invocations per command family
   — bare, each `--help` tier, misuse arms, unknown-verb echoes (e.g.
   `/tbox group`, `/tbox +paint`, `/tbox defaults show --global`,
   `/tbox group list junk`). Keep it as a runnable fixture file.

### Edits

1. Replace `src/list.ts`'s `parseArgs`, `invocationError`, `formatBareHelp` and
   `LIST_HELP`, the per-verb help constants in `index.ts` (`SYNC_USAGE`,
   `STATUS_HELP`, `CHARS_HELP`, `ALL_USAGE`, `SOLO_USAGE`, `FOCUS_USAGE`,
   `GROUP_USAGE`, `TOOLSET_USAGE`, `GROUP_TOGGLE_USAGE`) and the top-level
   switch with one spec + handlers; the constants' per-flag prose re-homes into
   the declaring rules' `details` (slots plan §10), not into the name-only
   `Flags:` line. Every slot the sketch writes as optional prose (`[x]`)
   declares `optional: true` — required is the default, and an omitted flag
   silently tightens routing (a line that used to run now refuses).
2. `focus` becomes a sub-spec (`off | release | <group> | <+toolset>`) so both
   verbs are derivable literals.
3. Delete `src/reserved.ts`; group-name validation (`groups.ts` and
   `config/settings-reader.ts`'s `writeGroup` gate) calls
   `reservedLiterals(spec)`, gated on creation only — **unconditional**: every
   reserved name refused at every write, no existence lookup, no grandfathering,
   no `_override` special case (`removeGroup` needs no check). Handler lookup
   needs no reserved machinery at all: every reserved-word capture is refused at
   the router, so `resolveGroup` is untouched and the lying create-hint
   (`group edit` / `group <reserved> edit` reaching `editGroup`) becomes
   unreachable; `editGroup`'s pre-picker check shrinks to the `+` arm — a
   `+`-prefixed name is not a set member, so the router passes it and the write
   gate's `+` check still warrants the courtesy. The built spec lives in a leaf
   module (`src/spec.ts`, importing only pi-input) so `groups.ts`,
   `config/settings-reader.ts` and `index.ts` can all import it without a cycle
   — `settings-reader.ts` is low-level and widely imported; injecting the set at
   registration instead would break existing `writeGroup` callers and tests. Add
   a test asserting the derived set is a **superset of a frozen copy of today's
   15-word `RESERVED_WORDS` held inside the test file** (tree-scoped; the built
   spec's exact set is pinned by the fixture, not forced to equal today's list;
   §13.1).
4. `src/defaults.ts`'s `DEFAULTS_HELP` becomes a sub-spec whose `bare` rule
   delegates to `show`; the pure `handleDefaults` core switches its input from a
   raw string to structured tokens, staying testable without a text seam.
5. Wire `argumentCompletions` with real suppliers for every free-form slot the
   spec declares (rule 12) — tbox's families carry the `word-prefix` subject
   slot, so its three-prefix rows include the glyph timing.

### Acceptance and gates

- Diff the migrated output against the snapshot: must equal §4's tbox row and
  nothing else.
- The superset oracle (edit 3): the derived set ⊇ the frozen 15-word copy; the
  unconditional gate refuses every reserved name at `writeGroup`, including
  overwrites of existing entries, and a non-reserved name still writes.
- The group sub-level shape (§13.1): `group list` routes to list-all;
  `group list <junk>` is an arity refusal; `group <name> edit` routes;
  `group edit` and `group <reserved> edit` refuse at the router with no
  create-hint; bare `/tbox group` renders the generated `group` family block,
  not the `GROUP_USAGE` info notify. Router-refusal wording itself is pinned by
  pi-input's tests; the snapshot diff prices the message deltas.
- `npm test`, `npm run typecheck`, including the rule-12 completions test.

### Checkpoint (mandatory, blocks Phases 2–4)

If the migration needed any spec capability beyond the `Match` kinds, `slots`,
`form`, and `flags`, stop and reopen Phase 0 before proceeding: discovering the
spec's limits here is cheaper than on three repos. Reopening means a Phase 0
revision in pi-input — the shape is still unpublished, so the edit costs nothing
external — then Phase 1 re-runs from its snapshot and the checkpoint
re-evaluates; rule 7's "stop and report" means report to the plan and reopen,
not stall. Record the outcome (no changes needed, or the spec revision and its
ripple through the other phases) before starting Phase 2. The record states:
`reservedLiterals` is tree-scoped; the exclusion is enforced by the router at
addressing and the write gate at creation; no spec field is added; the
exact-count preservation goal is dropped in favor of the superset assertion.

## 7. Spec sketches — portal

Grammar reference only: the `args`/`subject`/`then`/`maxPositional` spellings
below are the pre-slots fields, kept so the declared grammar stays readable.
Translate each rule per the slots plan's §8 when it migrates.

### 7.1 `/web`

Level 1 is a closed set; `cookies`/`profile` are `sub`s and `install` is a
closed verb whose engine choice is flags — `--chromium`/`--firefox` instead of a
positional enum, so the two likeliest profile-name collisions stay legal (flag
names never reserve); the flags are the non-TUI escape hatch for a rare
operation, and the pair's exclusivity is handler-owned (the router accepts both,
as with any bool flags); bare `/web` is a `bare` rule rendering the live
status + menu (`browser-toggle.ts:289-305`); a terminal `fallback` keeps the
unknown-verb menu echo as a declared rule:

```ts
const web = defineCommand({
	name: "web",
	usage:
		"on | off | learn | profile | cookies | install [--chromium|--firefox] | status",
	rules: [
		{ id: "home", match: { kind: "bare" } }, // bare /web: live status + menu
		{ id: "on", match: { kind: "words", word: "on" } },
		{ id: "off", match: { kind: "words", word: "off" } },
		{ id: "learn", match: { kind: "words", word: "learn" } },
		{ id: "status", match: { kind: "words", word: "status" } },
		{
			id: "install",
			match: { kind: "words", word: "install" },
			args: "[--chromium|--firefox]",
			flags: { known: ["chromium", "firefox"] }
			// bare /web install opens the dialog (zero payload); the flags select
			// directly in non-TUI contexts — exclusivity is handler-owned
		},
		{
			id: "profile",
			match: { kind: "words", word: "profile" },
			sub: profile
		},
		{
			id: "cookies",
			match: { kind: "words", word: "cookies" },
			sub: cookies
		},
		{
			id: "unknown",
			match: { kind: "fallback" },
			maxPositional: 1 // status + menu + "Unknown /web …" echo; extras are an arity error
		}
	]
});
```

### 7.2 `/web cookies`

`--confirm` is a flag, not a grammar variant; bare `/web cookies` lists (a
`bare` rule whose handler delegates to `list`):

```ts
const cookies = defineGroup({
	// no `name` — the carrying rule's `id` is the identity; defineGroup keeps
	// the rule ids literal, which the path derivation is computed from
	usage:
		"list | clear [--confirm] | import [file] | export [file] | remove <name> [--confirm] | forget <domain> [--confirm]",
	rules: [
		{ id: "home", match: { kind: "bare" } }, // bare /web cookies lists
		{ id: "list", match: { kind: "words", word: "list" } },
		{
			id: "clear",
			match: { kind: "words", word: "clear" },
			flags: { known: ["confirm"] }
		},
		{
			id: "import",
			match: { kind: "words", word: "import" },
			args: "[file]",
			maxPositional: 1
		},
		{
			id: "export",
			match: { kind: "words", word: "export" },
			args: "[file]",
			maxPositional: 1
		},
		{
			id: "remove",
			match: { kind: "words", word: "remove" },
			args: "<name>",
			maxPositional: 1,
			flags: { known: ["confirm"] }
		},
		{
			id: "forget",
			match: { kind: "words", word: "forget" },
			args: "<domain>",
			maxPositional: 1,
			flags: { known: ["confirm"] }
		}
	]
});
```

### 7.3 `/web profile`

Bare `/web profile` lists (a `bare` rule delegating to `list`); the single-word
fallback is last:

```ts
const profile = defineGroup({
	// no `name` — the carrying rule's `id` is the identity; defineGroup keeps
	// the rule ids literal, which the path derivation is computed from
	usage:
		"list | create <name> | <name> | none | session | clear <name> | clear-all [--confirm] | delete <name> | prune [--confirm]",
	rules: [
		{ id: "home", match: { kind: "bare" } }, // bare /web profile lists
		{ id: "list", match: { kind: "words", word: "list" } },
		{
			id: "create",
			match: { kind: "words", word: "create" },
			args: "<name>",
			maxPositional: 1
		},
		{ id: "none", match: { kind: "words", word: "none" } },
		{ id: "session", match: { kind: "words", word: "session" } },
		{
			id: "clear",
			match: { kind: "words", word: "clear" },
			args: "<name>",
			maxPositional: 1
		},
		{
			id: "clear-all",
			match: { kind: "words", word: "clear-all" },
			flags: { known: ["confirm"] }
		},
		{
			id: "delete",
			match: { kind: "words", word: "delete" },
			args: "<name>",
			maxPositional: 1
		},
		{
			id: "prune",
			match: { kind: "words", word: "prune" },
			flags: { known: ["confirm"] }
		},
		{
			id: "switch",
			match: { kind: "fallback" },
			args: "<name>",
			maxPositional: 1
		}
	]
});
```

## 8. Phase 2 — host

### Pre-flight

1. `pi-lean-dimension` bumps to TS `^7.0.2`+ (if not already done as the
   standalone chore) and root gates are green.
2. `pi-lean-host` installs the local `pi-input` link.
3. Read the `/api` sketch (§8.1) — the no-lock-in fixture in
   `pi-input/__tests__/fixtures.test.ts` is built from this repo's measured
   grammars — and §4's host row.
4. Golden-output snapshot across the `/api` families: bare, each `--help` tier,
   misuse arms, unknown-subcommand echo, `oauth init` with and without flags,
   `bootstrap` bare/unknown/`oauth`.

### Edits

1. Replace `api-toggle.ts`'s switch and `apiCommandMenu` with the spec.
2. Replace the four `helpText()` functions and four `parts.includes("help")`
   aliases in `core/secrets-command.ts`, `core/verify-command.ts`,
   `core/oauth-command.ts` and `core/delete-command.ts`.
3. `oauth` keeps its value flags as `flags.values` with the required
   `--flag=value` syntax (`--code abc` → `--code=abc`). Every producer of flag
   strings flips to the same form so nothing teaches the rejected syntax:
   `initFlagsFromFields` (`oauth-command.ts:515`) emits `=` pairs — quoting any
   value containing a space as a whole flag token (`"--flag=a b"`, §3.2) — the
   mint tool's escape-hatch hint (`tools/oauth-mint.ts` `escapeHatchCommand`,
   re-called verbatim after a cancel), the `OAuthTokenMissingError` paste nudge
   (`oauth-flow.ts:369`), the headless completion nudge
   (`oauth-command.ts:766`), the `oauth` help block
   (`oauth-command.ts:74,82,95`), and `AGENTS.md:91` + `README.md:128,287`.
4. `bootstrap` becomes a sub whose `bare` rule and unknown-mode fallback
   preserve today's usage and `Unknown bootstrap mode` outputs; its `oauth` rule
   declares the two required word slots (`<domain> <spec>`). Multi-word specs
   must be quoted (no re-joining).
5. Add the `/api` `bare` home rule (short status + menu, `api-toggle.ts:546`),
   the top-level `/api --help` tier, one menu line, and the terminal `fallback`
   replacing the switch's default arm (status + menu + unknown line; one `verb`
   slot — slots plan §8 finding 4 — so `/api on junk` and words beyond an echoed
   unknown subcommand become arity errors, §4).
6. Wire `argumentCompletions` with real suppliers for every free-form slot the
   spec declares (rule 12).

### Gates

- `npm test` in `pi-lean-host`, including: the removed bare-`help` alias test
  replaced by the domain-`help` behavior; the unknown-subcommand status + menu
  preserved via the `fallback` rule; the rule-12 completions test.
- Repo-root `npm run typecheck`, `npm run lint`, `npm run fmt:check`.
- Grep gate, excluding test files, returns nothing:
  `grep -rn -e '--code <' -e '--grant ' -e '--redirect-uri <' packages/pi-lean-host`
- Changelog under `Fixed` + `Changed`.

### 8.1 `/api` sketch

Grammar reference only — pre-slots spellings; translate per the slots plan's §8
when it migrates.

Measured arities (`secrets-command.ts:52`, `verify-command.ts:81`,
`delete-command.ts:42`, `oauth-command.ts:199`, `api-toggle.ts:244,354`): `on`,
`off`, `learn` and `status` are zero-arity `words` rules and `helpers [domain]`
is arity 1; `secrets [domain [name]]`, `verify <domain> [guide]` and
`delete <domain> [guide]` are `words` rules with `maxPositional: 2` — `secrets`
declares the `--delete` bool flag (`secrets-command.ts:84`) and `verify` the
`--force` bool flag (`verify-command.ts:117`), which the flag invariant
otherwise turns into unknown-flag errors; `oauth` is a `sub` — its `bare` rule
lists the token store, the `init` `words` rule carries the ten `INIT_FLAG_NAMES`
value flags (`oauth-command.ts:498-507`) with its own help block, and the
`<domain>` `fallback` carries the plain arm's five flags with `maxPositional: 2`
(the grant qualifier is a second positional, `oauth-command.ts:286-293`); the
`--code`/`--redirect-uri` names shared across the two arms are the per-rule
flag-resolution stress case. `bootstrap` is a `sub` mirroring `oauth` — its
`bare` rule keeps today's info-level usage block (`api-toggle.ts:339-345`), an
unknown-mode fallback keeps the `Unknown bootstrap mode` arm (`:346-352`), and
the `oauth` `words` rule carries `maxPositional: 2`; the spec tail is free-form
remainder text today (`api-toggle.ts:354`), so a multi-word spec survives only
as one quoted token, which suffices for a URL. Each rule carries a rule-level
help block. Bare `/api` is a `bare` rule rendering the short status + menu
(`api-toggle.ts:546-557`) — distinct from the `status` verb's detailed block.

## 9. Phase 3 — portal

### Pre-flight

1. Confirm `pi-lean-dimension` TS bump and root gates are green (host landed
   first; portal rides the same release train).
2. `pi-lean-portal` installs the local `pi-input` link.
3. Read the §7.1–§7.3 sketches and §4's portal row.
4. Golden-output snapshot across `/web` families, including quoted-path
   import/export cases and `export --help` (must write nothing).

### Edits

1. Add the two family sub-specs (`cookies`, `profile` — each with a `bare` rule
   delegating to `list`) plus the `install` rule with its own help block and its
   `--chromium`/`--firefox` flags (the positional engine form is dropped —
   §7.1).
2. Add the `/web` `bare` home rule (live status + menu,
   `browser-toggle.ts:289-305`), the top-level `/web --help` tier, one menu
   line, and the terminal `fallback` replacing the switch's default arm (menu +
   echo; one `verb` slot — slots plan §8 finding 4 — so `/web on junk` and words
   beyond an echoed unknown verb become arity errors).
3. Replace bracket-dump errors with pointers.
4. Delete `cookie-curate.ts`'s `splitConfirm`; `--confirm` becomes a flag and
   may appear anywhere.
5. Replace `storage-state.ts`'s hand-synced `RESERVED_PROFILE_NAMES` with
   `reservedLiterals(webSpec)` (the command root — tree-wide), tested to be a
   **superset of today's eight names** (the §7 sketches derive **19** — 21
   double-counts the shared `list`/`clear`; the built spec's fixture pins the
   exact set); `browser-profile.ts`'s enumerated reserved-names line is reworded
   to the policy sentence ("profile names can't be /web command words — see /web
   --help") instead of a hand-copy.
6. Convert pi-input's `web` test fixture `install` to flags (dropping its choice
   slot) so the fixture keeps mirroring the consumer — the fixture's
   reservation-test pin updates 21 → 19 with it.
7. Tighten `PROFILE_NAME_RE` to reject a leading hyphen
   (`^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,63}$`) and update its error message — the
   accepted bug fix behind §4's portal row. `sanitizeProfileName` also runs on
   `defaultProfile` at config load (`plugin-config.ts:129`), so a stored
   leading-hyphen default errors at load.
8. Update the `browser-cookies.ts` "no quoting needed" comment (it flips) and
   the README tables.
9. Wire `argumentCompletions` with real suppliers for every free-form slot the
   spec declares (rule 12).

### Gates

- `npm test` in `pi-lean-portal`, covering: quoted path import/export;
  `export --help` writes nothing; `remove --confirm <name>`; `profile --help`
  does not switch profiles; bare `/web cookies` lists; `install --chromium`
  selects the engine directly and `install chromium` is refused (unknown-input
  fallback); unknown `/web bogus` still renders status + menu + echo;
  leading-hyphen profile names rejected; the rule-12 completions test.
- Repo-root `npm run typecheck`, `npm run lint`, `npm run fmt:check`.
- Changelog under `Added` + `Changed`.
- Manual TUI smoke.

## 10. Phase 4 — gnubrain

### Pre-flight

1. Bump gnubrain's TypeScript to `^7.0.2`+; fix bump fallout first.
2. Install the local `pi-input` link.
3. Read the §13.2 `/kb` sketch and §4's gnubrain row.
4. Golden-output snapshot: bare, each `--help` tier, `all on|off`,
   `<name> on|off` valid and invalid names, missing/wrong verbs.

### Edits

1. Replace `USAGE`/`TOOLS_USAGE` and the ad-hoc split with the spec.
2. Add the `/kb` `bare` home rule (scope summary + toolset lines,
   `kbCommand.ts:42-50`), `--help` support and unknown-flag pointers.
3. `dispatchKbCommand` switches its input from a raw string to pre-split tokens
   (forced: the router hands structured `args`, and re-joining would corrupt
   quoted names).
4. Rename the result vocabulary `severity` → `level` everywhere the
   command-result vocabulary uses it (`kbCommand.ts`, `toolsets.ts`'s patch
   result, and `index.ts`'s readers) so it matches tbox's `InvocationResult`.
   `KbCommandResult` itself is not a notification (it carries state deltas); the
   handler consumes the snapshot fields and calls `ctx.ui.notify` itself. The
   rename breaks the exported function's inferred return type; it rides the same
   input-type break in one PR, with its five `severity` test assertions updated
   alongside.
5. Wire `argumentCompletions` with real suppliers for every free-form slot the
   spec declares (rule 12).

### Gates

- `npm test`, `npm run typecheck`, `npm run lint`, including the rule-12
  completions test.
- Changelog under `Added` + `Changed`.

## 11. Phase 5 — publish `0.1.0`

1. Confirm all four migrations landed with their gates green — the rule-12
   wiring tests included, so the supplier shape was exercised live before it
   froze.
2. Publish `pi-input@0.1.0` (only now: every consumer migration must have
   survived first). Confirm `npm view pi-input` still returns 404 before
   publishing.
3. Each consumer's release PR swaps the local file link for the exact-pinned
   published version (`0.1.0`, no range) and re-runs its full gate set (§12).
4. Host and portal swap in one `pi-lean-dimension` release (lockstep, §4).
5. Leave `./parse` unexported and `./ui` unstarted; `0.2.0` work resumes from
   PLAN-pi-ui.md after this lands. One shape has ever shipped: the slots shape
   from PLAN-pi-input-slots.md — no flat-shape release exists, and no
   `### Breaking Changes` bullet is owed for it.

## 12. Gate summary

| Phase      | Gates                                                                                                         |
| ---------- | ------------------------------------------------------------------------------------------------------------- |
| 0 slots    | `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run fmt:check`, `npm run lint:md` (slots plan §13)       |
| 1 tbox     | `npm test`, `npm run typecheck`; snapshot diff = §4 tbox row; completions test (rule 12); **checkpoint**      |
| 2 host     | `npm test` (package); root `typecheck`, `lint`, `fmt:check`; grep gate; changelog; completions test (rule 12) |
| 3 portal   | `npm test` (package); root `typecheck`, `lint`, `fmt:check`; changelog; TUI smoke; completions test (rule 12) |
| 4 gnubrain | `npm test`, `npm run typecheck`, `npm run lint`; changelog; completions test (rule 12)                        |
| 5 publish  | every consumer's full gate set re-run after the pin swap                                                      |

## 13. Spec sketches — tbox and gnubrain

Grammar reference only: the `args`/`subject`/`then`/`maxPositional` spellings
below are the pre-slots fields, kept so the declared grammar stays readable.
Translate each rule per the slots plan's §8 when it migrates.

### 13.1 `/tbox`

The toolset form is `{ kind: "word-prefix", prefix: "+" }` with `subject: true`,
`maxPositional: 2` and `then: { enum: ["on", "off"], optional: true }`,
`args: "+<toolset> [on|off]"` (the stripped word is the subject and `args[0]`,
so bare `+paint` describe is the same rule with no enum word, and the
empty-subject refusal has a grammar to quote); `list` is a closed `words` rule
carrying the three bool flags `--flat`, `--active`, `--inactive`
(`KNOWN_LIST_FLAGS`, `src/list.ts:514`) — the flag invariant would otherwise
turn `/tbox list --flat` into an unknown-flag error; `defaults` is a `sub`
(`show|save|clear|restore`) whose `save` and `clear` rules declare `--global`
(per-rule flags — `defaults show --global` is an unknown-flag error, the §4
misuse-wording change); `focus` is a `sub`
(`off | release | <group> | <+toolset>` — `words` rules for `off` and `release`,
then a one-word `fallback` for the target, so both verbs are derivable literals;
its `<+toolset>` payloads, and `solo`'s, keep payload-position `+` handling —
handler-owned data, unchanged by the migration); `group` is
`{ kind: "words", word: "group", sub: … }` whose level declares `list` as a
`words` rule beside a subject-shaped `fallback` (`args: "<name> [edit|remove]"`,
`then: { enum: ["edit", "remove"], optional: true }`) — the list-all shorthand
is claimed grammar, never a captured subject, and bare `/tbox group` renders the
generated `group` family block instead of the `GROUP_USAGE` info notify; the
`<group> on|off` toggle is a `fallback` rule with `subject: true`,
`maxPositional: 2` and the same optional `on|off` enum (bare `<group>`
describes). The `defaults` sub declares a `bare` rule delegating to `show` (bare
`/tbox defaults` runs show today, `defaults.ts:254`); bare `/tbox` keeps the
help default (today's `formatBareHelp()`), so no top-level `bare` rule.

### 13.2 `/kb`

`tools` is a `sub`; `all on|off` is a `words` rule with `maxPositional: 1`
(declared before the fallback, so the literal wins); `<name> on|off` is a
`fallback` rule with `subject: true` and `maxPositional: 2` (name + verb —
`kbCommand.ts:60` checks `parts.length !== 2` before name validation, so two
payload words is the shape the handler expects; a smaller bound would turn
`/kb nope on` into a generic arity error instead of the handler-owned unknown-KB
error) — the free-form name cannot be a `words` match, and both rules carry a
required `then: { enum: ["on", "off"] }` — no `optional`: today bare `/kb all`
and `/kb <name>` are USAGE errors (`kbCommand.ts:60` checks
`parts.length !== 2`), so the trailing verb is a required structural slot while
KB-name validation stays handler-owned. Bare `/kb` is a `bare` rule rendering
the scope summary + toolset lines (`kbCommand.ts:42-50`).
