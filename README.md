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

| Subpath            | What it gives you                                                                                             | Status  |
| ------------------ | ------------------------------------------------------------------------------------------------------------- | ------- |
| `pi-input/command` | Declarative command spec → dispatch, help, usage, error pointers; quote-aware tokenizer as an internal module | shipped |
| `pi-input/ui`      | Shared picker engine and presets                                                                              | planned |

Exact behavior at the edges — refusals, error routes, completion mechanics,
corner cases — is the subject of the
[reference](https://github.com/coreyryanhanson/pi-input/blob/main/src/command/README.md).

---

## Tokenizer grammar

The tokenizer that backs `pi-input/command` implements pi's command-argument
grammar:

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

---

## Command router

`pi-input/command` turns a declarative spec into dispatch, help, usage and error
pointers. Declare the command once; parsing, help and errors come from the
shared import — a new `/foo` command adds only its command semantics. Every rule
declares a required one-line `summary`, which heads its help block. The declared
spec is deep-frozen: `defineCommand` returns it as authored, and an in-place
edit afterwards throws — declare a new spec instead.

```ts
import {
	defineCommand,
	defineGroup,
	route,
	type Handlers
} from "pi-input/command";

// Sub-groups use defineGroup: the const type parameter keeps rule ids and
// match kinds literal, which the path derivation (`CommandPaths`) computes from.
const cookies = defineGroup({
	rules: [
		{ id: "home", match: { kind: "bare" }, summary: "list cookies" }, // bare /web cookies: list
		{
			id: "list",
			match: { kind: "words", word: "list" },
			summary: "list saved cookies"
		},
		{
			id: "clear",
			match: { kind: "words", word: "clear" },
			summary: "clear cookies",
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
		{ id: "home", match: { kind: "bare" }, summary: "live status + menu" }, // bare /web: live status + menu
		{ id: "on", match: { kind: "words", word: "on" }, summary: "turn on" },
		{
			id: "cookies",
			match: { kind: "words", word: "cookies" },
			summary: "manage cookies",
			sub: cookies
		},
		{
			id: "unknown",
			match: { kind: "fallback" },
			summary: "handle unknown input",
			slots: [{ kind: "word", name: "verb" }]
		}
	]
});

type WebPath = import("pi-input/command").CommandPaths<typeof web>;
// "home" | "on" | "unknown" | "cookies/home" | "cookies/list" | …

type WebNodePath = import("pi-input/command").CommandNodePaths<typeof web>;
// "home" | "on" | "unknown" | "cookies" | "cookies/home" | … — the renderers' path union, family paths included
```

### Match kinds

A level's rules resolve by claim strength, not declaration order: own claims — a
selector word, a prefix, or a match choice's fixed or glyph option — take their
tokens first; an absorber (`fallback`, or a match choice carrying a free option)
takes whatever no own claim took. Declaration order otherwise affects display
only: usage lines and help blocks follow it (except that a level's bare block
leads its page), and popup offers join rule by rule in declaration order for
each rule's own vocabulary, while the absorber's supplier values join after
every rule's own offers, then flags and `--help`. Five match kinds:

- `words` — the verb matcher: the selector word must match exactly, and the
  words after it bind to the rule's declared `slots` (below; default none).
- `word-prefix` — the next word starts with `prefix` (`+paint`). The prefix is
  stripped once and the stripped word becomes slot 0's value, so a prefix rule
  declares slot 0 as a required `word` slot, with any further slots after it. A
  token that is only the prefix is refused as an empty subject.
- `choice` — stands at the level's first token. A fixed or glyph option owns its
  word as a selector does; a free option is the level's absorber, taking every
  first token no own claim took — the level carries one free-carrying choice or
  one `fallback`, never both (refused at declaration), and either occupies any
  position among the rules. The choice materializes as the rule's first slot:
  its value lands at `args` index 0 as typed. A value no option claims leaves
  the rule unclaimed and matching continues at the level — the wrong verb is
  simply not this rule. A declared choice slot after the match closes the rule:
  a rule carries the match choice plus at most one declared choice slot, and the
  two share one option vocabulary — no identity repeated across them.
- `fallback` — the level's absorber: matches whatever remains at its level
  (after at least one word), its first token being whatever no own claim took.
  Its position among the level's rules is unconstrained and display-only. It is
  the declared unknown-input arm — the menu-echo idiom. It must declare at least
  one slot (a slotless fallback is refused at declaration), and its slots bind
  positionally from the level's first token, so the first slot cannot be a
  `choice` — that token is claim territory, and the completer offers the
  position through the supplier map alone. Declare the verbs as a match choice
  instead.
- `bare` — matches only when no words remain at its level; carries the home
  behavior (live status + menu, or a sub's list alias). Where no `bare` rule is
  declared, the menu renders instead.

### Flags

Any token starting with `--` is a flag — never a positional or payload. Flags
may appear anywhere; they are skipped while matching and resolve exactly once
against the rule that runs — the deepest match, never an intermediate
sub-carrying rule. Two committed members of one exclusive set refuse the line
before any handler runs; the same flag twice is not a conflict.

A rule declares its flags as one ordered list of entries — a single flag
(`{ kind: "bool", name, description }` or
`{ kind: "value", name, description }`, names without the leading `--`; the
required `description` is the reader-facing gloss the help block renders beside
the flag) or an exclusive set of two or more such flags
(`{ kind: "set", label, flags: [...] }`; the required `label` heads the set's
help section and is unique on the rule); a flag is declared exactly once.

Declared bool flags map to `true`; declared value flags require `--name=value`
(a bare `--name` is a missing-value error, `--name=` an empty-value error); any
other `--` token is an unknown-flag error. `--`-shaped payloads — realistically
file paths — are addressed with the `./name` convention or an absolute path,
neither of which starts with `--`. There is no short-flag form: a single-dash
token (`-x`) is a payload word, not a flag.

A bare `--help` token renders the deepest matched help block and stops.

### Slots

A rule that takes payload words declares `slots` — the positional payload
grammar, one slot per payload word in binding order. Two slot kinds:

- `{ kind: "word", name }` — one free-form word. Required unless
  `optional: true`; the handler receives it in `args` at the slot's index.
- `{ kind: "choice", options }` — a closed verb set: the value must fill one of
  `options`, each an exported `ChoiceOption` — a fixed word, a free word, or a
  glyph option carrying values behind its own leading glyph; the exported
  constructors `fixed(word)`, `free(name)` and `glyph(glyph, name)` build the
  three arms, the object literal being the canonical form they spell. Required
  unless `optional: true`; at most one declared choice slot per rule, and it
  leads the rule's slots or closes them — a required choice fills before any
  slot after it, as any required slot does, and an optional choice is only
  expressible at the end of input, so a choice between other slots is refused; a
  line ending before an optional choice runs with the earlier slots' words
  alone. A rule may instead declare the choice as its match — the same shape at
  the level's first token (see Match kinds above); a rule carries the match
  choice plus at most one declared choice slot. A choice carries two or more
  options — one alternative is not a choice — and its options must be mutually
  identifiable: no repeated fixed word or option name, no fixed word doubling as
  an option's name, no glyph that begins with another (equal included), no fixed
  word beginning with a glyph, and at most one free option — a second vocabulary
  declares its own glyph option.

Filling: a fixed option fills by equality. A value beginning with a choice glyph
fills that glyph option and reaches the handler as typed, glyph included — the
handler strips the option's own payload prefix; a value that is only the glyph
is refused as `incomplete-glyph`. A free option fills any value the fixed words
and glyphs leave, as typed. Which option filled is the exported classifier's
answer — `optionOf(value, choice)`, the one three-test order the route applies
over the options the spec declares, answered by the option's identity (a fixed
option by its word, a free or glyph option by its name) and `undefined` for an
unfilled slot, so a handler reads `args[index]` and passes it uncast instead of
testing glyphs itself.

A leaf rule may declare `bareHelp: true`: truly bare input — no payload word, no
`--` separator — renders the rule's own help block instead of the `missing`
refusal, declarable only on a words rule whose required prefix is non-empty
(validation refuses it anywhere it would never answer).

Required slots form a prefix: once a slot declares `optional: true`, every later
slot of that rule must be optional too — binding is positional, so a required
slot behind an optional one could only fill when the optional one did. The
router refuses a line that leaves a required slot unfilled with the `missing`
error, quoting the rule's grammar plus the standard pointer — requiredness is
the router's, not the handler's prose.

The help grammar derives from the slot list: `<name>` / `[<name>]` for word
slots, `<a | b>` / `[a | b]` for choice slots. Declared flags never enter the
grammar — they render in the rule's flag area — so the derived text states
exactly what routing accepts. The flag area renders beneath the form: one
`Flags:` section for the rule's single flags, then one section per exclusive set
headed by its declared `label`, every member on its own line as
`token — description` in declared order; a rule declaring no flags renders no
flag area. A `word-prefix` rule's slot 0 glues to the glyph:
`slots: [{ kind: "word", name: "toolset" }]` renders `+<toolset>`.

Reserved words are refused in the slots that carry handler data — the full
exemption matrix is in the reference. Semantic validation (names against live
state) stays in handlers.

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
field is admissible on `words`, `word-prefix`, `choice`, `fallback` and `bare`
rules — a `bare` rule declaring it is what makes the sole-word shape
(`/note -- body`) reachable — and the rule union refuses it on a rule carrying a
`sub`. Because the tail begins where `--` says, composition is structural: the
declared slots judge the pre-separator payload only.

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
	ctx.ui.notify(renderRoute(web, r), r.level); // help and error routes are notices — caller-owned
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
the caller owns every notice — the `if (r.kind !== "run")` line renders the help
and error routes through `renderRoute` (or renders its own wording from the
route's structure). A consumer that dispatches itself reads `route` directly
instead.

A run of a rule that declares a freeform tail carries `text` — the raw remainder
after the `--` separator (see the freeform tail section). A help route carries
the matched level's route-form `path` (`""` at the command root), so an
overriding caller re-renders the right block with `helpText(command, r.path)`.
The route carries no field naming which option filled a choice: that is the
exported classifier's answer — `optionOf(args[i], choice)` — the same three-test
order the route applied, so a handler never tests a value's glyph itself, and an
unfilled optional choice's slot reads as `undefined` uncast.

Help and error routes carry no prose — the route is structure, `renderRoute` is
the default rendering, and wording stays caller-owned. An error route carries a
structural `reason` (`unknown-flag`, `unclaimed-tail`, `missing-value`,
`empty-value`, `missing`, `arity`, `enum`, `exclusive`, `incomplete-glyph`,
`unknown-input`, `reserved`), the rejecting site's route-form `path`, its
grammar `form` and typed `address` — the fields of the exported `Site<C>` type,
for helpers that render their own wording; `renderRoute(command, r)` composes
the default sentence from that structure, and a caller overriding the wording
per reason renders from the same fields at the dispatch site without forking the
router. What each reason's route carries field by field, the unknown-flag
sibling enumeration and the `reserved` invariant are in the
[reference](https://github.com/coreyryanhanson/pi-input/blob/main/src/command/README.md).

### Help renderers

All read the same spec, so help cannot drift from dispatch:

- `renderRoute(command, route, wording?)` — the route's default rendering:
  `helpText` for a help route, the reason's default error sentence for an error
  route, composed from the route's structure (above). A run route is handled,
  not rendered — narrow with `if (r.kind !== "run")` first, the parameter type
  (`NoticeRoute`) enforcing it.
- `helpText(command, path?, wording?)` — the help page: blocks of one grammar
  derived from the spec. A block is its heading (the rule's `summary`, alone;
  `summary` is required on every rule), the rule's `details` where declared (a
  leaf's own page and a family's bare block render them, the family's other
  blocks omit them), its full grammar form, its flag area (above), and the
  `Free text:` line when the rule declares a tail. A path resolving to a rule
  renders that rule's leaf page (heading, details, blank line, form, flag area,
  footer); the root or a family renders one block per rule, the bare rule's
  block leading, the level's `notes` following the blocks, and the footer
  (`Add --help to any command for its page.`) last — every help page closes with
  it, the hint's `any` covering the commands a page doesn't list, a leaf's
  parents included. A level with no blocks at all degrades to its collapsed
  usage form as the body, the footer still closing the page. `wording` (the
  exported `HelpWording` record) overrides the tail sentence (`tail`) and the
  footer (`footer`); the pinned defaults are exported as `DEFAULT_TAIL` and
  `DEFAULT_FOOTER`. The overrides apply to `helpText` and, forwarded for help
  routes, to `renderRoute`.
- `usageLine(command, path?)` — `usageLine(web, "cookies/remove")` →
  `"Usage: /web cookies remove <name>"`.
- `pointer(command, path?)` — `pointer(web, "cookies")` →
  `See: /web cookies --help.` Like every renderer, the path is type-checked
  against the spec (`CommandNodePaths`, family paths included); `resolve` still
  refuses a malformed path at runtime, guarding dynamically built strings.
- `describeCommand(command)` — the `registerCommand` description, derived from
  the spec's grammar.
- `reservedLiterals(command)` — the reserved literals derived from the command's
  tree: every declared `word` plus every choice's fixed options — slot or match
  — at every level (the root and all nested `sub`s), for data-creation-time
  validation. Reservation is tree-scoped — takes the command for the full
  vocabulary the router enforces against. Over-reservation fails loud (a
  supplied name colliding with a declared word is refused at the write gate);
  under-reservation fails latent — the future word not yet in the command's
  tree. The exclusion never crosses commands: each command routes its own
  namespace.

A level's usage line derives from its rules — no level declares one: one entry
per contributing rule in declaration order, joined by a spaced pipe — the rule's
selector word (a family renders its selector plus `<subcommand>`; the children
stay in the family's own line), its slot grammar, and its freeform tail. A bare
rule without `freeform` contributes no entry, so a bare-only level renders its
address alone. Flags never enter the line, and nothing is elided or truncated.

Renderer paths are the route path: rule ids `/`-joined without the command name
(`cookies/remove`), omitted for the root — the same form `Route.path` and
handler `input.path` use, so a handler can re-render help for its own path with
`helpText(command, input.path)`. The path argument is type-checked
(`CommandNodePaths`), so a mistyped literal fails to compile and a notice
route's path flows into `renderRoute` uncast. Every rendered address and grammar
— usage lines, help-page form lines, error sentences and pointers — derives from
the typed match (the declared `word`, the prefix glyph), never from the rule id:
bare, fallback and choice-match rules render as their level's address, so any
text the engine renders routes back when typed. Summaries, details, notes and
flag descriptions are caller-owned prose. Rule ids stay internal identity
(handler keys, route paths) and need not be typeable.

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

The helper walks the prefix with the same positional logic `route` applies,
deriving each position's legal continuations: the branch selectors and a
still-typing `word-prefix` glyph at the contested first position, the choice's
fixed words and still-typing glyph at the choice's index, the owning rule's
declared flags at any flag or empty token (`--name` for bools, `--name=` for
value flags) — never an ancestor's — and `--help` in the same positions, last.
Past a committed `--` separator — the freeform tail's boundary (see the freeform
tail section) — nothing is offered, not even a file-path fallback: no candidate
may leak into tail text. A `--` still being typed is a flag token under the
cursor and completes as one.

A candidate is offered only when committing it keeps the line routable — or
leaves it under its payload room, an unfilled required slot the next words
repair — so the popup never offers a line the router can never accept. The
deliberate exception is the open-ended candidate — a bare glyph (`+`) and a
value flag's `--name=` — which ends mid-token for the user to finish and routes
to that token's own `incomplete-glyph` / `empty-value` refusal if submitted. At
a dead prefix nothing is offered but `--help`; a line whose payload room is full
offers no next word but keeps its flags.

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
  and in-quote escapes unescaped (`"coo` → `coo`); under a `word-prefix` rule,
  and under a choice's glyph option from its glyph onward, the glyph is stripped
  too, for those suppliers alone. Value assembly re-escapes with the same rule
  and re-adds the glyph.
- **Suppliers own their filtering.** The helper only wraps candidates (quoting,
  the glyph, the trailing space) and applies three drops — a candidate starting
  with `--`, a word the reserved-word match accepts outside the exempt slots,
  and a candidate whose assembled quoted value would end in a backslash — so the
  popup offers exactly what the router accepts. Order safest-first: pi accepts
  the highlighted item, and for completions that is the list's first entry, so
  the first candidate is one keystroke from invocation.
- Suppliers run per keystroke; pi serializes completion requests and passes no
  abort signal, so stick to cheap, cached reads — memory or a cached disk read,
  the vocabulary owner's call. A throwing supplier counts as no candidates, and
  an empty candidate counts as no candidate.
- Flag values complete nothing: they are neither spec vocabulary nor payload
  positions, so a supplier cannot reach them.
- A glyph option's supplier — a `word-prefix` rule's, or a choice's glyph
  option's — is first consulted once that option's glyph is completely typed —
  never mid-glyph, where the stripped partial does not exist — and sees the
  stripped `partial`, empty at the bare glyph. A free option's supplier is
  consulted at every partial that does not begin with a glyph, the empty one
  included. A rule without a supplier completes nothing past the glyph: the
  subject is typed blind.

The choice-position call protocol — per-option calls to the rule's supplier —
and the contested first position's offer union (offered order, dedupe, the
reserved filter) are specified in the
[reference](https://github.com/coreyryanhanson/pi-input/blob/main/src/command/README.md).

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
