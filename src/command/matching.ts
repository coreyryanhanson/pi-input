/**
 * The command matching shared by dispatch and completion: how a rule claims
 * the words at its level and whether the claimed rule descends or runs
 * (`settle`), the one run-a-rule verdict both consumers read in the same
 * order (`verdict`: positional judgment, with flag rejection outranking the
 * pending state only), how carried
 * flags resolve against a rule (`resolveFlags`), the reserved-word exemption
 * the judge applies (`reservedExempt`), and the offer test the completer
 * reads (`acceptsWord`). The router and the completion walker both read this
 * one home, so they cannot drift. It sees structure only — the raw line was
 * already split and classified by `parse.ts`; reasons are codes, and the
 * sentences live in `help.ts`.
 */

import { addressOf, joinRoute } from "./derive.ts";
import {
	choiceSlot,
	positionalRoom,
	requiredPrefix,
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
 * here but live for completion — the user can still type the missing word —
 * and `dead` states no continuation repairs. The pending set is `missing`
 * alone: a choice mismatch is always `dead("enum")` and over-supply always
 * `dead("arity")`. One place to widen when a refusal reason is added. */
type Refusal =
	| { kind: "pending"; args: string[]; reason: "missing" }
	| {
			kind: "dead";
			reason: "empty-subject" | "arity" | "enum" | "reserved";
			slot: string | undefined;
	  };

/** The positional verdict for a rule and a committed payload — the judgment
 * `verdict` wraps with flag resolution. */
type Judgment = Refusal | { kind: "run"; args: string[] };

/** Whether the args word at `index` is exempt from the reserved-word
 * refusal — the two structural exemptions the judge applies: a word-prefix
 * rule's stripped first word (the glyph claims the rule, so it can never be
 * mistaken for a bare spec word) and the word at the choice slot's index
 * (declared grammar, not supplier data). Static in the args: a committed
 * word cannot demote another into or out of exemption. */
function reservedExempt(rule: Rule, index: number): boolean {
	if (rule.match.kind === "word-prefix" && index === 0) return true;
	return choiceSlot(rule)?.index === index;
}

function judge(
	rule: Rule,
	payload: string[],
	reserved: ReadonlySet<string>,
): Judgment {
	const room = positionalRoom(rule);
	// A word-prefix rule's stripped word is its first args entry: what the
	// handler receives and what the slot list fills.
	const subject =
		rule.match.kind === "word-prefix"
			? (payload[0] ?? "").slice(rule.match.prefix.length)
			: undefined;
	if (subject === "") {
		return { kind: "dead", reason: "empty-subject", slot: undefined };
	}
	if (payload.length > room) {
		return { kind: "dead", reason: "arity", slot: undefined };
	}
	// One index space from here on: every judgment below reads args, and a
	// word-prefix rule's stripped word is args[0], so slot indexes are args
	// indexes without a payload caveat.
	const args =
		subject === undefined
			? payload.slice(0, room)
			: [subject, ...payload.slice(1, room)];
	// A reserved word captured in a supplier slot is always dead — never
	// pending, nothing repairs it. The stripped subject and the choice slot's
	// word are grammar, not data: `reservedExempt`'s static exemptions. The
	// scan precedes the required-prefix minimum, so a reserved word in an
	// earlier slot outranks a missing one.
	for (const [index, word] of args.entries()) {
		if (!reservedExempt(rule, index) && reserved.has(word)) {
			return { kind: "dead", reason: "reserved", slot: undefined };
		}
	}
	// The required prefix is the args minimum: an unfilled required slot
	// stays repairable while the line may continue — pending, not dead.
	if (args.length < requiredPrefix(rule)) {
		return { kind: "pending", args, reason: "missing" };
	}
	// The choice slot's word, once present, must be one of the options; a
	// mismatch is dead — no continuation repairs a committed wrong verb. An
	// optional choice the line has not reached yet is absent, not wrong.
	const choice = choiceSlot(rule);
	if (choice === undefined) {
		return { kind: "run", args };
	}
	const word = args[choice.index];
	if (word === undefined) {
		return { kind: "run", args };
	}
	if (!choice.slot.options.includes(word)) {
		return { kind: "dead", reason: "enum", slot: word };
	}
	return { kind: "run", args };
}

/** The verdict for a claimed rule and its input, consumed by the router and
 * the completer in the order both apply it: the positional judgment first,
 * with flag rejection outranking only the repairable pending state — a line
 * missing a required slot still cannot be repaired past a committed bad
 * token — while a committed positional refusal answers before flags. Beyond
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
	if (judged.kind === "dead") return judged;
	const resolved = resolveFlags(rule, flagTokens);
	if (!resolved.ok) {
		return { kind: "dead", reason: "flags", resolution: resolved };
	}
	if (judged.kind === "pending") return judged;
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

/** Whether the judge accepts `word` as the rule's next args word — the
 * completer's offer test, so a candidate is offered iff the router takes
 * it. The exemptions are static in the args position, so only the offered
 * word's own slot is judged: a reserved word is accepted exactly where
 * `reservedExempt` grants it. */
export function acceptsWord(
	rule: Rule,
	committed: readonly string[],
	word: string,
	reserved: ReadonlySet<string>,
): boolean {
	return !reserved.has(word) || reservedExempt(rule, committed.length);
}

/** How a rule's carried flags resolve: the collected map, or a structural
 * failure — the reason code and the offending flag, which the router renders
 * (the completer reads only `ok`). */
export type FlagResolution =
	| { ok: true; flags: Flags }
	| { ok: false; reason: "missing-value"; name: string }
	| { ok: false; reason: "empty-value"; name: string }
	| { ok: false; reason: "unknown-flag"; token: string };

function resolveFlags(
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
