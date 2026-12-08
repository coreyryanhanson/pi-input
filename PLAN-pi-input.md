# pi-input — design and implementation plan

> Target version **0.1.0**, exact-pinned in consumers while the API settles.
> `0.1.0` ships `./command`, with the tokenizer as its internal `./parse` module
> (no exports-map entry); `./ui` follows in the next minor and is not designed
> here.

## 1. The problem

Every extension re-implements the same CLI plumbing and the copies drift:

| Area                    | Sites today            | Evidence                                                                                                                                                                                                                   |
| ----------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tokenization            | ~10–16 across 4 repos  | host `api-toggle.ts:337,428`, `secrets-command.ts:74`, `oauth-command.ts:206,591`, `delete-command.ts:63`, `verify-command.ts:110`; portal `browser-toggle.ts:194-197`; tbox `src/list.ts:573`; gnubrain `kbCommand.ts:43` |
| Help / usage            | 4 repos                | host `helpText()` ×4 + usage repeated in errors, menus and README; tbox `LIST_HELP`, `DEFAULTS_HELP`, menu line, `registerCommand` description; gnubrain `USAGE`/`TOOLS_USAGE` + description; portal has none              |
| Pickers                 | 4 components / 3 repos | host `core/select-picker.ts` (171), portal `cookie-picker.ts` (452) + `browser-install.ts:218`, tbox `src/group-editor.ts` (397)                                                                                           |
| Mode fallbacks          | 6+ branches / 3 repos  | portal `core/shared/cookie-source.ts:47`, `browser-install.ts:441`; host `select-picker.ts:36,95`, `guide-picker.ts:60`; tbox `groups.ts:88`                                                                               |
| Error/notice formatting | weak                   | `errMessage` exists once (portal `core/shared/errors.ts`); inline `err instanceof Error ? … : String(err)` scattered; no shared implementation                                                                             |

The platform gaps that cause the copying:

- `parseCommandArgs`
  (`pi/packages/coding-agent/src/core/prompt-templates.ts:25`) is exported from
  that module but not re-exported by the package: `src/index.ts` exports only
  `parseArgs` (which takes a pre-split `string[]`), and the package `exports`
  map blocks deep imports.
- `RegisteredCommand` is
  `{ name, sourceInfo, description?, getArgumentCompletions?, handler }`;
  extensions register `Omit<RegisteredCommand, "name" | "sourceInfo">` — no
  usage, help or argument hint; pi has no `/help` and no generic `--help`.
- `ctx.ui.custom` exists only in TUI; RPC resolves it to `undefined as never`;
  json/print use a no-op UI context.

**Stance: do not rely on upstream.** pi aims to be minimal. This library takes
what pi has already developed as a starting point and extends it locally. No
upstream issues are filed and nothing gates the package.

## 2. What done looks like

1. A new `/foo` command adds only its command semantics: parsing, help and
   errors come from a shared import; picker fallbacks follow with `./ui` in
   `0.2.0`.
2. Exception prose disappears from each package's `AGENTS.md` because the shared
   behavior is the default, leaving the file free to describe the plugin's
   unique value.
3. Existing components are refactored incrementally — not only future code.

## 3. Scope and non-goals

In scope: `./command`, with the tokenizer as its internal `./parse` module.

Explicitly deferred:

- `./ui` — `0.2.0`. Picker engine and presets; parked draft in
  [PLAN-pi-ui.md](PLAN-pi-ui.md), not reviewed until `0.1.0` lands. The command
  module must not block on it.
- `./notice` — messages/suggestions. `errMessage` has one implementation and no
  CLI "did you mean" matcher exists; admitting it would fail the ≥3-repo bar.
  The spec's verb lists make a suggestion matcher cheap to add later.
- Full TUI extraction.
- README table generation (the tables stay manually synced).
- Any upstream request.
- Settings reading. `getAgentDir()` / `SettingsManager` are platform imports;
  they stay out of this package (the old settings TODO remains the reference).

Hard rules:

- Dependencies: the node stdlib plus pi packages. This library serves the Pi
  ecosystem only and never aims beyond it, so pi packages are ordinary peers
  once actually imported (`@earendil-works/pi-tui` and
  `@earendil-works/pi-coding-agent` when a type or component is worth importing)
  — no optional peers, no structural shims invented to avoid them.
- Compile clean under `exactOptionalPropertyTypes` + `noUncheckedIndexedAccess`.
- Never a dependency between `pi-input` and `pi-tool-masking` in either
  direction.
- No root barrel: consumers import a subpath.

## 4. Repo shape

One package at `/root/pi-input`, source-only TypeScript, published like
`pi-tool-masking` (no build step; consumers compile the source).

**Codevelopment before release.** During the consumer phases, consumers do not
consume a published version: each installs `pi-input` via a local file link,
using the same codevelop-with-links workflow `pi-tool-masking` follows. The
linked working copy tracks every edit, so migrations can reshape the API freely
without version churn or re-publishing. `0.1.0` is published only once the shape
has survived all four consumer migrations; each consumer then swaps the link for
the exact-pinned published version as part of its release PR, and the lockstep
rule (§7) governs when host and portal actually ship.

```json
{
	"name": "pi-input",
	"version": "0.1.0",
	"type": "module",
	"exports": {
		"./command": "./src/command.ts"
	},
	"files": ["src", "README.md", "AGENTS.md"]
}
```

No `"."` entry: `import "pi-input"` fails by design. No `./parse` entry either:
the §12.5 census found no tokenizer-only call site — every tokenization site
feeds command dispatch (the only other `split(/\s+/)` sites parse data, not
commands: OAuth scope strings in host `auth.ts`, a CDX response line in
`wayback-availability/helper.ts`) — so the tokenizer ships as an internal module
of `./command` and the export is re-added only when a real call site appears.
`./ui` is added to the map when it lands, together with its
`@earendil-works/pi-tui` and `@earendil-works/pi-coding-agent` peers — a peer
enters `package.json` with its first real import, not in advance; `0.1.0`
declares no peers.

**Why subpaths.** Each contract gets its own file and a consumer imports exactly
what it uses. One package means one version train — subpaths do **not** isolate
versions, and they do **not** exist to keep `pi-tui` away from anyone: every
consumer is a Pi extension, so `pi-tui` is always installed.

## 5. Contracts

### 5.1 The tokenizer — internal `src/parse.ts`

Implements pi's command-argument grammar for `./command`. Internal to the
package — no exports-map entry (§4 has the census); re-add one only when a real
call site appears.

```ts
export interface ParsedCommand {
	verb: string; // never undefined
	args: string[]; // quote-aware split of the remainder
}
export function parseCommand(raw: string): ParsedCommand;
```

- Whitespace delimits tokens; `"…"` and `'…'` quoting makes inner whitespace
  significant; a backslash immediately before the enclosing quote character
  escapes that quote (`"say \"hi\""` → `say "hi"`), and every other backslash,
  inside or outside quotes, is literal (`"C:\dir\file"` keeps its backslashes);
  quotes open only at token start, so `it's` stays whole.
- Unterminated quotes **recover** (pi-conformant): the quote becomes literal
  text and the space still splits.
- Quotes never open mid-token, so a value cannot be quoted: `--code="a b"` is
  the value `"a` plus a stray positional `b"` (§5.2 documents the flag case).
- `verb` is the first token **after** quote processing. No `tail` field.
- Empty or whitespace-only input yields `{ verb: "", args: [] }`.

