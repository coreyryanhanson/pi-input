/**
 * The command matching shared by dispatch and completion: how a token run
 * classifies (`classifyTokens`), how a rule claims the words at its level
 * and whether the claimed rule descends or runs (`settle`), the
 * one run-a-rule verdict both consumers read in the same order (`verdict`:
 * positional judgment, then flag resolution), and how carried flags resolve
 * against a rule (`resolveFlags`). The router and the completion walker both
 * read this one home, so they cannot drift. It owns structure only — reasons
 * are codes; the sentences live with the router's renderers.
 */

import {
	addressOf,
	isSubjectShaped,
	joinRoute,
	positionalRoom,
} from "./spec.ts";
import type { Command, Flags, Group, Rule } from "./spec.ts";

/** The shared `--`/`--help` classification of a token run: a bare `--help`
 * token is a help request, any other `--`-prefixed token is a flag, and the
 * rest are words. The router and the completion walker both read it. */
export function classifyTokens(tokens: readonly string[]): {
	words: string[];
	flagTokens: string[];
	help: boolean;
} {
	let help = false;
	const words: string[] = [];
	const flagTokens: string[] = [];
	for (const token of tokens) {
		if (token === "--help") help = true;
		else if (token.startsWith("--")) flagTokens.push(token);
		else words.push(token);
	}
	return { words, flagTokens, help };
}

export interface Level {
	/** The root command — renderers resolve display paths against it. */
	root: Command;
	command: Group;
	/** Route path so far: rule ids `/`-joined, `""` at the root. */
	path: string;
	/** Typed address so far: the command name plus each level's selector
	 * words — what the user has typed to get here. */
	addr: string;
}

/** The level a traversal starts at: the whole command, empty route path, the
 * command name as the typed address. */
export function rootLevel(command: Command): Level {
	return { root: command, command, path: "", addr: command.name };
}

/** The level's bare rule, when one is declared — the claimer for flag-free
 * empty input, so the verdict a committed-flags line stopping here receives. */
export function bareRule(group: Group): Rule | undefined {
	return group.rules.find((rule) => rule.match.kind === "bare");
}

/** The level's fallback rule, when one is declared — the claimer for every
 * remaining non-empty run at the level. */
export function fallbackRule(group: Group): Rule | undefined {
	return group.rules.find((rule) => rule.match.kind === "fallback");
}

/** Whether the rule's word-prefix match claims `token` — the glyph test
 * `claim` applies to the committed head and the completion walker applies to
 * the partial token under the cursor. */
export function selectsByPrefix(
	rule: Rule,
	token: string,
): rule is Rule & { match: { kind: "word-prefix"; prefix: string } } {
	return (
		rule.match.kind === "word-prefix" && token.startsWith(rule.match.prefix)
	);
}

/** How a rule claims the words remaining at its level, in declaration order —
 * first claim wins; `settle` applies this one reading for the router and the
 * completion walker. Returns the payload the claimed rule runs with (a bare
 * rule's empty payload, a words rule's words after the selector, a
 * word-prefix rule's or a fallback's whole run) or undefined when the rule
 * does not claim this input. */
function claim(
	rule: Rule,
	words: readonly string[],
	help: boolean,
): string[] | undefined {
	switch (rule.match.kind) {
		case "bare":
			// A bare rule owns flag-free empty input; `--help` still renders the
			// level menu, so a help request defers to the level's epilogue.
			return words.length === 0 && !help ? [] : undefined;
		case "words":
			if (words[0] !== rule.match.word) return undefined;
			return words.slice(1);
		case "word-prefix":
			// The glyph-selected run is the rule's payload: all of it.
			return selectsByPrefix(rule, words[0] ?? "") ? [...words] : undefined;
		case "fallback":
			// Matches whatever remains, but only non-empty input — empty input
			// is help/menu/flags territory.
			return words.length > 0 ? [...words] : undefined;
	}
}

/** The one select-and-descend step the router and the completion walker
 * share, so their level loops cannot drift: scan `level`'s rules in
 * declaration order, first claim wins (`claim`), and return what the claimed
 * rule does — a leaf rule runs its payload, a words rule carrying `sub`
 * descends to the child level with the words after its selector (`sub`
 * appears only on a words match; spec validation rejects it elsewhere).
 * `undefined` when no rule claims the words: the caller's epilogue answers. */
type Selection =
	| { kind: "sub"; level: Level; payload: string[] }
	| { kind: "leaf"; level: Level; rule: Rule; payload: string[] };

export function settle(
	level: Level,
	words: readonly string[],
	help: boolean,
): Selection | undefined {
	for (const rule of level.command.rules) {
		const payload = claim(rule, words, help);
		if (payload === undefined) continue;
		if (rule.sub) {
			return {
				kind: "sub",
				level: {
					root: level.root,
					command: rule.sub,
					path: joinRoute(level.path, rule.id),
					addr: addressOf(rule, level.addr),
				},
				payload,
			};
		}
		return { kind: "leaf", level, rule, payload };
	}
	return undefined;
}

