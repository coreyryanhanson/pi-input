/**
 * The command spec's contract: the declarative types every consumer of the
 * spec — router, completer, renderers, validation — shares, plus the pure
 * helpers over a single rule the walkers agree on. Declaration-time
 * validation lives in `validate.ts`; spec-derived text in `derive.ts`; the
 * route and handler contract the spec feeds in `route.ts`.
 */

/** One option of a choice: a fixed word, a free word that takes supplied
 * values, or a glyph option — values behind the option's own leading glyph.
 * The `name` renders as the option's placeholder and identifies the values
 * supplied for it; the glyph tells a glyph option's supplied values apart. */
export type ChoiceOption =
	| { kind: "fixed"; word: string }
	| { kind: "free"; name: string }
	| { kind: "glyph"; glyph: string; name: string };

/** How a rule claims the words remaining at its level. The arm carries no
 * `optional` — absence at a match is no claim, never an unfilled choice. */
export type Match =
	| { kind: "words"; word: string }
	| { kind: "word-prefix"; prefix: string }
	| {
			kind: "choice";
			options: readonly ChoiceOption[];
	  }
	| { kind: "fallback" }
	| { kind: "bare" };

/** One flag: a bare bool flag (`--confirm`) or one that requires
 * `--name=value` (`--code=abc`). Names are without the leading `--`;
 * `description` is the reader-facing gloss the help block renders beside the
 * flag — render only, declared on the flag itself because the gloss has no
 * other home. */
export type Flag =
	| { kind: "bool"; name: string; description: string }
	| { kind: "value"; name: string; description: string };

/** An exclusive set: two or more flags that may not appear together on one
 * line — the declared conflict the help block renders as its own named
 * section and the router refuses before any handler runs. */
export interface FlagSet {
	kind: "set";
	/** The set's section identity on the derived help blocks, rendered as
	 * `<label> (mutually exclusive):`; required and unique on the rule —
	 * render only. */
	label: string;
	flags: readonly Flag[];
}

/** One ordered flags entry: a single flag — bare or value-taking, the shape
 * distinction on the entry itself — or an exclusive set of two or more such
 * flags. A flag is declared exactly once: as a single entry, or inside one
 * set. */
export type FlagEntry = Flag | FlagSet;

/** One positional payload slot. Ordered: the slot's index is its position
 * in the run's `args` — a word-prefix rule's stripped word is slot 0's
 * value, so the glyph token joins the payload but not the args. */
export type Slot =
	// One free-form word. Required unless `optional`; the handler receives it
	// in `args` at the slot's index, under the slot's `name`.
	{ kind: "word"; name: string; optional?: boolean } | ChoiceSlot;

/** The closed verb set generalized: the value at the slot must fill one of
 * `options` — a fixed word, a free word, or a glyph option. At most one per
 * rule, optional choices last; placement is validation's. */
export interface ChoiceSlot {
	kind: "choice";
	options: readonly ChoiceOption[];
	optional?: boolean;
}

/** A rule that nests a verb family: its `words` match claims the level's
 * first token and the nested rules run — the family rule itself never does,
 * so it declares no payload. */
export interface SubRule {
	id: string;
	match: Extract<Match, { kind: "words" }>;
	/** The block's help heading; one line of visible text. */
	summary: string;
	/** Verb family nested under this rule (may end in a fallback). */
	sub: Group;
	// A family rule never runs, so the run fields below are declared
	// `undefined`-only: declaring one on a family is a type error at the
	// authoring site, not a silent no-op at run time.
	slots?: undefined;
	bareHelp?: undefined;
	details?: undefined;
	flags?: undefined;
	freeform?: undefined;
}

/** A rule that answers only empty input at its level — the home behavior a
 * bare `/cmd` line reaches (live status, a menu, or a sole-word tail through
 * `freeform`). No payload: empty input fills no slot and nests no family. */
export interface BareRule {
	id: string;
	match: Extract<Match, { kind: "bare" }>;
	/** The block's help heading; one line of visible text. */
	summary: string;
	details?: readonly string[];
	flags?: readonly FlagEntry[];
	/** The freeform tail: the raw remainder after a `--` separator; the
	 * contract is `src/command/README.md`'s Freeform tail section. */
	freeform?: { label?: string };
	// Empty input fills no slot and nests no family, and a bare rule is
	// itself the bare answer, so the fields below are declared `undefined`-
	// only: declaring one on a bare rule is a type error at the authoring
	// site, not a silent no-op at run time.
	slots?: undefined;
	bareHelp?: undefined;
	sub?: undefined;
}

