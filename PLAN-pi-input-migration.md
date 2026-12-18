# pi-input — consumer migration plan (Phases 1–5)

> Self-contained execution plan for the four consumer migrations and the first
> publish; it carries everything needed to run them.

## 1. Current state

`pi-input` (`/root/pi-input`) is complete for publication and exports only
`./command` (no root barrel, no `./parse` entry); its gates are green
(`npm test`, `npx tsc --noEmit`, lint, format). Executable spec fixtures for
`/api` and `/tbox defaults` live in `__tests__/fixtures.test.ts` — written from
consumer source, they are the working reference for the host and tbox specs in
Phases 1–2.

Consumers do **not** consume a published version during these phases: each
installs `pi-input` via a local file link to `/root/pi-input` (the
codevelop-with-links workflow `pi-tool-masking` uses). The linked copy tracks
every edit, so the API can still be reshaped during a migration without version
churn. The first publish happens only after all four migrations survive (Phase
5).

## 2. Rules for every phase (read before touching a consumer)

1. **Behavior changes are closed sets.** After a migration, the diff of
   user-visible output against the pre-migration snapshot must equal that repo's
   row in §4 and nothing else. Any other mismatch means the migration (or the
   spec) is wrong — investigate before proceeding, never silently absorb a diff.
   The closed set is routing and menu/help **structure**; grammar text produced
   by slot derivation (bracketing, dropped flags-in-grammar, the echo fallback's
   rendered `<verb>`, the solo/focus union display collapsed to `<target>`) is
   priced changelog deltas, not failures. Required-slot refusals (`missing`) are
   priced where the repo's row names them — each row lists the invocations that
   gain one — and a refusal the row does not name is investigated like any other
   mismatch. Help is priced globally, not per row: every repo's diff
   additionally carries the block-page help delta (blocks with heading, form
   line and flag sections replacing the usage-and-menu body, the `Free text:`
   line and the page footer) — a help-page mismatch beyond that shape is
   investigated like any other.
2. **Snapshot before editing.** Capture today's real output for the invocation
   matrix named in each phase before changing anything. The snapshot is the
   acceptance oracle for rule 1. pi-input renders every help page as
   spec-derived blocks, so every snapshot prices the block-page shape from the
   start. While capturing, confirm the row's required-slot-refusal list against
   the handlers' actual bounds — every matrix invocation that today reaches a
   handler with fewer words than the sketch's required prefix — and extend the
   row before diffing.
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
   one sanctioned checkpoint is after Phase 1 (tbox), per §6; when it fires, a
   pi-input shape revision reopens per the Phase-1 Checkpoint rather than the
   phase stalling. The exception is that phase's fixture-mirror update in
   pi-input (§9 edit 6): a test re-spelled to the consumer's migrated grammar is
   not a spec change. Shape changes remain possible until the publish step
   itself, since consumers are on local file links until Phase 5 swaps them for
   exact pins; Phase 5's gate reviews the friction the migrations reported (via
   rule 7's stop-and-report) before pinning.
8. **Gates are exact.** Run each phase's gate list in full. A phase is not done
   until its existing tests pass with only §4's changes.
9. **Changelog every user-visible change**, phrased under the §4 column named
   for the repo (`Added` / `Changed` / `Fixed`).
10. **No dependency between `pi-input` and `pi-tool-masking`** in either
    direction, and no new runtime dependencies anywhere: `pi-input` is stdlib
    plus pi peers only, consumers add nothing for this migration — one
    exception, the type-only `@earendil-works/pi-tui` peer that completions
    wiring requires.
11. **Scope guards.** `./ui` (pickers, planned) stays out of scope: no published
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

The shipped contracts are `README.md`'s — the tokenizer grammar; the command
router (match kinds, flags, slots, freeform tail); dispatch and the `Route`
shape; the help renderers; the completion contract — with `src/command/spec.ts`
the source of truth for the exact types. This section carries only what the
migration adds to or leans on beyond those contracts; it does not restate the
current shape, which would drift.

