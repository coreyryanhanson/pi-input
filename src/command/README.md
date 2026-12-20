# `pi-input/command` reference

The exact behavior of `pi-input/command`: tokenizer grammar, freeform tail, what
declaration-time validation refuses, how claims and refusals are adjudicated,
the fields each error route carries, completion mechanics at contested and
choice positions, and the quoting, flag and separator corner cases. Spec
authoring and wiring live in the root [README](../../README.md).

## Freeform tail

The tail is amputated at the first `--` token in the structured region, before
any rule is consulted. Nothing in it enters matching or flag handling: every
token, `--help` included, is plain text. The value is the raw slice after the
separator with one leading whitespace run removed — interior whitespace
preserved, quotes and backslashes literal data. No separator gives `undefined`;
a committed empty tail gives `""`. Admissible on every leaf match kind and on
bare rules, refused on a family rule carrying `sub`; slots judge only the
pre-separator payload.

## Match kinds

A level resolves its rules by claim strength, not declaration order; order
affects display and completion only. A rule claims the words remaining at its
level with one of five kinds:

- `words` — an exact selector word claims the token; the words after it bind to
  the rule's `slots`, and with `sub` the nested rules run at that level.
- `word-prefix` — claims a next word starting with `prefix` (`+paint`); the
  prefix is stripped into slot 0, a required `word` slot.
- `choice` — stands at the level's first token. Each option owns its word: a
  fixed option claims by equality, a glyph option by its leading glyph, a free
  option absorbs the rest. The value lands at `args[0]` as typed.
- `fallback` — absorbs what own claims leave, after at least one word, binding
  positionally through its declared slots.
- `bare` — claims when no words remain at its level (flags-only input included);
  `--help` defers to the level's help page. Without one, empty input renders the
  level's help page; a leaf `words` rule with a required slot may set
  `bareHelp: true` to render its help block on bare input instead.