Measured grammar (conforms to pi's parser):

| input                                  | result                                                       |
| -------------------------------------- | ------------------------------------------------------------ |
| `cookies import "/tmp/my cookies.txt"` | verb `cookies`, args `["import", "/tmp/my cookies.txt"]`     |
| `"on" off`                             | verb `on`, args `["off"]`                                    |
| `"a b` (unterminated)                  | verb `"a`, args `["b"]`                                      |
| `"a""b"`                               | verb `a"b"`, args `[]`                                       |
| `"C:\dir\file"`                        | verb `C:\dir\file`, args `[]`                                |
| `"C:\"`                                | verb `"C:\"`, args `[]` (recovery returns the text verbatim) |
| `"say \"hi\""`                         | verb `say "hi"`, args `[]`                                   |
| `it's`                                 | verb `it's`, args `[]`                                       |
| `a ""`                                 | verb `a`, args `[""]`                                        |

**Conformance rule (out-of-band verified):** for any input containing at least
one token, `[verb, ...args]` deep-equals pi's `parseCommandArgs(raw)`. The
single divergence is empty/whitespace-only input, where pi returns `[]` and this
API returns `{ verb: "", args: [] }`.

**Why no `tail`.** A verbatim remainder is a second grammar: it cannot express
two free-form values, it forces the tokenizer to stay quote-blind (otherwise the
tail keeps quote characters and a quoted path fails), and it cannot be served by
pi's token shape. Quoting covers spaces instead, so any number of free-form
arguments works. Cost: unquoted `import /tmp/my cookies.txt` becomes
`import "/tmp/my cookies.txt"`.

**Fixtures.** Port
`pi/packages/coding-agent/test/prompt-templates.test.ts:356-459` verbatim as a
table (including the unterminated-quote and apostrophe cases), with an
attribution comment (MIT, Earendil Inc.). Add the empty-input divergence as its
own test. The `[verb, ...args]` relation stays the stated contract, but it
cannot be asserted in CI — `parseCommandArgs` is not re-exported and the exports
map blocks deep imports (§1) — so parity is verified once out-of-band against
`/root/pi` with a throwaway script and recorded as a comment on the fixture
table. Every row of the measured-grammar table above that pi's fixture table
does not contain — currently `"on" off`, `"a""b"`, `"C:\"` and `"say \"hi\""` —
becomes an explicit named fixture from that verified table.

### 5.2 `./command`

Turns a declarative spec into dispatch, help, usage, menus and error pointers.
One grammar for every command; no hand-written `--help` blocks.

```ts
type Match =
	| { kind: "words"; words: string[] } // these words, then up to maxPositional more
	| { kind: "word-prefix"; prefix: string } // next word begins with prefix, e.g. "+"
	| { kind: "fallback" } // anything left at this level (after ≥1 word); with no fallback declared, unmatched words are an error
	| { kind: "bare" }; // zero words remain at this level

interface Rule {
	id: string;
	match: Match;
	args?: string; // grammar for help, e.g. "<domain> [guide]"
	summary?: string;
	details?: string[];
	flags?: { known: readonly string[]; values?: readonly string[] }; // known: bare bool flags; values: flags that require `--name=value`
	maxPositional?: number; // default 0; payload words allowed after `words`
	subject?: boolean; // the first payload word is a free-form subject; the enum slot, when present, follows it
	then?: { enum: readonly string[]; optional?: boolean }; // closed verb slot: validates the payload word after the subject (the trailing word when there is no subject)
	sub?: Command; // verb family at level 2 (may end in a fallback)
}

interface Command {
	name: string; // "tbox" | "api" | "web" | "kb"
	usage: string; // grammar only, no "Usage: " prefix
	rules: Rule[];
	notes?: string[];
}

/** Flag names are without the leading `--`. A bool flag maps to `true`; a value
 *  flag maps to its value without the `=` (`--code=abc` maps to `abc`). */
type Flags = ReadonlyMap<string, string | true>;
```

#### The flag invariant

**Any token starting with `--` is a flag, never a positional or payload — with
no exceptions.** Value flags carry their value inline (`--code=abc`), so no
token after a flag can ever be mistaken for a positional or a rule word. This is
host's `parseFlags` (`core/oauth-command.ts:159-198`) promoted to the shared
pass, with its space-separated value grammar replaced by required `=` syntax:

1. Check `words.includes("--help")` on the tokenized array **first** — one list
   lookup, no scan of its own. A bare `--help` token is help; a value can only
   carry the text `--help` via `=` (`--code=--help` is a value, not help). Drop
   those tokens before the rest of the pass.
2. A declared bool flag is recognized bare (`--confirm`).
3. A declared value flag must be `--name=value`; a bare `--name` is a
   missing-value error and `--name=` is an empty-value error.
4. Any other token starting with `--` is an unknown-flag error (reason
   `unknown-flag`, rendered by the default renderer described with the `Route`
   union below; `--confirm=true` on a bool flag is likewise unknown).
5. The remainder are positionals.

No escape hatch: no bare `--` terminator, no short `-x` flags, and no quoting
exception — the tokenizer strips quotes, so `"--x"` is the same token as `--x`.
Consequences: flags may appear anywhere; a payload token that starts with `--`
is unaddressable and fails loud (`Unknown flag`), never silently routed as a
value. The invariant binds producers as well as consumers: every emitter of flag
syntax — help text, completion nudges, agent-tool hints — emits the `=` form, so
nothing teaches a grammar the router rejects (§7, Phase 4). File paths — the
only realistic `--`-prefixed payload in the four consumers — are addressed with
the `./name` convention or an absolute path, neither of which starts with `--`;
profile names cannot begin with `-` once Phase 5 tightens `PROFILE_NAME_RE` to
`^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,63}$` (§8), and domains and the other name-shaped
payloads cannot begin with `-`. After unquoting, a token exactly `--help` is
still help. No quoting inside a value either: quotes open only at token start
(§5.1), so `--code="a b"` tokenizes as `--code="a` plus `b"` — the value is
everything after the first `=`, quotes included — and `--code="abc"` stores
`"abc"` with literal quotes. A value containing a space is expressible only by
quoting the whole flag token: `"--code=a b"` tokenizes as the single token
`--code=a b`, so the value after the first `=` is `a b` — quoting the value
alone is the wrong form above. Multi-word payloads stay positional words.

#### Routing

```text
tokenize → note `--help` (drop the token, remember the request)
        → ordered word match, skipping `--` tokens
        → a remembered help request renders the deepest matched block — root
          usage, a sub's family block, or a matched rule's usage/`details`
          block — and stops, before flag resolution or arity checks
        → recurse into sub, carrying the skipped `--` tokens; zero words left
          at a level runs that level's `bare` rule, else menu/help; words left
          with no match run that level's `fallback`, else the unknown-input
          error → resolve the carried flags exactly once, against the rule
          that runs → Route
```

There is no flag pass before matching. Flags are carried through recursion and
resolve exactly once, against the rule that actually runs — the deepest match,
never an intermediate sub-carrying rule — so `/web cookies remove x --confirm`
resolves `--confirm` against `remove`'s declared set, not the flag-less
`cookies` carrier. The matcher skips every `--`-prefixed token as opaque — safe
because the invariant leaves no bare value tokens behind. The remaining words
are still matched to find the **level**, so `/web cookies --help` renders the
`cookies` block rather than the top-level usage. With no words remaining at a
level, that level's `bare` rule runs with `args: []` — the command's home
behavior, not help. Where no `bare` rule is declared, the menu renders instead
(the root menu at the top level, the family block at a sub). Flags-only input
has zero remaining words and routes exactly like bare input, with the flags
resolved against the bare rule; where no `bare` rule exists, they resolve
against an empty declared set, so any flag is an unknown-flag error and only
flag-free bare input reaches the menu. `--help` never reaches a bare rule: it is
dropped in step 1, so `/web --help` renders usage even where a bare rule exists.
A remembered help request also wins over payload words and arity errors:
`/web cookies import x --help` renders the `import` rule's block and does not
run — the help check sits after the level is matched and before flag resolution,
matching today's host short-circuit (`parts.includes("--help")` precedes every
parse: `secrets-command.ts:78`, `verify-command.ts:112`, `delete-command.ts:65`,
`oauth-command.ts:209`). Where words remain at a level and no rule matches, that
level's `fallback` runs; a level with no `fallback` has no implicit outcome —
the router returns the standard unknown-input error
(`Unknown input for /api — see /api --help.`, vocabulary caller-owned). A
`fallback`'s payload is the unmatched words, bounded by `maxPositional` like any
rule. The menu-echo idiom host and portal use today
(`Unknown /api subcommand: "bogus".` above the info-level status + menu,
`api-toggle.ts:548-568`, `browser-toggle.ts:288-307`) is declared, not built in:
those consumers declare a terminal `fallback` rule with `maxPositional: 1` whose
handler renders `menuLines()` plus the status lines and the first unmatched word
as the echo — words beyond it are an arity error, where today they are silently
ignored (§7) — visible in the spec, like the `bare` rule it mirrors.