/** A rule that claims committed words and runs its own payload: every
 * non-bare match — a `words` selector without a family, a `word-prefix`
 * glyph, a `choice` match, a `fallback` — binding the payload through
 * `slots`. A leaf nests no family. */
export interface LeafRule {
	id: string;
	match: Exclude<Match, { kind: "bare" }>;
	/** The positional payload slots, in binding order; default none. The
	 * derived help grammar renders them (derive.ts); required slots form a
	 * prefix, and the router refuses a line that leaves one unfilled. */
	slots?: readonly Slot[];
	/** Truly bare input renders the rule's help block instead of the `missing`
	 * refusal; declarable only where it can answer, which validation pins. */
	bareHelp?: true;
	/** The block's help heading; one line of visible text. */
	summary: string;
	details?: readonly string[];
	flags?: readonly FlagEntry[];
	/** The freeform tail: the raw remainder after a `--` separator; the
	 * contract is `src/command/README.md`'s Freeform tail section. */
	freeform?: { label?: string };
	// A leaf runs its own payload, so nesting a family on a leaf is a type
	// error at the authoring site, not a silent no-op at run time.
	sub?: undefined;
}

/** The rule's role union: which fields a rule may declare follows from the
 * role it plays, and each arm states it — a family rule never runs, a bare
 * rule answers empty input, a leaf claims and runs. Every field the arms
 * share reads as `undefined` on the arms that forbid it, so the walkers read
 * a `Rule` uniformly and a mismatched declaration is a type error at the
 * authoring site. */
export type Rule = SubRule | BareRule | LeafRule;

/** The shape a rule's `sub` shares with the root command: routing, help and
 * reserved-literal derivation all read it; only the root carries a `name`. */
export interface Group {
	rules: readonly Rule[];
	notes?: readonly string[];
}

/** The root spec declared with `defineCommand`. */
export interface Command extends Group {
	name: string;
}

/** The word or prefix a rule's match claims, `undefined` for fallback and
 * bare rules — the string validation checks for emptiness and `--` clashes. */
export function selectorOf(rule: Rule): string | undefined {
	if (rule.match.kind === "words") return rule.match.word;
	if (rule.match.kind === "word-prefix") return rule.match.prefix;
	return undefined;
}

/** Materialized slot lists, memoized per rule: a match choice materializes a
 * leading slot and a slotless rule allocates an empty fallback, while the
 * judge and completer read these accessors per keystroke. `defineCommand`
 * deep-freezes the spec, so a cached derivation cannot go stale. */
const slotsCache = new WeakMap<Rule, readonly Slot[]>();

/** The rule's payload slots in binding order: the declared `slots`, with a
 * choice declared as the match materialised as the first slot. The
 * materialised slot is required — the match arm carries no `optional` — and
 * every slot-counting reader reads this accessor, never `slots` directly, so
 * the slot indexes and `args` indexes coincide at either declaration site. */
export function slotsOf(rule: Rule): readonly Slot[] {
	const cached = slotsCache.get(rule);
	if (cached !== undefined) return cached;
	const slots: readonly Slot[] =
		rule.match.kind === "choice"
			? [{ kind: "choice", options: rule.match.options }, ...(rule.slots ?? [])]
			: (rule.slots ?? []);
	slotsCache.set(rule, slots);
	return slots;
}

/** How many leading slots are required — the payload minimum the judge
 * refuses under when unfilled (`missing`). Binding is positional, so
 * validation pins required slots to a prefix and this is their count. */
export function requiredPrefix(rule: Rule): number {
	let count = 0;
	for (const slot of slotsOf(rule)) {
		if (slot.optional === true) break;
		count += 1;
	}
	return count;
}

/** Choice positions memoized alongside the slot list, for the same reason. */
const choicesCache = new WeakMap<
	Rule,
	readonly { index: number; slot: ChoiceSlot }[]
>();

/** Every `{ index, slot }` pair over the rule's choices — the declared slot
 * choice and the match form's alike, in position order. The choice-position
 * readers (the judge's enum check and reserved-word exemption, the
 * completion walker's per-choice offers, and the test helpers) read this
 * accessor rather than `slots` (see `slotsOf`), so a rule carrying both
 * sites' choices judges and completes through one list. */
