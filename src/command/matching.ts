/**
 * The command matching shared by dispatch and completion: how a rule claims
 * the words at its level and whether the claimed rule descends or runs
 * (`settle`), the one run-a-rule verdict both consumers read in the same
 * order (`verdict`: positional judgment, then flag resolution), how carried
 * flags resolve against a rule (`resolveFlags`), the reserved-word exemption
 * the judge applies (`reservedExempt`), and the offer test the completer
 * reads (`acceptsWord`). The router and the completion walker both read this
 * one home, so they cannot drift. It sees structure only — the raw line was
 * already split and classified by `parse.ts`; reasons are codes, and the
 * sentences live with the router's renderers.
 */

import { addressOf, joinRoute } from "./derive.ts";
import {
	isSubjectShaped,
	positionalRoom,
	type Command,
	type Flags,
	type Group,
	type Rule,
} from "./spec.ts";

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
 * share: scan `level`'s rules in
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

/** The judge's refusal states: `pending` is an error if the line stopped
 * here but live for completion — the user can still type the missing or
 * replacement word — and `dead` states no continuation repairs. One place to
 * widen when a refusal reason is added. */
type Refusal =
	| {
			kind: "pending";
			args: string[];
			reason: "arity" | "enum";
			slot: string | undefined;
	  }
	| {
			kind: "dead";
			reason: "empty-subject" | "arity" | "enum" | "reserved";
			slot: string | undefined;
	  };

/** The positional verdict for a rule and a committed payload — the judgment
 * `verdict` wraps with flag resolution. */
type Judgment = Refusal | { kind: "run"; args: string[] };

/** The payload index the `then` branch validates as the enum word — unlike
 * the settled slot index (`spec.ts`'s `slotIndex`), where the enum finally
 * sits in `args`, this moves as words commit, so at a partial payload the
 * final word is still the repairable enum mismatch. Undefined without a
 * `then` slot. */
function enumWordIndex(
	rule: Rule,
	payload: readonly string[],
): number | undefined {
	if (rule.then === undefined) return undefined;
	return isSubjectShaped(rule) ? 1 : payload.length - 1;
}

/** Whether the payload word at `index` is exempt from the reserved-word
 * refusal — the two structural exemptions the judge applies: a word-prefix
 * rule's glyph-prefixed subject (the token claims its prefix rule, so it
 * can never be mistaken for a bare spec word) and the word the `then`
 * branch validates as the slot (declared grammar, not supplier data). */
function reservedExempt(
	rule: Rule,
	payload: readonly string[],
	index: number,
): boolean {
	if (rule.match.kind === "word-prefix" && index === 0) return true;
	return enumWordIndex(rule, payload) === index;
}

function judge(
	rule: Rule,
	payload: string[],
	reserved: ReadonlySet<string>,
): Judgment {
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
	const subjectShaped = isSubjectShaped(rule);
	// A reserved word captured in a supplier slot is always dead — never
	// pending, nothing repairs it. The glyph subject and the word the enum
	// branch validates are grammar, not data: `reservedExempt`'s exemptions.
	for (const [index, word] of payload.entries()) {
		if (!reservedExempt(rule, payload, index) && reserved.has(word)) {
			return { kind: "dead", reason: "reserved", slot: undefined };
		}
	}
	if (rule.then === undefined) {
		return { kind: "run", args };
	}
	const missingSlot = args.length === 0 || (subjectShaped && args.length === 1);
	if (missingSlot) {
		return rule.then.optional
			? { kind: "run", args }
			: { kind: "pending", args, reason: "arity", slot: undefined };
	}
	const slot = subjectShaped ? args[1] : args.at(-1);
	if (slot === undefined || !rule.then.enum.includes(slot)) {
		return !subjectShaped && payload.length < maxPositional
			? { kind: "pending", args, reason: "enum", slot }
			: { kind: "dead", reason: "enum", slot };
	}
	return { kind: "run", args };
}

/** The verdict for a claimed rule and its input, consumed by the router and
 * the completer in the order both apply it: the positional judgment first —
 * a refusal answers before flags — then the carried flags resolve. Beyond
 * `Refusal`'s arms, flag rejection is a `dead` with reason `"flags"`, and a
 * run carries the resolved `flags`. */
type Verdict =
	| Refusal
	| {
			kind: "dead";
			reason: "flags";
			resolution: Exclude<FlagResolution, { ok: true }>;
	  }
	| { kind: "run"; args: string[]; flags: Flags };

export function verdict(
	rule: Rule,
	payload: string[],
	flagTokens: readonly string[],
	reserved: ReadonlySet<string>,
): Verdict {
	const judged = judge(rule, payload, reserved);
	if (judged.kind !== "run") return judged;
	const resolved = resolveFlags(rule, flagTokens);
	if (!resolved.ok) {
		return { kind: "dead", reason: "flags", resolution: resolved };
	}
	return { kind: "run", args: judged.args, flags: resolved.flags };
}

/** The rule the line's verdict comes from when `rule` claims the committed
 * words: the leaf rule itself, or, for a `sub`, the nested level's bare
 * rule — whose verdict is what the router answers when the line stops
 * there. `undefined` for a sub level with no bare rule. */
export function claimerOf(rule: Rule): Rule | undefined {
	return rule.sub === undefined ? rule : bareRule(rule.sub);
}

/** Whether a rule keeps flag tokens routable: with no flags committed there
 * is nothing to reject, and an absent claimer — a sub level with no bare
 * rule — leaves the router's stop-here verdict `unknown-flag`, so nothing is
 * routable. Dispatch and the completion walker share this answer. */
export function acceptsFlags(
	rule: Rule | undefined,
	flagTokens: readonly string[],
): boolean {
	return (
		flagTokens.length === 0 ||
		(rule !== undefined && resolveFlags(rule, flagTokens).ok)
	);
}

/** The rules at `group`'s level whose address re-routes with `flag` typed
 * back: the `words` and `bare` rules whose claimer resolves the token — for
 * a `sub`, the nested bare rule its address routes to. A `fallback` and a
 * `word-prefix` rule never accept: the fallback's address plus the token
 * re-raises the unknown-flag refusal (flags-only input dies at the level
 * before fallback matching), and a prefix rule's address alone is an
 * empty-subject refusal (the subject rides the glyph). */
export function flagAcceptors(group: Group, token: string): Rule[] {
	return group.rules.filter(
		(rule) =>
			(rule.match.kind === "words" || rule.match.kind === "bare") &&
			acceptsFlags(claimerOf(rule), [token]),
	);
}

/** Whether the judge accepts `word` as the payload's next word at this rule
 * — the completer's offer test, so a candidate is offered iff the router
 * takes it. Committing `word` can demote an already-committed word out of
 * its exemption (the trailing slot moves as words commit), so the test
 * covers the whole post-commit payload: every reserved word in it must sit
 * at one of `reservedExempt`'s structural exemptions. */
export function acceptsWord(
	rule: Rule,
	committed: readonly string[],
	word: string,
	reserved: ReadonlySet<string>,
): boolean {
	const payload = [...committed, word];
	return payload.every(
		(w, i) => !reserved.has(w) || reservedExempt(rule, payload, i),
	);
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