The router returns the `Route` union below.

```ts
type Route<Path = string> =
	| { kind: "run"; path: Path; id: string; args: string[]; flags: Flags }
	| { kind: "help"; message: string; level: "info" }
	| { kind: "error"; reason: ErrorReason; message: string; level: "error" };
```

The error arm carries a structural `reason`
(`"unknown-flag" | "missing-value" | "empty-value" | "arity" | "enum" | "empty-subject" | "unknown-input"`)
and a default-rendered `message`; a consumer may override the wording per reason
without forking the router (§12.3: vocabulary caller-owned, structure shared).
This is also what lets a missing-value error say `use --code=<value>` instead of
a bare refusal.

- Rules are evaluated in order; first match wins. A matched `words` rule owns
  the outcome — success or its own arity/flag error — so a failing words rule
  never falls through to a later `fallback`; order is load-bearing for
  `fallback` rules (e.g. `/web profile <name>` runs last and only when no words
  rule matched).
- `match: "words"` is the only verb matcher: the leading words must match
  exactly, and up to `maxPositional` further words become the payload in `args`.
  `maxPositional: 0` (the default) makes the rule a closed verb. Both shapes are
  one kind because arity is a number, not a match strategy.
- `match: "word-prefix"` matches when the next word starts with `prefix`, e.g.
  the word `+paint` in `/tbox +paint`. The payload is that word with the prefix
  removed (`paint`), followed by any allowed extra words — the prefix characters
  are stripped once, here, and the stripped word is the rule's subject: the
  first payload word (`args[0]`), which handlers receive and `maxPositional`
  counts (tbox's toolset toggle is `maxPositional: 2` with `subject: true`). A
  token that is only the prefix (`/tbox +`) has an empty subject and is refused
  with the rule's own `args` grammar plus the standard pointer — it never
  reaches the handler as a zero-length subject. The kind covers rule position
  only: a prefix-shaped token passed as payload data (`solo +<toolset>`,
  `focus +<toolset>`) arrives intact and stays handler-owned semantics, not a
  router concern.
- `sub` is used when the next word is a **verb set** worth generating help for
  (`/web cookies`, `/web profile`, `/tbox defaults`, `/kb tools`); a sub may end
  with a `fallback` rule (`/web profile <name>`). A sub's `name` must equal the
  carrying rule's `id` — paths, help prefixes and handler lookups all derive
  from rule ids, so a divergence corrupts all three (asserted by a Phase 2
  spec-validation test).
- `match: "bare"` matches only when no words remain at this level, so it cannot
  shadow, or be shadowed by, any word matcher regardless of position. It carries
  the home behavior: live status + menu at the top level (`/api`, `/web`,
  `/kb`), or a sub's bare alias (`/web cookies` lists). An alias rule has its
  own id and a one-line handler that delegates to the aliased verb's
  implementation — ids stay unique, so the handler record needs no aliasing
  mechanism. Separately, a words rule may run with zero payload words without
  any bare mechanism (`maxPositional` is an upper bound): bare `/web install`
  opens the dialog and bare `/tbox all` shows usage as ordinary zero-payload
  invocations of their words rules.
- Too many payload words is an arity error pointing at help.

#### Handler contract

```ts
type Handler<Ctx, Path = string> = (
	ctx: Ctx,
	input: { path: Path; args: string[]; flags: Flags }
) => Promise<void | Notice>;

interface Notice {
	message: string;
	level: "info" | "warning" | "error";
}
```

- `Ctx` is generic: consumers instantiate it with their own context type
  (`ExtensionCommandContext`), so the router stays usable from any handler shape
  without pinning one signature.
- Handlers are bound as `Record<Path, Handler<Ctx, Path>>`, and the router
  returns `Route<Path>`, so the dispatch site's `handlers[route.path]` stays a
  total lookup with no `undefined` branch — the coverage guarantee survives
  `noUncheckedIndexedAccess` at exactly the point where it is wired. The
  intended helper is a `const`-generic `defineCommand` that derives the path
  union, so a missing or extra handler is a **type error** at every level.
  Optional spec fields are omitted, never passed as `undefined` —
  `exactOptionalPropertyTypes` treats an explicit `undefined` as a type error.
  The derivation counts leaf rules only — a rule carrying a `sub` contributes
  its nested paths and never its own id, which no route ever targets. Nested
  template-literal path unions are advanced TypeScript; if the derivation proves
  fragile, fall back to a hand-declared `type Path = "cookies/import" | …` per
  consumer plus a test that the spec and the union agree.
- Handlers are async, receive `ctx`, and may emit several messages. Returning a
  `Notice` is optional sugar.
- Handlers never see raw text — no `raw`/`rest` field exists. The router takes
  the string pi hands `registerCommand`; from there every level receives
  structured `args`/`flags` only. Today's remainder-text seams (per-consumer
  re-splitting and regex verb-stripping) are the duplication this package
  removes, so text does not re-enter the API as a migration hedge. Migration is
  family-granular instead (§8, §10); if a family ever proves unmigratable in one
  piece, a `rest` field is an additive pre-1.0 revision, not a design input now.

#### Help renderers

All read the same spec:

- `helpText(command, path?)` — the per-family block (`/web cookies --help`),
  including flags, arity, summaries and `details`. When `path` resolves to a
  leaf rule, it renders that rule's block instead: its `args` grammar, flags,
  arity and `details` — including for a matched `fallback` (tbox pins both:
  `mygroup --help` → `Usage: /tbox <group> on`, `list --help` →
  `/tbox list [--flat] [--active|--inactive]`).
- `usageLine(command, path?)` —
  ``"Usage: /" + (path ?? command.name) + " " + (the rule's `args` when `path` resolves to a rule, else the Command's `usage`)``
  for `<cmd> --help`.
- `menuLines(command)` — the bare-`/cmd` menu, one line per top-level rule that
  declares a `summary`. The home `bare` rule is the bare output, not a menu
  entry, and carries no summary; an echo `fallback` likewise stays out until it
  declares one. Menu membership is thus a visible spec decision rather than a
  side effect of match kind, and each family line carries a `--help` pointer.
- `pointer(command, path?)` — `See: /web cookies --help.` used by error strings.
- `describe(command)` — the `registerCommand` description. The grammar string
  lives in the spec, so the description and the help output cannot diverge.

Tiers: `<cmd> --help` is the one-line usage; bare `<cmd>` runs the command's
`bare` rule where one is declared, else the menu; `<cmd> <family> --help` is the
family block; a verb-level `--help` (`/web cookies import --help`) renders that
rule's usage/`details` block; every error ends with a pointer. `--help` is
universal (any `--` token position). Bare `help` is never a keyword: it stays a
legal payload (`/api secrets help` queries the domain `help`).

