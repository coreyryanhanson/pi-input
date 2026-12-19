# `pi-input/command` reference

The exact behavior of `pi-input/command`: how claims and refusals are
adjudicated, the fields each error route carries, completion mechanics at
contested and choice positions, and the quoting, flag and separator corner
cases. Spec authoring and wiring live in the root [README](../README.md).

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

## Completion mechanics at contested and choice positions

At the contested first position — the level's first word, where no rule owns the
position yet — the offers are: every branch selector word in declaration order,
a word-prefix glyph while it is still being typed, a match choice's offers
beside them — its fixed words as selector words are, its glyph as a prefix glyph
is, its options' supplied values under the choice-position timing below — and a
supplied value an own claim of any sibling's match would claim is not offered,
regardless of where that sibling is declared. Each rule's own vocabulary joins
in declaration order; an absorber's supplier values — the fallback supplier's or
a free-carrying choice's free-option values — join after every rule's own
offers; the union dedupes first-occurrence-wins. In the common case the reserved
filter is what keeps a shared word to the spec position — the selector-owned
supplier word is refused before the union — and the dedupe only backstops
exempt-slot overlaps.

Declared flags are offered at any flag or empty token — consumed flags
re-offered, since re-setting a flag is accepted — but a flag another committed
member of its exclusive set would make refused is not offered. A `--`-prefixed
partial is in the engine's flag/help namespace: positional vocabulary and
suppliers are skipped and only the applicable flags and `--help` are offered,
while a single-dash partial can carry a glyph owner's supplied values beside
that tail. The dead states — over-arity, an unrepairable enum mismatch, an
incomplete glyph, a committed flag the rule rejects — each reduce the popup to
`--help` alone.

At a choice position the fixed words are offered as they start matching the
partial — the spec's own vocabulary, never a supplier's — and each glyph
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
