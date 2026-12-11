/**
 * The command spec: the declarative types, declaration-time validation
 * (`defineCommand`, `defineGroup`), and the spec-derived text helpers (typed address, grammar form, route path)
 * every consumer of the spec — router, completer, renderers — shares.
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

// ---------------------------------------------------------------------------
// defineCommand: path-union derivation + spec validation
// ---------------------------------------------------------------------------

/** Joins a parent prefix with a rule id (`""` + `home` → `home`,
 * `"cookies"` + `import` → `cookies/import`). */
type JoinPath<Prefix extends string, Id extends string> = Prefix extends ""
	? Id
	: `${Prefix}/${Id}`;

/** The path a rule contributes to the handler record: leaf rules only — a
 * rule carrying a `sub` contributes its nested paths and never its own id. */
type RulePath<R extends { id: string }, Prefix extends string> = R extends {
	sub: Group;
}
	? SubPaths<R["sub"]["rules"], JoinPath<Prefix, R["id"]>>
	: JoinPath<Prefix, R["id"]>;

type SubPaths<
	Rules extends readonly { id: string }[],
	Prefix extends string,
> = {
	[K in keyof Rules]: RulePath<Rules[K], Prefix>;
}[number];

/** The union of leaf-rule paths of a command spec, derived from rule ids
 * (`"on"` at the top level, `"cookies/import"` inside a sub). */
export type CommandPaths<C extends Command> = SubPaths<C["rules"], "">;

/** Handlers bound by path, so the dispatch site's `handlers[route.path]` stays
 * a total lookup with no `undefined` branch under `noUncheckedIndexedAccess`. */
export type Handlers<C extends Command, Ctx> = Record<
	CommandPaths<C>,
	Handler<Ctx, CommandPaths<C>>
>;

/**
 * Declare a command spec. Returns the spec unchanged, with the leaf-rule path
 * union available as `CommandPaths<typeof spec>`; a missing or extra handler
 * is a type error at every level. Also asserts, at every level, the structural
 * invariants routing and the path derivation rely on — a violation throws at
 * declaration time with a message naming the offending rule, since a spec the
 * router cannot honor would otherwise surface as a dead rule, an unreachable
 * handler, a crash in the help path, or a field silently ignored at run time.
 */
export function defineCommand<const C extends Command>(spec: C): C {
	assertSpec(spec, spec.name);
	return spec;
}

/**
 * Declare a sub-group (`sub: defineGroup({ ... })`). The const type parameter
 * preserves the literal rule ids and match kinds the path derivation
 * (`CommandPaths`, `Handlers`) is computed from — a group declared as a plain
 * const or annotated `: Group` widens them to `string` and silently loses the
 * path-type guarantee. The group carries no `name`, so assertion violations
 * report under the generic `(group)` label until a carrying rule attaches it.
 */
export function defineGroup<const G extends Group>(group: G): G {
	assertSpec(group, "group");
	return group;
}

/** The three rule roles validation distinguishes; every role-specific
 * decision (which keys the role reads, how a dead-field error explains
 * itself) derives from this one classification. */
type RuleRole = "sub" | "bare" | "leaf";

function roleOf(rule: Rule): RuleRole {
	if (rule.sub !== undefined) return "sub";
	if (rule.match.kind === "bare") return "bare";
	return "leaf";
}

/** The fields each rule role's routing and rendering actually read; any
 * other declared field would be silently ignored at run time. The type
 * system cannot see the role (and a misspelled field name escapes it
 * entirely), so the declared keys are checked at run time. */
const RULE_KEYS = {
	sub: new Set<keyof Rule>(["id", "match", "summary", "sub"]),
	bare: new Set<keyof Rule>([
		"id",
		"match",
		"summary",
		"details",
		"flags",
		"freeform",
	]),
	leaf: new Set<keyof Rule>([
		"id",
		"match",
		"args",
		"summary",
		"details",
		"flags",
		"maxPositional",
		"subject",
		"then",
		"freeform",
	]),
} satisfies Record<RuleRole, ReadonlySet<keyof Rule>>;