For a sub-level, the renderers take the full path prefix (`web cookies`) to
build the usage line; `describe(command)` applies to the root command only.

#### Case policy

Case-strict is fixed: no folding option and no spec field. A mis-cased verb
falls through to the fallback/unknown rule, which is the current behavior in all
four consumers.

#### Reserved words

Reservation is implicit in rule order: literal `words` rules declared before a
`fallback` match first, so `all on|off` shadows a KB literally named `all` with
no extra mechanism. For consumers that must also reserve names at data-creation
time (tbox rejects reserved group names in `groups.ts:85`),
`reservedLiterals(command)` derives the set from the spec — the declared
literals at every level (including nested subs) plus every `then` enum value.
The derivation is a superset of tbox's current 15 reserved words
(`src/reserved.ts`): 9 top-level literals (`status`, `focus`, `solo`, `all`,
`list`, `group`, `chars`, `defaults`, `sync`), `restore`, `show`, `save` and
`clear` in the `defaults` sub, `off` and `release` as `focus`-sub literals, and
`on`/`off`/`edit`/`remove` as enum values of the toggle and `group` rules — 18
words in all. The three the `defaults` sub adds are an accepted narrowing: group
names `show`, `save` and `clear` become un-creatable, which today they are not
(`groups.ts:85` rejects only the 15). The hand-synced list is deleted and can no
longer drift from the dispatch switch. Portal reserves profile names at creation
time too — the enforcing list is `RESERVED_PROFILE_NAMES` in
`core/shared/storage-state.ts:47`, applied by `sanitizeProfileName`
(`storage-state.ts:146`): `none`, `session`, `create`, `list`, `clear`,
`clear-all`, `delete`, `prune` — exactly the `profile` sub's declared literals,
so the same derivation covers it with no new mechanism.
(`browser-profile.ts:247` carries only the error/help-string copy of the same
names; it follows the derived set rather than being the seam.)

#### Enum slots

Six call sites across three repos (tbox `on|off`/`[edit|remove]`, gnubrain
`on|off`, portal `[chromium|firefox]`) check a closed verb enum after the
matched words — this passes the §12.1 bar, so the slot ships in `0.1.0` rather
than as a later extension: `reservedLiterals` (above) derives the reserved set
from enum values, so deferring the slot would leave tbox's set knowingly
incomplete — the exact drift this package exists to fix.

The shape is the `then` field on any rule that takes payload words (§5.2,
`Rule`):

- Without `subject`, the enum word is the trailing payload word: the
  first-payload slots (`install [chromium|firefox]`, `all on|off`), where the
  enum is also the last word.
