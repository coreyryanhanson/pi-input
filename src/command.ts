/**
 * The command router for `pi-input/command`: a declarative spec becomes
 * dispatch, help, usage, menus and error pointers. One grammar for every
 * command; no hand-written `--help` blocks.
 *
 * The router takes the string pi hands a `registerCommand` handler (the text
 * after the command name — pi strips `/name` and the following space before
 * calling) and returns a `Route`. Every level receives structured
 * `args`/`flags` only; raw text never re-enters the API.
 *
 * The flag invariant: any token starting with `--` is a flag, never a
 * positional or payload, with no exceptions. Value flags carry their value
 * inline (`--code=abc`), so no token after a flag can be mistaken for a
 * positional or a rule word. Flags are carried through recursion and resolve
 * exactly once, against the rule that runs — the deepest match.
 */

import { tokenize } from "./parse.ts";

// ---------------------------------------------------------------------------
// Spec types
// ---------------------------------------------------------------------------

/** How a rule claims the words remaining at its level. */
type Match =
	| { kind: "words"; words: readonly string[] }
	| { kind: "word-prefix"; prefix: string }
	| { kind: "fallback" }
	| { kind: "bare" };

/** Flags a rule accepts: bare bool flags, and flags that require `--name=value`. */
interface RuleFlags {
	/** Bare bool flags, without the leading `--`. */
	known?: readonly string[];
	/** Flags that require `--name=value`, without the leading `--`. */
	values?: readonly string[];
}

/** A closed verb slot validated after the payload. */
interface RuleThen {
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
	/** Payload words allowed after the match words; default 0. */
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
 * overriding the wording can rebuild the pointer and branch per family. */
export type Route<Path = string> =
	| { kind: "run"; path: Path; args: string[]; flags: Flags }
	| { kind: "help"; message: string; level: "info" }
	| {
			kind: "error";
			path: string;
			reason: ErrorReason;
			message: string;
			level: "error";
	  };

export type Handler<Ctx, Path = string> = (
	ctx: Ctx,
	input: { path: Path; args: string[]; flags: Flags },
) => Promise<void>;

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
 * invariants routing and the path derivation rely on: sibling rule ids are
 * unique and shaped for path joining, `words`/`word-prefix` matches are
 * non-empty, a `fallback` is declared last and unique per level, `bare` is
 * unique per level, `sub` appears only on a `words` match, payload room
 * is sufficient for the rule's subject and `then` slot, and every declared
 * field is one the rule's shape reads (`then` requires `args` and a non-empty
 * `enum`; `subject` requires `then`). A violation throws at declaration time —
 * a spec the router cannot honor would otherwise surface as a dead rule, an
 * unreachable handler, a crash in the help path, or a field silently ignored
 * at run time.
 */
export function defineCommand<const C extends Command>(spec: C): C {
	assertSpec(spec, spec.name);
	return spec;
}

/** The fields each rule shape's routing and rendering actually read; any
 * other declared field would be silently ignored at run time. The type
 * system cannot see the shape (and a misspelled field name escapes it
 * entirely), so the declared keys are checked at run time. */
const RULE_KEYS_SUB: ReadonlySet<string> = new Set([
	"id",
	"match",
	"args",
	"summary",
	"sub",
]);
const RULE_KEYS_BARE: ReadonlySet<string> = new Set([
	"id",
	"match",
	"args",
	"summary",
	"details",
	"flags",
]);
const RULE_KEYS_LEAF: ReadonlySet<string> = new Set([
	...RULE_KEYS_BARE,
	"maxPositional",
	"subject",
	"then",
]);

function readableKeys(rule: Rule): ReadonlySet<string> {
	if (rule.sub !== undefined) return RULE_KEYS_SUB;
	if (rule.match.kind === "bare") return RULE_KEYS_BARE;
	return RULE_KEYS_LEAF;
}

