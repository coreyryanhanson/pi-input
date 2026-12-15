/**
 * The command spec's contract: the declarative types every consumer of the
 * spec — router, completer, renderers, validation — shares, plus the pure
 * helpers over a single rule the walkers agree on. Declaration-time
 * validation lives in `validate.ts`; spec-derived text in `derive.ts`.
 */

/** One option of a choice: a fixed word, a free word that takes supplied
 * values, or a glyph option — values behind the option's own leading glyph.
 * The `name` renders as the option's placeholder and identifies the values
 * supplied for it; the glyph tells a glyph option's supplied values apart. */
export type ChoiceOption =
	| { kind: "fixed"; word: string }
	| { kind: "free"; name: string }
	| { kind: "glyph"; glyph: string; name: string };

/** How a rule claims the words remaining at its level. The `choice` arm owns
 * the level's first token: a fixed or glyph option claims its word as a
 * selector does, a free option takes the fallback's seat. The arm carries no
 * `optional` — absence at a match is no claim, never an unfilled choice. */
export type Match =
	| { kind: "words"; word: string }
	| { kind: "word-prefix"; prefix: string }
	| {
			kind: "choice";
			/** The rule's reader-facing heading identity on the derived help
			 * blocks; render only — routing, matching and completion never read
			 * it. Declared beside `options`, so the identity travels with the
			 * claim on the level's first token. */
			label: string;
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
	// in `args` at the slot's index, under the slot's `name`. `requires`
	// nests the optional slot inside the preceding optional's brackets in the
	// derived grammar (`[<domain> [<name>]]`) — render only: positional
	// binding already guarantees a slot fills only after every earlier slot.
	| { kind: "word"; name: string; optional?: boolean; requires?: number }
	| ChoiceSlot;

/** The closed verb set generalized: the value at the slot must fill one of
 * `options` — a fixed word, a free word, or a glyph option. At most one
 * declared choice slot per rule (validation policy), and an optional choice
 * is last — a positional slot cannot be skipped, so an optional choice
 * anywhere but last would leave a following slot indistinguishable from the
 * choice's word. */
export interface ChoiceSlot {
	kind: "choice";
	options: readonly ChoiceOption[];
	optional?: boolean;
	/** Truly bare input renders the rule's help block instead of the `missing`
	 * refusal. Declarable only on a words rule whose required prefix is
	 * non-empty — anywhere else the setting would never answer, and validation
	 * refuses it as silently ignored. */
	bareHelp?: true;
}

export interface Rule {
	id: string;
	match: Match;
	/** The positional payload slots, in binding order; default none. The
	 * derived help grammar renders them (derive.ts), nested
	 * optionals (`requires`) included; required slots form a prefix, and the
	 * router refuses a line that leaves one unfilled. */
	slots?: readonly Slot[];
	/** One-line description; fills the help heading's right side. */
	summary?: string;
	details?: readonly string[];
	flags?: readonly FlagEntry[];
	/** Freeform tail: after a `--` separator, the raw remainder of the line is
	 * this field's value — one string, unsplit and undecoded; quoting has
	 * ended. The label is the grammar token rendered as `… [-- <label>]`,
	 * `[-- <free text>]` when omitted. Requiredness is the handler's, not the
	 * router's. */
	freeform?: { label?: string };
	/** Verb family nested under this rule (may end in a fallback). */
	sub?: Group;
}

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

// ---------------------------------------------------------------------------
// Authoring shapes: what `defineCommand`/`defineGroup` accept
// ---------------------------------------------------------------------------

/** Widens a reader shape into its authoring shape: a choice arm's `options`
 * accepts a bare `string` as the fixed option naming it. The match's other
 * arms and the slot's word arm carry no `options` and pass through verbatim,
 * keeping their `kind` literals for the path derivation. */
type WidenChoiceOptions<T> = T extends { options: readonly ChoiceOption[] }
	? Omit<T, "options"> & { options: readonly (ChoiceOption | string)[] }
	: T;

export type MatchInput = WidenChoiceOptions<Match>;

export type SlotInput = WidenChoiceOptions<Slot>;

export type RuleInput = Omit<Rule, "slots" | "sub" | "match"> & {
	match: MatchInput;
	slots?: readonly SlotInput[];
	sub?: GroupInput;
};

export type GroupInput = Omit<Group, "rules"> & {
	rules: readonly RuleInput[];
};

export type CommandInput = GroupInput & { name: string };

// ---------------------------------------------------------------------------
// Route, handlers, notices
// ---------------------------------------------------------------------------

/** Flag names are without the leading `--`. A bool flag maps to `true`; a
 * value flag maps to its value without the `=` (`--code=abc` maps to `abc`). */
export type Flags = ReadonlyMap<string, string | true>;

export type ErrorReason =
	| "unknown-flag"
	| "unclaimed-tail"
	| "missing-value"
	| "empty-value"
	| "arity"
	// Under-supply: a required slot's word is absent (`arity` is
	// over-supply only — the two refusals never share a sentence).
	| "missing"
	| "enum"
	| "exclusive"
	| "incomplete-glyph"
	| "unknown-input"
	| "reserved";

/** The payload a run's handler receives: the leaf path it is bound to, the
 * positional `args`, the resolved `flags`, and the freeform tail. One
 * definition for the run arm of `Route` and `Handler`'s input, so the two
 * cannot drift and `dispatch` forwards the route's payload whole. */
export interface HandlerInput<Path = string> {
	path: Path;
	args: string[];
	flags: Flags;
	/** The freeform tail: `undefined` unless the line carried a `--`
	 * separator and the running rule declares `freeform` — the raw
	 * remainder, `""` when the tail is empty. Requiredness is the
	 * handler's, not the router's. */
	text: string | undefined;
}

/** Run routes carry the leaf path; error routes carry the route-form path of
 * the rejecting site — the rule's path when a rule rejected the input
 * (`cookies/remove`), the level's when no rule claimed it (`""` at the command
 * root) — so callers overriding the wording can rebuild the pointer and branch
 * per family, and the rejecting rule's grammar form (`formOf`) when a rule
 * claimed, the level's when none did, so they can rebuild the usage sentence
 * too. */
export type Route<RunPath = string> =
	| ({ kind: "run" } & HandlerInput<RunPath>)
	| {
			kind: "help";
			/** The matched level's route path (`""` at the command root), so a
			 * caller overriding the wording can re-render the right block with
			 * `helpText` and branch per family. */
			path: string;
			message: string;
			level: "info";
	  }
	| {
			kind: "error";
			path: string;
			reason: ErrorReason;
			/** The grammar form of the rejecting site: the rejecting rule's own
			 * grammar form when a rule rejected the input; the level's derived
			 * usage line (address plus the contributing rules' forms, pipe-joined)
			 * when none claimed it (`unknown-input`, `reserved`, flags-only
			 * `unknown-flag`, an unclaimed tail at the epilogue). */
			form: string;
			message: string;
			level: "error";
	  };

export type Handler<Ctx, Path = string> = (
	ctx: Ctx,
	input: HandlerInput<Path>,
) => Promise<void>;

/** The word or prefix a rule's match claims, `undefined` for fallback and
 * bare rules — the string validation checks for emptiness and `--` clashes. */
export function selectorOf(rule: Rule): string | undefined {
	if (rule.match.kind === "words") return rule.match.word;
	if (rule.match.kind === "word-prefix") return rule.match.prefix;
	return undefined;
}

/** The rule's payload slots in binding order: the declared `slots`, with a
 * choice declared as the match materialised as the first slot. The
 * materialised slot is required — the match arm carries no `optional` — and
 * every slot-counting reader reads this accessor, never `slots` directly, so
 * the slot indexes and `args` indexes coincide at either declaration site. */
export function slotsOf(rule: Rule): readonly Slot[] {
	if (rule.match.kind === "choice") {
		return [
			{ kind: "choice", options: rule.match.options },
			...(rule.slots ?? []),
		];
	}
	return rule.slots ?? [];
}

/** How many payload words the rule accepts beyond its selector word: the
 * slot count the accessor materialises. */
export function positionalRoom(rule: Rule): number {
	return slotsOf(rule).length;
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

/** Every `{ index, slot }` pair over the rule's choices — the declared slot
 * choice and the match form's alike, in position order. The choice-position
 * readers (the judge's enum check, the reserved-word exemption, the
 * completion walker's per-choice offers, the reserved-literal derivation,
 * validation) read this accessor rather than `slots` (see `slotsOf`), so a
 * rule carrying both sites' choices judges, completes and reserves through
 * one list. */
export function choicesOf(rule: Rule): { index: number; slot: ChoiceSlot }[] {
	const choices: { index: number; slot: ChoiceSlot }[] = [];
	for (const [index, slot] of slotsOf(rule).entries()) {
		if (slot.kind === "choice") choices.push({ index, slot });
	}
	return choices;
}

/** The entry's declared flags: a set's members, or the single entry alone.
 * The one unwrap every flag reader shares — help renders, validation
 * checks, matching resolves and the completer offers through this list,
 * never the union directly. */
export function flagsOf(entry: FlagEntry): readonly Flag[] {
	return entry.kind === "set" ? entry.flags : [entry];
}

/** Maps one authored option to its reader shape: a bare string is the fixed
 * option naming it; a declared option passes through. The one normalizer the
 * boundary walk and the classifier's authored-spelling wrapper share. */
export function normalizeOption(option: ChoiceOption | string): ChoiceOption {
	return typeof option === "string" ? { kind: "fixed", word: option } : option;
}

/** The one three-test order the route shares, over committed values: a value
 * beginning with one of the choice's glyphs fills that glyph option, a value
 * equal to a fixed word fills that fixed option, otherwise the free option
 * fills. Total over committed values — a bare glyph classifies as its glyph
 * option, the line refusing that event upstream — so no committed value
 * reaches a handler unclassified, and a value no test fills (possible only at
 * a choice with no free option, which the route refuses before any handler)
 * answers `undefined`. Answers the option itself plus `rest`, the value after
 * the option's claim: a glyph option strips its glyph and leaves the payload,
 * a fixed or free option consumes the value whole. The router's claim, the
 * judge and the completion walker classify through this one function, so the
 * completer offers exactly what the router accepts. */
export function classifyOption(
	value: string,
	options: readonly ChoiceOption[],
): { option: ChoiceOption; rest: string } | undefined {
	const glyph = glyphOptionOf(value, options);
	if (glyph !== undefined) return glyph;
	for (const option of options) {
		if (option.kind === "fixed" && option.word === value)
			return { option, rest: "" };
	}
	for (const option of options) {
		if (option.kind === "free") return { option, rest: "" };
	}
	return undefined;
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
 * uncast. Accepts the authored spelling through `normalizeOption`, so a
 * handler passes its option constant as it authored it. */
export function optionOf(
	value: string | undefined,
	choice: { options: readonly (ChoiceOption | string)[] },
): string | undefined {
	if (value === undefined) return undefined;
	const filled = classifyOption(value, choice.options.map(normalizeOption));
	if (filled === undefined) return undefined;
	const { option } = filled;
	return option.kind === "fixed" ? option.word : option.name;
}