function assertSpec(group: Group, rootName: string, path = ""): void {
	const ids = new Set<string>();
	const selectors = new Map<string, string>();
	const prefixes: { prefix: string; id: string }[] = [];
	let fallbackId: string | undefined;
	let bareId: string | undefined;
	// Violation messages name the rule's route path, so a nested failure points
	// at the family the broken rule lives in.
	const at = (id: string): string => joinRoute(path, id);
	const fail = (message: string): never => {
		throw new Error(`pi-input/command (${rootName}): ${message}`);
	};
	for (const rule of group.rules) {
		if (ids.has(rule.id)) {
			fail(
				`rule id "${at(rule.id)}" is duplicated — two rules with one id collapse onto a single handler`,
			);
		}
		ids.add(rule.id);
		if (rule.match.kind === "words") {
			const existing = selectors.get(rule.match.word);
			if (existing !== undefined) {
				fail(
					`rule "${at(rule.id)}" declares the selector word "${rule.match.word}", which rule "${at(existing)}" already declares — routing stops at the first match, so this rule's handler would be unreachable`,
				);
			}
			selectors.set(rule.match.word, rule.id);
		}
		if (rule.match.kind === "word-prefix") {
			prefixes.push({ prefix: rule.match.prefix, id: rule.id });
		}
		if (rule.match.kind === "words" && rule.match.word === "") {
			fail(
				`rule "${at(rule.id)}" declares an empty selector word, which would match every input`,
			);
		}
		if (rule.match.kind === "word-prefix" && rule.match.prefix === "") {
			fail(
				`rule "${at(rule.id)}" declares an empty prefix, which would match every input`,
			);
		}
		if (
			(rule.match.kind === "words" && rule.match.word.startsWith("--")) ||
			(rule.match.kind === "word-prefix" && rule.match.prefix.startsWith("--"))
		) {
			fail(
				`rule "${at(rule.id)}" declares a "--"-prefixed selector — every "--"-prefixed token is classified as a flag or a help request before selectors match, so the rule could never match`,
			);
		}
		if (rule.id === "" || /[\s/]/.test(rule.id)) {
			// The id is invalid, so a path-qualified name would point at a route
			// that cannot exist; the bare id is the truthful pointer.
			fail(
				`rule id "${rule.id}" must be non-empty and free of "/" and whitespace — route paths, help paths and handler keys are derived from ids, and a slash or space breaks help-path resolution`,
			);
		}
		if (rule.sub && rule.match.kind !== "words") {
			fail(
				`rule "${at(rule.id)}" declares sub on a ${rule.match.kind} match — only a words match recurses into subcommands, so the nested handlers would be unreachable`,
			);
		}
		if (rule.match.kind === "fallback") {
			if (fallbackId !== undefined) {
				fail(
					`rule "${at(rule.id)}" is a second fallback — the first fallback ("${at(fallbackId)}") owns all remaining input at this level`,
				);
			}
			fallbackId = rule.id;
		} else if (rule.match.kind !== "bare" && fallbackId !== undefined) {
			fail(
				`rule "${at(rule.id)}" is declared after the fallback "${at(fallbackId)}" and can never match — a fallback owns all remaining input at its level`,
			);
		}
		if (rule.match.kind === "bare") {
			if (bareId !== undefined) {
				fail(
					`rule "${at(rule.id)}" is a second bare rule — the first bare rule ("${at(bareId)}") owns flag-free empty input at this level`,
				);
			}
			bareId = rule.id;
		}
		const maxPositional = positionalRoom(rule);
		if (maxPositional < 0 || !Number.isInteger(maxPositional)) {
			fail(
				`rule "${at(rule.id)}" declares maxPositional ${maxPositional} — positional room counts payload words, so a negative or fractional bound would turn matches into dead arity errors or truncate the payload`,
			);
		}
		if (rule.match.kind === "word-prefix" && maxPositional < 1) {
			fail(
				`rule "${at(rule.id)}" is a word-prefix rule with maxPositional ${maxPositional} — the stripped word is the rule's first positional, so every match would be an arity error`,
			);
		}
		if (
			rule.match.kind === "word-prefix" &&
			rule.args !== undefined &&
			!rule.args.startsWith(rule.match.prefix)
		) {
			fail(
				`rule "${at(rule.id)}" declares args "${rule.args}" on a word-prefix rule — the args grammar replaces the bare prefix of the address, so it must begin with the prefix "${rule.match.prefix}" or the rendered usage line would be text no input routes to`,
			);
		}
		if (rule.then) {
			// A word-prefix rule is subject-shaped without the flag: the stripped
			// glyph word is the subject, so the slot needs a word of its own.
			const subjectRule = isSubjectShaped(rule);
			const required = subjectRule ? 2 : 1;
			if (maxPositional < required) {
				fail(
					`rule "${at(rule.id)}" declares a then slot with maxPositional ${maxPositional} — the enum word ${subjectRule ? "follows the subject" : "is the last positional"}, so maxPositional must be at least ${required}`,
				);
			}
			if (subjectRule && maxPositional > required) {
				fail(
					`rule "${at(rule.id)}" declares a then slot with maxPositional ${maxPositional} — the enum word follows the subject, and words past the slot would be silently unvalidated; use a trailing-slot rule (no subject) if the extra words are free`,
				);
			}
			if (rule.args === undefined) {
				fail(
					`rule "${at(rule.id)}" declares a then slot without args — the usage line would render no grammar for the slot`,
				);
			}
			if (rule.then.enum.length === 0) {
				fail(
					`rule "${at(rule.id)}" declares a then slot with an empty enum — no payload word could ever fill it`,
				);
			}
			for (const value of rule.then.enum) {
				if (value.startsWith("--")) {
					fail(
						`rule "${at(rule.id)}" declares the then value "${value}", which no payload word can equal — every "--"-prefixed token is classified as a flag before positional matching, so the value is unreachable`,
					);
				}
			}
		}
		// Runtime keys include typo'd fields that are not `keyof Rule`; the
		// cast only feeds the typed set — membership in the role's set decides.
		const deadKeys = Object.keys(rule).filter(
			(key) => !RULE_KEYS[roleOf(rule)].has(key as keyof Rule),
		);
		if (deadKeys.length > 0) {
			const dead = deadKeys.map((key) => `"${key}"`).join(", ");
			const role = roleOf(rule);
			if (role === "sub") {
				fail(
					`rule "${at(rule.id)}" carries sub, so its nested rules run and it never does — declaring ${dead} would be silently ignored; declare them on the leaf rules`,
				);
			}
			if (role === "bare") {
				fail(
					`rule "${at(rule.id)}" is a bare rule and runs only on empty input, so declaring ${dead} would never apply — drop them or use a words or fallback rule`,
				);
			}
			fail(
				`rule "${at(rule.id)}" declares ${dead}, which its ${rule.match.kind} rule never reads — the field would be silently ignored at run time`,
			);
		}
		if (rule.flags !== undefined) {
			if (rule.flags.known?.includes("help")) {
				fail(
					`rule "${at(rule.id)}" declares the bool flag "help" — a bare "--help" token is classified as a help request before flags resolve, so the flag is unreachable; declare it under values, whose "--help=value" form is not the help token`,
				);
			}
			for (const name of [
				...(rule.flags.known ?? []),
				...(rule.flags.values ?? []),
			]) {
				if (name === "") {
					fail(
						`rule "${at(rule.id)}" declares an empty flag name — a flag token's name is everything after "--", so a token like "--=value" would resolve against this name instead of refusing as an unknown flag; name the flag`,
					);
				}
			}
		}
		if (rule.freeform !== undefined) {
			if (rule.freeform.label === "") {
				fail(
					`rule "${at(rule.id)}" declares freeform with an empty label — the label is the rendered grammar token, so an empty one is indistinguishable from an undeclared field`,
				);
			}
			if (rule.match.kind === "fallback") {
				// A fallback never claims empty input (the claim arm requires a
				// word), so the rendered form must carry the head word it demands.
				if (rule.args === undefined) {
					fail(
						`rule "${at(rule.id)}" declares freeform without args — a fallback never claims empty input, so the rendered form would describe a line no input routes to; declare args with the head word's grammar`,
					);
				} else if (maxPositional < 1) {
					fail(
						`rule "${at(rule.id)}" declares freeform with maxPositional ${maxPositional} — a fallback claim requires a head word and maxPositional defaults to 0, so every input the claim admits would die as an arity error on arrival; declare maxPositional >= 1`,
					);
				}
			}
			if (
				rule.match.kind === "word-prefix" &&
				(rule.args === undefined ||
					rule.args.slice(rule.match.prefix.length).trim() === "")
			) {
				fail(
					`rule "${at(rule.id)}" declares freeform on a word-prefix rule whose args carry no head word past the prefix "${rule.match.prefix}" — the judgment slices the prefix off the only payload word, so the rendered usage line would describe a line that dies as an empty subject; declare args beginning with the prefix and carrying the head word`,
				);
			}
		}
		if (rule.subject === true && rule.then === undefined) {
			fail(
				`rule "${at(rule.id)}" declares subject without a then slot — subject only orders the then slot after the first payload word, so it would be ignored`,
			);
		}
		if (rule.sub) assertSpec(rule.sub, rootName, at(rule.id));
	}
	// A selector word that starts with a sibling prefix is contested: routing
	// hands every token beginning with the prefix to the prefix rule, and the
	// completer offers the prefix rule's slot before the selector can be typed,
	// so the selector ends up unreachable in the router or unoffered in the
	// popup no matter which rule is declared first.
	for (const { prefix, id } of prefixes) {
		for (const [word, selectorId] of selectors) {
			if (!word.startsWith(prefix)) continue;
			fail(
				`rule "${at(selectorId)}" declares the selector word "${word}", which starts with the prefix "${prefix}" of rule "${at(id)}" — the completer offers the prefix rule's slot before the selector can be typed, and a prefix rule declared first also takes the selector's token in the router, so the selector is unaddressable; rename one of them`,
			);
		}
	}
	// Sibling prefixes that overlap (one starts with the other, or they are
	// equal) are contested: routing stops at the first match in declaration
	// order, so the tokens both prefixes share all go to the rule declared
	// first, and the other rule never claims them.
	for (const { prefix, id } of prefixes) {
		for (const { prefix: sibling, id: siblingId } of prefixes) {
			if (id === siblingId || !sibling.startsWith(prefix)) continue;
			fail(
				`rule "${at(id)}" declares the prefix "${prefix}" and rule "${at(siblingId)}" declares the prefix "${sibling}", which starts with it — routing stops at the first match in declaration order, so the tokens both prefixes share all go to the rule declared first and the other rule never claims them; rename one of them`,
			);
		}
	}
}

