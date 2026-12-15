# 0002 Spec: Family descriptions and menu layout

|                     |                                                                                                                                                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Status              | Draft                                                                                                                                                                                                              |
| Owner               | Corey Hanson                                                                                                                                                                                                       |
| Version             | 4                                                                                                                                                                                                                  |
| Creation date       | 2026-12-12                                                                                                                                                                                                         |
| Implementation date |                                                                                                                                                                                                                    |
| Last verified       | 2026-12-15                                                                                                                                                                                                         |
| Admission           | Prospective: no consumer renders family prose or nested menu entries today; the migration plan's portal and host family blocks are the intended first sites. A call-site census is required before implementation. |

> **Status:** unimplemented in `0.1.0` — none of it ships. Today's shape: a help
> page renders one block per rule (README, "Help renderers"), and a rule's
> `summary` is its block heading's text (`name — summary`), degrading to the
> name alone when undeclared — not a membership gate. It all lands with `./ui`
> (the migration plan's Phase 4.5 folds the family in if it ships pre-`0.1.0`).
> Spec ids number across the author's spec set.

## 1. Problem

A command family — a rule with its own subcommands, the top-level command
included — has a help block, but the spec has no slot for what the family is
for: the block renders the usage line first, so the author's prose can only
follow the menu (`notes` today). A menu renders one flat line per rule, form and
summary joined by an em-dash, so nothing aligns and every consumer that wants
aligned columns hand-writes its menus in string constants that drift from the
spec. And a family's children are invisible in the parent menu: the reader must
already know the family exists to ask for its help.

## 2. Goal

A family's help block opens by saying what the family is for, and every menu the
spec renders is aligned — a family listed as one entry, its rules beneath it,
form and summary in two columns.

## 3. Non-goals

- Terminal probing, colour, or any measurement of the display the menu is
  rendered in; the numbers below are declared limits, not measurements.
- Truncating a routable form.
- Anything routing accepts or refuses: this spec is rendering only.

## 4. User experience

### Author

1. Writes a description for each family that has its own help block, the
   top-level one included.
2. Declares a summary for every rule that should appear in a menu — a family's
   entry included.

### Reader of help

1. Asks for a family's own help: the block opens with the family's description,
   then its usage line, then the rules inside it.
2. Asks for a level's help: every rule that declares a summary, families
   included, renders in two columns — the routable form and what it does — with
   a family's rules indented beneath its entry.

## 5. Rules

1. A command family, the top-level one included, may declare a description. It
   renders as the lead paragraph of that family's help block, before the usage
   line; a description that is empty or only whitespace is refused at
   declaration.
2. A menu lists a command family as one entry — the entry's form and summary —
   with the rules inside that family indented beneath it, one level deep and up
   to the child limit; the child limit wins, and the family's own help lists all
   of them.
3. Menu membership stays a declared decision: a menu renders one line per rule
   at that level that declares a summary. A family that declares no summary
   stays out of the menu, and its children stay out with it — nothing about that
   family appears uninvited.
4. A menu renders each line in two columns: the routable form with its `--help`
   request, then the summary at the shared description column, one column across
   the whole menu. A form too wide for the form column sits on its own line with
   its summary beneath it; every other line keeps the shared column, and a
   routable form is never truncated.
5. Nothing rendered is undeclared and nothing declared goes unrendered: every
   description in a help menu comes from the spec, and every one the spec
   declares appears.

## 6. Feedback

- Menu lines: the routable form with `--help`, then the summary at the shared
  description column; a family's own rules one indent step deeper than its
  entry.
- Family descriptions: the declared text as the block's first paragraph, before
  the usage line.
- Declaration refusals: the existing shape — the spec's name, the rule path, and
  a sentence naming the empty description.

## 7. Numbers and limits

| What                               | Target                                                                                         | Why that number                                                                                                                                                                                                     |
| ---------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Indent step                        | 2 spaces                                                                                       | Menus already indent by two; one step per nesting level keeps that convention and still fits the description column.                                                                                                |
| Form column                        | widest form plus 2 spaces, at most 40, measured on the form with its `--help` request included | The widest real fixture form (`/api secrets [<domain> [<name>]] --help`, 39 with the request) fits and keeps the description column on the first screen of an 80-column terminal; a longer form takes its own line. |
| Description column start           | no later than column 44                                                                        | Two levels of indent plus the form-column cap.                                                                                                                                                                      |
| Child lines beneath a family entry | at most 6 per family                                                                           | Keeps a bare menu inside one screen; the family's own help carries the rest.                                                                                                                                        |

## 8. Edge cases

- A family that declares no summary: it and its children stay out of the parent
  menu — menu membership stays opt-in, as it is today.
- The child limit against a family's own help: the limit caps the parent menu's
  embedding only; the family's own help lists every child.
- A family declaring both a lead description and text that follows its menu: the
  description leads the block, and that text stays after the menu.
- A form exactly at the column cap fits and keeps the shared column; one
  character past it takes its own line.

## 9. Deferred

- Layout that adapts to the renderer's actual width.
- A constant positional slot — a slot that fills only a fixed literal, the shape
  a choice refuses since one alternative is not a choice — as a fixture-gated
  follow-up: the slot list extends cheaply (one union arm, a render token, a
  literal-equality judgment, one reserved-words line), the literal joins the
  reserved words tree-wide, and until it lands a single fixed value is the
  handler's to validate.
- More than one declared choice slot per rule. The judge's enum check, the
  reserved-word exemption and the popup's per-choice offers read each choice
  position independently through `choicesOf`, so the current cap — at most one
  declared slot beside a match form's — is validation policy, not machinery:
  widening it is a policy change. Everything the choice machinery reads is keyed
  by position — one option vocabulary per rule, the classifier takes the choice
  it classifies, a supplier call names the option it answers at whichever
  choice's position it completes — so widening re-keys nothing.
- A supplier-side fill report — which option filled an earlier choice, beside
  the completing slot's `name` — until a fixture's supplier needs it: until then
  a supplier reading an earlier choice's fill reads the committed value as
  typed.
- Typed slots (`int`, `parse`) — `CommandArgs<C>` derived from `slots` and a
  third `Handler` type parameter; no consumer has numeric arguments today.
- Variable arity — `spread: "one" | "many"` on the last word slot:
  `positionalRoom` → `Infinity`, minimum 1 for `"one"`, supplier identified by
  slot `name`. Mutually exclusive with a `choice` slot — whether a leading
  choice and a trailing spread can share a rule is unsettled until a consumer
  asks — and `"one"` makes the slot required. Variadic non-last words
  (`copy <src…> <dst>`) stay undeclarable; the handler binds `args.at(-1)`.
