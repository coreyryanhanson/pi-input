# pi-input

A library for pi plugin developers that turns what the user typed or selected
into structured data a handler can act on — command tokenization, dispatch,
help, usage and argument completions — eliminating the CLI plumbing every pi
extension repeats.

`pi-input` is **not** a pi extension itself. It is a dependency that your
extension imports. Your extension owns the command semantics, the status output,
and the user-facing surfaces.

> **Status:** `0.1.0` is feature-complete and unpublished — it publishes after
> the consumer migrations (see PLAN-pi-input-migration.md §11).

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

| Subpath            | What it gives you                                                                                                    | Status              |
| ------------------ | -------------------------------------------------------------------------------------------------------------------- | ------------------- |
| `pi-input/command` | Declarative command spec → dispatch, help, usage, menus, error pointers; quote-aware tokenizer as an internal module | `0.1.0`             |
| `pi-input/ui`      | Shared picker engine and presets                                                                                     | deferred to `0.2.0` |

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

---

## Command router

`pi-input/command` turns a declarative spec into dispatch, help, usage, menus
and error pointers. Declare the command once; parsing, help and errors come from
the shared import — a new `/foo` command adds only its command semantics.

```ts
import { defineCommand, defineGroup, route, Handlers } from "pi-input/command";

// Sub-groups are declared with defineGroup, the const-generic counterpart of
// defineCommand: it keeps the rule ids and match kinds literal, which the
// path derivation (`CommandPaths`, `Handlers`) is computed from. A group
// declared as a plain const or annotated `: Group` widens those to `string`
// and silently loses the path-type guarantee.
const cookies = defineGroup({
	usage: "list | clear [--confirm]",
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
			flags: { known: ["confirm"] }
		}
	]
});

const web = defineCommand({
	name: "web",
	usage: "on | off | cookies",
	rules: [
		{ id: "home", match: { kind: "bare" } }, // bare /web: live status + menu
		{ id: "on", match: { kind: "words", word: "on" }, summary: "turn on" },
		{
			id: "cookies",
			match: { kind: "words", word: "cookies" },
			sub: cookies
		},
		{ id: "unknown", match: { kind: "fallback" }, maxPositional: 1 }
	]
});

type WebPath = import("pi-input/command").CommandPaths<typeof web>;
// "home" | "on" | "unknown" | "cookies/home" | "cookies/list" | …
```

### Match kinds

- `words` — the only verb matcher: the selector word must match exactly, and up
  to `maxPositional` (default 0) further words become the payload. Rules are
  evaluated in order; first match wins; a matched rule owns the outcome, so a
  failing words rule never falls through to a later `fallback`.
- `word-prefix` — the next word starts with `prefix` (`+paint`). The prefix is
  stripped once and the stripped word is the rule's subject (`args[0]`), which
  `maxPositional` counts — so a prefix rule needs `maxPositional` ≥ 1. A token
  that is only the prefix is refused as an empty subject. Prefix-shaped tokens
  in payload position stay handler-owned data.
- `fallback` — matches whatever remains at its level (after ≥1 word); declared
  last, it is the declared unknown-input arm (the menu-echo idiom). With no
  fallback, unmatched words are the unknown-input error; flags present at that
  level are diagnosed first, as the unknown-flag error.
