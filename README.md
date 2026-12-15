# pi-input

A library for pi plugin developers that turns what the user typed or selected
into structured data a handler can act on — command tokenization, dispatch,
help, usage and argument completions — eliminating the CLI plumbing every pi
extension repeats.

`pi-input` is **not** a pi extension itself. It is a dependency that your
extension imports. Your extension owns the command semantics, the status output,
and the user-facing surfaces.

---

## Install

```bash
npm install pi-input
```

`pi-input` declares one peer, `@earendil-works/pi-tui` (type-only — for the
completion item shape; your extension already resolves it at runtime as a pi
extension). npm installs it if missing.

Then import a subpath in your extension (there is no root export by design):

```ts
import { … } from "pi-input/command";
```

---

## Contracts

| Subpath            | What it gives you                                                                                             | Status              |
| ------------------ | ------------------------------------------------------------------------------------------------------------- | ------------------- |
| `pi-input/command` | Declarative command spec → dispatch, help, usage, error pointers; quote-aware tokenizer as an internal module | `0.1.0`             |
| `pi-input/ui`      | Shared picker engine and presets                                                                              | planned for `0.2.0` |

---

## Tokenizer grammar

The tokenizer that backs `pi-input/command` implements pi's command-argument
grammar, pinned by fixtures ported from pi's own test table:

- Whitespace (spaces, tabs, newlines) delimits tokens; repeated whitespace
  collapses.
- `"…"` and `'…'` quoting makes inner whitespace significant:
  `cookies import "/tmp/my cookies.txt"` yields the one argument
  `/tmp/my cookies.txt`. Quoted empty strings are kept as empty tokens.
- A backslash immediately before the enclosing quote character escapes that
  quote (`"say \"hi\""` → `say "hi"`); every other backslash, inside or outside
  quotes, is literal (`"C:\dir\file"` keeps its backslashes).
- Quotes open only at token start, so `it's` stays whole and a value cannot be
  quoted mid-token.
- Unterminated quotes recover: the quote becomes literal text and the space
  still splits (`"a b` → the token `"a`, then `b`).
- Empty or whitespace-only input yields no tokens.

Conformance is pinned by the frozen port of that table and the generated corpus
in `__tests__/parse.test.ts` — pi is not a dependency and its exports map blocks
deep imports, so live comparison against pi stays out-of-band.

---

## Command router

`pi-input/command` turns a declarative spec into dispatch, help, usage and error
pointers. Declare the command once; parsing, help and errors come from the
shared import — a new `/foo` command adds only its command semantics.

```ts
import { defineCommand, defineGroup, route, Handlers } from "pi-input/command";

// Sub-groups use defineGroup: the const type parameter keeps rule ids and
// match kinds literal, which the path derivation (`CommandPaths`) computes from.
const cookies = defineGroup({
	rules: [
		{ id: "home", match: { kind: "bare" } }, // bare /web cookies: list
		{
			id: "list",
			match: { kind: "words", word: "list" },
			summary: "list cookies"
		},
		{
			id: "clear",
			match: { kind: "words", word: "clear" },
			flags: [
				{
					kind: "bool",
					name: "confirm",
					description: "confirm without prompting"
				}
			]
		}
	]
});

const web = defineCommand({
	name: "web",
	rules: [
		{ id: "home", match: { kind: "bare" } }, // bare /web: live status + menu
		{ id: "on", match: { kind: "words", word: "on" }, summary: "turn on" },
		{
			id: "cookies",
			match: { kind: "words", word: "cookies" },
			sub: cookies
		},
		{
			id: "unknown",
			match: { kind: "fallback" },
			slots: [{ kind: "word", name: "verb" }]
		}
	]
});

type WebPath = import("pi-input/command").CommandPaths<typeof web>;
// "home" | "on" | "unknown" | "cookies/home" | "cookies/list" | …
```

### Match kinds

- `words` — the only verb matcher: the selector word must match exactly, and the
  words after it bind to the rule's declared `slots` (below; default none).
  Rules are evaluated in order; first match wins; a matched rule owns the
  outcome, so a failing words rule never falls through to a later `fallback`.
- `word-prefix` — the next word starts with `prefix` (`+paint`). The prefix is
  stripped once and the stripped word is slot 0's value, joined into the payload
  — so a prefix rule declares slot 0 as a required `word` slot, with any further
  slots after it. A token that is only the prefix is refused as an empty
  subject. Prefix-shaped tokens in payload position stay handler-owned data.
