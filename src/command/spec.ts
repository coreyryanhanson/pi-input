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
	| "missing-value"
	| "empty-value"
	| "arity"
	| "enum"
	| "empty-subject"
	| "unknown-input";

/** Run routes carry the leaf path; error routes carry the route-form path of
 * the level that rejected the input (`""` at the command root), so callers
 * overriding the wording can rebuild the pointer and branch per family, and
 * the rejecting rule's grammar form, so they can rebuild the usage sentence
 * too. */
export type Route<Path = string> =
	| { kind: "run"; path: Path; args: string[]; flags: Flags }
	| { kind: "help"; message: string; level: "info" }
	| {
			kind: "error";
			path: string;
			reason: ErrorReason;
			/** The grammar form of the rule that rejected the input, or of the
			 * rejecting level for `unknown-input` and `unknown-flag`. */
			form: string;
			message: string;
			level: "error";
	  };

export type Handler<Ctx, Path = string> = (
	ctx: Ctx,
	input: { path: Path; args: string[]; flags: Flags },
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
	sub: new Set(["id", "match", "summary", "sub"]),
	bare: new Set(["id", "match", "summary", "details", "flags"]),
	leaf: new Set([
		"id",
		"match",
		"args",
		"summary",
		"details",
		"flags",
		"maxPositional",
		"subject",
		"then",
	]),
} satisfies Record<RuleRole, ReadonlySet<string>>;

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
		}
		const deadKeys = Object.keys(rule).filter(
			(key) => !RULE_KEYS[roleOf(rule)].has(key),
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

/** The rule's full grammar form at its level: the typed address plus the
 * declared `args` grammar. A word-prefix rule's `args` begins with the prefix
 * glyph (`+<toolset>`), so it replaces the bare prefix of the address. */
export function formOf(rule: Rule, levelAddr: string): string {
	const args = rule.args === undefined ? "" : ` ${rule.args}`;
	if (rule.match.kind === "word-prefix") {
		return rule.args === undefined
			? addressOf(rule, levelAddr)
			: `${levelAddr}${args}`;
	}
	return `${addressOf(rule, levelAddr)}${args}`;
}
// ---------------------------------------------------------------------------
// Reserved literals
// ---------------------------------------------------------------------------

/** The reserved literals derived from one grammar level: the declared `word`
 * plus every `then` enum value at that level. `bare` and `fallback` rules
 * contribute nothing — only literals the router matches against are reserved,
 * so a literal declared before a fallback shadows data of the same name.
 * Reservation is level-scoped: a literal is matched only at the level that
 * declares it, so callers pass the level whose data creation they validate
 * (a command root for group names, the `profile` level for profile names) —
 * literals of nested levels never reserve here. */
export function reservedLiterals(group: Group): ReadonlySet<string> {
	const literals = new Set<string>();
	for (const rule of group.rules) {
		if (rule.match.kind === "words") literals.add(rule.match.word);
		if (rule.then) {
			for (const value of rule.then.enum) literals.add(value);
		}
	}
	return literals;
}