- With `subject: true`, the first payload word is a free-form subject the router
  never validates against the enum, and the enum, when present, is the word
  after it — the verb-last slots (`<group> [on|off]`,
  `group <name> [edit|remove]`, `<name> [on|off]`, `+<toolset> [on|off]`). The
  zero-payload case splits on whether `then` is required: a subject rule with no
  payload word runs the handler with `args: []` when `optional: true` (bare
  `/tbox group` keeps today's info-level `GROUP_USAGE`, not an error), and is an
  under-arity refusal when `then` is required (bare `/kb <name>`); with exactly
  the subject and `optional: true`, the rule runs with the subject alone — the
  tri-state (bare `/tbox <group>` and bare `/tbox +<toolset>` describe).
- tbox's contextual `group list` reinterpretation needs no slot of its own: the
  `group` rule runs with the subject `list` and no enum word, and the handler
  keeps its `name === "list"` list-all check (`index.ts:297-299`);
  `group list <junk>` is refused by the enum slot, as §7 records.
- `optional: true` admits the enum's absence (`install` bare prompts).
- The refusal is structural, not prose: the error quotes the rule's own `args`
  grammar plus the standard pointer, so vocabulary stays caller-owned (§12.3).
- Semantic validation never moves into the router: names like `<domain>`,
  `<name>`, `<guide>` are validated against live state (`kbNameProblem`,
  profile/store lookups) and stay in handlers.
- Enum-error wording changes for the affected consumers (tbox's
  `group list <junk>` reserved-word message becomes the generic refusal) and is
  recorded in §7.

#### Spec sketches

`/web` — level 1 is a closed set; `cookies`/`profile` are `sub`s and `install`
is a one-argument rule (it still gets its own help block); bare `/web` is a
`bare` rule rendering the live status + menu (`browser-toggle.ts:289-305`); a
terminal `fallback` keeps the unknown-verb menu echo as a declared rule:

```ts
const web = defineCommand({
	name: "web",
	usage:
		"on | off | learn | profile | cookies | install [chromium|firefox] | status",
	rules: [
		{ id: "home", match: { kind: "bare" } }, // bare /web: live status + menu
		{ id: "on", match: { kind: "words", words: ["on"] } },
		{ id: "off", match: { kind: "words", words: ["off"] } },
		{ id: "learn", match: { kind: "words", words: ["learn"] } },
		{ id: "status", match: { kind: "words", words: ["status"] } },
		{
			id: "install",
			match: { kind: "words", words: ["install"] },
			args: "[chromium|firefox]",
			maxPositional: 1,
			then: { enum: ["chromium", "firefox"], optional: true }
		},
		{
			id: "profile",
			match: { kind: "words", words: ["profile"] },
			sub: profile
		},
		{
			id: "cookies",
			match: { kind: "words", words: ["cookies"] },
			sub: cookies
		},
		{ id: "unknown", match: { kind: "fallback" }, maxPositional: 1 } // status + menu + "Unknown /web …" echo (today's default arm; extras are an arity error)
	]
});
```

`/web cookies` — `--confirm` is a flag, not a grammar variant; bare
`/web cookies` lists (a `bare` rule whose handler delegates to `list`):

```ts
const cookies = defineCommand({
	name: "cookies",
	usage:
		"list | clear [--confirm] | import [file] | export [file] | remove <name> [--confirm] | forget <domain> [--confirm]",
	rules: [
		{ id: "home", match: { kind: "bare" } }, // bare /web cookies lists
		{ id: "list", match: { kind: "words", words: ["list"] } },
		{
			id: "clear",
			match: { kind: "words", words: ["clear"] },
			flags: { known: ["confirm"] }
		},
		{
			id: "import",
			match: { kind: "words", words: ["import"] },
			args: "[file]",
			maxPositional: 1
		},
		{
			id: "export",
			match: { kind: "words", words: ["export"] },
			args: "[file]",
			maxPositional: 1
		},
		{
			id: "remove",
			match: { kind: "words", words: ["remove"] },
			args: "<name>",
			maxPositional: 1,
			flags: { known: ["confirm"] }
		},
		{
			id: "forget",
			match: { kind: "words", words: ["forget"] },
			args: "<domain>",
			maxPositional: 1,
			flags: { known: ["confirm"] }
		}
	]
});
```

`/web profile` — bare `/web profile` lists (a `bare` rule delegating to `list`);
the single-word fallback is last:

```ts
const profile = defineCommand({
	name: "profile",
	usage:
		"list | create <name> | <name> | none | session | clear <name> | clear-all [--confirm] | delete <name> | prune [--confirm]",
	rules: [
		{ id: "home", match: { kind: "bare" } }, // bare /web profile lists
		{ id: "list", match: { kind: "words", words: ["list"] } },
		{
			id: "create",
			match: { kind: "words", words: ["create"] },
			args: "<name>",
			maxPositional: 1
		},
		{ id: "none", match: { kind: "words", words: ["none"] } },
		{ id: "session", match: { kind: "words", words: ["session"] } },
		{
			id: "clear",
			match: { kind: "words", words: ["clear"] },
			args: "<name>",
			maxPositional: 1
		},
		{
			id: "clear-all",
			match: { kind: "words", words: ["clear-all"] },
			flags: { known: ["confirm"] }
		},
		{
			id: "delete",
			match: { kind: "words", words: ["delete"] },
			args: "<name>",
			maxPositional: 1
		},
		{
			id: "prune",
			match: { kind: "words", words: ["prune"] },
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

`/api` — measured arities (`secrets-command.ts:52`, `verify-command.ts:81`,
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

`/tbox` — the toolset form is `{ kind: "word-prefix", prefix: "+" }` with
`subject: true`, `maxPositional: 2` and
`then: { enum: ["on", "off"], optional: true }`, `args: "+<toolset> [on|off]"`
(the stripped word is the subject and `args[0]`, so bare `+paint` describe is
the same rule with no enum word, and the empty-subject refusal has a grammar to
quote); `list` is a closed `words` rule carrying the three bool flags `--flat`,
`--active`, `--inactive` (`KNOWN_LIST_FLAGS`, `src/list.ts:514`) — the flag
invariant would otherwise turn `/tbox list --flat` into an unknown-flag error;
`defaults` is a `sub` (`show|save|clear|restore`) whose `save` and `clear` rules
declare `--global` (per-rule flags — `defaults show --global` is an unknown-flag
error, the §7 misuse-wording change); `focus` is a `sub`
(`off | release | <group> | <+toolset>` — `words` rules for `off` and `release`,
then a one-word `fallback` for the target, so both verbs are derivable literals;
its `<+toolset>` payloads, and `solo`'s, keep payload-position `+` handling —
handler-owned data, unchanged by the migration); `group` is
`{ kind: "words", words: ["group"] }` with `subject: true`, `maxPositional: 2`
and `then: { enum: ["edit", "remove"], optional: true }`
(`<name> [edit|remove]`); the `<group> on|off` toggle is a `fallback` rule with
`subject: true`, `maxPositional: 2` and the same optional `on|off` enum (bare
`<group>` describes). The `defaults` sub declares a `bare` rule delegating to
`show` (bare `/tbox defaults` runs show today, `defaults.ts:254`); bare `/tbox`
keeps the help default (today's `formatBareHelp()`), so no top-level `bare`
rule.

`/kb` — `tools` is a `sub`; `all on|off` is a `words` rule with
`maxPositional: 1` (declared before the fallback, so the literal wins);
`<name> on|off` is a `fallback` rule with `subject: true` and `maxPositional: 2`
(name + verb — `kbCommand.ts:60` checks `parts.length !== 2` before name
validation, so two payload words is the shape the handler expects; a smaller
bound would turn `/kb nope on` into a generic arity error instead of the
handler-owned unknown-KB error) — the free-form name cannot be a `words` match,
and both rules carry a required `then: { enum: ["on", "off"] }` — no `optional`:
today bare `/kb all` and `/kb <name>` are USAGE errors (`kbCommand.ts:60` checks
`parts.length !== 2`), so the trailing verb is a required structural slot while
KB-name validation stays handler-owned (§12.3). Bare `/kb` is a `bare` rule
rendering the scope summary + toolset lines (`kbCommand.ts:42-50`).

### 5.3 `./ui` (deferred to `0.2.0`, not designed here)

A shared picker engine plus typed presets, replacing the four bespoke picker
components. Deliberately out of scope for this plan: the parked draft lives in
[PLAN-pi-ui.md](PLAN-pi-ui.md) and is not reviewed until `0.1.0` lands. The
existing components and their behaviors are the requirements source when `0.2.0`
opens, not a frozen design.

## 6. Decisions and why

| Decision                                                                              | Why                                                                                                                                                                                                                                                                                                                                                              | Rejected alternative                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| One package, subpaths, no barrel                                                      | each contract in its own file; prevents accidental cross-area coupling                                                                                                                                                                                                                                                                                           | flat root (one file for every contract), separate packages (extra release trains)                                                                                                                                                                                                                |
| `./parse` internal to `./command`                                                     | the grammar contract lives in one small file, pinned against pi by its own fixtures; the §12.5 census found no tokenizer-only call site, so only the router imports it                                                                                                                                                                                           | a published `./parse` subpath (a public contract with zero call sites), merging into `command.ts` (blurs the contract)                                                                                                                                                                           |
| Quote-aware, no `tail`                                                                | one grammar; multiple free-form args possible; matches pi's token shape                                                                                                                                                                                                                                                                                          | `tail` (second grammar, cannot express two payloads, forces quote-blindness)                                                                                                                                                                                                                     |
| Lexical `--` invariant                                                                | flags and args cannot be confused; a flag-shaped token (`export --x`) errors instead of silently becoming the output filename                                                                                                                                                                                                                                    | positional flag grammar (portal's `splitConfirm` outlier, silent file writes)                                                                                                                                                                                                                    |
| Required `=value` syntax for value flags; no `--` terminator                          | fuses values into the flag token, so the word-matcher never sees a bare value and per-rule flag resolution needs no ambiguity handling                                                                                                                                                                                                                           | space-separated values (a value token can masquerade as a rule word)                                                                                                                                                                                                                             |
| Recursive spec, path-typed handlers                                                   | per-family help is generated; coverage is a type error                                                                                                                                                                                                                                                                                                           | flat level-1 spec (per-family help drifts), regex rules (DSL failure)                                                                                                                                                                                                                            |
| Structured-only handler input, no `raw`/`rest`                                        | remainder-text seams are the duplication being removed; every end-state handler takes `args`/`flags`, so text never re-enters as a hedge                                                                                                                                                                                                                         | handler gets `raw`/`rest` (permanent API surface with no end-state consumer)                                                                                                                                                                                                                     |
| Explicit `bare` match kind for zero-word input                                        | bare commands run live output (status/menu) in every consumer; declared-only bare behavior cannot shadow and is visible in the spec                                                                                                                                                                                                                              | `fallback` matching zero words (every fallback silently gains a bare behavior; the spec no longer states bare intent)                                                                                                                                                                            |
| `word-prefix` match kind for prefix-shaped rule heads                                 | a token that selects the rule (`+paint` in `/tbox +paint on`) is structural, so the router strips it once and the spec generates its help/menu line with router-enforced arity and enum slot                                                                                                                                                                     | consumer branches on the raw token inside a fallback rule (the `+` family's usage, arity and tri-state stay hand-synced handler prose; the fallback becomes a multi-role blob), a payload-position prefix transform (a new spec concept for one consumer — payload `+` stays handler-owned data) |
| Exact pins at 0.1.0                                                                   | a single version train makes skew visible during the settle phase; the five-repo coupling it costs is accepted, not accidental — every grammar or route change is a five-repo release by design, and relaxing to caret ranges is a human judgement call taken once the API has survived all consumer migrations, not a mechanical breaking-change classification | caret ranges (silent mixed versions while the shape moves), a rule that sorts changes into breaking/non-breaking buckets                                                                                                                                                                         |
| No upstream requests                                                                  | pi is minimal; extend its primitives locally                                                                                                                                                                                                                                                                                                                     | waiting on an export (blocks the work)                                                                                                                                                                                                                                                           |
| Generic `Ctx`                                                                         | each consumer keeps its own context type (extension command ctx vs. plain ctx)                                                                                                                                                                                                                                                                                   | pin one concrete context type                                                                                                                                                                                                                                                                    |
| Enum slots (`then`) ship in `0.1.0`; `reservedLiterals` derives the full reserved set | six closed-verb checks across three repos pass §12.1, and reservation must be derivable: deferring `then` leaves tbox's reserved set knowingly incomplete — the exact drift this package exists to fix                                                                                                                                                           | handler-owned enums at `0.1.0` (a derived set missing `on`/`off`/`edit`/`remove`/`release` silently legalizes group names `groups.ts:85` refuses today), `then` deferred to `0.1.x` (same gap), full named-slot grammar (a mini-language for six sites)                                          |

## 7. Behavior changes this forces

| Repo     | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Changelog                   |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| tbox     | help constants → spec; guard → router checks; menu/description generated; the pointed `--global` misuse error becomes the generic unknown-flag error; toggle, `group <name> <junk>` and `group list <junk>` misuse errors become the generic enum refusals; group names `show`, `save` and `clear` become reserved (the derived set is today's 15 plus the `defaults` sub's literals — an accepted narrowing); bare `/tbox focus` renders the generated `focus` family block instead of `FOCUS_USAGE`; bare `/tbox +` (empty toolset subject) becomes the word-prefix grammar refusal instead of `No toolset ""`; flags-only bare-level input (`/tbox --bogus`) becomes the unknown-flag error instead of the help dump; top-level enum-only reserved words (`on`, `off`, `edit`, `remove`, `release`, `restore`) become the fallback's handler-owned not-found error instead of the `Unknown subcommand` guard error; `src/reserved.ts` is deleted (the set is derived from the spec)                               | `### Changed`               |
| host     | add `/api --help`; drop the bare `help` alias (un-shadows a domain named `help`); unknown subcommand moves from the switch's default arm to a declared terminal `fallback` (same status + menu + echo, now spec-declared) and no-argument misfires (`/api on junk`) and payload words beyond the declared arity (`secrets`/`verify`/`delete` silently ignore a third word today) and words beyond an echoed unknown subcommand become arity errors; pointers standardized; usage errors `warning` → `error`; oauth value flags move to `--flag=value` (`--code abc` → `--code=abc`) at the consumers _and_ the emitters — the `oauth-mint` escape-hatch hint, the paste and headless completion nudges and the `oauth` help strings re-emit `=` form, so nothing teaches the rejected space syntax; `bootstrap` becomes a sub (`bootstrap oauth <domain> <spec>`) whose bare-usage and unknown-mode outputs are preserved; bare multi-word specs are no longer re-joined, so a spec containing spaces must be quoted | `### Fixed` + `### Changed` |
| portal   | quoting required for spaces in paths/names; `--confirm` becomes a flag and may appear anywhere; a flag-shaped token (`export --x`) becomes an unknown-flag error instead of silently naming the output file; profile names may no longer begin with `-` (`PROFILE_NAME_RE` tightened — a bug fix, accepted: a stored `defaultProfile` or existing profile whose name begins with `-` becomes invalid); three family help blocks; unknown verb and no-argument misfires (`/web on junk`) move from the switch's default arm to the declared terminal `fallback`, and words beyond the echoed unknown verb become arity errors (silently ignored today); bracket dumps → pointers; `install <other>` becomes the generic enum refusal; `browser-cookies.ts` "no quoting needed" comment flips                                                                                                                                                                                                                          | `### Added` + `### Changed` |
| gnubrain | gains `--help`, unknown-flag errors and pointers; `USAGE`/`TOOLS_USAGE` → spec; wrong or missing `on\|off` verbs become the generic enum refusal; `dispatchKbCommand`'s input becomes pre-split tokens and its result vocabulary renames `severity` → `level` (exported-API break, no known external consumers)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `### Added` + `### Changed` |

Quote-stripping applies to every consumer, not just portal: any payload that
today's splitters keep verbatim loses its matched surrounding quotes
(`name "my kb"` arrives as `my kb`, not `"my kb"`), so a value that genuinely
begins and ends with a matching quote changes meaning. Portal's row above is the
user-visible case; host, tbox and gnubrain payloads ride the same change.

Lockstep: host and portal ship in one `pi-lean-dimension` release, so the code
lands host-first but nothing is released until both sides are migrated.

Version policy: exact pins hold for the whole settle phase. A grammar or route
change is a five-repo release by design — the coupling is the mechanism that
keeps skew visible, and it is accepted deliberately. When to relax to caret
ranges is decided by human judgement once the API shape has settled, not by a
mechanical rule about which changes count as breaking.

Supersession: this plan supersedes `pi-lean-portal/plans/subcommand-help.md` —
its items (top-level and family `--help` blocks, the bare-menu `--help` line,
the host bare-`help` alias removal) are absorbed into the host and portal rows
above and Phases 4–5. That plan remains active as the intent reference for
portal's help-menu wording; no gate on it is added here.

## 8. Implementation plan

**Consumer precondition.** Every consumer repo bumps to the latest TypeScript
(`^7.0.2` or newer) before its migration phase begins; `pi-input` is
source-only, so each consumer compiles it with its own `tsc`, and one major
across the ecosystem keeps that honest. `pi-lean-dimension` still sits on
`^6.0.3` — a scaffold-time artifact (the repo predates TS 7 by two weeks), not a
deliberate pin — and bumps first, as a standalone chore ahead of Phases 4 and 5.
If a bump surfaces errors, they are fixed in the consumer repo before its phase
starts, not absorbed into the migration PR.

### Phase 0 — scaffold

Mirror `pi-tool-masking`: `package.json` (exports map above), `tsconfig.json`
(`nodenext`, `allowImportingTsExtensions`, `exactOptionalPropertyTypes`,
`noUncheckedIndexedAccess`), `vitest.config.ts`, `README.md`, `.gitignore`. The
toolchain is distributed by `node-repo-tooling` instead of `pi-tool-masking`'s
script-free set: its `sync` copies the shared prettier/markdownlint/oxlint/oxfmt
configs and the husky pre-commit hook, overwrites the tool `devDependencies`
with the registry's exact pins, and adds the shared CI caller; the tooling
itself is pinned here as an exact-tag git devDependency
(`github:coreyryanhanson/node-repo-tooling#v0.1.0`). Releases run through the
central `node-repo-tooling release <repo>` flow — no local release scripts —
with `npm test` and `npx tsc --noEmit` declared in `prepublishOnly` as its gate.
**Update the existing `AGENTS.md`** in one pass: the scope line (0.1.0 ships
`./command`, with `./parse` internal — §4); rule 1's "zero runtime dependencies"
and optional-peer sentences (align with §3's stdlib-plus-pi-peers rule); the
admission-rule footer's `severity` → `level` (§5.2's `Notice` vocabulary).
Confirm the npm name with `npm view pi-input` before it reaches a release
script. No build step.

**Gate:** `npm test -- --passWithNoTests` (or a first test), `npx tsc --noEmit`,
`npm run lint`.

### Phase 1 — the tokenizer (`src/parse.ts`)

Implement `parseCommand` per §5.1. Port the pi fixture table
(`prompt-templates.test.ts:356-459`), add the empty-input divergence, add the
measured-grammar rows pi's table lacks as named fixtures (§5.1), record the
out-of-band parity run against pi's parser as a comment on the fixture table
(the deep-import block, §1, keeps it out of CI), and add one explicit fixture
for the §7 behavior change: a quoted payload's surrounding quotes are stripped
(`name "my kb"` → `args: ["my kb"]`), where today's splitters keep them
verbatim. Write the grammar spec into `README.md`, including the quoting rule
and the unaddressable-`--` caveat.

**Gate:** fixtures green; no dependency beyond the stdlib.

### Phase 2 — `./command`

Implement in this order: spec types + `defineCommand` path-union helper (falling
back to a hand-declared path union if the type derivation is fragile) → ordered
word match skipping `--` tokens (four match kinds) → per-rule flag resolution
(`--name=value`, bools bare, unknown-flag errors) → enum-slot validation
(`then`: the word after the subject — or the trailing word on a subject-less
rule — optional forms, the subject-only tri-state run, the structural refusal) →
recursion → renderers (`helpText`, `usageLine`, `menuLines`, `pointer`,
`describe`) → `reservedLiterals` (§5.2) → `Record<Path, Handler<Ctx, Path>>`
dispatch. Tests must cover: `--help` at each level (including
`/web cookies --help` resolving the family, not the root, and with payload words
present: `/web cookies import x --help` renders the `import` block and does not
run), a `bare` rule at the top level and inside a sub (zero words run it with
`args: []`; `--help` on the same command still renders usage; a level without a
`bare` rule renders the menu or family block; `menuLines` renders only rules
that declare a `summary`, so a summary-less echo `fallback` contributes no
line), a value flag (`--code=<v>`, plus the bare-flag missing-value and
empty-`=` error forms, and `--confirm=true` on a bool flag as unknown) and the
no-quoting-inside-a-value trio (`--code="a b"` yields the value `"a` plus the
stray positional `b"`; `--code="abc"` stores literal quotes; the whole-token
form `"--code=a b"` yields the value `a b`), an unknown flag (including
flags-only input at a level with no `bare` rule, e.g. `/tbox --bogus`, which
errors instead of rendering the menu), over-arity, a `then` enum slot (accepted
and refused slot words, the subject-only tri-state run, the zero-payload split
for a subject rule (runs with `args: []` under `optional: true`, refused when
`then` is required), the refusal quoting the rule's `args` grammar), a
`fallback` rule ordering, unmatched words at a level with no `fallback` (the
unknown-input error) and at a level with a terminal `fallback` (the menu-echo
arm, including its `maxPositional: 1` bound: a second unknown word is an arity
error), a `word-prefix` rule (its arity too: the stripped subject counts as the
first payload word; a bare prefix token is refused as an empty subject), a
free-form path argument with spaces, the payload-addressability pair —
`import --help.txt` is an unknown-flag error (the invariant, asserted), while
`import ./--help.txt` and `import /abs/path` address the file — a
`--code=--help` value that must not trigger help — a literal-before-fallback
shadow (`/kb all` wins over a KB named `all`), flags resolving at the leaf
across an intermediate sub-carrying rule that declares none
(`/web cookies remove x --confirm`), `word-prefix` combined with `then`
(`/tbox +paint on` accepted, `/tbox +paint junk` refused), a `--` token before
the verb (`/web --bogus cookies` still finds the level, then errors at the
leaf), quoted rule words (`"cookies" "import"` matches — quotes are stripped),
case strictness (`/web ON` falls through to the fallback), flags-only input at a
sub with a `bare` rule (`/web cookies --confirm` — unknown flag against the
empty declared set), every error string ending in the correct pointer target
(root vs leaf), `reservedLiterals` excluding `bare` and `fallback` ids, and a
spec-validation pass asserting every nested `sub.name` equals its carrying
rule's `id`.

**No-lock-in fixtures (§12.4).** The two grammars the sketches leave as prose
are encoded as spec fixtures under `test/` before the engine is called done:
`/api` (including `oauth init` with its ten value flags against the plain arm's
smaller set — the `--code`/`--redirect-uri` names the two arms share are the
stress case for per-rule flag resolution — and
`bootstrap oauth <domain> <spec>`) and `/tbox defaults` (`--global`). Fixtures
are written from the consumer source (the measured grammars cited in §5.2),
never from §5.2's prose, and each asserts its rendered help and route output.
The `/api` fixture is a gate: the engine is not called done — and Phase 3 does
not start — until it reproduces the real routes. They are pure data, so this
costs little and makes §12.4's "portal and host must be expressible" a test
instead of an assertion.

**Gate:** `npm test`, `npx tsc --noEmit`, `npm run lint`. The script set is
`node-repo-tooling`'s (§8 Phase 0), not `pi-tool-masking`'s lint-free set.

### Phase 3 — tbox (reference implementation)

Replace `src/list.ts parseArgs`/`invocationError`/`formatBareHelp`/`LIST_HELP`,
the per-verb help constants declared in `index.ts` (`SYNC_USAGE`, `STATUS_HELP`,
`CHARS_HELP`, `ALL_USAGE`, `SOLO_USAGE`, `FOCUS_USAGE`, `GROUP_USAGE`,
`TOOLSET_USAGE`, `GROUP_TOGGLE_USAGE`) and the top-level switch in `index.ts`
with one spec + handlers; `focus` becomes a sub-spec
(`off | release | <group> | <+toolset>`) so both verbs are derivable literals;
`src/reserved.ts` is deleted — `groups.ts` calls `reservedLiterals(spec)`, and a
test asserts the derived set equals today's 15-word `RESERVED_WORDS` plus the
`defaults` sub's `show`, `save` and `clear` (18 words, §5.2).
`src/defaults.ts DEFAULTS_HELP` becomes a sub-spec whose `bare` rule delegates
to `show`; the pure `handleDefaults` core switches its input from a raw string
to structured tokens, keeping it testable without a text seam.

**Golden-output snapshot.** Before editing, snapshot today's output for ~30
invocations per command family — bare, each `--help` tier, misuse arms,
unknown-verb echoes (e.g. `/tbox group`, `/tbox +paint`,
`/tbox defaults save --global`, `/tbox group list junk`). After the migration,
the diff against the snapshot must equal §7's tbox row and nothing else; any
other mismatch means the API is wrong, not tbox. **Gate:** tbox's own `npm test`
and `npm run typecheck`.

**Checkpoint.** tbox is the richest consumer (`word-prefix`, two sub-levels,
`then` enums, `fallback` ordering, `bare` aliases). If its migration needed any
spec field beyond the `Match` kinds, `then`, and `flags`, stop and revisit the
spec before Phases 4–5 begin: discovering the spec's limits on one repo is
cheaper than on three.

### Phase 4 — host

Replace `api-toggle.ts`'s switch and `apiCommandMenu` with the spec, and replace
the four `helpText()` functions and four `parts.includes("help")` aliases in
`core/secrets-command.ts`, `core/verify-command.ts`, `core/oauth-command.ts` and
`core/delete-command.ts`. `oauth` keeps its value flags, expressed as
`flags.values` with the required `=value` syntax — `--code abc` becomes
`--code=abc`. Every producer of flag strings flips to the same form, so nothing
teaches the rejected syntax: `initFlagsFromFields` (`oauth-command.ts:515`)
emits `=` pairs so its serialized strings re-parse under the shared grammar,
quoting any value that contains a space as a whole flag token (`"--flag=a b"`,
§5.2); the mint tool's escape-hatch hint (`tools/oauth-mint.ts`
`escapeHatchCommand`, which an agent re-calls verbatim after a cancel), the
`OAuthTokenMissingError` paste nudge (`oauth-flow.ts:369`) and the headless
completion nudge (`oauth-command.ts:766`) emit `--code=<redirect-url-or-code>`;
the `oauth` help block (`oauth-command.ts:74,82,95`), `AGENTS.md:91` and
`README.md:128,287` switch their `--flag <value>` examples to `--flag=<value>`.
`bootstrap` becomes a sub whose `bare` rule and unknown-mode fallback preserve
today's usage and `Unknown bootstrap mode` outputs, and whose `oauth` rule
carries `maxPositional: 2`; multi-word specs must be quoted. Add the `/api`
`bare` home rule (short status + menu), the top-level `/api --help` tier and one
menu line, and declare the terminal `fallback` that replaces the switch's
default arm (status + menu + unknown line; `/api on junk` becomes an arity
error, and the echo fallback's `maxPositional: 1` makes words beyond an unknown
subcommand an arity error rather than silently ignored, §7).

**Gate:** host tests (including the removed bare-`help` alias test replaced by
the domain-`help` behavior, and the unknown-subcommand status + menu preserved
via the `fallback` rule), repo-root `typecheck` and `lint`, changelog. A grep
gate
(`grep -rn -e '--code <' -e '--grant ' -e '--redirect-uri <' packages/pi-lean-host`,
excluding test files) returns nothing — no space-form flag teaching survives
outside tests. The host package has only a `test` script; typecheck/lint live at
the `pi-lean-dimension` root.

### Phase 5 — portal

Add the two family sub-specs (`cookies`, `profile` — each with a `bare` rule
delegating to `list`) plus the `install` rule (with its own help block), the
`/web` `bare` home rule, the top-level `/web --help` tier, one menu line, a
terminal `fallback` replacing the switch's default arm (menu + echo;
`maxPositional: 1`, so `/web on junk` becomes an arity error and words beyond an
echoed unknown verb are an arity error rather than silently ignored, §7), and
replace the bracket-dump errors with pointers. Delete
`cookie-curate.ts splitConfirm`; `--confirm` becomes a flag. Replace
`storage-state.ts`'s hand-synced `RESERVED_PROFILE_NAMES` with
`reservedLiterals(profileSpec)`, tested to equal today's eight names;
`browser-profile.ts`'s reserved-names line in the error string is asserted equal
to the derived set in the same test. Tighten the same file's `PROFILE_NAME_RE`
to reject a leading hyphen (`^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,63}$`) and update its
error message to match — the accepted bug fix behind §7's portal row;
`sanitizeProfileName` also runs on `defaultProfile` at config load
(`plugin-config.ts:129`), so a stored leading-hyphen default errors at load.
Update the `browser-cookies.ts` no-quoting comment and the README tables.