- `bare` — matches only when no words remain at its level; carries the home
  behavior (live status + menu, or a sub's list alias). Where no `bare` rule is
  declared, the menu renders instead.

### Flags

Any token starting with `--` is a flag, never a positional or payload. Flags may
appear anywhere; they are skipped while matching and resolve exactly once
against the rule that runs — the deepest match, never an intermediate
sub-carrying rule. A bare `--help` token renders the deepest matched help block
and stops, before flag resolution or arity checks. Declared bool flags map to
`true`; declared value flags require `--name=value` (a bare `--name` is a
missing-value error, `--name=` an empty-value error); any other `--` token is an
unknown-flag error. Quote stripping is lexical, so `"--x"` is the same flag
token as `--x`; a value containing a space must quote the whole flag token
(`"--code=a b"` — `--code="a b"` yields the value `"a` plus a stray `b"`).
`--`-shaped payloads — realistically file paths — are addressed with the
`./name` convention or an absolute path, neither of which starts with `--`. A
`--` token is the freeform separator where a rule declares a freeform tail (see
the freeform tail section) — a quoted `"--"` counts, the same token the flag
rules would refuse, since the tokenizer strips quotes; anywhere else the line
refuses with the `Unknown flag --.` sentence and the `unclaimed-tail` reason. A
`--` inside an unterminated quote is the exception: the recovery re-reads it as
text, so it reaches flag resolution and refuses as `unknown-flag` — the same
sentence, the other reason. Help must be requested before the separator —
`--help` after it is tail text.

### Closed verb slots (`then`)

A rule that takes payload words may declare `then: { enum, optional? }` — a
closed verb slot validated after the payload. Without `subject`, the enum word
is the trailing payload word (`install [chromium|firefox]`); with
`subject: true`, the first payload word is a free-form subject and the enum word
follows it (`<group> [on|off]`). A word-prefix rule is subject-shaped without
the flag — its stripped word is the subject — so a subject-shaped rule's `then`
slot takes exactly the subject and the enum word (`maxPositional: 2`); a
trailing-slot rule keeps the words before the enum free. With `optional: true`,
zero payload runs with `args: []` and subject-only input runs with the subject
alone; a required slot refuses under-arity input. Refusals are structural: the
error quotes the rule's own `args` grammar plus the standard pointer. Semantic
validation (names against live state) stays in handlers.

### Freeform tail

A rule may declare `freeform: { label }` — one field whose value is the raw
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
suffix `… [-- <message>]`. The router adds no requiredness of its own — a run
without the separator routes with `text: undefined`, a committed-but-empty tail
routes with `text: ""` — so a required tail is the handler's contract, enforced
in the handler's own vocabulary (narrow `text ?? ""` and refuse). The field is
admissible on `words`, `word-prefix`, `fallback` and `bare` rules — a `bare`
rule declaring it is what makes the sole-word shape (`/note -- body`) reachable
— and a rule carrying a `sub` rejects the field at declaration. Because the tail
begins where `--` says, composition is structural: `maxPositional`, `subject`
and a `then` slot judge the pre-separator payload only.

The separator is exclusive: a `--` token commits the line to a freeform claim,
so on a command where no rule declares `freeform` the line refuses —
`Unknown flag --.` with the `unclaimed-tail` reason, at the site where the head
terminates (a `--` inside an unterminated quote is the exception — it refuses as
`unknown-flag`; see Flags) — instead of misrouting or silently dropping the
tail. `--help` in the head still wins at every tier; a `--help` appearing only
after the separator is tail text, and the line refuses on such a command.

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

const r = route(web, args); // args is what pi hands the registerCommand handler
if (r.kind === "run") {
	await handlers[r.path](ctx, {
		path: r.path,
		args: r.args,
		flags: r.flags,
		text: r.text // undefined without the separator, "" when the tail is empty
	});
} else {
	ctx.ui.notify(r.message, r.level); // help and error routes are notices
}
```

A run of a rule that declares a freeform tail carries `text` — the raw remainder
after the `--` separator (see the freeform tail section).

Help routes carry the matched level's route-form `path` (`""` at the command
root), so a caller overriding the wording re-renders the right block with
`helpText(command, r.path)` and branches per family, like error routes.

Error routes carry a structural `reason` (`unknown-flag`, `unclaimed-tail`,
`missing-value`, `empty-value`, `arity`, `enum`, `empty-subject`,
`unknown-input`, `reserved`), the route-form `path` of the rejecting site — the
rule's (`cookies/remove`) when a rule rejected the line, the level's (`""` at
the command root) when none claimed it — the rejecting rule's grammar `form`
(the level's when no rule claimed the line), and a default-rendered message;
every error ends with a pointer (`See: /web cookies --help.`) — except the
enumerated unknown-flag sentence, which instead lists the accepting sibling
`words` and `bare` rules' own addresses (up to three), each listed address
accepting the offending token when typed back, and so carries no pointer; past
three siblings the list is dropped and the message points at the level's help
block. Vocabulary stays caller-owned: override the wording per reason at the
dispatch site without forking the router — the `path` field lets an overridden
message rebuild the pointer, `form` lets it rebuild the usage sentence, and both
let dispatch branch per family without string-parsing. Detail beyond the route —
the offending token, the missing-value flag name, the failed enum slot, the
accepting sibling list — is rendered into the default message only; an override
that wants it re-derives it from the spec. The `reserved` refusal renders the
same default sentence as `unknown-input` — the router cannot know the user's
intent, so the distinction lives in the reason alone, and a caller wanting
specific wording branches on it. The invariant behind it: a spec word captured
in an unprefixed supplier slot — a positional capture — is refused before any
handler runs; the enum slot, a prefixed subject slot, and a declared freeform
tail are the only spec-word positions payload data may occupy. `reserved` fires
only where a rule claims the input — a level with no fallback reports
`unknown-input` for a spec word, so wording keyed on `reason` misses those
lines. The router matches exactly against `reservedLiterals` of the command root
— case-strict, the same policy as verb matching; a caller wanting a wider
exclusion owns it in its write gate.

### Help renderers

All read the same spec, so help cannot drift from dispatch:

- `helpText(command, path?)` — the per-family block, or a leaf rule's block
  (`args` grammar, flags, `details`) when the path resolves to a rule.
- `usageLine(command, path?)` — `usageLine(web, "cookies/remove")` →
  `"Usage: /web cookies remove <name>"`.
- `menuLines(command)` — one line per top-level rule that declares a `summary`,
  each with a `--help` pointer.
- `pointer(command, path?)` — `pointer(web, "cookies")` →
  `See: /web cookies --help.` Like every renderer, the path must resolve; a
  malformed path throws.
- `describeCommand(command)` — the `registerCommand` description, derived from
  the spec's grammar. Named to avoid the test-runner `describe` global.
- `reservedLiterals(command)` — the reserved literals derived from the command's
  tree: every declared `word` plus every `then` enum value, at every level (the
  root and all nested `sub`s), for data-creation-time validation. Reservation is
  tree-scoped — takes the command for the full vocabulary the router enforces
  against. The router refuses a reserved word captured in a positional slot;
  your write gate owns creation-time exclusion beyond that.

Renderer paths are the route path: rule ids `/`-joined without the command name
(`cookies/remove`), omitted for the root — the same form `Route.path` and
handler `input.path` use, so a handler can re-render help for its own path with
`helpText(command, input.path)`. Every rendered invocation — usage lines, menu
entries, error sentences and pointers — derives from the typed match (the
declared `word`, the prefix glyph), never from the rule id: bare and fallback
rules render as their level's address, so any text the engine renders routes
back when typed. Rule ids stay internal identity (handler keys, route paths) and
need not be typeable. Note for lint setups: the spec field `then` can trip
`no-thenable` lints — disable that rule for files that declare specs.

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

The helper lexes the prefix with the same scan `tokenize` wraps and walks the
spec with the same positional logic `route` applies, deriving each position's
legal continuations:

- Branch selectors at a contested first position — the level's first word, where
  no rule owns the position yet — plus a `word-prefix` glyph while it is still
  being typed.
- The `then` enum at the closed verb slot.
- The owning rule's declared flags at any position (`--name` for bools,
  `--name=` for value flags), never an ancestor's; consumed flags are
  re-offered, since re-setting a flag is accepted.
- `--help` everywhere, last — the router's own vocabulary, accepted at every
  state.
- Past a committed `--` separator — the freeform tail's boundary (see the
  freeform tail section) — nothing is offered, not even a file-path fallback: no
  candidate may leak into tail text. A `--` still being typed is a flag token
  under the cursor and completes as one.

A candidate is offered only when committing it keeps the line routable — or
leaves it under its payload room, an arity error the next words repair — so the
popup never offers a line the router can never accept. At a dead prefix
(over-arity, an unrepairable enum mismatch, an empty subject, a committed flag
the rule rejects) nothing is offered but `--help`; a line whose payload room is
full offers no next word but keeps its flags. A candidate containing whitespace
is emitted quoted and closed before the trailing space; an unterminated-quote
tail is completed by closing the quote first.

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
  subject); `words` lists the payload words already committed at this rule,
  exactly as the handler will receive them as `args`; `flags` lists the raw flag
  tokens seen so far, verbatim as typed — not resolved against a leaf, because
  at a contested position no leaf owns them yet.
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
  the rule) and a trailing `then` slot's free positions (the committed word is
  the one the enum branch validates), so the popup offers exactly what the
  router accepts. Order safest-first: pi accepts the highlighted item, and for
  completions that is the list's first entry, so the first candidate is one
  keystroke from invocation — never destructive-first.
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

---

## Design and migration plan

The full design, the consumer migration plan (tbox, host, portal, gnubrain), and
the admission rules for new subpaths live in
[PLAN-pi-input-migration.md](PLAN-pi-input-migration.md).