A level carries at most one absorber — a `fallback` or a free-carrying match
choice — and at most one `bare` rule. Claim adjudication and refusals are
covered by [Claim and refusal semantics](#claim-and-refusal-semantics).

## Flags

Any `--`-prefixed token is a flag, at any position on the line, resolved once
against the rule that runs (`--help` stops the line first — see
[Claim and refusal semantics](#claim-and-refusal-semantics)). Single-dash tokens
are never flags — they are payload words. A `--`-shaped payload is passed as
`./name` or an absolute path.

A rule declares one ordered `flags` list of single flags — bool (`--force`
resolves to `true`) or value (`--code=abc` resolves to `"abc"`) — and exclusive
sets (`{ kind: "set", label, flags }`). Resolution reads each token's name up to
the first `=`:

- a bool flag takes no `=`: `--force=x` is an unknown-flag refusal;
- a value flag requires `=`: a bare `--code` refuses as `missing-value`, and
  `--code=` refuses as `empty-value`;
- an undeclared name is an unknown-flag refusal;
- a flag may repeat, and the later token wins; two committed members of one
  exclusive set refuse as `exclusive`, names reported in declared order, while
  the same flag twice is no conflict.

A flag is known only on the rule that runs: a flag valid on one sibling is
unknown on another, with the unknown-flag sentence listing accepting siblings
when there are any (see
[Error routes](#error-routes-structure-for-wording-overrides)).

## Slots

A rule's payload words bind in order through `slots`; a slot's index is its
position in the run's `args`. `{ kind: "word", name, optional? }` is one
free-form word, required unless `optional: true`.
`{ kind: "choice", options, optional? }` is a closed verb set; each option is
built with `fixed(word)`, `free(name)` or `glyph(glyph, name)`, and a rule
carries at most one declared choice slot, leading or closing the slots.

A fixed option fills by equality; a glyph-prefixed value fills that glyph option
and reaches the handler as typed, glyph included; a free option fills what fixed
words and glyphs leave. `optionOf(value, choice)` returns the filled option's
identity — a fixed option's word, or a free/glyph option's `name` — and
`undefined` for an unfilled slot, so handlers read `args[index]` without testing
glyphs. A word-prefix match's stripped word is slot 0's value, so the glyph
token joins the payload but not the args.

Required slots form a prefix; an unfilled one refuses as `missing`.
`reservedLiterals(command)` returns the tree's reserved vocabulary for data
validation and write gates; semantic validation stays in handlers.

## Declaration-time refusals

`defineCommand` validates the whole tree once before freezing it; every refusal
identifies the offending group or rule by path and applies equally to typed and
cast/JS-built specs.

- **Shape and roles:** the root carries a non-empty `name` free of `/` and
  whitespace; groups declare a `rules` array and no field beyond `rules` and
  `notes` (the root also `name`); every rule is an object with a unique
  non-empty string `id` free of `/` and whitespace; each rule declares only the
  fields its role reads, and every match, slot, option and flag entry names a
  known kind with its required object/array shape; `details` and `notes` are
  lists of strings.
- **Claims and level structure:** sibling own claims do not overlap
  (selector/prefix/fixed/glyph ties); a level carries at most one absorber (a
  `fallback` or a free-carrying match choice, never both) and at most one bare
  rule; `sub` sits only on a `words` match; a word-prefix rule's slot 0 is a
  required word slot; a fallback declares at least one slot and does not lead
  with a choice.
- **Text and identity:** selectors, word slot names and option texts are
  non-empty, free of whitespace and `<, >, [, ], |`, never `--`-prefixed, and
  word slot names and free option names never spell the reserved `subcommand`;
  flag names are non-empty, free of whitespace and `=`, unique on the rule, with
  bool `help` refused; `summary`, set labels, flag descriptions and freeform
  labels are one line of visible text, and set labels are unique on the rule.
- **Choice vocabulary and slots:** a choice has two or more options, at most one
  free option, and no shared fixed-word/name identity; glyphs do not nest and no
  fixed word begins with a glyph; a rule carries at most one declared choice
  slot beside its match choice and the two share no identity; a choice leads the
  slots or closes them; required slots form a prefix and word-slot names are
  unique.
- **Freeform and `bareHelp`:** `freeform` is an object whose label, when
  declared, is non-empty and one line; `bareHelp` sits only on a leaf `words`
  rule and only where a required slot makes bare input the `missing` refusal.

## Claim and refusal semantics

An own claim ends the level pass and owns the outcome: once a rule own-claims a
token, a later refusal answers there and never falls through to a sibling — a
words rule that own-claimed the line but fails its payload answers at that rule;
the level's absorber never sees the line. An absorber's claim is held and
released only when no own claim appears, regardless of declaration order.

A fixed-only match choice never enums — the wrong verb simply is not this rule.
The match choice's fixed words and glyphs stand at the contested position, so
they are refused where any sibling selector word, match prefix or match choice
would own-claim the same token — the pair ties at declaration; its help pointer
names the level's address, as a fallback's does.

A committed word that is not a choice option dies as `enum` — no continuation
repairs it; a choice declaring a free option never enums, since the free option
fills whatever the fixed words and glyphs leave. Prefix-shaped tokens in payload
position stay handler-owned data.

Flag rejection outranks only the repairable `missing` refusal — an incomplete
line with an unknown flag answers the flag — while a committed positional
refusal (`enum`, `arity`, `reserved`) answers first. A bare `--help` token stops
the line before flag resolution or arity checks. Where a level declares no
fallback, unmatched words are the unknown-input error; flags present at that
level are diagnosed first, as the unknown-flag error.

## Reserved words: where data is refused, where grammar is accepted

The reserved-word refusal reads the slots statically, except at a choice that
declares a free option, where it reads the word's own value: a word-prefix
rule's glyph slot and a choice slot's fixed words and glyph-prefixed values are
grammar, not supplier data, so a reserved word there is accepted, while a word
only the free option would fill is data and refused — and, by the same
predicate, never offered. The free option of a match choice makes the match
value-aware for the reserved-word refusal exactly as a slot choice's does.

The invariant behind the `reserved` reason: a spec word captured in an
unprefixed supplier slot — a positional capture — is refused before any handler
runs; a word-prefix rule's glyph slot, a choice slot's fixed words and
glyph-prefixed values, and a declared freeform tail are the only spec-word
positions payload data may occupy. `reserved` fires only where a rule claims the
input — a level with no absorber reports `unknown-input` for a spec word, so
wording keyed on `reason` misses those lines. The router matches exactly against
`reservedLiterals` of the command root — case-strict, the same policy as verb
matching; a caller wanting a wider exclusion owns it in its write gate. The
`reserved` refusal renders the same default sentence as `unknown-input` — the
router cannot know the user's intent, so the distinction lives in the reason
alone, and a caller wanting specific wording branches on it.

## Error routes: structure for wording overrides

An error route carries a structural `reason`, the route-form `path` of the
rejecting site — the rule's (`cookies/remove`) when a rule rejected the line,
the level's (`""` at the command root) when none claimed it — the rejecting
site's grammar `form` (the level's when no rule claimed the line — and for
`reserved`, whose site is the level even where a rule claimed it, so overridden
wording lines up with `unknown-input`) and typed `address`; every default
sentence ends with a pointer (`See: /web cookies --help.`) — except the
enumerated unknown-flag sentence, which instead lists the accepting sibling
`words` and `bare` rules' own addresses (up to three), each listed address
accepting the offending token when typed back, and so carries no pointer; past
three siblings the list is dropped and the sentence points at the level's help
block. The input-derived detail rides the route per reason — the offending flag
`token` with its `knownOn` sibling list and the fallback `levelAddress` for
`unknown-flag`, the missing-value flag `name`, the failed enum `word`, the
conflicting `names` — so an override never re-derives it from the spec.
`renderRoute(command, r)` composes the default sentence from that structure; a
caller overriding the wording per reason renders from the same fields at the
dispatch site without forking the router — `path` rebuilds the pointer, `form`
and `address` rebuild the usage sentence, and all three let dispatch branch per
family without string-parsing.

`missing` — an unfilled required slot — renders the form-expectation sentence
(`Expected /…`), while the over-supply `arity` refusal renders the
too-many-arguments sentence: wording overridden per reason never labels a
missing word "too many arguments".

## Help rendering mechanics

The help grammar derives from a rule's slot list: `<name>` / `[<name>]` for word
slots, `<a | b>` / `[a | b]` for choice slots. Declared flags never enter the
grammar — they render in the rule's flag area — so the derived text states
exactly what routing accepts. The flag area renders beneath the form: one
`Flags:` section for the rule's single flags, then one section per exclusive set
headed by its declared `label`, every member on its own line as
`token — description` in declared order; a rule declaring no flags renders no
flag area. A `word-prefix` rule's slot 0 glues to the glyph:
`slots: [{ kind: "word", name: "toolset" }]` renders `+<toolset>`.

A help page is blocks of one grammar derived from the spec. A block is its
heading (the rule's `summary`, alone), the rule's `details` where declared (a
leaf's own page and a bare block render them, the family's other blocks omit
them), its full grammar form (the freeform tail renders as `[-- <label>]` with
the label inserted verbatim and the surrounding brackets added by the library,
defaulting to `[-- <free text>]`), its flag area, and the `Free text:` line when
the rule declares a tail. A path resolving to a rule renders that rule's leaf
page (heading, details, blank line, form, flag area, footer); the root or a
family renders one block per rule, the bare rule's block leading, the level's
`notes` following the blocks, and the footer
(`Add --help to any command for its page.`) last — every help page closes with
it, the hint's `any` covering the commands a page doesn't list, a leaf's parents
included. A level with no blocks at all degrades to its collapsed usage form as
the body, the level's `notes` following the usage line, the footer still closing
the page.

A level's usage line derives from its rules — no level declares one: one entry
per contributing rule in declaration order, joined by a spaced pipe — the rule's
selector word (a family renders its selector plus `<subcommand>`; the children
stay in the family's own line), its slot grammar, and its freeform tail. A bare
rule without `freeform` contributes no entry, so a bare-only level renders its
address alone. Flags never enter the line, and nothing is elided or truncated.

Renderer paths are the route path: rule ids `/`-joined without the command name
(`cookies/remove`), omitted for the root — the same form `Route.path` and
handler `input.path` use, so a handler can re-render help for its own path with
`helpText(command, input.path)`. The path argument is type-checked
(`CommandNodePaths`), so a mistyped literal fails to compile and a notice
route's path flows into `renderRoute` uncast. Every rendered address and grammar
— usage lines, help-page form lines, error sentences and pointers — derives from
the typed match (the declared `word`, the prefix glyph), never from the rule id:
bare, fallback and choice-match rules render as their level's address, so any
text the engine renders routes back when typed. Summaries, details, notes and
flag descriptions are caller-owned prose. Rule ids stay internal identity
(handler keys, route paths) and need not be typeable.

## Completion mechanics at contested and choice positions

The supplier callback context and map keys are documented in the root
[README](../../README.md#suppliers).

At the contested first position — the level's first word, where no rule owns the
position yet — the offers are: every branch selector word and match choice's
fixed words in declaration order, then the open-ended glyph rows in declaration
order (a word-prefix glyph while it is still being typed, a match choice's glyph
as a prefix glyph), then a match choice's options' supplied values under the
choice-position timing below; a supplied value an own claim of any sibling's
match would claim is not offered, regardless of where that sibling is declared.
Each rule's closed vocabulary joins in declaration order, then the glyph rows in
declaration order; an absorber's supplier values — the fallback supplier's or a
free-carrying choice's free-option values — join after every rule's own offers;
the union dedupes first-occurrence-wins. In the common case the reserved filter
is what keeps a shared word to the spec position — the selector-owned supplier
word is refused before the union — and the dedupe only backstops exempt-slot
overlaps.

Declared flags are offered at any flag or empty token — the flags of the rule
that would own the line if input stopped here (at a contested position, the bare
rule's, or none) — consumed flags re-offered, since re-setting a flag is
accepted — but a flag another committed member of its exclusive set would make
refused is not offered. A `--`-prefixed partial is in the engine's flag/help
namespace: positional vocabulary and suppliers are skipped and only the
applicable flags and `--help` are offered, while a single-dash partial can carry
a glyph owner's supplied values beside that tail. The dead states — over-arity,
an unrepairable enum mismatch, an incomplete glyph, a committed flag the rule
rejects — each reduce the popup to `--help` alone.

At a choice position the fixed words are offered as they start matching the
partial — the spec's own vocabulary, never a supplier's — then each glyph
option's bare glyph is offered as a candidate that does not end the token —
choosing it leaves the caret inside the word being typed — while the partial is
a strict prefix of the glyph. The free and glyph options' supplied values join
through per-option calls to the rule's supplier, each naming the option it
answers in `option`: a glyph option's supplier is first consulted once that
option's glyph is completely typed — the choice glyph keeps the `word-prefix`
timing — and is answered the partial stripped of its glyph, empty at the bare
glyph; the free option's is consulted at every partial that does not begin with
a glyph, the empty one included. A glyph option's values carry the glyph in
front, so no other partial can match them. The library re-adds a glyph option's
glyph in front of the values it supplies before the offer test judges them, so
the test sees the value as typed (a supplied value spelling a reserved word is
offered and accepted behind its glyph), and a free-option value another option
would claim — one equal to a fixed word or beginning with a choice glyph fills
that option, not the free one — is not offered, so the popup offers exactly what
the router accepts. An option the supplier answers with nothing offers nothing.

## Tokenizer grammar

The tokenizer that backs `pi-input/command` implements pi's command-argument
grammar:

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

## Corner cases

### Quoting and flags

Quote stripping is lexical, so `"--x"` is the same flag token as `--x`; a value
containing a space must quote the whole flag token (`"--code=a b"` —
`--code="a b"` yields the value `"a` plus a stray `b"`).

A completion candidate containing whitespace is emitted quoted and closed before
the trailing space; an unterminated-quote tail is completed by closing the quote
first. A candidate ending in a backslash is dropped when its assembled value is
quoted (under an open quote, or with whitespace or a leading quote character): a
quoted token cannot end in a backslash, since the trailing backslash escapes the
closing quote and the grammar has no other escape, so the value would corrupt on
submit; unquoted, a trailing backslash is literal data and is kept.

Flags-only input has zero remaining words and routes exactly like bare input,
with the flags resolved against the bare rule; where no `bare` rule is declared,
they resolve against an empty declared set, so any flag is an unknown-flag error
and only flag-free bare input reaches the menu.

### The `--` separator

The separator is exclusive: a `--` token — a quoted `"--"` counts, the tokenizer
strips quotes — commits the line to a freeform claim, so on a command where no
rule declares `freeform` the line refuses — `Unknown flag --.` with the
`unclaimed-tail` reason, at the site where the head terminates (a `--` inside an
unterminated quote is the exception: a recovered standalone `--` refuses as
`unknown-flag`, while a quote running to the end of the line recovers payload
words instead) — instead of misrouting or silently dropping the tail. `--help`
in the head still wins at every tier; a `--help` appearing only after the
separator is tail text, and the line refuses on such a command.

### Choice glyph edges

A value that is only a choice glyph is refused as `incomplete-glyph`, the same
dead refusal a word-prefix rule's bare glyph draws — one reason for the same
event at both sites. A value beginning with a glyph at a choice that declares no
glyph option fills the free option glyph and all, since the classification runs
over the options declared and no value is edited.
