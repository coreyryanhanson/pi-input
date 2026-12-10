/**
 * The command grammar shared by dispatch and completion: how a token run
 * classifies (`classifyTokens`), how a rule claims the words at its level
 * (`claim`), the positional verdict for a claimed payload (`judge`), and how
 * carried flags resolve against a rule (`resolveFlags`). The router and the
 * completion walker both read this one home, so they cannot drift.
 */

import type { Command, ErrorReason, Flags, Group, Rule } from "./spec.ts";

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

/** How a rule claims the words remaining at its level, in declaration order —
 * first claim wins; the router and the completion walker share this one
 * reading. Returns the payload the claimed rule runs with (a bare rule's
 * empty payload, a words rule's words after the selector, a word-prefix
 * rule's or a fallback's whole run) or undefined when the rule does not
 * claim this input. */
export function claim(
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
		case "word-prefix": {
			// The glyph-selected run is the rule's payload: all of it.
			const head = words[0];
			if (head === undefined || !head.startsWith(rule.match.prefix)) {
				return undefined;
			}
			return [...words];
		}
		case "fallback":
			// Matches whatever remains, but only non-empty input — empty input
			// is help/menu/flags territory.
			return words.length > 0 ? [...words] : undefined;
	}
}

/** The positional verdict for a rule and a committed payload — the grammar's
 * single home, consumed by both the router and the completer. `pending`
 * states are errors if the line stopped here but live for completion: the
 * user can still type the missing or replacement word. `dead` states no
 * continuation repairs. */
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

export function judge(rule: Rule, payload: string[]): Judgment {
	const maxPositional = rule.maxPositional ?? 0;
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
	// With a subject, the enum word follows it (payload position 1); without
	// one, it is the trailing payload word.
	const slotAt = rule.subject === true ? 1 : maxPositional - 1;
	const missingSlot =
		args.length === 0 || (rule.subject === true && args.length === 1);
	if (missingSlot) {
		return rule.then.optional
			? { kind: "run", args, slotAt }
			: { kind: "pending", args, slotAt, reason: "arity", slot: undefined };
	}
	const slot = rule.subject === true ? args[1] : args.at(-1);
	if (slot === undefined || !rule.then.enum.includes(slot)) {
		// Without a subject the slot is the trailing word and moves as further
		// words commit — a wrong word there is still repairable while payload
		// room remains; with a subject the slot is fixed.
		return rule.subject !== true && payload.length < maxPositional
			? { kind: "pending", args, slotAt, reason: "enum", slot }
			: { kind: "dead", reason: "enum", slot };
	}
	return { kind: "run", args, slotAt };
}

/** How a rule's carried flags resolve: the collected map, or a structural
 * failure — the reason code and the message text, which the caller renders
 * (the router appends the pointer suffix). */
type FlagResolution =
	| { ok: true; flags: Flags }
	| { ok: false; reason: ErrorReason; message: string };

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
				return {
					ok: false,
					reason: "missing-value",
					message: `Flag --${name} is missing its value; use --${name}=<value>.`,
				};
			}
		} else {
			const name = token.slice(2, eq);
			if (values.has(name)) {
				const value = token.slice(eq + 1);
				if (value === "") {
					return {
						ok: false,
						reason: "empty-value",
						message: `Flag --${name} has an empty value; use --${name}=<value>.`,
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
			reason: "unknown-flag",
			message: `Unknown flag ${token}.`,
		};
	}
	return { ok: true, flags: map };
}