- `choice` — the choice owns the level's first token: a fixed or glyph option
  claims its word as a selector does, and a free option takes the fallback's
  seat, claiming every first token — the level's one open-ended tenant, so a
  second tenant (a fallback, another free-carrying match choice) or any non-bare
  rule declared after one is refused as a second fallback is. A value no option
  claims leaves the rule unclaimed and matching continues at the level, so a
  fixed-only match choice never enums — the wrong verb simply is not this rule.
  The choice materializes as the rule's first slot: its value lands at `args`
  index 0 as typed, and a declared choice slot after it closes the rule (a rule
  carries the match choice plus at most one declared choice slot, and the two
  share one option vocabulary — no identity repeated across them). The match
  choice's fixed words and glyphs stand at the contested position, so they are
  refused where a sibling selector word, match prefix or sibling match choice
  would claim the same token first; its help pointer names the level's address,
  as a fallback's does. The free option makes the match choice value-aware for
  the reserved-word refusal exactly as a slot choice's does. The choice declares
  a required `label` beside its `options` — the reader-facing heading identity
  the rule's help block heads by (render only; routing and matching never read
  it).
- `fallback` — matches whatever remains at its level (after ≥1 word); declared
  last, it is the declared unknown-input arm (the menu-echo idiom). It declares
  at least one slot — a slotless one cannot run (its claim needs a word nothing
  binds) and is refused at declaration. Its slots bind positionally from the
  level's first token, so the first slot cannot be a `choice`: that token is
  claim territory (a sibling prefix or selector takes it first) and the
  completer offers the position through the supplier map alone — declare the
  verbs as a match choice instead. With no fallback, unmatched words are the
  unknown-input error; flags present at that level are diagnosed first, as the
  unknown-flag error.
- `bare` — matches only when no words remain at its level; carries the home
  behavior (live status + menu, or a sub's list alias). Where no `bare` rule is
  declared, the menu renders instead.

### Flags

Any token starting with `--` is a flag, never a positional or payload. Flags may
appear anywhere; they are skipped while matching and resolve exactly once
against the rule that runs — the deepest match, never an intermediate
sub-carrying rule. Flag rejection outranks only the repairable `missing` refusal
— an incomplete line with an unknown flag answers the flag — while a committed
positional refusal (`enum`, `arity`, `reserved`) answers first. A bare `--help`
token renders the deepest matched help block and stops, before flag resolution
or arity checks. A rule declares its flags as one ordered list of entries — a
single flag (`{ kind: "bool", name, description }` or
`{ kind: "value", name, description }`, names without the leading `--`; the
required `description` is the reader-facing gloss the help block renders beside
the flag) or an exclusive set of two or more such flags
(`{ kind: "set", label, flags: [...] }`; the required `label` heads the set's
help section and is unique on the rule); a flag is declared exactly once.
Declared bool flags map to `true`; declared value flags require `--name=value`
(a bare `--name` is a missing-value error, `--name=` an empty-value error); two
members of one exclusive set on one line refuse with the `exclusive` reason
before any handler runs (the same flag twice is not a conflict); any other `--`
token is an unknown-flag error. Quote stripping is lexical, so `"--x"` is the
same flag token as `--x`; a value containing a space must quote the whole flag
token (`"--code=a b"` — `--code="a b"` yields the value `"a` plus a stray `b"`).
`--`-shaped payloads — realistically file paths — are addressed with the
`./name` convention or an absolute path, neither of which starts with `--`.
There is no short-flag form: a single-dash token (`-x`) is a payload word, not a
flag. Flags-only input has zero remaining words and routes exactly like bare
input, with the flags resolved against the bare rule; where no `bare` rule is
declared, they resolve against an empty declared set, so any flag is an
unknown-flag error and only flag-free bare input reaches the menu.

### Slots

A rule that takes payload words declares `slots` — the positional payload
grammar, one slot per payload word in binding order. Two slot kinds:

- `{ kind: "word", name }` — one free-form word. Required unless
  `optional: true`; the handler receives it in `args` at the slot's index.
- `{ kind: "choice", options }` — a closed verb set: the value must fill one of
  `options`, each an exported `ChoiceOption` — a fixed word, a free word, or a
  glyph option carrying values behind its own leading glyph. A bare string is
  accepted where a fixed option sits (`"on"` is
  `{ kind: "fixed", word: "on" }`): `defineCommand`/`defineGroup` normalize the
  authored spec at the boundary (the exported `Normalize` type mirrors the
  walk), so the value a handler holds always matches the type it holds. Fixed
  options fill by equality. Required unless `optional: true`; at most one
  declared choice slot per rule, and it leads the rule's slots or closes them —
  a required choice fills before any slot after it, as any required slot does,
  and an optional choice is only expressible at the end of input, so a choice
  between other slots is refused. A rule may instead declare the choice as its
  match — the same shape at the level's first token (see Match kinds below); a
  rule carries the match choice plus at most one declared choice slot. A line
  ending before an optional choice runs with the earlier slots' words alone. A
  choice carries two or more options — one alternative is not a choice — and its
  options must be mutually identifiable: no repeated fixed word or option name,
  no fixed word doubling as an option's name, no glyph that begins with another
  (equal included), no fixed word beginning with a glyph, and at most one free
  option — a second vocabulary declares its own glyph option. A value beginning
  with a choice glyph fills that glyph option and reaches the handler as typed,
  glyph included — the handler strips the option's own payload prefix; a value
  that is only the glyph is refused as `incomplete-glyph`, the same dead refusal
  a word-prefix rule's bare glyph draws — one reason for the same event at both
  sites. A free option fills any value the fixed words and glyphs leave, as
  typed — a value beginning with a glyph at a choice that declares no glyph
  option fills the free option glyph and all, since the classification runs over
  the options declared and no value is edited. Which option filled is the
  exported classifier's answer — `optionOf(value, choice)`, the one three-test
  order the route applies, answered by the option's identity (a fixed option by
  its word, a free or glyph option by its name) and `undefined` for an unfilled
  slot, so a handler reads `args[index]` and passes it uncast instead of testing
  glyphs itself. The same order is available structured:
  `classifyOption(value, options)` answers the filled `ChoiceOption` itself with
  `rest` — the value after the option's claim, a glyph option's glyph stripped —
  over the normalized options the spec carries; `optionOf` is its
  authored-spelling wrapper answering the identity. A choice slot may declare
  `bareHelp: true`: truly bare input — no payload word, no `--` separator —
  renders the rule's own help block instead of the `missing` refusal, declarable
  only on a words rule whose required prefix is non-empty (validation refuses it
  anywhere it would never answer).

