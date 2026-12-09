# pi-input `./ui` — picker engine and presets (target `0.2.0`)

> Status: **parked.** This design is deliberately not part of the `0.1.0` plan
> ([PLAN-pi-input-migration.md](PLAN-pi-input-migration.md)); it is not under
> review and will not be reviewed until the `0.1.0` branch lands. The design
> below is the draft state as of the v1 plan review; the open review findings in
> the appendix are unresolved.

## 1. The duplication (evidence, from the v1 plan census)

| Area           | Sites today            | Evidence                                                                                                                                     |
| -------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Pickers        | 4 components / 3 repos | host `core/select-picker.ts` (171), portal `cookie-picker.ts` (452) + `browser-install.ts:218`, tbox `src/group-editor.ts` (397)             |
| Mode fallbacks | 6+ branches / 3 repos  | portal `core/shared/cookie-source.ts:47`, `browser-install.ts:441`; host `select-picker.ts:36,95`, `guide-picker.ts:60`; tbox `groups.ts:88` |

## 2. Mode ladder

**Mode ladder** (the only correct test; `mode !== "tui"` conflates RPC with
no-UI) — note that appendix item 1 disputes this framing; both views are kept
here pending the `0.2.0` review:

| state              | custom components | dialogs              | notify |
| ------------------ | ----------------- | -------------------- | ------ |
| `mode === "tui"`   | yes               | yes                  | yes    |
| `hasUI` (tui, rpc) | no                | yes                  | yes    |
| `json` / `print`   | no                | no (`noOpUIContext`) | no-op  |

## 3. Engine + typed presets

One internal `PickerFrame` owns theme, window, filter, key handling, scroll,
hints, prefixes and the `ctx.ui.custom` mount. Public presets:

```ts
pickOne(ctx, { title, items }); // degrades to ui.select
pickMany(ctx, { title, rows, fallback }); // fallback required
pickManyFiltered(ctx, { title, rows, columns, headers, fallback, commit });
editChecklist(ctx, { title, rows, initial, fallback, onToggle });
```

- `pickOne` defaults to `ui.select` because the mapping is 1:1; only the
  description column is lost. When `hasUI` is false the dialog is the no-op
  context, so `pickOne` resolves `undefined`; a caller that must refuse should
  check `hasUI` rather than treat `undefined` as a cancellation.
- Presets take pi's context type directly (`ExtensionContext` / `ctx.ui`) and
  import its types from `@earendil-works/pi-coding-agent`: it is a Pi extension
  library, so no structural stand-in is worth maintaining.
- Multi-select presets require an explicit fallback (`"refuse"` or a custom
  `(ctx) => Promise<T>`): there is no honest dialog equivalent, and a
  comma-separated `ui.input` is a data-loss hazard for destructive operations.
- The frame owns the row renderer. `SelectList` cannot be reused (single-select,
  prefix-only filter that resets selection, fixed label+description).

Capabilities come from the measured matrix — single/multi, label+description, N
columns + headers, fuzzy filter with selection preserved, windowing, bulk
`Ctrl+A`/`Ctrl+X`, four commit models (enter / Done row / counted commit row /
`Ctrl+S` + dirty), a toggle hook for `requires` cascades, notices/cues, initial
checked set and filter.

## 4. Migration sketch (carried over from v1 plan Phase 7)

Migrate host `select-picker.ts`/`guide-picker.ts` first, then portal
`cookie-picker.ts`/`browser-install.ts`, then tbox `group-editor.ts`. Keep a
parity checklist per migrated picker: mouse, keybindings, truncation,
cancellation, scroll indicator, non-TUI fallback.

**Gate:** per-preset tests with a mocked `ctx.ui.custom`; manual TUI smoke for
each migrated picker.

## Appendix — open review findings (unresolved, from the v1 plan review)

These were raised against the v1 plan's `./ui` section and are parked with this
document, to be resolved when `0.2.0` design opens:

1. **Mode ladder mislabels correct code as a bug.** For mounting a custom
   component, `mode !== "tui"` is the _correct_ test (custom is TUI-only, and
   every cited site does exactly that); dialog checks already use `hasUI`
   (`browser-install.ts:202,431`). The honest fix is two predicates —
   `canMountCustom = mode === "tui"`, `canDialog = hasUI` — with each preset
   defined against both. Drop the "bug" label; keep the comma-list fallback
   quality as the real motivation.
2. **`pickOne` degrading to `ui.select` loses more than a description column.**
   `ui.select` takes labels only (`types.ts:172`) — no descriptions — while
   host's TUI path shows a description column and its non-TUI path reverse-maps
   label→value (wrong under duplicate labels). Migrating `select-picker.ts`
   first would be a silent TUI regression. Fix direction: use the engine
   whenever `canMountCustom` and rows carry descriptions; map values by stable
   id, not label; list picker behavior changes explicitly.
3. **Admission-rule tension.** `./ui` fails the ≥3-repo _literal duplication_
   rule — the three bespoke pickers share no code. Cheaper alternative kept on
   file: ship a row-renderer substrate (`PickerFrame` handles window/filter/
   scroll/mouse/prefixes) and let the three migrations derive the presets, so
   the "four commit models" are not a required surface.
