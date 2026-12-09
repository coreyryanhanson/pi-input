# pi-input — consumer migration plan (Phases 1–5)

> Scope: the four consumer migrations and the `0.1.0` publish, renumbered from
> the master plan's Phases 3–6. The engine work (Phases 0–2 there) is done and
> committed; this plan starts where it stopped.
>
> Read with [PLAN-pi-input.md](PLAN-pi-input.md) open. This file does not
> restate the API: §5.1 (tokenizer grammar), §5.2 (spec sketches per consumer)
> and §7 (behavior changes per repo) there are the requirements source, cited by
> number below.

## 1. Current state

`pi-input` is complete for `0.1.0`:

- `src/parse.ts` — the quote-aware tokenizer (`parseCommand`), conformance
  fixtures ported from pi, parity verified out-of-band.
- `src/command.ts` — `defineCommand`, `route`, the four match kinds, `then` enum
  slots, per-rule flag resolution, the renderers (`helpText`, `usageLine`,
  `menuLines`, `pointer`, `describe`), `reservedLiterals`, and path-typed
  handler dispatch.
- Exports only `./command`; no root barrel, no `./parse` entry.
- Gates green: `npm test` (123 tests), `npx tsc --noEmit`, lint, format.

Consumers do **not** consume a published version during these phases: each
installs `pi-input` via a local file link to `/root/pi-input` (the
codevelop-with-links workflow `pi-tool-masking` uses). The linked copy tracks
every edit, so the API can still be reshaped during a migration without version
churn. `0.1.0` is published only after all four migrations survive (Phase 5).

## 2. Rules for every phase (read before touching a consumer)