export function choicesOf(
	rule: Rule,
): readonly { index: number; slot: ChoiceSlot }[] {
	const cached = choicesCache.get(rule);
	if (cached !== undefined) return cached;
	const choices: { index: number; slot: ChoiceSlot }[] = [];
	for (const [index, slot] of slotsOf(rule).entries()) {
		if (slot.kind === "choice") choices.push({ index, slot });
	}
	choicesCache.set(rule, choices);
	return choices;
}

/** The entry's declared flags: a set's members, or the single entry alone.
 * The one unwrap flag resolution, validation and the completer share; help
 * renders the entries directly. */
export function flagsOf(entry: FlagEntry): readonly Flag[] {
	return entry.kind === "set" ? entry.flags : [entry];
}

/** The choice-option constructors: the ergonomic spelling of the common
 * declarations. `fixed("on")` builds `{ kind: "fixed", word: "on" }`, and
 * likewise for the other arms — the object literal remains the canonical
 * form. */
export function fixed(word: string): ChoiceOption {
	return { kind: "fixed", word };
}

export function free(name: string): ChoiceOption {
	return { kind: "free", name };
}

export function glyph(glyph: string, name: string): ChoiceOption {
	return { kind: "glyph", glyph, name };
}

/** The one three-test order the route shares, over committed values: a value
 * beginning with one of the choice's glyphs fills that glyph option, a value
 * equal to a fixed word fills that fixed option, otherwise the free option
 * fills. Total over committed values — a bare glyph classifies as its glyph
 * option, the line refusing that event upstream — so no committed value
 * reaches a handler unclassified, and a value no test fills (possible only at
 * a choice with no free option, which the route refuses before any handler)
 * answers `undefined`. Answers the option itself; callers needing a glyph
 * option's stripped payload read `glyphOptionOf`. The router's claim, the
 * judge and the completion walker classify through this one function, so the
 * completer offers exactly what the router accepts. */
export function classifyOption(
	value: string,
	options: readonly ChoiceOption[],
): ChoiceOption | undefined {
	const glyph = glyphOptionOf(value, options);
	if (glyph !== undefined) return glyph.option;
	for (const option of options) {
		if (option.kind === "fixed" && option.word === value) return option;
	}
	for (const option of options) {
		if (option.kind === "free") return option;
	}
	return undefined;
}

/** Whether a value fills a fixed or glyph option — the choice's declared
 * grammar — rather than being a free-option value or unclaimed. The judge's
 * reserved-word exemption and the completer's free-option filter share this
 * predicate, so both treat grammar and data alike. */
export function claimsFixedOrGlyph(
	value: string,
	options: readonly ChoiceOption[],
): boolean {
	const option = classifyOption(value, options);
	return option !== undefined && option.kind !== "free";
}

/** The classifier's glyph test alone: the choice's glyph option whose glyph
 * `value` begins with, plus the value with the glyph stripped. Prefix
 * semantics, so it reads partial tokens and candidate words the full order
 * must not classify — a partial that spells no fixed word is not a free fill.
 * At most one glyph can match: validation refuses glyphs where one begins
 * with another. */
export function glyphOptionOf(
	value: string,
	options: readonly ChoiceOption[],
):
	| { option: Extract<ChoiceOption, { kind: "glyph" }>; rest: string }
	| undefined {
	for (const option of options) {
		if (option.kind === "glyph" && value.startsWith(option.glyph))
			return { option, rest: value.slice(option.glyph.length) };
	}
	return undefined;
}

/** Which option of a choice filled a value — the option's identity as
 * `classifyOption` answers it, and `undefined` when no value filled:
 * `undefined` in answers `undefined` out, the absence passed through rather
 * than a sentinel, so a handler reads the unfilled slot as `args[index]`
 * (`string | undefined` under `noUncheckedIndexedAccess`) and passes it
 * uncast. */
export function optionOf(
	value: string | undefined,
	choice: { options: readonly ChoiceOption[] },
): string | undefined {
	if (value === undefined) return undefined;
	const option = classifyOption(value, choice.options);
	if (option === undefined) return undefined;
	return option.kind === "fixed" ? option.word : option.name;
}
