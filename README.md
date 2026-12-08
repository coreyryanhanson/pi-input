# pi-input

A library for pi plugin developers that turns what the user typed or selected
into structured data a handler can act on — command tokenization, dispatch, help
and usage — eliminating the CLI plumbing every pi extension repeats.

`pi-input` is **not** a pi extension itself. It is a dependency that your
extension imports. Your extension owns the command semantics, the status output,
and the user-facing surfaces.

> **Status:** `0.1.0` is under development; the `pi-input/command` contract and
> its grammar specification land with the first release.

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

## Design and migration plan

The full design, the consumer migration plan (tbox, host, portal, gnubrain), and
the admission rules for new subpaths live in
[PLAN-pi-input.md](PLAN-pi-input.md).