Required slots form a prefix: once a slot declares `optional: true`, every later
slot of that rule must be optional too — binding is positional, so a required
slot behind an optional one could only fill when the optional one did. The
router refuses a line that leaves a required slot unfilled with the `missing`
error, quoting the rule's grammar plus the standard pointer — requiredness is
the router's, not the handler's prose.

The help grammar derives from the slot list: `<name>` / `[<name>]` for word
slots, `<a | b>` / `[a | b]` for choice slots. Declared flags never enter the
grammar — they render in the rule's flag area — so the derived text states
exactly what routing accepts. The flag area is sectioned: one `Flags:` section
for the rule's single flags, then one named section per exclusive set headed by
its declared `label` (`Filters (mutually exclusive):`), every member on its own
line as `token — description` (a single bool as `--force — skip the prompt`, a
value flag as `--code=<value> — the authorization code`), in declared order. A
rule declaring no flags renders no flag area. A word slot may declare
`requires: N` to nest inside the preceding optional's brackets:
`[{ kind: "word", name: "domain", optional: true }, { kind: "word", name: "name", optional: true, requires: 1 }]`
renders `[<domain> [<name>]]`. The chain must be coherent — each nested slot one
bracket level deeper than the one before, running to the end of the slot list —
and it is render only: binding is positional, so a slot fills only after every
earlier slot anyway. A `word-prefix` rule's slot 0 glues to the glyph:
`slots: [{ kind: "word", name: "toolset" }]` renders `+<toolset>`.

A committed word that is not a choice option dies as `enum` — no continuation
repairs it; a choice declaring a free option never enums, since the free option
fills whatever the fixed words and glyphs leave. The reserved-word refusal reads
the slots statically, except at a choice that declares a free option, where it
reads the word's own value: a word-prefix rule's glyph slot and a choice slot's
fixed words and glyph-prefixed values are grammar, not supplier data, so a
reserved word there is accepted, while a word only the free option would fill is
data and refused — and, by the same predicate, never offered. A word slot's
reserved word is refused wherever the line ends. Semantic validation (names
against live state) stays in handlers.

