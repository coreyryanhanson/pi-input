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
- The first token after quote processing is the verb; the rest are arguments.
  Empty or whitespace-only input yields an empty verb and no arguments.

**The `--` caveat:** quote stripping is lexical, so there is no quoting
exception for flag syntax — `"--x"` is the same token as `--x`. Any token
starting with `--` is a flag, never a positional or payload, and value flags
carry their value inline (`--code=abc`). A value containing a space must quote
the whole flag token (`"--code=a b"`), not the value alone (`--code="a b"`
yields the value `"a` plus a stray `b"`). File paths — the realistic
`--`-prefixed-shaped payloads — are addressed with the `./name` convention or an
absolute path, neither of which starts with `--`.

---

## Design and migration plan

The full design, the consumer migration plan (tbox, host, portal, gnubrain), and
the admission rules for new subpaths live in
[PLAN-pi-input.md](PLAN-pi-input.md).