1. **Behavior changes are closed sets.** After a migration, the diff of
   user-visible output against the pre-migration snapshot must equal that repo's
   row in [PLAN-pi-input.md §7](PLAN-pi-input.md#7-behavior-changes-this-forces)
   and nothing else. Any other mismatch means the migration (or the spec) is
   wrong — investigate before proceeding, never silently absorb a diff.
2. **Snapshot before editing.** Capture today's real output for the invocation
   matrix named in each phase before changing anything. The snapshot is the
   acceptance oracle for rule 1.
3. **Family-granular migration.** A command family routes through the spec only
   when all of its sub-levels migrate together. There is no `raw`/`rest` escape
   hatch; handlers receive structured `args`/`flags` only.
4. **Vocabulary stays caller-owned.** Error and notice wording lives in the
   consumer; the shared library owns structure only (pointers, usage lines,
   `reason` codes, `level`). Where §7 renames or generalizes a message, that is
   an accepted change to record in the changelog, not a license to rewrite
   surrounding prose.
5. **Consumer compile flags are load-bearing.** Consumers compile `pi-input`
   source with their own `tsc` under `exactOptionalPropertyTypes` +
   `noUncheckedIndexedAccess`. Do not weaken consumer tsconfigs to absorb
   migration errors.
6. **TypeScript precondition.** Every consumer bumps to TS `^7.0.2` or newer
   **before** its migration phase begins, as a standalone chore. Errors surfaced
   by the bump are fixed in the consumer repo first, not absorbed into the
   migration PR. (`pi-lean-dimension` sits on `^6.0.3` — a scaffold artifact,
   not a pin — and bumps first, ahead of Phases 2–3.)
7. **Do not edit `pi-input` mid-phase.** If a migration appears to need a new
   spec field, stop and report instead of patching the consumer around it. The
   one sanctioned checkpoint is after Phase 1 (tbox), per §4 below.
8. **Gates are exact.** Run each phase's gate list in full. A phase is not done
   until its existing tests pass with only §7's changes.
9. **Changelog every user-visible change**, phrased under the §7 column named
   for the repo (`Added` / `Changed` / `Fixed`).
10. **No dependency between `pi-input` and `pi-tool-masking`** in either
    direction, and no new runtime dependencies anywhere: pi-input is stdlib plus
    pi peers only, consumers add nothing for this migration.

## 3. Phase map

| Phase | Repo                            | Location                                     | Deliverable                                                                                      |
| ----- | ------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| 1     | tbox (reference implementation) | `/root/masking` (`pi-tbox`)                  | one spec + handlers replace the help constants and switches; `src/reserved.ts` deleted           |
| 2     | host                            | `/root/pi-lean-dimension` (`pi-lean-host`)   | `/api` spec; `oauth` value flags → `=` form everywhere; `bootstrap` as a sub                     |
| 3     | portal                          | `/root/pi-lean-dimension` (`pi-lean-portal`) | `/web` spec with `cookies`/`profile` subs; `--confirm` as a flag; reserved names + profile regex |
| 4     | gnubrain                        | `/root/kb/gnubrain`                          | `/kb` spec; `dispatchKbCommand` takes tokens; `severity` → `level`                               |
| 5     | publish                         | `pi-input` + all consumers                   | publish `0.1.0`; consumers swap links for the exact-pinned version                               |

Host and portal ship in one `pi-lean-dimension` release (lockstep, §7): the code
lands host-first in Phase 2 and portal in Phase 3, but nothing is released until
both sides are migrated.

## 4. Phase 1 — tbox (reference implementation)

tbox is the richest consumer (`word-prefix`, two sub-levels, `then` enums,
`fallback` ordering, `bare` aliases). It migrates first so the spec's limits are
discovered on one repo, not three.

### Pre-flight

1. Bump tbox's TypeScript to `^7.0.2`+; fix anything the bump surfaces as its
   own commit.
2. Install `pi-input` as a local file link to `/root/pi-input`.
3. Read the §5.2 `/tbox` sketch and §7's tbox row.
4. Golden-output snapshot: today's output for ~30 invocations per command family
   — bare, each `--help` tier, misuse arms, unknown-verb echoes (e.g.
   `/tbox group`, `/tbox +paint`, `/tbox defaults save --global`,
   `/tbox group list junk`). Keep it as a runnable fixture file.

### Edits

1. Replace `src/list.ts`'s `parseArgs`, `invocationError`, `formatBareHelp` and
   `LIST_HELP`, the per-verb help constants in `index.ts` (`SYNC_USAGE`,
   `STATUS_HELP`, `CHARS_HELP`, `ALL_USAGE`, `SOLO_USAGE`, `FOCUS_USAGE`,
   `GROUP_USAGE`, `TOOLSET_USAGE`, `GROUP_TOGGLE_USAGE`) and the top-level
   switch with one spec + handlers.
2. `focus` becomes a sub-spec (`off | release | <group> | <+toolset>`) so both
   verbs are derivable literals.
3. Delete `src/reserved.ts`; `groups.ts` calls `reservedLiterals(spec)`. Add a
   test asserting the derived set equals today's 15-word `RESERVED_WORDS` plus
   the `defaults` sub's `show`, `save`, `clear` — 18 words in all (§5.2).
4. `src/defaults.ts`'s `DEFAULTS_HELP` becomes a sub-spec whose `bare` rule
   delegates to `show`; the pure `handleDefaults` core switches its input from a
   raw string to structured tokens, staying testable without a text seam.

### Acceptance and gates

- Diff the migrated output against the snapshot: must equal §7's tbox row and
  nothing else.
- `npm test`, `npm run typecheck`.

#### Checkpoint (mandatory, blocks Phases 2–4) If the migration needed any spec

field beyond the `Match` kinds, `then`, and `flags`, stop and revisit the spec
before proceeding: discovering the spec's limits here is cheaper than on three
repos. Record the outcome (no changes needed, or the spec revision and its
ripple through the other phases) before starting Phase 2.

## 5. Phase 2 — host

### Pre-flight

1. `pi-lean-dimension` bumps to TS `^7.0.2`+ (if not already done as the
   standalone chore) and root gates are green.
2. `pi-lean-host` installs the local `pi-input` link.
3. Read the §5.2 `/api` sketch (the no-lock-in fixture is built from this repo's
   measured grammars) and §7's host row.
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
   value containing a space as a whole flag token (`"--flag=a b"`, §5.2) — the
   mint tool's escape-hatch hint (`tools/oauth-mint.ts` `escapeHatchCommand`,
   re-called verbatim after a cancel), the `OAuthTokenMissingError` paste nudge
   (`oauth-flow.ts:369`), the headless completion nudge
   (`oauth-command.ts:766`), the `oauth` help block
   (`oauth-command.ts:74,82,95`), and `AGENTS.md:91` + `README.md:128,287`.
4. `bootstrap` becomes a sub whose `bare` rule and unknown-mode fallback
   preserve today's usage and `Unknown bootstrap mode` outputs; its `oauth` rule
   carries `maxPositional: 2`. Multi-word specs must be quoted (no re-joining).
5. Add the `/api` `bare` home rule (short status + menu, `api-toggle.ts:546`),
   the top-level `/api --help` tier, one menu line, and the terminal `fallback`
   replacing the switch's default arm (status + menu + unknown line;
   `maxPositional: 1` so `/api on junk` and words beyond an echoed unknown
   subcommand become arity errors, §7).

### Gates

- `npm test` in `pi-lean-host`, including: the removed bare-`help` alias test
  replaced by the domain-`help` behavior; the unknown-subcommand status + menu
  preserved via the `fallback` rule.