### Freeform tail

A rule may declare `freeform: { label? }` — one field whose value is the raw
remainder of the line after a `--` separator. The separator is fixed `--`,
pi-input-defined, so agents learn one convention across every command. The tail
is amputated at the entry, before flag classification, so nothing in it enters
the matching flow: no token in the tail — `--help` included — can act as
anything but text. Quoting has ended: the value is the raw slice from one past
the separator with one leading whitespace run removed — interior whitespace
preserved, quotes and backslashes literal data (an agent that habitually quotes
gets literal quote marks), and a second `--` inside the tail is data. The
handler receives the tail as a single string, never tokenized into slots.

The label is for rendering: usage lines and error forms render the optional
suffix `… [-- <message>]`, or the default `… [-- <free text>]` when the label is
omitted, and help blocks add the library's `Free text:` line beneath the flag
sections (see Help renderers). The router adds no requiredness of its own — a
run without the separator routes with `text: undefined`, a committed-but-empty
tail routes with `text: ""` — so a required tail is the handler's contract,
enforced in the handler's own vocabulary (narrow `text ?? ""` and refuse). The
field is admissible on `words`, `word-prefix`, `fallback` and `bare` rules — a
`bare` rule declaring it is what makes the sole-word shape (`/note -- body`)
reachable — and a rule carrying a `sub` rejects the field at declaration.
Because the tail begins where `--` says, composition is structural: the declared
slots judge the pre-separator payload only.

The separator is exclusive: a `--` token — a quoted `"--"` counts, the tokenizer
strips quotes — commits the line to a freeform claim, so on a command where no
rule declares `freeform` the line refuses — `Unknown flag --.` with the
`unclaimed-tail` reason, at the site where the head terminates (a `--` inside an
unterminated quote is the exception — it refuses as `unknown-flag`) — instead of
misrouting or silently dropping the tail. `--help` in the head still wins at
every tier; a `--help` appearing only after the separator is tail text, and the
line refuses on such a command.

### Dispatch

Handlers are bound by leaf-rule path, so the dispatch site's lookup stays a
total map with no `undefined` branch:

```ts
const handlers: Handlers<typeof web, MyCtx> = {
	home: async (ctx) => {
		/* status + menu */
	},
	on: async (ctx) => {
		/* … */
	},
	// … every leaf path, one handler each — a missing or extra key is a type error
	"cookies/list": async (ctx) => {
		/* … */
	}
};

const r = await dispatch(web, handlers, ctx, args); // args is what pi hands the registerCommand handler
if (r.kind !== "run") {
	ctx.ui.notify(r.message, r.level); // help and error routes are notices — caller-owned
}
```

The path derivation counts leaf rules only — a rule carrying a `sub` contributes
its nested paths and never its own id, which no route ever targets. Sub-groups
are declared with `defineGroup`, the same const-generic helper scoped to a
`Group`: it keeps the nested ids and match kinds literal so the derivation
reaches paths like `cookies/import` — a sub declared as a plain const or
annotated `: Group` widens them to `string` and silently loses the guarantee.

`dispatch` routes the line and, when it runs a rule, awaits the handler bound to
the run's leaf path with the route's payload; it always returns the `Route`, so
the caller owns every notice — the `if (r.kind !== "run")` line renders help and
error routes (or overrides their wording with `helpText`). A consumer that
dispatches itself reads `route` directly instead.

A run of a rule that declares a freeform tail carries `text` — the raw remainder
after the `--` separator (see the freeform tail section). A help route carries
the matched level's route-form `path` (`""` at the command root), so an
overriding caller re-renders the right block with `helpText(command, r.path)`.
The route carries no field naming which option filled a choice: that is the
exported classifier's answer — `optionOf(args[i], choice)` — the same three-test
order the route applied, so a handler never tests a value's glyph itself, and an
unfilled optional choice's slot reads as `undefined` uncast.