/** The positional verdict for a rule and a committed payload — the judgment
 * `verdict` wraps; `pending` states are errors if the line stopped here but
 * live for completion: the user can still type the missing or replacement
 * word. `dead` states no continuation repairs. */
type Judgment =
	| { kind: "run"; args: string[]; slotAt: number | undefined }
	| {
			kind: "pending";
			args: string[];
			slotAt: number | undefined;
			reason: "arity" | "enum";
			slot: string | undefined;
	  }
	| {
			kind: "dead";
			reason: "empty-subject" | "arity" | "enum";
			slot: string | undefined;
	  };

function judge(rule: Rule, payload: string[]): Judgment {
	const maxPositional = positionalRoom(rule);
	// A word-prefix rule's stripped word is its subject: the first payload
	// word, which handlers receive and maxPositional counts.
	const subject =
		rule.match.kind === "word-prefix"
			? (payload[0] ?? "").slice(rule.match.prefix.length)
			: undefined;
	if (subject === "") {
		return { kind: "dead", reason: "empty-subject", slot: undefined };
	}
	if (payload.length > maxPositional) {
		return { kind: "dead", reason: "arity", slot: undefined };
	}
	const args =
		subject === undefined
			? payload.slice(0, maxPositional)
			: [subject, ...payload.slice(1, maxPositional)];
	if (rule.then === undefined) {
		return { kind: "run", args, slotAt: undefined };
	}
	// The enum word follows the stripped subject either way.
	const subjectShaped = isSubjectShaped(rule);
	const slotAt = subjectShaped ? 1 : maxPositional - 1;
	const missingSlot = args.length === 0 || (subjectShaped && args.length === 1);
	if (missingSlot) {
		return rule.then.optional
			? { kind: "run", args, slotAt }
			: { kind: "pending", args, slotAt, reason: "arity", slot: undefined };
	}
	const slot = subjectShaped ? args[1] : args.at(-1);
	if (slot === undefined || !rule.then.enum.includes(slot)) {
		// Without a subject the slot is the trailing word and moves as further
		// words commit — a wrong word there is still repairable while payload
		// room remains; with a subject the slot is fixed.
		return !subjectShaped && payload.length < maxPositional
			? { kind: "pending", args, slotAt, reason: "enum", slot }
			: { kind: "dead", reason: "enum", slot };
	}
	return { kind: "run", args, slotAt };
}

/** The one verdict for a claimed rule and its input, consumed by both the
 * router and the completer in the order both apply it: the positional
 * judgment first — a dead or pending state answers before flags, the router
 * rendering it as its error and the completer reading it as liveness — then
 * the carried flags resolve. `dead` covers flag rejection too (`reason:
 * "flags"`, carrying the structural failure for the router's message);
 * `pending` states are errors if the line stopped here but live for
 * completion: the user can still type the missing or replacement word. */
export type Verdict =
	| {
			kind: "dead";
			reason: "empty-subject" | "arity" | "enum";
			slot: string | undefined;
	  }
	| {
			kind: "dead";
			reason: "flags";
			resolution: Exclude<FlagResolution, { ok: true }>;
	  }
	| {
			kind: "pending";
			reason: "arity" | "enum";
			args: string[];
			slotAt: number | undefined;
			slot: string | undefined;
	  }
	| { kind: "run"; args: string[]; slotAt: number | undefined; flags: Flags };

export function verdict(
	rule: Rule,
	payload: string[],
	flagTokens: readonly string[],
): Verdict {
	const judged = judge(rule, payload);
	if (judged.kind !== "run") return judged;
	const resolved = resolveFlags(rule, flagTokens);
	if (!resolved.ok) {
		return { kind: "dead", reason: "flags", resolution: resolved };
	}
	return {
		kind: "run",
		args: judged.args,
		slotAt: judged.slotAt,
		flags: resolved.flags,
	};
}

/** The rule the line's verdict comes from when `rule` claims the committed
 * words: the leaf rule itself, or, for a `sub`, the nested level's bare
 * rule — whose verdict is what the router answers when the line stops
 * there. `undefined` for a sub level with no bare rule. */
export function claimerOf(rule: Rule): Rule | undefined {
	return rule.sub === undefined ? rule : bareRule(rule.sub);
}

/** How a rule's carried flags resolve: the collected map, or a structural
 * failure — the reason code and the offending flag, which the router renders
 * (the completer reads only `ok`). */
export type FlagResolution =
	| { ok: true; flags: Flags }
	| { ok: false; reason: "missing-value"; name: string }
	| { ok: false; reason: "empty-value"; name: string }
	| { ok: false; reason: "unknown-flag"; token: string };

export function resolveFlags(
	rule: Rule,
	flagTokens: readonly string[],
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
				return { ok: false, reason: "missing-value", name };
			}
		} else {
			const name = token.slice(2, eq);
			if (values.has(name)) {
				const value = token.slice(eq + 1);
				if (value === "") {
					return { ok: false, reason: "empty-value", name };
				}
				map.set(name, value);
				continue;
			}
		}
		// Anything else — an undeclared name, or `--name=value` on a bool flag —
		// is unknown.
		return { ok: false, reason: "unknown-flag", token };
	}
	return { ok: true, flags: map };
}