- Repo-root `npm run typecheck`, `npm run lint`, `npm run fmt:check`.
- Grep gate, excluding test files, returns nothing:
  `grep -rn -e '--code <' -e '--grant ' -e '--redirect-uri <' packages/pi-lean-host`
- Changelog under `Fixed` + `Changed`.

## 6. Phase 3 — portal

### Pre-flight

1. Confirm `pi-lean-dimension` TS bump and root gates are green (host landed
   first; portal rides the same release train).
2. `pi-lean-portal` installs the local `pi-input` link.
3. Read the §5.2 `/web`, `/web cookies` and `/web profile` sketches and §7's
   portal row.
4. Golden-output snapshot across `/web` families, including quoted-path
   import/export cases and `export --help` (must write nothing).

### Edits

1. Add the two family sub-specs (`cookies`, `profile` — each with a `bare` rule
   delegating to `list`) plus the `install` rule with its own help block and its
   `[chromium|firefox]` `then` enum.
2. Add the `/web` `bare` home rule (live status + menu,
   `browser-toggle.ts:289-305`), the top-level `/web --help` tier, one menu
   line, and the terminal `fallback` replacing the switch's default arm (menu +
   echo; `maxPositional: 1` so `/web on junk` and words beyond an echoed unknown
   verb become arity errors).
3. Replace bracket-dump errors with pointers.
4. Delete `cookie-curate.ts`'s `splitConfirm`; `--confirm` becomes a flag and
   may appear anywhere.
5. Replace `storage-state.ts`'s hand-synced `RESERVED_PROFILE_NAMES` with
   `reservedLiterals(profileSpec)`, tested to equal today's eight names;
   `browser-profile.ts`'s reserved-names line in the error string is asserted
   equal to the derived set in the same test.
6. Tighten `PROFILE_NAME_RE` to reject a leading hyphen
   (`^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,63}$`) and update its error message — the
   accepted bug fix behind §7's portal row. `sanitizeProfileName` also runs on
   `defaultProfile` at config load (`plugin-config.ts:129`), so a stored
   leading-hyphen default errors at load.
7. Update the `browser-cookies.ts` "no quoting needed" comment (it flips) and
   the README tables.

### Gates

- `npm test` in `pi-lean-portal`, covering: quoted path import/export;
  `export --help` writes nothing; `remove --confirm <name>`; `profile --help`
  does not switch profiles; bare `/web cookies` lists; unknown `/web bogus`
  still renders status + menu + echo; leading-hyphen profile names rejected.
- Repo-root `npm run typecheck`, `npm run lint`, `npm run fmt:check`.
- Changelog under `Added` + `Changed`.
- Manual TUI smoke.

## 7. Phase 4 — gnubrain

### Pre-flight

1. Bump gnubrain's TypeScript to `^7.0.2`+; fix bump fallout first.
2. Install the local `pi-input` link.
3. Read the §5.2 `/kb` sketch and §7's gnubrain row.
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
   result, and `index.ts`'s readers) so it matches `Notice` and tbox's
   `InvocationResult`. `KbCommandResult` itself is not a `Notice` (it carries
   state deltas); the handler consumes the snapshot fields and calls
   `ctx.ui.notify` itself. The rename breaks the exported function's inferred
   return type; it rides the same input-type break in one PR, with its five
   `severity` test assertions updated alongside.

### Gates

- `npm test`, `npm run typecheck`, `npm run lint`.
- Changelog under `Added` + `Changed`.

## 8. Phase 5 — publish `0.1.0`

1. Confirm all four migrations landed with their gates green.
2. Publish `pi-input@0.1.0` (only now: §4 requires every consumer migration to
   have survived first). Confirm `npm view pi-input` still returns 404 before
   publishing.
3. Each consumer's release PR swaps the local file link for the exact-pinned
   published version (`0.1.0`, no range) and re-runs its full gate set (§9 of
   the master plan).
4. Host and portal swap in one `pi-lean-dimension` release (lockstep, §7).
5. Leave `./parse` unexported and `./ui` unstarted; `0.2.0` work resumes from
   PLAN-pi-ui.md after this lands.

## 9. Gate summary

| Phase      | Gates                                                                             |
| ---------- | --------------------------------------------------------------------------------- |
| 1 tbox     | `npm test`, `npm run typecheck`; snapshot diff = §7 tbox row; **checkpoint**      |
| 2 host     | `npm test` (package); root `typecheck`, `lint`, `fmt:check`; grep gate; changelog |
| 3 portal   | `npm test` (package); root `typecheck`, `lint`, `fmt:check`; changelog; TUI smoke |
| 4 gnubrain | `npm test`, `npm run typecheck`, `npm run lint`; changelog                        |
| 5 publish  | every consumer's full gate set re-run after the pin swap                          |