Error routes carry a structural `reason` (`unknown-flag`, `unclaimed-tail`,
`missing-value`, `empty-value`, `missing`, `arity`, `enum`, `exclusive`,
`incomplete-glyph`, `unknown-input`, `reserved`), the route-form `path` of the
rejecting site — the rule's (`cookies/remove`) when a rule rejected the line,
the level's (`""` at the command root) when none claimed it — the rejecting
rule's grammar `form` (the level's when no rule claimed the line — and for
`reserved`, whose site is the level even where a rule claimed it, so overridden
wording lines up with `unknown-input`), and a default-rendered message; every
error ends with a pointer (`See: /web cookies --help.`) — except the enumerated
unknown-flag sentence, which instead lists the accepting sibling `words` and
`bare` rules' own addresses (up to three), each listed address accepting the
offending token when typed back, and so carries no pointer; past three siblings
the list is dropped and the message points at the level's help block. Vocabulary
stays caller-owned: override the wording per reason at the dispatch site without
forking the router — the `path` field lets an overridden message rebuild the
pointer, `form` lets it rebuild the usage sentence, and both let dispatch branch
per family without string-parsing. Detail beyond the route — the offending
token, the missing-value flag name, the failed enum slot, the accepting sibling
list — is rendered into the default message only; an override that wants it
re-derives it from the spec. The `reserved` refusal renders the same default
sentence as `unknown-input` — the router cannot know the user's intent, so the
distinction lives in the reason alone, and a caller wanting specific wording
branches on it. `missing` — an unfilled required slot — renders the
form-expectation sentence (`Expected /…`), while the over-supply `arity` refusal
renders the too-many-arguments sentence: wording overridden per reason never
labels a missing word "too many arguments". The invariant behind it: a spec word
captured in an unprefixed supplier slot — a positional capture — is refused
before any handler runs; a word-prefix rule's glyph slot, a choice slot's fixed
words and glyph-prefixed values, and a declared freeform tail are the only
spec-word positions payload data may occupy. `reserved` fires only where a rule
claims the input — a level with no fallback reports `unknown-input` for a spec
word, so wording keyed on `reason` misses those lines. The router matches
exactly against `reservedLiterals` of the command root — case-strict, the same
policy as verb matching; a caller wanting a wider exclusion owns it in its write
gate.

### Help renderers

All read the same spec, so help cannot drift from dispatch:

- `helpText(command, path?, wording?)` — the help page: blocks of one grammar
  derived from the spec. A block is its heading (`name — summary`), the rule's
  `details` where declared (a leaf's own page and a family's bare block render
  them, the family's other blocks omit them), its full grammar form, its flag
  area (above), and the `Free text:` line when the rule declares a tail. A path
  resolving to a rule renders that rule's leaf page (heading, details, blank
  line, form, flag area, footer); the root or a family renders one block per
  rule, the bare rule's block leading, the level's `notes` following the blocks,
  and the footer (`Add --help to any command for its page.`) last — every help
  page closes with it, the hint's `any` covering the commands a page doesn't
  list, a leaf's parents included. A level with no blocks at all degrades to its
  collapsed usage form as the body, the footer still closing the page. `wording`
  (the exported `HelpWording` record) overrides the tail sentence (`tail`) and
  the footer (`footer`); the pinned defaults are exported as `DEFAULT_TAIL` and
  `DEFAULT_FOOTER`. The overrides apply to `helpText` alone — a help message a
  `route` or `dispatch` returns is rendered with the defaults, carrying its
  `path` so the caller can re-render with its own wording.
- `usageLine(command, path?)` — `usageLine(web, "cookies/remove")` →
  `"Usage: /web cookies remove <name>"`.
- `pointer(command, path?)` — `pointer(web, "cookies")` →
  `See: /web cookies --help.` Like every renderer, the path must resolve; a
  malformed path throws.
- `describeCommand(command)` — the `registerCommand` description, derived from
  the spec's grammar. Named to avoid the test-runner `describe` global.
- `reservedLiterals(command)` — the reserved literals derived from the command's
  tree: every declared `word` plus every choice's fixed options — slot or match
  — at every level (the root and all nested `sub`s), for data-creation-time
  validation. Reservation is tree-scoped — takes the command for the full
  vocabulary the router enforces against. Over-reservation fails loud (a
  supplied name colliding with a declared word is refused at the write gate);
  under-reservation fails latent — the future word that is not in today's tree.
  The exclusion never crosses commands: each command routes its own namespace.

