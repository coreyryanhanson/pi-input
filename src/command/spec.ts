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

/** A closed verb slot validated after the payload. */
export interface RuleThen {
	/** The words the slot accepts. */
	enum: readonly string[];
	/** Whether the slot's absence is admitted. */
	optional?: boolean;
}

export interface Rule {
	id: string;
	match: Match;
	/** Grammar for help, e.g. `<domain> [guide]`. */
	args?: string;
	/** One-line description; declaring one adds the rule to `menuLines`. */
	summary?: string;
	details?: readonly string[];
	flags?: RuleFlags;
	/** Payload words allowed after the matched selector word; default 0. */
	maxPositional?: number;
	/** The first payload word is a free-form subject; the enum slot, when present, follows it. */
	subject?: boolean;
	then?: RuleThen;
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

/** Whether a rule's first positional is a subject: declared with
 * `subject: true`, or inherent to a word-prefix rule, whose stripped glyph
 * word is the subject the slot follows. Validation and judgment must agree
 * on this. */
export function isSubjectShaped(rule: Rule): boolean {
	return rule.subject === true || rule.match.kind === "word-prefix";
}

/** The word or prefix a rule's match claims, `undefined` for fallback and
 * bare rules — the string validation checks for emptiness and `--` clashes. */
export function selectorOf(rule: Rule): string | undefined {
	if (rule.match.kind === "words") return rule.match.word;
	if (rule.match.kind === "word-prefix") return rule.match.prefix;
	return undefined;
}

/** How many payload words the rule accepts beyond its selector word. */
export function positionalRoom(rule: Rule): number {
	return rule.maxPositional ?? 0;
}

/** The payload index the closed verb slot fills in the run's `args`: after
 * the subject for a subject-shaped rule (1), else the last positional —
 * where the enum word finally sits once the line runs. Undefined without a
 * `then` slot; the completer reads it to answer the slot. */
export function slotIndex(rule: Rule): number | undefined {
	if (rule.then === undefined) return undefined;
	return isSubjectShaped(rule) ? 1 : positionalRoom(rule) - 1;
}