- **Sketch reading note:** the sketches (§7, §8.1, §13) spell rules in the
  shipped form — every rule declares a required one-line `summary` (its help
  block's heading), payload positions are the `slots` list, and a
  `match: { kind: "choice", … }` is the shipped match-form choice (it carries no
  separate label — its block heads by the rule's `summary`); options are spelled
  through the exported constructors (`fixed("…")`), as the shipped types
  require.
- **Quote-stripping consequence:** the tokenizer strips matched surrounding
  quotes, so any payload a consumer's splitter keeps verbatim loses its quotes
  (`name "my kb"` arrives as `my kb`, not `"my kb"`). §4 prices the user-visible
  case per repo (portal's row); host, tbox and gnubrain payloads ride the same
  change.
- **The flag invariant binds producers:** every emitter of flag syntax — help
  text, completion nudges, agent-tool hints — emits the `--name=value` form, so
  nothing teaches a grammar the router rejects. §4's rows price each consumer's
  emitters.
- **The menu-echo idiom is declared, not built in:** a consumer's
  unknown-subcommand status + menu is a terminal `fallback` rule with one
  required positional word — a `word` slot named `verb`, the one convention in
  every consumer, since slot names render as metavars and per-repo spellings
  would render four different spellings of the same idea — whose handler renders
  the level's help page (`helpText(command)`) plus the status lines and the
  first unmatched word as the echo; words beyond it are an arity error.
- **Derivation escape hatch:** if a consumer's path derivation proves fragile,
  the fallback is a hand-declared `type Path = "cookies/import" | …` plus a test
  that the spec and the union agree — never a widened spec type.
- **Case policy:** case-strict is fixed — no folding option, no spec field. A
  mis-cased verb falls through to the fallback/unknown rule, which is the
  pre-migration behavior in all four consumers; no §4 row prices a case change.

## 4. Behavior changes this forces

| Repo     | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Changelog                                            |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| tbox     | help constants → spec; guard → router checks; menu/description generated; the pointed `--global` misuse error becomes the spec-derived unknown-flag error — the known-on enumeration where a sibling accepts the flag (`show`/`restore --global` name `save` and `clear`), the generic sentence where none does (`--bogus`); toggle, `group <name> <junk>` and `group list <junk>` misuse errors become the generic enum refusals; group names may no longer be any `/tbox` command word (derived from the spec, tree-wide; the set additionally includes `show`, `save` and `clear`), and the router refuses such names at addressing time — legacy groups so named are unroutable, so uneditable and unremovable via commands (remedy: edit the groups file directly; see Breaking Changes), and no group can take a reserved name; bare `/tbox focus` renders the generated `focus` family block instead of `FOCUS_USAGE`; bare `/tbox group` renders the generated `group` family block instead of the `GROUP_USAGE` info notify; bare `/tbox +` becomes the incomplete-glyph refusal instead of `No toolset ""`; flags-only bare-level input (`/tbox --bogus`) becomes the unknown-flag error instead of the help dump; top-level enum-only reserved words (`on`, `off`, `edit`, `remove`, `release`, `restore`) become the router's `reserved` refusal instead of the `Unknown subcommand` guard error — the guard's job moves into the shared verdict step, not into the handler; bare `/tbox all`, `<group>`, `+<toolset>` become runs — bare `<group>`/`+<toolset>` describe as today, bare `all`'s `ALL_USAGE` info becomes the handler's describe with the spec-derived form; bare `/tbox solo` renders its help block (the choice's `bareHelp` bare-input setting); `src/reserved.ts` is deleted (the set is derived from the spec) | `### Changed` + `### Breaking Changes`               |
| host     | add `/api --help`; drop the bare `help` alias (un-shadows a domain named `help`); unknown subcommand moves from the switch's default arm to a declared terminal `fallback` (same status + menu + echo, now spec-declared); the `on\|off\|learn` toggle ladder becomes one `<on \| off \| learn>` rule — the choice declared as the match, one help block, one handler dispatching on the classifier's answer (`optionOf`); `status` stays its own zero-arity rule; and no-argument misfires (`/api on junk`) and payload words beyond the declared arity (`secrets`/`verify`/`delete` silently ignore a third word today) and words beyond an echoed unknown subcommand become arity errors, while lines short of a required slot (`verify`/`secrets`/`delete` with no domain reach the handler's usage `warning` today) become `missing` errors; pointers standardized; usage errors `warning` → `error`; oauth value flags move to `--flag=value` (`--code abc` → `--code=abc`) at the consumers _and_ the emitters — the `oauth-mint` escape-hatch hint, the paste and headless completion nudges and the `oauth` help strings re-emit `=` form, so nothing teaches the rejected space syntax; `bootstrap` becomes a sub (`bootstrap oauth <domain> <spec>`) whose bare-usage and unknown-mode outputs are preserved; bare multi-word specs are no longer re-joined, so a spec containing spaces must be quoted                                                                                                                                                                                                                                                                                                                                                                                                                              | `### Fixed` + `### Changed`                          |
| portal   | quoting required for spaces in paths/names; `--confirm` becomes a flag and may appear anywhere; a flag-shaped token (`export --x`) becomes an unknown-flag error instead of silently naming the output file; profile names may no longer begin with `-` (`PROFILE_NAME_RE` tightened — a bug fix, accepted: a stored `defaultProfile` or existing profile whose name begins with `-` becomes invalid); profile names may no longer be any `/web` command word (tree-derived from the spec — e.g. `on`, `import` or `session` become illegal; accepted breaking change: portal validates at use time, so a stored profile whose name collides becomes invalid at use and a colliding `defaultProfile` errors at config load — users rename), and the router refuses such names at addressing time (`/web profile import` → `reserved`); the use-time check remains for programmatic callers and `defaultProfile`; install's engine choice becomes flags (`/web install --chromium\|--firefox` replaces the positional `[chromium\|firefox]` — flag names never reserve, so the two likeliest profile-name collisions stay legal; the positional form `install chromium`becomes unknown-input; the pair is a declared exclusive set: the router refuses a line setting both); the `on\|off\|learn` ladder merges into one rule (one help block); three family help blocks; unknown verb and no-argument misfires (`/web on junk`) move from the switch's default arm to the declared terminal`fallback`, and words beyond the echoed unknown verb become arity errors (silently ignored today); the `profile` verb groups consolidate into two match-choice rules (one help block each; no-name arms become the shared `missing` refusal); bracket dumps → pointers;`browser-cookies.ts` "no quoting needed" comment flips                        | `### Added` + `### Changed` + `### Breaking Changes` |
| gnubrain | gains `--help`, unknown-flag errors and pointers; `USAGE`/`TOOLS_USAGE` → spec; the `all` and `<name>` toggle arms merge into one rule (the choice declared as the match, the required `on\|off` choice trailing it — both choice sites on one rule; the family block renders one rule where today's USAGE lists both forms); wrong `on\|off` verbs become the generic enum refusal, missing ones the required-prefix `missing` refusal, and the tools level's TOOLS_USAGE errors (`/kb tools bogus`, `/kb tools read extra`) become the unknown-input and arity refusals — the pointer renders the tools family block, whose choice token lists the verbs; the spec's fixed words reserve tree-wide (derived like every declared word and every choice's fixed words) — the `tools` verbs `read`/`write`/`off`, the merged rule's `all` and its trailing `on`/`off` — so `/kb read on` — a KB named `read` — becomes the `reserved` refusal (a KB so named becomes unroutable; rename it); `dispatchKbCommand`'s input becomes pre-split tokens and its result vocabulary renames `severity` → `level` (exported-API break, no known external consumers)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `### Added` + `### Changed`                          |

Lockstep: host and portal ship in one `pi-lean-dimension` release, so the code
lands host-first but nothing is released until both sides are migrated.

Version policy: exact pins hold for the whole settle phase. A grammar or route
change is a five-repo release by design — the coupling keeps skew visible.
Relaxation to caret ranges is decided by human judgement once the API has
survived all consumer migrations, not by a mechanical rule.

## 5. Phase map

| Phase | Repo                            | Location                                     | Deliverable                                                                                                                                                                  |
| ----- | ------------------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | tbox (reference implementation) | `/root/masking` (`pi-tbox`)                  | one spec + handlers replace the help constants and switches; `src/reserved.ts` deleted; completions wiring                                                                   |
| 2     | host                            | `/root/pi-lean-dimension` (`pi-lean-host`)   | `/api` spec; `oauth` value flags → `=` form everywhere; `bootstrap` as a sub; completions wiring                                                                             |
| 3     | portal                          | `/root/pi-lean-dimension` (`pi-lean-portal`) | `/web` spec with `cookies`/`profile` subs; `--confirm` as a flag; reserved names + profile regex; completions wiring                                                         |
| 4     | gnubrain                        | `/root/kb/gnubrain`                          | `/kb` spec; `dispatchKbCommand` takes tokens; `severity` → `level`; completions wiring                                                                                       |
| 5     | publish                         | `pi-input` + all consumers                   | final review of migration-reported friction (shape changes here only re-link local file links); publish the first release; consumers swap links for the exact-pinned version |

Host and portal ship in one `pi-lean-dimension` release (lockstep, §4): the code
lands host-first in Phase 2 and portal in Phase 3, but nothing is released until
both sides are migrated.

## 6. Phase 1 — tbox (reference implementation)

tbox is the richest consumer (`word-prefix`, two sub-levels, choice slots,
`bare` aliases). It migrates first so the spec's limits are discovered on one
repo, not three.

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
   the declaring flags' required `description` field, which the block's flag
   sections render beside each flag — not into `details`. Every slot the sketch
   writes as optional prose (`[x]`) declares `optional: true` — required is the
   default, and an omitted flag silently tightens routing (a line that used to
   run now refuses).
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
   spec declares — tbox's families carry the `word-prefix` subject slot, so its
   three-prefix rows include the glyph timing.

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
and `flags`, stop and revise pi-input's shape before proceeding: discovering the
spec's limits here is cheaper than on three repos. A revision is a pi-input edit
— the shape is still unpublished, so the edit costs nothing external — then
Phase 1 re-runs from its snapshot and the checkpoint re-evaluates; rule 7's
"stop and report" means report to the plan and revise, not stall. One revision
is the expected bound; a second firing is a rework signal for this plan, not
another loop. Record the outcome (no changes needed, or the spec revision and
its ripple through the other phases) before starting Phase 2. The record states:
`reservedLiterals` is tree-scoped; the exclusion is enforced by the router at
addressing and the write gate at creation; every rule declares a required
one-line `summary` (its help-block heading) and the render-only flag
`description` and set `label` are declared fields (a match-choice rule carries
no separate label — its block heads by its `summary`), all landed before the
snapshot; the exact-count preservation goal is dropped in favor of the superset
assertion.

## 7. Spec sketches — portal

Grammar reference only, spelled in the shipped form: payload positions are the
`slots` list, the `match: { kind: "choice", … }` ones are the shipped match-form
choice, and flag entries are the shipped `FlagEntry` form (single flags and
exclusive sets).

### 7.1 `/web`

Level 1 is a closed set; `cookies`/`profile` are `sub`s and `install` is a
closed verb whose engine choice is flags — `--chromium`/`--firefox` instead of a
positional enum, so the two likeliest profile-name collisions stay legal (flag
names never reserve); the flags are the non-TUI escape hatch for a rare
operation, and the pair is a declared exclusive set the router enforces; bare
`/web` is a `bare` rule rendering the live status + menu
(`browser-toggle.ts:289-305`); a terminal `fallback` keeps the unknown-verb menu
echo as a declared rule:

```ts
const web = defineCommand({
	name: "web",
	rules: [
		{
			id: "home",
			match: { kind: "bare" },
			summary: "manage browser settings" // bare /web: live status + menu
		},
		{
			// the toggle ladder as one rule: fixed options classify by word
			// (`optionOf`); zero-arity, so nothing follows the choice to differ
			id: "toggle",
			match: {
				kind: "choice",
				options: [fixed("on"), fixed("off"), fixed("learn")]
			},
			summary: "toggle browser state"
		},
		{
			id: "status",
			match: { kind: "words", word: "status" },
			summary: "detailed status"
		},
		{
			id: "install",
			match: { kind: "words", word: "install" },
			summary: "install a browser",
			flags: [
				{
					kind: "set",
					label: "engine",
					flags: [
						{
							kind: "bool",
							name: "chromium",
							description: "install the Chromium build"
						},
						{
							kind: "bool",
							name: "firefox",
							description: "install the Firefox build"
						}
					]
				}
			]
			// bare /web install opens the dialog (zero payload); the flags select
			// directly in non-TUI contexts — the pair is a declared exclusive set
		},
		{
			id: "profile",
			match: { kind: "words", word: "profile" },
			sub: profile,
			summary: "manage browser profiles"
		},
		{
			id: "cookies",
			match: { kind: "words", word: "cookies" },
			sub: cookies,
			summary: "manage stored cookies"
		},
		{
			id: "unknown",
			match: { kind: "fallback" },
			slots: [{ kind: "word", name: "verb" }],
			summary: "handle unknown verbs"
			// status + menu + "Unknown /web …" echo; extras are an arity error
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
	rules: [
		{
			id: "home",
			match: { kind: "bare" },
			summary: "list cookies" // bare /web cookies lists
		},
		{
			id: "list",
			match: { kind: "words", word: "list" },
			summary: "list saved cookies"
		},
		{
			id: "clear",
			match: { kind: "words", word: "clear" },
			summary: "clear stored cookies",
			flags: [
				{
					kind: "bool",
					name: "confirm",
					description: "confirm without prompting"
				}
			]
		},
		{
			id: "import",
			match: { kind: "words", word: "import" },
			slots: [{ kind: "word", name: "file", optional: true }],
			summary: "import cookies"
		},
		{
			id: "export",
			match: { kind: "words", word: "export" },
			slots: [{ kind: "word", name: "file", optional: true }],
			summary: "export cookies"
		},
		{
			id: "remove",
			match: { kind: "words", word: "remove" },
			slots: [{ kind: "word", name: "name" }],
			summary: "remove one cookie",
			flags: [
				{
					kind: "bool",
					name: "confirm",
					description: "confirm without prompting"
				}
			]
		},
		{
			id: "forget",
			match: { kind: "words", word: "forget" },
			slots: [{ kind: "word", name: "domain" }],
			summary: "forget a domain",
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
```

### 7.3 `/web profile`

Bare `/web profile` lists (a `bare` rule delegating to `list`); the single-word
fallback is last:

```ts
const profile = defineGroup({
	// no `name` — the carrying rule's `id` is the identity; defineGroup keeps
	// the rule ids literal, which the path derivation is computed from
	rules: [
		{
			id: "home",
			match: { kind: "bare" },
			summary: "list profiles" // bare /web profile lists
		},
		{
			id: "list",
			match: { kind: "words", word: "list" },
			summary: "list saved profiles"
		},
		{
			// the name mutators as one rule: three fixed options sharing
			// the <name> slot — nothing after the choice differs
			id: "mutate",
			match: {
				kind: "choice",
				options: [fixed("create"), fixed("clear"), fixed("delete")]
			},
			slots: [{ kind: "word", name: "name" }],
			summary: "manage a profile"
		},
		{
			id: "none",
			match: { kind: "words", word: "none" },
			summary: "use no profile"
		},
		{
			id: "session",
			match: { kind: "words", word: "session" },
			summary: "use the session profile"
		},
		{
			// the bulk destructors as one rule: a fixed pair + the confirm flag
			id: "bulk",
			match: {
				kind: "choice",
				options: [fixed("clear-all"), fixed("prune")]
			},
			summary: "remove profiles in bulk",
			flags: [
				{
					kind: "bool",
					name: "confirm",
					description: "confirm without prompting"
				}
			]
		},
		{
			id: "switch",
			match: { kind: "fallback" },
			slots: [{ kind: "word", name: "name" }],
			summary: "switch to a profile"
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
3. `oauth` keeps its value flags as declared flag entries with the required
   `--flag=value` syntax (`--code abc` → `--code=abc`). Every producer of flag
   strings flips to the same form so nothing teaches the rejected syntax:
   `initFlagsFromFields` (`oauth-command.ts:515`) emits `=` pairs — quoting any
   value containing a space as a whole flag token (`"--flag=a b"`, README,
   "Flags") — the mint tool's escape-hatch hint (`tools/oauth-mint.ts`
   `escapeHatchCommand`, re-called verbatim after a cancel), the
   `OAuthTokenMissingError` paste nudge (`oauth-flow.ts:369`), the headless
   completion nudge (`oauth-command.ts:766`), the `oauth` help block
   (`oauth-command.ts:74,82,95`), and `AGENTS.md:91` + `README.md:128,287`.
4. `bootstrap` becomes a sub whose `bare` rule and unknown-mode fallback
   preserve today's usage and `Unknown bootstrap mode` outputs; its `oauth` rule
   declares the two required word slots (`<domain> <spec>`). Multi-word specs
   must be quoted (no re-joining).
5. Add the `/api` `bare` home rule (short status + menu, `api-toggle.ts:546`),
   the top-level `/api --help` tier, one help block, and the terminal `fallback`
   replacing the switch's default arm (status + menu + unknown line; one `verb`
   slot, so `/api on junk` and words beyond an echoed unknown subcommand become
   arity errors, §4).
6. Wire `argumentCompletions` with real suppliers for every free-form slot the
   spec declares.

### Gates

- `npm test` in `pi-lean-host`, including: the removed bare-`help` alias test
  replaced by the domain-`help` behavior; the unknown-subcommand status + menu
  preserved via the `fallback` rule; the rule-12 completions test.
- Repo-root `npm run typecheck`, `npm run lint`, `npm run fmt:check`.
- Grep gate, excluding test files, returns nothing:
  `grep -rn -e '--code <' -e '--grant ' -e '--redirect-uri <' packages/pi-lean-host`
- Changelog under `Fixed` + `Changed`.

### 8.1 `/api` sketch

Measured arities (`secrets-command.ts:52`, `verify-command.ts:81`,
`delete-command.ts:42`, `oauth-command.ts:199`, `api-toggle.ts:244,354`): `on`,
`off` and `learn` are one rule — the toggle ladder merged: a choice match whose
every option is a fixed word (the choice declared as the match); one help block,
one handler dispatching on the classifier's answer (`optionOf`); `status` stays
its own zero-arity `words` rule (it prints, it does not toggle); and
`helpers [domain]` is arity 1; `secrets [domain [name]]`,
`verify <domain> [guide]` and `delete <domain> [guide]` are `words` rules with
two word slots each — `secrets`' both optional, `verify`'s and `delete`'s the
domain required and the guide optional. `secrets` declares the `--delete` bool
flag (`secrets-command.ts:84`) and `verify` the `--force` bool flag
(`verify-command.ts:117`), which the flag invariant otherwise turns into
unknown-flag errors; `oauth` is a `sub` — its `bare` rule lists the token store,
the `init` `words` rule carries the ten `INIT_FLAG_NAMES` value flags
(`oauth-command.ts:498-507`) with its own help block, and the `<domain>`
`fallback` carries the plain arm's five flags and two word slots — the domain,
then the optional grant qualifier (`oauth-command.ts:286-293`); the
`--code`/`--redirect-uri` names shared across the two arms are the per-rule
flag-resolution stress case. `bootstrap` is a `sub` mirroring `oauth` — its
`bare` rule keeps today's info-level usage block (`api-toggle.ts:339-345`), an
unknown-mode fallback keeps the `Unknown bootstrap mode` arm (`:346-352`), and
the `oauth` `words` rule declares the two required word slots
(`<domain> <spec>`); the spec tail is free-form remainder text today
(`api-toggle.ts:354`), so a multi-word spec survives only as one quoted token,
which suffices for a URL. Each rule carries a required one-line `summary` (its
rule-level help block heading). Bare `/api` is a `bare` rule rendering the short
status + menu (`api-toggle.ts:546-557`) — distinct from the `status` verb's
detailed block.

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
   `browser-toggle.ts:289-305`), the top-level `/web --help` tier, one help
   block, and the terminal `fallback` replacing the switch's default arm (menu +
   echo; one `verb` slot, so `/web on junk` and words beyond an echoed unknown
   verb become arity errors).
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
   spec declares.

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
   spec declares.

### Gates

- `npm test`, `npm run typecheck`, `npm run lint`, including the rule-12
  completions test.
- Changelog under `Added` + `Changed`.

## 11. Phase 5 — publish

1. Confirm all four migrations landed with their gates green — the rule-12
   wiring tests included, so the supplier shape was exercised live before it
   froze.
2. Publish `pi-input` (only now: every consumer migration must have survived
   first). Confirm `npm view pi-input` still returns 404 before publishing.
3. Each consumer's release PR swaps the local file link for the exact-pinned
   published version (no range) and re-runs its full gate set (§12).
4. Host and portal swap in one `pi-lean-dimension` release (lockstep, §4).
5. Leave `./parse` unexported and `./ui` unstarted; the `./ui` work resumes from
   PLAN-pi-ui.md after this lands.

## 12. Gate summary

| Phase      | Gates                                                                                               |
| ---------- | --------------------------------------------------------------------------------------------------- |
| 1 tbox     | `npm test`, `npm run typecheck`; snapshot diff = §4 tbox row; completions test; **checkpoint**      |
| 2 host     | `npm test` (package); root `typecheck`, `lint`, `fmt:check`; grep gate; changelog; completions test |
| 3 portal   | `npm test` (package); root `typecheck`, `lint`, `fmt:check`; changelog; TUI smoke; completions test |
| 4 gnubrain | `npm test`, `npm run typecheck`, `npm run lint`; changelog; completions test                        |
| 5 publish  | friction review (§5); every consumer's full gate set re-run after the pin swap                      |

## 13. Spec sketches — tbox and gnubrain

Grammar reference only, spelled in the shipped form: payload positions are the
`slots` list, the `match: { kind: "choice", … }` ones are the shipped match-form
choice, and flag entries are the shipped `FlagEntry` form (single flags and
exclusive sets).

### 13.1 `/tbox`

the actuation surface is one rule whose match is a choice — a fixed `all`, a
free `<group>` and a glyph `+<toolset>` option, followed by the optional
`on|off` choice at the rule's end, which all three options share; bare entry —
any of the three with no verb — runs the handler, whose classifier (`optionOf`)
answers which of the three filled, so bare `<group>` and `+<toolset>` describe
as today, bare `all`'s `ALL_USAGE` info notify becomes the handler's describe,
and the handler composes its output with the spec-derived form line; a bare `+`
is the incomplete-glyph refusal; `list` is a closed `words` rule carrying the
flag entries `--flat` and the exclusive set `--active|--inactive` (the set
replaces the hand-written refusal in `formatList` — `KNOWN_LIST_FLAGS`,
`src/list.ts:514`) — the flag invariant would otherwise turn `/tbox list --flat`
into an unknown-flag error; `defaults` is a `sub` (`show|save|clear|restore`)
whose `save` and `clear` rules declare `--global` (per-rule flags —
`defaults show --global` is an unknown-flag error, the §4 misuse-wording
change); `focus` is a `sub` (`off | release | <group> | <+toolset>` — `words`
rules for `off` and `release`, then the choice as one rule's match: a free
`<group>` and a glyph `+<toolset>` option claiming the level's first token, the
two verbs staying sibling `words` rules, so both are derivable literals and the
choice, not a fallback, owns the level's first token — a choice at a fallback's
first slot is refused, since it would always fill the token; its and `solo`'s
payloads declare one choice each — `solo`'s at its first slot, `focus`'s as its
match — so `+` is router-declared and the union renders; bare `/tbox solo`
renders the `solo` rule's help block (the one `/tbox solo --help` renders)
instead of the `SOLO_USAGE` info notify — the declared bare-input setting (the
choice's `bareHelp` — a choice declared as a slot), which answers only truly
bare input — no `--` separator, no payload word; `group` is
`{ kind: "words", word: "group", sub: … }` whose level declares `list` as a
`words` rule beside a subject-shaped `fallback`
(`slots: [{ kind: "word", name: "name" }, { kind: "choice", options: [fixed("edit"), fixed("remove")], optional: true }]`)
— the list-all shorthand is claimed grammar, never a captured subject, and bare
`/tbox group` renders the generated `group` family block instead of the
`GROUP_USAGE` info notify. The `defaults` sub declares a `bare` rule delegating
to `show` (bare `/tbox defaults` runs show today, `defaults.ts:254`); bare
`/tbox` keeps the help default (today's `formatBareHelp()`), so no top-level
`bare` rule.

### 13.2 `/kb`

`tools` is a `sub` whose level declares a `bare` rule (print tool state,
`kbCommand.ts:105-111`) and the verb set as one match-choice rule — fixed
`read`, `write` and `off` options, zero-arity, so nothing follows the choice and
the handler dispatches on the classifier's answer (`optionOf`); a wrong verb
(`/kb tools bogus`) leaves the token unclaimed at the level — the unknown-input
refusal — and a second word (`/kb tools read extra`) an arity error, both
replacing the TOOLS_USAGE error today, whose verb list the tools family block's
choice token carries; the actuation surface is one rule whose match is a choice
— a fixed `all` and a free `<name>` option — followed by the required `on|off`
choice at the rule's end, which both options share: two choices on one rule, the
match form's choice plus the declared slot at its last slot. Today bare
`/kb all` and `/kb <name>` are USAGE errors (`kbCommand.ts:60` checks
`parts.length !== 2`), so the trailing verb is required — no `optional` — while
KB-name validation stays handler-owned: the free option delivers the name as
typed, and `/kb nope on` still reaches the handler-owned unknown-KB error. Bare
`/kb` is a `bare` rule rendering the scope summary + toolset lines
(`kbCommand.ts:42-50`).