**Gate:** portal tests (quoted path import/export, `export --help` writes
nothing, `remove --confirm <name>`, `profile --help` does not switch profiles,
bare `/web cookies` lists, unknown `/web bogus` still renders the status +
menu + echo, leading-hyphen profile names rejected), repo-root `typecheck` and
`lint`, changelog, manual TUI smoke.

### Phase 6 — gnubrain

Replace `USAGE`/`TOOLS_USAGE` and the ad-hoc split with the spec; add the `/kb`
`bare` home rule (scope summary + toolset lines), `--help` and unknown-flag
pointers. The pure `dispatchKbCommand` core switches its input from a raw string
to pre-split tokens (forced: the router hands structured `args`, and re-joining
would corrupt quoted names), and its result vocabulary renames `severity` →
`level` — everywhere the command-result vocabulary uses it (`kbCommand.ts`,
`toolsets.ts`'s patch result, and `index.ts`'s readers) — so it matches `Notice`
and tbox's existing `InvocationResult`. `KbCommandResult` itself is not a
`Notice` (it carries state deltas a Notice cannot); the handler consumes the
snapshot fields and calls `ctx.ui.notify` itself. The rename breaks the exported
function's inferred return type; it rides the same input-type break in one PR,
with its five `severity` test assertions updated alongside.