function assertSpec(group: Group, rootName: string, path = ""): void {
	const ids = new Set<string>();
	let fallbackId: string | undefined;
	let bareId: string | undefined;
	for (const rule of group.rules) {
		if (ids.has(rule.id)) {
			throw new Error(
				`pi-input/command (${rootName}): rule id "${rule.id}" is duplicated — two rules with one id collapse onto a single handler`,
			);
		}
		ids.add(rule.id);
		if (rule.match.kind === "words" && rule.match.words.length === 0) {
			throw new Error(
				`pi-input/command (${rootName}): rule "${rule.id}" declares empty words, which would match every input`,
			);
		}
		if (rule.match.kind === "word-prefix" && rule.match.prefix === "") {
			throw new Error(
				`pi-input/command (${rootName}): rule "${rule.id}" declares an empty prefix, which would match every input`,
			);
		}
		if (rule.id === "" || /[\s/]/.test(rule.id)) {
			throw new Error(
				`pi-input/command (${rootName}): rule id "${rule.id}" must be non-empty and free of "/" and whitespace — route paths, help paths and handler keys are derived from ids, and a slash or space breaks help-path resolution`,
			);
		}
		if (rule.sub && rule.match.kind !== "words") {
			throw new Error(
				`pi-input/command (${rootName}): rule "${rule.id}" declares sub on a ${rule.match.kind} match — only a words match recurses into subcommands, so the nested handlers would be unreachable`,
			);
		}
		if (rule.match.kind === "fallback") {
			if (fallbackId !== undefined) {
				throw new Error(
					`pi-input/command (${rootName}): rule "${rule.id}" is a second fallback — the first fallback ("${fallbackId}") owns all remaining input at this level`,
				);
			}
			fallbackId = rule.id;
		} else if (rule.match.kind !== "bare" && fallbackId !== undefined) {
			throw new Error(
				`pi-input/command (${rootName}): rule "${rule.id}" is declared after the fallback "${fallbackId}" and can never match — a fallback owns all remaining input at its level`,
			);
		}
		if (rule.match.kind === "bare") {
			if (bareId !== undefined) {
				throw new Error(
					`pi-input/command (${rootName}): rule "${rule.id}" is a second bare rule — the first bare rule ("${bareId}") owns flag-free empty input at this level`,
				);
			}
			bareId = rule.id;
		}
		const maxPositional = rule.maxPositional ?? 0;
		if (rule.match.kind === "word-prefix" && maxPositional < 1) {
			throw new Error(
				`pi-input/command (${rootName}): rule "${rule.id}" is a word-prefix rule with maxPositional ${maxPositional} — the stripped word is the rule's first positional, so every match would be an arity error`,
			);
		}
		// Nested violations name their route path, so the message points at the
		// family the broken rule lives in.
		const at = path === "" ? rule.id : `${path}/${rule.id}`;
		if (rule.then) {
			const required = rule.subject === true ? 2 : 1;
			if (maxPositional < required) {
				throw new Error(
					`pi-input/command (${rootName}): rule "${rule.id}" declares a then slot with maxPositional ${maxPositional} — the enum word ${rule.subject === true ? "follows the subject" : "is the last positional"}, so maxPositional must be at least ${required}`,
				);
			}
			if (rule.args === undefined) {
				throw new Error(
					`pi-input/command (${rootName}): rule "${at}" declares a then slot without args — the usage line would render no grammar for the slot`,
				);
			}
			if (rule.then.enum.length === 0) {
				throw new Error(
					`pi-input/command (${rootName}): rule "${at}" declares a then slot with an empty enum — no payload word could ever fill it`,
				);
			}
		}
		const deadKeys = Object.keys(rule).filter(
			(key) => !readableKeys(rule).has(key),
		);
		if (deadKeys.length > 0) {
			const dead = deadKeys.map((key) => `"${key}"`).join(", ");
			throw new Error(
				rule.sub !== undefined
					? `pi-input/command (${rootName}): rule "${at}" carries sub, so its nested rules run and it never does — declaring ${dead} would be silently ignored; declare them on the leaf rules`
					: `pi-input/command (${rootName}): rule "${at}" is a bare rule and runs only on empty input, so declaring ${dead} would never apply — drop them or use a words or fallback rule`,
			);
		}
		if (rule.then) {
			if (rule.args === undefined) {
				throw new Error(
					`pi-input/command (${rootName}): rule "${at}" declares a then slot without args — the usage line would render no grammar for the slot`,
				);
			}
			if (rule.then.enum.length === 0) {
				throw new Error(
					`pi-input/command (${rootName}): rule "${at}" declares a then slot with an empty enum — no payload word could ever fill it`,
				);
			}
		}
		if (rule.subject === true && rule.then === undefined) {
			throw new Error(
				`pi-input/command (${rootName}): rule "${at}" declares subject without a then slot — subject only orders the then slot after the first payload word, so it would be ignored`,
			);
		}
		if (rule.sub) assertSpec(rule.sub, rootName, at);
	}
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

/**
 * Route the string pi hands the command handler: tokenize, note `--help`,
 * match words level by level (skipping `--` tokens), resolve the carried
 * flags exactly once against the rule that runs, and return a `Route`.
 */
export function route<C extends Command>(
	command: C,
	raw: string,
): Route<CommandPaths<C>> {
	const tokens = tokenize(raw);

	// A bare `--help` token is help; a value can only carry the text `--help`
	// via `=` (`--code=--help` is a value, not help).
	let helpRequested = false;
	const words: string[] = [];
	const flagTokens: string[] = [];
	for (const token of tokens) {
		if (token === "--help") helpRequested = true;
		else if (token.startsWith("--")) flagTokens.push(token);
		else words.push(token);
	}

	return routeLevel(
		{ root: command, command, path: "", addr: command.name },
		words,
		flagTokens,
		helpRequested,
	) as Route<CommandPaths<C>>;
}

/** Joins a parent route path with a rule id (`""` + `home` → `home`,
 * `cookies` + `import` → `cookies/import`). */
function joinRoute(prefix: string, id: string): string {
	return prefix === "" ? id : `${prefix}/${id}`;
}

/** Joins a typed address with a rule's selector words, skipping empty ones. */
function joinAddr(addr: string, head: string): string {
	return head === "" ? addr : `${addr} ${head}`;
}

/** The words that select a rule at its level: the declared `words`, the
 * prefix glyph, or nothing at all — bare and fallback rules are selected by
 * the absence of input. Rule ids are internal identity (handler keys, route
 * paths) and need not be typeable, so user-facing text derives from the
 * match, never from the id. */
function addressOf(rule: Rule, levelAddr: string): string {
	switch (rule.match.kind) {
		case "words":
			return `${levelAddr} ${rule.match.words.join(" ")}`;
		case "word-prefix":
			return `${levelAddr} ${rule.match.prefix}`;
		default:
			return levelAddr;
	}
}

/** The rule's full grammar form at its level: the typed address plus the
 * declared `args` grammar. A word-prefix rule's `args` begins with the prefix
 * glyph (`+<toolset>`), so it replaces the bare prefix of the address. */
function formOf(rule: Rule, levelAddr: string): string {
	const args = rule.args === undefined ? "" : ` ${rule.args}`;
	if (rule.match.kind === "word-prefix") {
		return rule.args === undefined
			? addressOf(rule, levelAddr)
			: `${levelAddr}${args}`;
	}
	return `${addressOf(rule, levelAddr)}${args}`;
}

interface Level {
	/** The root command — renderers resolve display paths against it. */
	root: Command;
	command: Group;
	/** Route path so far: rule ids `/`-joined, `""` at the root. */
	path: string;
	/** Typed address so far: the command name plus each level's selector
	 * words — what the user has typed to get here. */
	addr: string;
}

type Outcome = Route<string>;

function routeLevel(
	level: Level,
	words: string[],
	flagTokens: string[],
	help: boolean,
): Outcome {
	for (const rule of level.command.rules) {
		const kind = rule.match.kind;
		if (kind === "bare") {
			// A bare rule owns flag-free empty input; `--help` still renders the
			// level menu, so a help request defers to the epilogue below.
			if (words.length === 0 && !help) {
				return runRule(level, rule, [], flagTokens, help);
			}
			continue;
		}
		if (kind === "words") {
			const matchWords = rule.match.words;
			if (!matchWords.every((w, i) => words[i] === w)) continue;
			const rest = words.slice(matchWords.length);
			if (rule.sub) {
				return routeLevel(
					{
						root: level.root,
						command: rule.sub,
						path: joinRoute(level.path, rule.id),
						addr: addressOf(rule, level.addr),
					},
					rest,
					flagTokens,
					help,
				);
			}
			return runRule(level, rule, rest, flagTokens, help);
		}
		if (kind === "word-prefix") {
			const head = words[0];
			if (head === undefined || !head.startsWith(rule.match.prefix)) continue;
			return runRule(level, rule, words, flagTokens, help);
		}
		// fallback: matches whatever remains, but only non-empty input — empty
		// input is help/menu/flags territory. A matched rule owns the outcome —
		// success or its own error — so nothing falls through past it.
		if (words.length === 0) continue;
		return runRule(level, rule, words, flagTokens, help);
	}

	// Shared epilogue for unmatched input and for empty input with no bare
	// rule: help wins, then flags, then the menu or unknown-input.
	if (help) {
		return helpRoute(level.root, level.path);
	}
	// Flags are diagnosed before unknown input, so the reason does not depend
	// on unmatched words; empty input with no bare rule is the menu.
	if (flagTokens.length > 0) {
		return unknownFlagRoute(level, flagTokens);
	}
	if (words.length === 0) {
		return helpRoute(level.root, level.path);
	}
	return errRoute(
		"unknown-input",
		`Unknown input for /${level.addr}.`,
		level.addr,
		level.path,
	);
}

function runRule(
	level: Level,
	rule: Rule,
	rest: string[],
	flagTokens: string[],
	help: boolean,
): Outcome {
	const path = joinRoute(level.path, rule.id);
	const address = addressOf(rule, level.addr);
	const form = formOf(rule, level.addr);

	// A remembered help request wins over payload words and arity errors: it
	// renders the matched rule's block and stops, before flag resolution.
	if (help) {
		return helpRoute(level.root, path);
	}

	const maxPositional = rule.maxPositional ?? 0;
	// A word-prefix rule's stripped word is its subject: the first payload
	// word, which handlers receive and maxPositional counts.
	const subject =
		rule.match.kind === "word-prefix"
			? (rest[0] ?? "").slice(rule.match.prefix.length)
			: undefined;
	if (subject === "") {
		return errRoute("empty-subject", `Expected /${form}.`, address, path);
	}
	if (rest.length > maxPositional) {
		return errRoute(
			"arity",
			`Too many arguments for /${address}.`,
			address,
			path,
		);
	}
	const args =
		subject === undefined
			? rest.slice(0, maxPositional)
			: [subject, ...rest.slice(1, maxPositional)];

	if (rule.then) {
		// With a subject, the enum word follows it (args[1]); without one, the
		// enum word is the trailing payload word.
		const missingSlot =
			args.length === 0 || (rule.subject === true && args.length === 1);
		if (missingSlot) {
			if (!rule.then.optional) {
				return errRoute("arity", `Expected /${form}.`, address, path);
			}
		} else {
			const slot = rule.subject === true ? args[1] : args.at(-1);
			if (slot === undefined || !rule.then.enum.includes(slot)) {
				return errRoute(
					"enum",
					`Expected /${form}; got "${slot ?? ""}".`,
					address,
					path,
				);
			}
		}
	}

	const resolved = resolveFlags(rule, flagTokens, address, path);
	if (!resolved.ok) return resolved.route;

	return {
		kind: "run",
		path,
		args,
		flags: resolved.flags,
	};
}

/** The help outcome for a resolved path. */
function helpRoute(root: Command, path: string): Outcome {
	return { kind: "help", message: helpText(root, path), level: "info" };
}

/** An error route with the standard pointer suffix and the rejecting level's
 * route path. The message names the typed address of what ran (or would
 * have), and the pointer names where its help lives — both typeable. */
function errRoute(
	reason: ErrorReason,
	message: string,
	address: string,
	path: string,
): Outcome {
	return {
		kind: "error",
		reason,
		path,
		message: `${message} ${pointerFor(address)}`,
		level: "error",
	};
}

/** The unknown-flag error for the level's first carried flag. */
function unknownFlagRoute(
	level: Level,
	flagTokens: readonly string[],
): Outcome {
	return errRoute(
		"unknown-flag",
		`Unknown flag ${flagTokens[0] as string}.`,
		level.addr,
		level.path,
	);
}

type FlagResolution =
	| { ok: true; flags: Flags }
	| { ok: false; route: Outcome };

function resolveFlags(
	rule: Rule,
	flagTokens: readonly string[],
	display: string,
	path: string,
): FlagResolution {
	const known = new Set(rule.flags?.known ?? []);
	const values = new Set(rule.flags?.values ?? []);
	const map = new Map<string, string | true>();

	for (const token of flagTokens) {
		const eq = token.indexOf("=");
		if (eq === -1) {
			const name = token.slice(2);
			if (known.has(name)) {
				map.set(name, true);
				continue;
			}
			if (values.has(name)) {
				return {
					ok: false,
					route: errRoute(
						"missing-value",
						`Flag --${name} is missing its value; use --${name}=<value>.`,
						display,
						path,
					),
				};
			}
		} else {
			const name = token.slice(2, eq);
			if (values.has(name)) {
				const value = token.slice(eq + 1);
				if (value === "") {
					return {
						ok: false,
						route: errRoute(
							"empty-value",
							`Flag --${name} has an empty value; use --${name}=<value>.`,
							display,
							path,
						),
					};
				}
				map.set(name, value);
				continue;
			}
		}
		// Anything else — an undeclared name, or `--name=value` on a bool flag —
		// is unknown.
		return {
			ok: false,
			route: errRoute("unknown-flag", `Unknown flag ${token}.`, display, path),
		};
	}
	return { ok: true, flags: map };
}

// ---------------------------------------------------------------------------
// Help renderers
// ---------------------------------------------------------------------------

interface ResolvedPath {
	/** Deepest level the path reaches. */
	level: Group;
	/** The leaf rule, when the path ends at one. */
	rule?: Rule;
	/** Typed address of the path ("web cookies remove") — what a user types
	 * to select it. */
	address: string;
	/** The grammar form: the address plus the leaf rule's `args`, or the
	 * level's `usage` for a group path. */
	form: string;
}

/** Resolve a renderer path — the route path: rule ids `/`-joined without the
 * command name (`cookies/remove`), `undefined` or `""` for the root — and
 * derive its typed address and grammar form. This is the same string a
 * `Route` or a handler `input` carries, so a handler can re-render help for
 * its own path directly. */
function resolve(command: Command, path: string | undefined): ResolvedPath {
	const ids = path ? path.split("/") : [];
	let level: Group = command;
	let address = command.name;
	for (let i = 0; i < ids.length; i++) {
		const id = ids[i] as string;
		const rule = level.rules.find((r) => r.id === id);
		if (rule === undefined) {
			throw new Error(
				`pi-input/command: help path "${path}" has no rule "${id}" under /${address}`,
			);
		}
		if (rule.sub) {
			address = addressOf(rule, address);
			level = rule.sub;
		} else {
			if (i < ids.length - 1) {
				throw new Error(
					`pi-input/command: help path "${path}" continues past leaf rule "${id}"`,
				);
			}
			return {
				level,
				rule,
				address: addressOf(rule, address),
				form: formOf(rule, address),
			};
		}
	}
	return {
		level,
		address,
		form: joinAddr(address, level.usage),
	};
}

/** `"Usage: /web cookies remove <name>"` — the resolved path's grammar form.
 * The path is the route form (`cookies/remove`); omit it for the root. */
export function usageLine(command: Command, path?: string): string {
	const { form } = resolve(command, path);
	return `Usage: /${form}`;
}

/** The bare-`/cmd` menu: one line per top-level rule that declares a
 * `summary`. The home `bare` rule and a summary-less echo `fallback` carry no
 * summary and stay out; menu membership is a visible spec decision. */
export function menuLines(command: Command): string[] {
	return menuLinesAt(command, command.name);
}

function menuLinesAt(group: Group, address: string): string[] {
	const lines: string[] = [];
	for (const rule of group.rules) {
		if (rule.summary === undefined) continue;
		lines.push(`  /${formOf(rule, address)} --help — ${rule.summary}`);
	}
	return lines;
}

/** The per-family block (`/web cookies --help`): usage line, one menu line
 * per rule that declares a `summary`, and the level's `notes`. When `path`
 * (the route form, `cookies/remove`; omitted for the root) resolves to a leaf
 * rule, renders that rule's block instead: its `args` grammar, flags and
 * `details`. */
export function helpText(command: Command, path?: string): string {
	const { level, address, rule } = resolve(command, path);
	const lines: string[] = [usageLine(command, path)];
	if (rule) {
		if (rule.details !== undefined && rule.details.length > 0) {
			lines.push("", ...rule.details);
		}
		if (rule.flags !== undefined)
			lines.push("", `Flags: ${flagSummary(rule.flags)}`);
		return lines.join("\n");
	}
	const menu = menuLinesAt(level, address);
	if (menu.length > 0) lines.push("", ...menu);
	if (level.notes !== undefined && level.notes.length > 0)
		lines.push("", ...level.notes);
	return lines.join("\n");
}

function flagSummary(flags: RuleFlags): string {
	const parts = [
		...(flags.known ?? []).map((name) => `--${name}`),
		...(flags.values ?? []).map((name) => `--${name}=<value>`),
	];
	return parts.join(", ");
}

/** The standard error pointer sentence for a typed address. */
function pointerFor(address: string): string {
	return `See: /${address} --help.`;
}

/** `See: /web cookies --help.` — the standard error pointer, built on the
 * typed address so the pointer routes back when typed. The path is the route
 * form (`cookies/remove`); omit it for the root. Like the other renderers it
 * resolves against the spec, so a malformed path throws. */
export function pointer(command: Command, path?: string): string {
	const { address } = resolve(command, path);
	return pointerFor(address);
}

/** The `registerCommand` description. The grammar string lives in the spec,
 * so the description and the help output cannot diverge. */
export function describe(command: Command): string {
	return `/${command.name} ${command.usage}`;
}

// ---------------------------------------------------------------------------
// Reserved literals
// ---------------------------------------------------------------------------

/** The reserved literals derived from one grammar level: the declared `words`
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
		if (rule.match.kind === "words") {
			for (const word of rule.match.words) literals.add(word);
		}
		if (rule.then) {
			for (const value of rule.then.enum) literals.add(value);
		}
	}
	return literals;
}