// ---------------------------------------------------------------------------
// Spec-derived text: route paths, typed addresses, grammar forms
// ---------------------------------------------------------------------------

/** Joins a parent route path with a rule id (`""` + `home` → `home`,
 * `cookies` + `import` → `cookies/import`). */
export function joinRoute(prefix: string, id: string): string {
	return prefix === "" ? id : `${prefix}/${id}`;
}

/** Joins a typed address with a rule's selector word, skipping empty ones. */
export function joinAddr(addr: string, head: string): string {
	return head === "" ? addr : `${addr} ${head}`;
}

/** The words that select a rule at its level: the declared `word`, the
 * prefix glyph, or nothing at all — bare and fallback rules are selected by
 * the absence of input. Rule ids are internal identity (handler keys, route
 * paths) and need not be typeable, so user-facing text derives from the
 * match, never from the id. */
export function addressOf(rule: Rule, levelAddr: string): string {
	switch (rule.match.kind) {
		case "words":
			return `${levelAddr} ${rule.match.word}`;
		case "word-prefix":
			return `${levelAddr} ${rule.match.prefix}`;
		default:
			return levelAddr;
	}
}

/** The rule's bare grammar form at its level: the typed address plus the
 * declared `args` grammar, without the freeform-tail suffix. `menuLines`
 * composes it with a trailing `--help`, which sits where the tail would go. A
 * word-prefix rule's `args` begins with the prefix glyph (`+<toolset>`), so it
 * replaces the bare prefix of the address. */