**Gate:** gnubrain's own `npm test`, `npm run typecheck`, `npm run lint`,
changelog.

### Publish — `0.1.0`

Once Phase 6 lands, publish `0.1.0` (§4: only after all four consumer migrations
have survived) and have each consumer's release PR swap its local file link for
the exact-pinned version, re-running its full gate set (§9). Host and portal
swap in one `pi-lean-dimension` release (lockstep, §7).

### Phase 7 — `./ui` (`0.2.0`, deferred)

Out of scope for this plan. When `0.2.0` opens, resume the parked draft in
[PLAN-pi-ui.md](PLAN-pi-ui.md) and design the engine against the migrations
themselves: host `select-picker.ts`/`guide-picker.ts`, portal
`cookie-picker.ts`/`browser-install.ts`, tbox `group-editor.ts`. Keep a parity
checklist per migrated picker: mouse, keybindings, truncation, cancellation,
scroll indicator, non-TUI fallback.

## 9. Per-slice validation

For `pi-input`: `npm test`, `npx tsc --noEmit`, `npm run lint` (the preflight
pair from `prepublishOnly`, plus the lint gate; formatting is enforced by
oxfmt/prettier at the pre-commit hook).

For every consumer slice: that repo's real gates, plus a changelog note for each
user-visible change.

