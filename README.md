# pi-input

A library for pi extension authors that turns what the user typed or selected
into structured data a handler can act on — command tokenization, dispatch,
help, usage and argument completions — so you declare a command once instead of
hand-rolling argument parsing, `--help` pages and tab completion.

`pi-input` is **not** a pi extension itself. It is a dependency your extension
imports. Your extension owns the command semantics, the status output and the
user-facing surfaces.

## Why

A command written against `pi.registerCommand` directly starts by hand-rolling
argument splitting, verb matching, flags, help text, error sentences and
per-keystroke completions. With `pi-input`, the same `registerCommand` call
takes a declared spec, and routing, help, usage, error pointers and completions
all derive from it — so what a user reads and what runs cannot drift apart.

## Install

```bash
npm install pi-input
```

- Ships source TypeScript — no build step. The entry is `src/command/index.ts`,
  compiled by pi's extension loader alongside your own code.
- One peer, `@earendil-works/pi-tui` (type-only, for the completion item shape);
  npm installs it if missing, while other package managers may require it
  installed explicitly.
- The quickstart imports types from `@earendil-works/pi-coding-agent`; those
  come from your extension's pi setup, not from this package.

There is no root export by design — import a subpath in your extension:

```ts
import { … } from "pi-input/command";
```

## Contents

