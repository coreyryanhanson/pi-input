# pi-input `./ui` — picker engine and presets

## 1. The duplication (evidence)

| Area           | Sites today            | Evidence                                                                                                                                     |
| -------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Pickers        | 4 components / 3 repos | host `core/select-picker.ts` (171), portal `cookie-picker.ts` (452) + `browser-install.ts:218`, tbox `src/group-editor.ts` (397)             |
| Mode fallbacks | 6+ branches / 3 repos  | portal `core/shared/cookie-source.ts:47`, `browser-install.ts:441`; host `select-picker.ts:36,95`, `guide-picker.ts:60`; tbox `groups.ts:88` |

## 2. Mode ladder

Custom components mount only in `mode === "tui"`; dialogs and notices use
`hasUI` (tui or rpc). The two capabilities are distinct:
`canMountCustom = mode === "tui"` and `canDialog = hasUI`.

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

- `pickOne` defaults to `ui.select` when rows carry labels only. When `hasUI` is
  false the dialog is the no-op context, so `pickOne` resolves `undefined`; a
  caller that must refuse should check `hasUI` rather than treat `undefined` as
  a cancellation.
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

## 4. Migration sketch

Migrate host `select-picker.ts`/`guide-picker.ts` first, then portal
`cookie-picker.ts`/`browser-install.ts`, then tbox `group-editor.ts`. Keep a
parity checklist per migrated picker: mouse, keybindings, truncation,
cancellation, scroll indicator, non-TUI fallback.

**Gate:** per-preset tests with a mocked `ctx.ui.custom`; manual TUI smoke for
each migrated picker.

## Open design questions

1. **`pickOne` degrading to `ui.select` loses more than a description column.**
   `ui.select` takes labels only (`types.ts:172`) while `select-picker.ts` shows
   descriptions and maps label→value (wrong under duplicate labels). Use the
   engine whenever `canMountCustom` and rows carry descriptions; map values by
   stable id, not label; list picker behavior changes explicitly.
2. **Admission-rule tension.** `./ui` has no ≥3-repo _literal duplication_: the
   three bespoke pickers share no code. A cheaper alternative is a row-renderer
   substrate (`PickerFrame` handles window/filter/scroll/mouse/prefixes) with
   the three migrations deriving their presets, so the "four commit models" are
   not a required surface.