| Repo         | Gates                                                                                                                                                            |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| host, portal | `npm test` in the package; `npm run typecheck`, `npm run lint`, `npm run fmt:check` at the `pi-lean-dimension` root (the packages themselves only define `test`) |
| tbox         | `npm test`, `npm run typecheck`                                                                                                                                  |
| gnubrain     | `npm test`, `npm run typecheck`, `npm run lint`                                                                                                                  |

No slice is done until its existing tests pass with only the behavior changes
listed in §7.

## 10. Risks

- The spec becomes a router DSL; a regex escape hatch means the abstraction
  failed.
- Ordered rules encode ordering intent; a wrong order silently shadows a rule.
- Quote-aware tokenization changes user experience for paths with spaces and
  requires the pi fixture table to stay authoritative.
- Recursive specs add usage-prefix and path-typing complexity that must stay
  honest; the path-union derivation has a hand-declared fallback.
- Help-at-level depends on matching after stripping `--help`; the wrong order
  silently renders the root block.
- A missing `bare` rule silently turns a live status/menu home into a static
  help block; each consumer phase asserts its bare command's output.
- Dual copies of `pi-input` in one process break `instanceof` across them;
  shared types stay structural (`{ kind, message, level }`), and exact pins
  avoid the copy.
- Migration is family-granular: without a text escape hatch, a family routes
  through the spec only once all its sub-levels are migrated, which makes host
  `/api` (five command files) one large PR. If that proves unmigratable in one
  piece, a `rest` field is an additive pre-1.0 revision, not a design input now.
- One version train does not isolate subpath contracts; lockstep releases bundle
  the host and portal migrations together.
- Version coupling: one dependency across four-plus repos. Accepted while the
  shape settles: exact pins make every grammar change a five-repo release, which
  is the point — skew stays visible. Relaxation to caret ranges is a human
  judgement call after the API has survived all consumer migrations,
  deliberately not a mechanical breaking-change policy.

## 11. Deferred / open

- `./notice`: revisit when messages/suggestions have ≥3 real call sites; the
  spec's verb lists are the natural source for a "did you mean" matcher.
- `./ui`: `0.2.0`, parked in [PLAN-pi-ui.md](PLAN-pi-ui.md), undesigned here. No
  `0.1.0` handler may depend on it; consumers keep their local pickers until
  their `0.2.0` migration.
- README tables stay manually synced.
- `./parse` stays an internal module of `./command`: the §12.5 census found no
  tokenizer-only call site, so its exports-map entry is deferred until one
  appears (re-adding it is additive).

## 12. Admission rule (repo scope discipline)

The seam test comes first: a subpath is admitted only if it is **user-input
handling** — turning what the user typed or selected into structured data a
handler can act on (tokenizing, dispatch, help, pickers), including input-side
interpretation such as matching mistyped input against spec-declared literals.
Output-side rendering ships only as a deterministic default generalized from the
spec, never bespoke prose. Duplication counting is only ever the second gate. A
new primitive or subpath is admitted when:

1. It has ≥3 repos of literal duplication.
2. pi's primitives are the floor, not the ceiling: extend their shapes locally,
   never wait on upstream.
3. Error/notice vocabulary stays caller-owned; only structural helpers (pointer,
   usage, level, route `reason` codes) are shared. A deterministic default
   renderer generalized from the spec is a permissible future addition under
   this rule.
4. It publishes its own subpath contract and passes a no-lock-in check: portal
   and host must be expressible in it before it lands.
5. New candidates need a call-site census, not a repo count.
