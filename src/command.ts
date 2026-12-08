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

import { parseCommand } from "./parse.ts";

// ---------------------------------------------------------------------------
// Spec types
// ---------------------------------------------------------------------------

/** How a rule claims the words remaining at its level. */
export type Match =
	| { kind: "words"; words: readonly string[] }
	| { kind: "word-prefix"; prefix: string }
	| { kind: "fallback" }
	| { kind: "bare" };

/** Flags a rule accepts: bare bool flags, and flags that require `--name=value`. */
export interface RuleFlags {
	/** Bare bool flags, without the leading `--`. */
	known: readonly string[];
	/** Flags that require `--name=value`, without the leading `--`. */
	values?: readonly string[];
}

/** A closed verb slot validated after the payload (§5.2). */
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
	/** Payload words allowed after the match words; default 0. */
	maxPositional?: number;
	/** The first payload word is a free-form subject; the enum slot, when present, follows it. */
	subject?: boolean;
	then?: RuleThen;
	/** Verb family at level 2 (may end in a fallback). */
	sub?: Command;
}

export interface Command {
	name: string;
	/** Grammar only, no `Usage: ` prefix. */
	usage: string;
	rules: readonly Rule[];
	notes?: readonly string[];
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

export type Route<Path = string> =
	| { kind: "run"; path: Path; id: string; args: string[]; flags: Flags }
	| { kind: "help"; message: string; level: "info" }
	| { kind: "error"; reason: ErrorReason; message: string; level: "error" };

export interface Notice {
	message: string;
	level: "info" | "warning" | "error";
}

export type Handler<Ctx, Path = string> = (
	ctx: Ctx,
	input: { path: Path; args: string[]; flags: Flags },
) => Promise<void | Notice>;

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
	sub: Command;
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
 * is a type error at every level. Also asserts every nested `sub.name` equals
 * its carrying rule's `id` — paths, help prefixes and handler lookups all
 * derive from rule ids, so a divergence corrupts all three.
 */
export function defineCommand<const C extends Command>(spec: C): C {
	assertSubNames(spec, spec.name);
	return spec;
}

function assertSubNames(command: Command, rootName: string): void {
	for (const rule of command.rules) {
		if (rule.sub === undefined) continue;
		if (rule.sub.name !== rule.id) {
			throw new Error(
				`pi-input/command (${rootName}): sub name "${rule.sub.name}" must equal the carrying rule's id "${rule.id}"`,
			);
		}
		assertSubNames(rule.sub, rootName);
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
	const parsed = parseCommand(raw);
	// Empty/whitespace-only input has no tokens; anything else (including a
	// lone quoted-empty token, whose verb is "") flattens back to its tokens.
	const tokens = raw.trim() === "" ? [] : [parsed.verb, ...parsed.args];

	// A bare `--help` token is help; a value can only carry the text `--help`
	// via `=` (`--code=--help` is a value, not help).
	const helpRequested = tokens.includes("--help");
	const words: string[] = [];
	const flagTokens: string[] = [];
	for (const token of tokens) {
		if (token === "--help") continue;
		if (token.startsWith("--")) flagTokens.push(token);
		else words.push(token);
	}

	const outcome = routeLevel(
		{ root: command, command, segs: [], display: command.name },
		words,
		flagTokens,
		helpRequested,
	);
	return outcome as Route<CommandPaths<C>>;
}

interface Level {
	/** The root command — renderers resolve display paths against it. */
	root: Command;
	command: Command;
	/** Rule ids from the root, for the route path. */
	segs: string[];
	/** Space-joined display path ("web cookies"), for help and errors. */
	display: string;
}

type Outcome = Route<string>;

function routeLevel(
	level: Level,
	words: string[],
	flagTokens: string[],
	help: boolean,
): Outcome {
	if (words.length === 0) {
		if (help) {
			return {
				kind: "help",
				message: helpText(level.root, level.display),
				level: "info",
			};
		}
		const bare = level.command.rules.find((r) => r.match.kind === "bare");
		if (bare) {
			return runRule(level, bare, [], flagTokens, help);
		}
		// Where no bare rule exists, flags-only input resolves against an empty
		// declared set (any flag is an unknown-flag error); only flag-free bare
		// input reaches the menu.
		if (flagTokens.length > 0) {
			const resolved = resolveFlags(undefined, flagTokens, level.display);
			if (!resolved.ok) return resolved.route;
		}
		return {
			kind: "help",
			message: helpText(level.root, level.display),
			level: "info",
		};
	}

	for (const rule of level.command.rules) {
		const kind = rule.match.kind;
		if (kind === "bare") continue;
		if (kind === "words") {
			const matchWords = rule.match.words;
			if (!matchWords.every((w, i) => words[i] === w)) continue;
			const rest = words.slice(matchWords.length);
			if (rule.sub) {
				return routeLevel(
					{
						root: level.root,
						command: rule.sub,
						segs: [...level.segs, rule.id],
						display: `${level.display} ${rule.id}`,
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
		// fallback: matches whatever remains; a matched rule owns the outcome —
		// success or its own error — so nothing falls through past it.
		return runRule(level, rule, words, flagTokens, help);
	}

	if (help) {
		return {
			kind: "help",
			message: helpText(level.root, level.display),
			level: "info",
		};
	}
	return {
		kind: "error",
		reason: "unknown-input",
		message: `Unknown input for /${level.display} — see /${level.display} --help.`,
		level: "error",
	};
}

function runRule(
	level: Level,
	rule: Rule,
	rest: string[],
	flagTokens: string[],
	help: boolean,
): Outcome {
	const segs = [...level.segs, rule.id];
	const display = `${level.display} ${rule.id}`;
	const grammar = rule.args === undefined ? "" : ` ${rule.args}`;

	// A remembered help request wins over payload words and arity errors: it
	// renders the matched rule's block and stops, before flag resolution.
	if (help) {
		return {
			kind: "help",
			message: helpText(level.root, display),
			level: "info",
		};
	}

	const maxPositional = rule.maxPositional ?? 0;
	let args: string[];

	if (rule.match.kind === "word-prefix") {
		// The stripped word is the rule's subject: the first payload word,
		// which handlers receive and maxPositional counts.
		const head = rest[0] ?? "";
		const subject = head.slice(rule.match.prefix.length);
		if (subject === "") {
			return errRoute(
				"empty-subject",
				`Expected /${display}${grammar}.`,
				display,
			);
		}
		if (rest.length > maxPositional) {
			return errRoute("arity", `Too many arguments for /${display}.`, display);
		}
		args = [subject, ...rest.slice(1, maxPositional)];
	} else {
		if (rest.length > maxPositional) {
			return errRoute("arity", `Too many arguments for /${display}.`, display);
		}
		args = rest.slice(0, maxPositional);
	}

	if (rule.then) {
		// With a subject, the enum word follows it (args[1]); without one, the
		// enum word is the trailing payload word.
		const missingSlot =
			args.length === 0 || (rule.subject === true && args.length === 1);
		if (missingSlot) {
			if (!rule.then.optional) {
				return errRoute("arity", `Expected /${display}${grammar}.`, display);
			}
		} else {
			const slot = rule.subject === true ? args[1] : args.at(-1);
			if (slot === undefined || !rule.then.enum.includes(slot)) {
				return errRoute(
					"enum",
					`Expected /${display}${grammar}; got "${slot ?? ""}".`,
					display,
				);
			}
		}
	}

	const resolved = resolveFlags(rule, flagTokens, display);
	if (!resolved.ok) return resolved.route;

	return {
		kind: "run",
		path: segs.join("/"),
		id: rule.id,
		args,
		flags: resolved.flags,
	};
}

/** An error route with the standard pointer suffix; `unknown-input` carries
 * its own pointer wording and is built directly. */
function errRoute(
	reason: ErrorReason,
	message: string,
	display: string,
): Outcome {
	return {
		kind: "error",
		reason,
		message: `${message} See: /${display} --help.`,
		level: "error",
	};
}

type FlagResolution =
	| { ok: true; flags: Flags }
	| { ok: false; route: Outcome };

function resolveFlags(
	rule: Rule | undefined,
	flagTokens: readonly string[],
	display: string,
): FlagResolution {
	const known = new Set(rule?.flags?.known ?? []);
	const values = new Set(rule?.flags?.values ?? []);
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
			route: errRoute("unknown-flag", `Unknown flag ${token}.`, display),
		};
	}
	return { ok: true, flags: map };
}

// ---------------------------------------------------------------------------
// Help renderers
// ---------------------------------------------------------------------------

interface ResolvedPath {
	/** Deepest level the path reaches. */
	level: Command;
	/** Space-joined display path ("web cookies remove"). */
	display: string;
	/** The leaf rule, when the path ends at one. */
	rule?: Rule;
}

/** Resolve a renderer path: the command name followed by rule ids, space
 * joined ("web cookies remove"). Paths, help prefixes and handler lookups all
 * derive from rule ids, so the display form is the route path with ` `
 * separators and the command name prefixed. */
function resolve(command: Command, path: string | undefined): ResolvedPath {
	if (path === undefined) {
		return { level: command, display: command.name };
	}
	const segs = path.split(" ");
	if (segs[0] !== command.name) {
		throw new Error(
			`pi-input/command: help path "${path}" must start with the command name "${command.name}"`,
		);
	}
	let level = command;
	let display = command.name;
	for (let i = 1; i < segs.length; i++) {
		const id = segs[i] as string;
		const rule = level.rules.find((r) => r.id === id);
		if (rule === undefined) {
			throw new Error(
				`pi-input/command: help path "${path}" has no rule "${id}" under /${display}`,
			);
		}
		display += ` ${id}`;
		if (rule.sub) {
			level = rule.sub;
		} else {
			if (i < segs.length - 1) {
				throw new Error(
					`pi-input/command: help path "${path}" continues past leaf rule "${id}"`,
				);
			}
			return { level, display, rule };
		}
	}
	return { level, display };
}

/** `"Usage: /web cookies remove <name>"` — the rule's `args` when the path
 * resolves to a rule, else the level's `usage`. */
export function usageLine(command: Command, path?: string): string {
	const { level, display, rule } = resolve(command, path);
	const grammar = rule ? rule.args : level.usage;
	return `Usage: /${display}${grammar ? ` ${grammar}` : ""}`;
}

/** The bare-`/cmd` menu: one line per top-level rule that declares a
 * `summary`. The home `bare` rule and a summary-less echo `fallback` carry no
 * summary and stay out; menu membership is a visible spec decision. */
export function menuLines(command: Command): string[] {
	return menuLinesAt(command, `/${command.name}`);
}

function menuLinesAt(command: Command, display: string): string[] {
	const lines: string[] = [];
	for (const rule of command.rules) {
		if (rule.summary === undefined) continue;
		lines.push(`  ${ruleForm(rule, display)} --help — ${rule.summary}`);
	}
	return lines;
}

function ruleForm(rule: Rule, display: string): string {
	switch (rule.match.kind) {
		case "words":
			return `${display} ${rule.match.words.join(" ")}${rule.args === undefined ? "" : ` ${rule.args}`}`;
		case "word-prefix":
			return rule.args === undefined
				? `${display} ${rule.match.prefix}`
				: `${display} ${rule.args}`;
		default:
			return rule.args === undefined ? display : `${display} ${rule.args}`;
	}
}

/** The per-family block (`/web cookies --help`): usage line, one menu line
 * per rule that declares a `summary`, and the level's `notes`. When `path`
 * resolves to a leaf rule, renders that rule's block instead: its `args`
 * grammar, flags and `details`. */
export function helpText(command: Command, path?: string): string {
	const { level, display, rule } = resolve(command, path);
	const lines: string[] = [usageLine(command, path)];
	if (rule) {
		if (rule.details !== undefined && rule.details.length > 0) {
			lines.push("", ...rule.details);
		}
		if (rule.flags !== undefined)
			lines.push("", `Flags: ${flagSummary(rule.flags)}`);
		return lines.join("\n");
	}
	const menu = menuLinesAt(level, `/${display}`);
	if (menu.length > 0) lines.push("", ...menu);
	if (level.notes !== undefined && level.notes.length > 0)
		lines.push("", ...level.notes);
	return lines.join("\n");
}

function flagSummary(flags: RuleFlags): string {
	const parts = [
		...flags.known.map((name) => `--${name}`),
		...(flags.values ?? []).map((name) => `--${name}=<value>`),
	];
	return parts.join(", ");
}

/** `See: /web cookies --help.` — the standard error pointer. */
export function pointer(command: Command, path?: string): string {
	return `See: /${path ?? command.name} --help.`;
}

/** The `registerCommand` description. The grammar string lives in the spec,
 * so the description and the help output cannot diverge. */
export function describe(command: Command): string {
	return `/${command.name} ${command.usage}`;
}

// ---------------------------------------------------------------------------
// Reserved literals
// ---------------------------------------------------------------------------

/** The reserved literals derived from the spec: the declared `words` at every
 * level (including nested subs) plus every `then` enum value. `bare` and
 * `fallback` rules contribute nothing — only literals the router matches
 * against are reserved, so a literal declared before a fallback shadows data
 * of the same name, and data-creation validation sees the same set. */
export function reservedLiterals(command: Command): ReadonlySet<string> {
	const literals = new Set<string>();
	collectReserved(command, literals);
	return literals;
}

function collectReserved(command: Command, literals: Set<string>): void {
	for (const rule of command.rules) {
		if (rule.match.kind === "words") {
			for (const word of rule.match.words) literals.add(word);
		}
		if (rule.then) {
			for (const value of rule.then.enum) literals.add(value);
		}
		if (rule.sub) collectReserved(rule.sub, literals);
	}
}