A level's usage line derives from its rules — no level declares one: one entry
per rule in declaration order, joined by a spaced pipe — the rule's selector
word (a family renders its selector plus `<subcommand>`; the children stay in
the family's own line), its slot grammar, and its freeform tail. Flags never
enter the line, and nothing is elided or truncated.

Renderer paths are the route path: rule ids `/`-joined without the command name
(`cookies/remove`), omitted for the root — the same form `Route.path` and
handler `input.path` use, so a handler can re-render help for its own path with
`helpText(command, input.path)`. Every rendered invocation — usage lines, help
pages, error sentences and pointers — derives from the typed match (the declared
`word`, the prefix glyph), never from the rule id: bare and fallback rules
render as their level's address, so any text the engine renders routes back when
typed. Rule ids stay internal identity (handler keys, route paths) and need not
be typeable.

## Command argument completions

`argumentCompletions` derives the argument-completion callback pi's `/command`
machinery expects straight from the spec — no per-command completion code. Wire
it once at `registerCommand` and every position the grammar admits completes
itself:

```ts
import { argumentCompletions, describeCommand } from "pi-input/command";

pi.registerCommand("api", {
	name: "api",
	description: describeCommand(api),
	getArgumentCompletions: argumentCompletions(api)
});
```

### The callback contract

pi calls the callback per keystroke with the raw argument text before the cursor
— everything after the command name and its separating space, untokenized — and
splices the returned item's `value` over that whole prefix. Every value is
therefore the completed line so far with a trailing space (`de` → `defaults␣`),
never a bare next token. The callback sees only text before the cursor; pi
re-appends any after-cursor text, modulo `applyCompletion`'s quote-adjustment
edge, so values assume the cursor sits at the token being typed.

The helper lexes the prefix with the same `scan` `route` consumes and walks the
spec with the same positional logic `route` applies, deriving each position's
legal continuations:

- Branch selectors at a contested first position — the level's first word, where
  no rule owns the position yet — plus a `word-prefix` glyph while it is still
  being typed, plus a match choice's offers beside them: its fixed words as
  selector words are, its glyph as a prefix glyph is, and its free and glyph
  options' supplied values through the rule's supplier. A supplied value an
  earlier sibling's match would claim first under first-claim routing is not
  offered.
- The choice's fixed words at the choice's index.
- The owning rule's declared flags at any position (`--name` for bools,
  `--name=` for value flags), never an ancestor's; consumed flags are
  re-offered, since re-setting a flag is accepted — but a flag another committed
  member of its exclusive set would make refused is not offered.
- `--help` everywhere, last — the router's own vocabulary, accepted at every
  state.
- Past a committed `--` separator — the freeform tail's boundary (see the
  freeform tail section) — nothing is offered, not even a file-path fallback: no
  candidate may leak into tail text. A `--` still being typed is a flag token
  under the cursor and completes as one.

A candidate is offered only when committing it keeps the line routable — or
leaves it under its payload room, an unfilled required slot the next words
repair — so the popup never offers a line the router can never accept. At a dead
prefix (over-arity, an unrepairable enum mismatch, an incomplete glyph, a
committed flag the rule rejects) nothing is offered but `--help`; a line whose
payload room is full offers no next word but keeps its flags. A candidate
containing whitespace is emitted quoted and closed before the trailing space; an
unterminated-quote tail is completed by closing the quote first.

### Suppliers

Free-form payload positions — subjects, positional payloads, `fallback` bodies —
have no spec vocabulary. The optional supplier map answers them, keyed by
leaf-rule path, the same keys as `Handlers`, so a typo'd key in an inline
literal is a compile error (wire inline literals; a map assembled as a
wider-typed variable compiles while its unknown keys silently never fire):

```ts
const suppliers = {
	verify: (partial, slot) =>
		slot.position === 0
			? domains.filter((d) => d.startsWith(partial))
			: (guides[slot.words[0]] ?? []).filter((g) => g.startsWith(partial))
};
```

- `position` is the 0-based free-payload index the partial word fills (0 =
  subject); `name` is the declared word slot's name when the filled position
  reads one (`"domain"`, `"guide"`) — slot identity for a supplier that keys a
  later slot's candidates on an earlier one; only word slots carry names.
  `option` is the choice option the call answers, when the filled position is a
  choice slot and the option takes supplied values — the option's `name`, the
  identity `optionOf` answers; it is omitted — never `undefined` — on every call
  that answers no choice option. `words` lists the payload words already
  committed at this rule, exactly as the handler will receive them as `args`;
  `flags` lists the raw flag tokens seen so far, verbatim as typed — not
  resolved against a leaf, because at a contested position no leaf owns them
  yet.
