# pi-input

A library for pi plugin developers that turns what the user typed or selected
into structured data a handler can act on — command tokenization, dispatch, help
and usage — eliminating the CLI plumbing every pi extension repeats.

`pi-input` is **not** a pi extension itself. It is a dependency that your
extension imports. Your extension owns the command semantics, the status output,
and the user-facing surfaces.

> **Status:** `0.1.0` is under development.

---

## Install

```bash
npm install pi-input
```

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
import { defineCommand, route, Handlers } from "pi-input/command";

const web = defineCommand({
	name: "web",
	usage: "on | off | cookies",
	rules: [
		{ id: "home", match: { kind: "bare" } }, // bare /web: live status + menu
		{ id: "on", match: { kind: "words", words: ["on"] }, summary: "turn on" },
		{
			id: "cookies",
			match: { kind: "words", words: ["cookies"] },
			sub: cookies
		},
		{ id: "unknown", match: { kind: "fallback" }, maxPositional: 1 }
	]
});

type WebPath = import("pi-input/command").CommandPaths<typeof web>;
// "home" | "on" | "unknown" | "cookies/home" | "cookies/list" | …
```

### Match kinds

- `words` — the only verb matcher: the leading words must match exactly, and up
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
`./name` convention or an absolute path, neither of which starts with `--`.

### Closed verb slots (`then`)

A rule that takes payload words may declare `then: { enum, optional? }` — a
closed verb slot validated after the payload. Without `subject`, the enum word
is the trailing payload word (`install [chromium|firefox]`); with
`subject: true`, the first payload word is a free-form subject and the enum word
follows it (`<group> [on|off]`). With `optional: true`, zero payload runs with
`args: []` and subject-only input runs with the subject alone; a required slot
refuses under-arity input. Refusals are structural: the error quotes the rule's
own `args` grammar plus the standard pointer. Semantic validation (names against
live state) stays in handlers.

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
		flags: r.flags
	});
} else {
	ctx.ui.notify(r.message, r.level); // help and error routes are notices
}
```

Error routes carry a structural `reason` (`unknown-flag`, `missing-value`,
`empty-value`, `arity`, `enum`, `empty-subject`, `unknown-input`), the
route-form `path` of the level that rejected the input (`""` at the command
root), and a default-rendered message; every error ends with a pointer
(`See: /web cookies --help.`). Vocabulary stays caller-owned: override the
wording per reason at the dispatch site without forking the router — the `path`
field lets an overridden message rebuild the pointer and lets dispatch branch
per family without string-parsing.

### Help renderers

All read the same spec, so help cannot drift from dispatch:

- `helpText(command, path?)` — the per-family block, or a leaf rule's block
  (`args` grammar, flags, `details`) when the path resolves to a rule.
- `usageLine(command, path?)` — `usageLine(web, "cookies/remove")` →
  `"Usage: /web cookies remove <name>"`.
- `menuLines(command)` — one line per rule that declares a `summary`, each with
  a `--help` pointer.
- `pointer(command, path?)` — `pointer(web, "cookies")` →
  `See: /web cookies --help.` Like every renderer, the path must resolve; a
  malformed path throws.
- `describe(command)` — the `registerCommand` description, derived from the
  spec's grammar.
- `reservedLiterals(group)` — the reserved literals derived from one grammar
  level: the declared `words` plus every `then` enum value at that level, for
  data-creation-time validation. Reservation is level-scoped — a literal is
  matched only at the level that declares it — so pass the level whose data
  creation you validate (the root for group names, the `profile` level for
  profile names); nested levels' literals never reserve there.

Renderer paths are the route path: rule ids `/`-joined without the command name
(`cookies/remove`), omitted for the root — the same form `Route.path` and
handler `input.path` use, so a handler can re-render help for its own path with
`helpText(command, input.path)`. Every rendered invocation — usage lines, menu
entries, error sentences and pointers — derives from the typed match (the
declared `words`, the prefix glyph), never from the rule id: bare and fallback
rules render as their level's address, so any text the engine renders routes
back when typed. Rule ids stay internal identity (handler keys, route paths) and
need not be typeable. Note for lint setups: the spec field `then` can trip
`no-thenable` lints — disable that rule for files that declare specs.

---

## Design and migration plan

The full design, the consumer migration plan (tbox, host, portal, gnubrain), and
the admission rules for new subpaths live in
[PLAN-pi-input-migration.md](PLAN-pi-input-migration.md).