- [Quick start](#quick-start)
- [What it renders](#what-it-renders)
- [Command specs](#command-specs)
- [Command argument completions](#command-argument-completions)
- [Argument tokenization](#argument-tokenization)
- [Contracts](#contracts)
- [Exports](#exports)
- [Reference](https://github.com/coreyryanhanson/pi-input/blob/main/src/command/README.md)

## Quick start

### First command

A single-rule `/note set <text>`: spec, handler and pi wiring. Replace the
handler body with your behavior.

```ts
import type {
	ExtensionAPI,
	ExtensionCommandContext
} from "@earendil-works/pi-coding-agent";
import {
	defineCommand,
	describeCommand,
	dispatch,
	renderRoute,
	type Handlers
} from "pi-input/command";

const note = defineCommand({
	name: "note",
	rules: [
		{
			id: "set",
			match: { kind: "words", word: "set" },
			summary: "replace the note",
			slots: [{ kind: "word", name: "text" }]
		}
	]
});

const handlers: Handlers<typeof note, ExtensionCommandContext> = {
	set: async (ctx, input) => ctx.ui.notify(`note: ${input.args[0]!}`, "info")
};

export default function (pi: ExtensionAPI) {
	pi.registerCommand("note", {
		description: describeCommand(note),
		handler: async (args, ctx) => {
			const r = await dispatch(note, handlers, ctx, args);
			if (r.kind !== "run") {
				ctx.ui.notify(renderRoute(note, r), r.level);
			}
		}
	});
}
```

`/note set hello` runs the handler; `/note` and `/note --help` render the help
page, and `/note set` renders the missing-argument error — all through
`renderRoute`.

### Adding rules, flags, freeform text and completions

The same command grown to a bare rule, a flag, a freeform tail and argument
completions:

```ts
import type {
	ExtensionAPI,
	ExtensionCommandContext
} from "@earendil-works/pi-coding-agent";
import {
	argumentCompletions,
	defineCommand,
	describeCommand,
	dispatch,
	renderRoute,
	type Handlers
} from "pi-input/command";

const note = defineCommand({
	name: "note",
	rules: [
		{
			id: "home",
			match: { kind: "bare" },
			summary: "show the current note"
		},
		{
			id: "set",
			match: { kind: "words", word: "set" },
			summary: "replace the note",
			slots: [{ kind: "word", name: "text" }],
			flags: [
				{
					kind: "bool",
					name: "force",
					description: "skip confirmation"
				}
			]
		},
		{
			id: "append",
			match: { kind: "words", word: "append" },
			summary: "append a line",
			freeform: { label: "<text>" }
		}
	]
});

const handlers: Handlers<typeof note, ExtensionCommandContext> = {
	home: async (ctx) => ctx.ui.notify("...", "info"),
	set: async (ctx, input) => {
		const force = input.flags.get("force") === true;
		ctx.ui.notify(force ? `replaced: ${input.args[0]!}` : "...", "info");
	},
	append: async (ctx, input) => ctx.ui.notify(input.text ?? "", "info")
};

export default function (pi: ExtensionAPI) {
	pi.registerCommand("note", {
		description: describeCommand(note),
		getArgumentCompletions: argumentCompletions(note),
		handler: async (args, ctx) => {
			const r = await dispatch(note, handlers, ctx, args);
			if (r.kind !== "run") {
				ctx.ui.notify(renderRoute(note, r), r.level);
			}
		}
	});
}
```

Every handler receives `{ path, args, flags, text }`. `dispatch` always returns
the `Route`, so your extension owns every notice; the `if (r.kind !== "run")`
line renders help and error routes through `renderRoute`.

### What your extension owns

- **`ctx` is yours.** It is whatever you pass as `dispatch`'s third argument;
  type the handler map with your own context
  (`Handlers<typeof note, ExtensionCommandContext>`).
- **Handlers are async and awaited.** `dispatch` awaits the bound handler before
  returning the `Route`; there is no cancellation signal and no retry.
- **The library holds no state.** Routing and all derived text are pure over the
  deep-frozen spec and the raw input line, and the handler map is read on each
  call — shared mutable state, concurrency and ordering belong to your
  extension.
- **Notices are yours.** The library never calls `ctx.ui`: status output,
  wording overrides and whether a route notifies at all are your choices.

## What it renders

From the full `/note` spec above, with no hand-written help prose:

```text
show the current note
  /note

replace the note
  /note set <text>
  Flags:
    --force — skip confirmation

append a line
  /note append [-- <text>]
  Free text: everything after `--` is treated as plain text.

Add --help to any command for its page.
```

`helpText(note)` is the root page above; `helpText(note, "set")` renders that
leaf page. The other derived surfaces:

```ts
describeCommand(note); // "/note set <text> | append [-- <text>]"
usageLine(note, "set"); // "Usage: /note set <text>"
pointer(note); // "See: /note --help."
const r = route(note, "set");
if (r.kind !== "run") renderRoute(note, r);
// "Expected /note set <text>. See: /note set --help."
```

## Command specs

`defineCommand` turns a declarative spec into dispatch, help, usage and error
pointers. Every rule declares a one-line `summary`; optional rule `details` and
group `notes` add caller-owned help lines. The spec is deep-frozen (edit it in
place and it throws) and validated at declaration time.

```ts
import { defineCommand, defineGroup } from "pi-input/command";

// defineGroup keeps rule ids and match kinds literal for CommandPaths.
const cookies = defineGroup({
	rules: [
		{
			id: "list",
			match: { kind: "words", word: "list" },
			summary: "list saved cookies"
		},
		{
			id: "clear",
			match: { kind: "words", word: "clear" },
			summary: "clear cookies"
		}
	]
});

const web = defineCommand({
	name: "web",
	notes: ["Cookies are stored per host."],
	rules: [
		{
			id: "home",
			match: { kind: "bare" },
			summary: "live status + menu",
			details: ["Shows current status and available actions."]
		},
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
// "home" | "on" | "cookies/list" | "cookies/clear" | "unknown"

type WebNodePath = import("pi-input/command").CommandNodePaths<typeof web>;
// "home" | "on" | "cookies" | "cookies/list" | …
```

Declare sub-groups with `defineGroup`: a plain const or a sub typed `: Group`
widens nested ids and match kinds to `string` and loses the path guarantee.

### Match kinds

A rule claims the remaining words at its level with one of five kinds: `words`
(exact selector word), `word-prefix` (next word starts with `prefix`), `choice`
(first token picks an option; a free option absorbs the rest), `fallback`
(absorbs unmatched words after at least one word), or `bare` (no words remain;
without one, empty input renders help). A leaf `words` rule with a required slot
can set `bareHelp: true` to render its own help block on bare input instead.
Claims resolve by strength, not declaration order, and a level carries at most
one absorber and one `bare` rule. Details:
[reference](https://github.com/coreyryanhanson/pi-input/blob/main/src/command/README.md#match-kinds).

### Flags

Any `--`-prefixed token is a flag, anywhere on the line, resolved once against
the rule that runs. Declare an ordered `flags` list: bool (`--force` → `true`),
value (`--code=abc` → `"abc"`), or an exclusive set
(`{ kind: "set", label, flags }`); every flag needs a `description` and is
declared once. There are no short flags — single-dash tokens are payload words.
An exact `--help` renders the matching help page and stops. Details:
[reference](https://github.com/coreyryanhanson/pi-input/blob/main/src/command/README.md#flags).

### Slots

Payload words bind in order through `slots`: `{ kind: "word", name, optional? }`
takes one free-form word, and `{ kind: "choice", options, optional? }` takes a
closed verb set of fixed, free or glyph-prefixed options (`fixed`, `free`,
`glyph`). `optionOf(value, choice)` names the filled option; required slots form
a prefix. Details:
[reference](https://github.com/coreyryanhanson/pi-input/blob/main/src/command/README.md#slots).

### Freeform tail

`freeform: { label? }` hands the handler one string — the raw remainder after a
fixed `--` separator, in `input.text` (`undefined` without the separator, `""`
for an empty committed tail). Nothing in the tail is matched, flagged or
tokenized; the label derives the grammar tail, and the `Free text:` sentence
defaults to `DEFAULT_TAIL` and is overridable through `HelpWording` (`tail`).
Details:
[reference](https://github.com/coreyryanhanson/pi-input/blob/main/src/command/README.md#freeform-tail).

### Dispatch

```ts
const handlers: Handlers<typeof web, MyCtx> = {
	home: async (ctx) => {
		/* status + menu */
	},
	on: async (ctx) => {
		/* … */
	},
	// … every leaf path, one handler each — missing/extra keys are type errors
	"cookies/list": async (ctx) => {
		/* … */
	}
};

const r = await dispatch(web, handlers, ctx, args);
if (r.kind !== "run") {
	ctx.ui.notify(renderRoute(web, r), r.level);
}
```

Handlers are keyed by leaf-rule path — a family contributes its nested paths,
never its own id — so the handler map is total with no `undefined` branch.
`dispatch` routes the line and awaits the bound handler when it runs, always
returning the `Route` so the caller owns every notice. A run carries `args`,
resolved `flags`, and `text`; `renderRoute` renders help and error notices. A
help route carries `r.path` for `helpText(command, r.path)`, and error routes
carry `reason`, `form`, `address` and the reason's `ErrorDetail` fields for
wording overrides.

### Help renderers

All read the same spec, so help cannot drift from dispatch:

- `renderRoute(command, route, wording?)` — default rendering of a help or error
  route; narrow `r.kind !== "run"` first (`NoticeRoute` enforces it).
- `helpText(command, path?, wording?)` — the help page: one block per rule
  headed by its `summary`, with derived grammar, flags and `Free text:`; leaf
  pages and bare blocks render `details`, and root/family pages close with
  `notes` and a footer. `wording` (`HelpWording`) overrides `tail` and `footer`.
- `usageLine(command, path?)` — `usageLine(web, "cookies/list")` →
  `"Usage: /web cookies list"`.
- `pointer(command, path?)` — `"See: /web cookies --help."`.
- `describeCommand(command)` — the `registerCommand` description.
- `reservedLiterals(command)` — reserved vocabulary for data validation.

Paths are the route path (`cookies/remove`, omitted at the root), the same form
`Route.path` and `input.path` use, and are type-checked against the spec.
Addresses and grammar derive from the typed match, never the rule id; summaries,
details, notes and flag descriptions are caller-owned prose. Exact derivation
rules live in the
[reference](https://github.com/coreyryanhanson/pi-input/blob/main/src/command/README.md#help-rendering-mechanics).

---

## Command argument completions

`argumentCompletions` derives pi's `getArgumentCompletions` callback straight
from the spec. Wire it once at `registerCommand` and every position the grammar
admits completes itself.

### The callback contract

pi calls the callback per keystroke with the raw argument text before the cursor
and splices the returned item's `value` over that whole prefix. Normally every
value is the completed line so far with a trailing space (`de` → `defaults␣`),
never a bare next token; open-ended candidates (a bare prefix glyph or a value
flag's `--name=`) end mid-token so typing can continue. The callback sees only
text before the cursor; pi re-appends any after-cursor text.

The helper walks the prefix with `route`'s positional logic: selectors and
prefix glyphs, choice options, the running rule's flags (`--name`, `--name=`)
and `--help` last. Past a committed `--` separator nothing is offered; a `--`
still being typed completes as a flag token. A candidate is offered only if
committing it keeps the line routable.

### Suppliers

Free-form payload positions have no spec vocabulary. The optional supplier map
answers them, keyed by leaf-rule path — the same keys as `Handlers`, so a typo'd
key in an inline literal is a compile error (wire inline literals; a wider-typed
variable compiles while unknown keys silently never fire):

```ts
const suppliers = {
	verify: (partial, slot) =>
		slot.position === 0
			? domains.filter((d) => d.startsWith(partial))
			: (guides[slot.words[0]] ?? []).filter((g) => g.startsWith(partial))
};
```

- `position` is the 0-based free-payload index; `name` is the declared word
  slot's name when the position reads one; `option` is the choice option the
  call answers (`optionOf` identity), omitted rather than `undefined`; `words`
  are the payload words committed at this rule; `flags` are raw flag tokens seen
  so far.
- `partial` has any opening quote and escapes resolved (`"coo` → `coo`), with
  the glyph stripped under a `word-prefix` rule or glyph option. Assembly
  re-escapes and re-adds the glyph.
- **Suppliers own their filtering.** The helper only wraps candidates and drops
  any the router would refuse, so the popup offers exactly what routing accepts.
  Order safest-first: pi accepts the highlighted candidate.
- Suppliers run per keystroke with no abort signal: keep reads cheap and cached.
  A throwing supplier or empty result offers nothing.
- Flag values (after `=`) complete nothing. A rule without a supplier completes
  nothing past the glyph.

Offer order, dedupe, the reserved filter, and contested/choice-position call
protocols are in the reference under
[completion mechanics](https://github.com/coreyryanhanson/pi-input/blob/main/src/command/README.md#completion-mechanics-at-contested-and-choice-positions).

### Keyboard flow and caveats

- Completions pop as you type; Tab accepts the highlighted suggestion. With the
  popup dismissed, only letters, digits, `-`, `.` and `_` re-open it.
- With the popup dismissed, Tab in argument context opens pi's file-attachment
  completion instead; pi owns that trigger.
- A token under the cursor starting with `@` goes to pi's file-attachment
  completion first; committed `@`-shaped tokens still reach suppliers.

---

## Argument tokenization

The router splits and unquotes argument text with pi's command-argument grammar
through the internal quote-aware tokenizer. Quotes and backslashes are literal
inside a freeform tail.

The full grammar, including recovery and escaping edges, is in the
[reference](https://github.com/coreyryanhanson/pi-input/blob/main/src/command/README.md#tokenizer-grammar).

---

## Contracts

| Subpath            | What it gives you                                                                                             | Status  |
| ------------------ | ------------------------------------------------------------------------------------------------------------- | ------- |
| `pi-input/command` | Declarative command spec → dispatch, help, usage, error pointers; quote-aware tokenizer as an internal module | shipped |
| `pi-input/ui`      | Shared picker engine and presets                                                                              | planned |

Exact behavior at the edges — refusals, error routes, completion mechanics,
corner cases — is the subject of the
[reference](https://github.com/coreyryanhanson/pi-input/blob/main/src/command/README.md).

## Exports

Everything is exported from `pi-input/command`:

| Export                                                                                       | Kind      | What it does                                                  |
| -------------------------------------------------------------------------------------------- | --------- | ------------------------------------------------------------- |
| `defineCommand`                                                                              | function  | Validate and deep-freeze a command spec                       |
| `defineGroup`                                                                                | function  | Declare a sub-group with literal ids and match kinds          |
| `fixed`, `free`, `glyph`                                                                     | functions | Build `ChoiceOption` arms                                     |
| `optionOf`                                                                                   | function  | Classify which choice option filled a value, or `undefined`   |
| `route`                                                                                      | function  | Route a raw argument string to a `Route`                      |
| `dispatch`                                                                                   | function  | Route and await the bound handler, returning the `Route`      |
| `renderRoute`                                                                                | function  | Default rendering of a help or error route                    |
| `helpText`, `usageLine`, `pointer`, `describeCommand`                                        | functions | Spec-derived help page, usage line, help pointer, description |
| `DEFAULT_TAIL`, `DEFAULT_FOOTER`                                                             | constants | Default help wording overridable through `HelpWording`        |
| `reservedLiterals`                                                                           | function  | Tree-scoped reserved vocabulary for data validation           |
| `argumentCompletions`                                                                        | function  | Build pi's `getArgumentCompletions` callback from a spec      |
| `Command`, `Group`, `Rule`, `LeafRule`, `SubRule`, `BareRule`, `Match`, `Slot`, `ChoiceSlot` | types     | Spec shape                                                    |
| `ChoiceOption`, `Flag`, `FlagEntry`, `FlagSet`                                               | types     | Choice and flag declarations                                  |
| `CommandPaths`, `CommandNodePaths`                                                           | types     | Leaf rule paths / all node paths derived from a spec          |
| `Handler`, `HandlerInput`, `Handlers`                                                        | types     | Handler signature and leaf-path map                           |
| `Route`, `NoticeRoute`, `Flags`, `ErrorReason`, `ErrorDetail`, `Site`                        | types     | Routing results, flag map and structured error detail         |
| `CompletionSlot`, `CompletionSupplier`, `CompletionSuppliers`                                | types     | Supplier callback context and map                             |
| `HelpWording`                                                                                | type      | Help wording overrides                                        |

## Reference

- [`src/command/README.md`](https://github.com/coreyryanhanson/pi-input/blob/main/src/command/README.md)
  — exact edge behavior: tokenizer grammar, freeform tail, declaration-time
  refusals, claim and refusal semantics, reserved-word exemptions, error-route
  structure, help rendering mechanics, completion mechanics and corner cases.