- `partial` is the token text under the cursor with any opening quote stripped
  and in-quote escapes unescaped (`"coo` → `coo`); under a `word-prefix` rule
  the glyph is stripped too, for that rule's supplier alone. Value assembly
  re-escapes with the same rule and re-adds the glyph.
- **Suppliers own their filtering.** Candidates pass through the helper
  unfiltered, which only wraps them — three drops: a candidate starting with
  `--` (the grammar classifies any `--` token as a flag, so a positional with a
  `--` prefix could never route), a word the reserved-word match accepts, unless
  the slot is one the router's own exemption keeps — the router refuses it
  there, so offering it would commit to a guaranteed refusal — and a candidate
  ending in a backslash whose assembled value is quoted (under an open quote, or
  with whitespace or a leading quote character): a quoted token cannot end in a
  backslash, since the trailing backslash escapes the closing quote and the
  grammar has no other escape (see the Tokenizer grammar section), so the value
  would corrupt on submit; unquoted, a trailing backslash is literal data and is
  kept. The exempt slots keep them: a prefixed subject slot (the glyph claiming
  the rule) and a choice slot's fixed words and glyph-prefixed values (declared
  grammar) — where the choice declares a free option, a word only that option
  would fill is data and drops like any supplier word, so the popup offers
  exactly what the router accepts. Order safest-first: pi accepts the
  highlighted item, and for completions that is the list's first entry, so the
  first candidate is one keystroke from invocation — never destructive-first.
- Suppliers run per keystroke; pi serializes completion requests and passes no
  abort signal, so stick to cheap, cached reads — memory or a cached disk read,
  the vocabulary owner's call. A throwing supplier counts as no candidates, and
  an empty candidate counts as no candidate.
- Flag values complete nothing: they are neither spec vocabulary nor payload
  positions, so a supplier cannot reach them.
- A `word-prefix` supplier is first consulted once its glyph is completely typed
  — never mid-glyph, where the stripped partial does not exist — and sees the
  stripped `partial`, empty at the bare glyph. A rule without a supplier
  completes nothing past the glyph: the subject is typed blind.
- At a choice position the fixed words are offered as they start matching the
  partial — the spec's own vocabulary, never a supplier's — and each glyph
  option's bare glyph is offered as a candidate that does not end the token —
  choosing it leaves the caret inside the word being typed. The free and glyph
  options' supplied values join through per-option calls to the rule's supplier,
  each naming the option it answers in `option`, consulted by the partial
  token's state: while it is empty, once per free and glyph option in declared
  order; while it begins with one of the choice's glyphs, that glyph option
  alone, answered the partial stripped of its glyph; while it is any other
  partial word, the free option alone — a glyph option's values carry the glyph
  in front, so no other partial can match them. The library re-adds a glyph
  option's glyph in front of the values it supplies before the offer test judges
  them, so the test sees the value as typed (a supplied value spelling a
  reserved word is offered and accepted behind its glyph), and a free-option
  value another option would claim — one equal to a fixed word or beginning with
  a choice glyph fills that option, not the free one — is not offered, so the
  popup offers exactly what the router accepts. An option the supplier answers
  with nothing offers nothing.
- At a contested first position a fallback's `position: 0` candidates join the
  branch selectors; spec vocabulary is offered first and the union dedupes
  first-occurrence-wins. In the common case the reserved filter is what keeps a
  shared word to the spec position — the selector-owned supplier word is refused
  before the union — and the dedupe only backstops exempt-slot overlaps.

### Keyboard flow and caveats

- Completions pop as you type; Tab accepts the highlighted suggestion. With the
  popup dismissed, only letters, digits, `-`, `.` and `_` re-open it — a space
  or a glyph typed into a closed popup pops nothing until the next such
  character.
- With the popup dismissed, Tab in argument context opens pi's file-attachment
  completion instead of the argument list. pi owns that trigger; pi-input
  documents it, not fixes it.
- A token under the cursor that begins with `@` is completed by pi's
  file-attachment machinery before the command-argument branch; committed
  `@`-shaped tokens earlier in the line still reach the callback's suppliers.
  When the received prefix itself begins with `@`, pi appends its own separator
  space after the helper's, doubling it — cosmetic, since routing collapses
  whitespace runs, and accepted: suppressing the helper's space would depend on
  an internal pi branch pi-input cannot test.
