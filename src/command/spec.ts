/**
 * The command spec's contract: the declarative types every consumer of the
 * spec — router, completer, renderers, validation — shares, plus the pure
 * helpers over a single rule the walkers agree on. Declaration-time
 * validation lives in `validate.ts`; spec-derived text in `derive.ts`.
 */

/** How a rule claims the words remaining at its level. */
export type Match =
	| { kind: "words"; word: string }
	| { kind: "word-prefix"; prefix: string }
	| { kind: "fallback" }
	| { kind: "bare" };

/** Flags a rule accepts: bare bool flags, and flags that require `--name=value`. */
export interface RuleFlags {
	/** Bare bool flags, without the leading `--`. */
	known?: readonly string[];
	/** Flags that require `--name=value`, without the leading `--`. */
	values?: readonly string[];
}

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

/** Closed verb set: the word must be one of `options`. At most one per
 * rule, and last (validate.ts's invariants) — absence is only expressible
 * at the end of input. */
export interface ChoiceSlot {
	kind: "choice";
	options: readonly string[];
	optional?: boolean;
}

export interface Rule {
	id: string;
	match: Match;
	/** The positional payload slots, in binding order; default none. The
	 * derived help grammar renders them (derive.ts's `grammarOf`), nested
	 * optionals (`requires`) included; required slots form a prefix, and the
	 * router refuses a line that leaves one unfilled. */
	slots?: readonly Slot[];
	/** One-line description; declaring one adds the rule to `menuLines`. */
	summary?: string;
	details?: readonly string[];
	flags?: RuleFlags;
	/** Freeform tail: after a `--` separator, the raw remainder of the line is
	 * this field's value — one string, unsplit and undecoded; quoting has
	 * ended. The label is the grammar token rendered as `… [-- <label>]`.
	 * Requiredness is the handler's, not the router's. */
	freeform?: { label: string };
	/** Verb family nested under this rule (may end in a fallback). */
	sub?: Group;
}

/** The shape a rule's `sub` shares with the root command: routing, help and
 * reserved-literal derivation all read it; only the root carries a `name`. */
export interface Group {
	/** Grammar only, no `Usage: ` prefix. */
	usage: string;
	rules: readonly Rule[];
	notes?: readonly string[];
}

/** The root spec declared with `defineCommand`. */
export interface Command extends Group {
	name: string;
}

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
	| "empty-subject"
	| "unknown-input"
	| "reserved";

/** Run routes carry the leaf path; error routes carry the route-form path of
 * the rejecting site — the rule's path when a rule rejected the input
 * (`cookies/remove`), the level's when no rule claimed it (`""` at the command
 * root) — so callers overriding the wording can rebuild the pointer and branch
 * per family, and the rejecting rule's grammar form (`formOf`) when a rule
 * claimed, the level's when none did, so they can rebuild the usage sentence
 * too. */
export type Route<Path = string> =
	| {
			kind: "run";
			path: Path;
			args: string[];
			flags: Flags;
			/** The freeform tail: `undefined` unless the line carried a `--`
			 * separator and the running rule declares `freeform` — the raw
			 * remainder, `""` when the tail is empty. Requiredness is the
			 * handler's, not the router's. */
			text: string | undefined;
	  }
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
			/** The grammar form of the rejecting site: the rejecting rule's when
			 * a rule rejected the input, the level's when none claimed it
			 * (`unknown-input`, `reserved`, flags-only `unknown-flag`, an
			 * unclaimed tail at the epilogue). */
			form: string;
			message: string;
			level: "error";
	  };

export type Handler<Ctx, Path = string> = (
	ctx: Ctx,
	input: {
		path: Path;
		args: string[];
		flags: Flags;
		/** The freeform tail, as `Route`'s run arm carries it. */
		text: string | undefined;
	},
) => Promise<void>;

/** The word or prefix a rule's match claims, `undefined` for fallback and
 * bare rules — the string validation checks for emptiness and `--` clashes. */
export function selectorOf(rule: Rule): string | undefined {
	if (rule.match.kind === "words") return rule.match.word;
	if (rule.match.kind === "word-prefix") return rule.match.prefix;
	return undefined;
}

/** How many payload words the rule accepts beyond its selector word: the
 * declared slot count. */
export function positionalRoom(rule: Rule): number {
	return rule.slots?.length ?? 0;
}

/** How many leading slots are required — the payload minimum the judge
 * refuses under when unfilled (`missing`). Binding is positional, so
 * validation pins required slots to a prefix and this is their count. */
export function requiredPrefix(rule: Rule): number {
	const slots = rule.slots;
	if (slots === undefined) return 0;
	let count = 0;
	for (const slot of slots) {
		if (slot.optional === true) break;
		count += 1;
	}
	return count;
}

/** The rule's choice slot and the args index it fills — validation pins a
 * choice to the last slot. Undefined without a choice slot; the judge and
 * the completer share it. */
export function choiceSlot(
	rule: Rule,
): { index: number; slot: ChoiceSlot } | undefined {
	const slots = rule.slots;
	if (slots === undefined) return undefined;
	for (const [index, slot] of slots.entries()) {
		if (slot.kind === "choice") return { index, slot };
	}
	return undefined;
}