export function bareFormOf(rule: Rule, levelAddr: string): string {
	const args = rule.args === undefined ? "" : ` ${rule.args}`;
	if (rule.match.kind === "word-prefix") {
		return rule.args === undefined
			? addressOf(rule, levelAddr)
			: `${levelAddr}${args}`;
	}
	return `${addressOf(rule, levelAddr)}${args}`;
}

/** The rule's full grammar form at its level: the bare form plus the declared
 * freeform-tail suffix (` [-- <message>]`) when the rule declares the field.
 * Every grammar render site composes through here, so a rendered form cannot
 * silently omit declared grammar. */
export function formOf(rule: Rule, levelAddr: string): string {
	const suffix =
		rule.freeform === undefined ? "" : ` [-- ${rule.freeform.label}]`;
	return `${bareFormOf(rule, levelAddr)}${suffix}`;
}

// ---------------------------------------------------------------------------
// Reserved literals
// ---------------------------------------------------------------------------

/** The reserved literals of the passed command tree: every declared `word`
 * plus every `then` enum value, at every level — the root and all nested
 * `sub`s, deduplicated. `bare` and `fallback` rules contribute nothing — only
 * literals the router matches against are reserved, so a literal declared
 * before a fallback shadows data of the same name. Takes the command root —
 * a nested group would derive a partial vocabulary and under-refuse. The
 * router refuses a reserved word captured in a positional slot against this
 * full vocabulary; your write gate owns creation-time exclusion beyond it. */
export function reservedLiterals(command: Command): ReadonlySet<string> {
	const literals = new Set<string>();
	const walk = (level: Group): void => {
		for (const rule of level.rules) {
			if (rule.match.kind === "words") literals.add(rule.match.word);
			if (rule.then) {
				for (const value of rule.then.enum) literals.add(value);
			}
			if (rule.sub) walk(rule.sub);
		}
	};
	walk(command);
	return literals;
}
