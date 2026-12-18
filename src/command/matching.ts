/**
 * The command matching shared by routing and completion: how a rule claims
 * the words at its level and whether the claimed rule descends or runs
 * (`settle`), plus the claimer lookup flag-acceptance probing and the
 * completion walker read (`claimerOf`). The run-a-rule verdict — positional
 * judgment and reserved words — lives in `judge.ts`, and the flag grammar
 * both consumers read in `flags.ts`.
 * This module sees structure only — the raw line was already split and
 * classified by `line.ts`; the reasons a rejection carries are `judge.ts`'s
 * codes, and their sentences live in `messages.ts`. The completion walker
 * assembles its own candidates (`completions.ts`).
 */

import { addressOf } from "./derive.ts";
import { joinRoute } from "./paths.ts";
import { classifyOption, type Command, type Group, type Rule } from "./spec.ts";

export interface Level {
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
	return { command, path: "", addr: command.name };
}

/** The level's bare rule, when one is declared — the claimer for flag-free
 * empty input, so the verdict a committed-flags line stopping here receives. */
export function bareRule(group: Group): Rule | undefined {
	return group.rules.find((rule) => rule.match.kind === "bare");
}

/** The level's fallback rule, when one is declared — the level's absorber: it
 * claims the run of committed words no own claim took, a lone quoted \"\"
 * included. */
export function fallbackRule(group: Group): Rule | undefined {
	return group.rules.find((rule) => rule.match.kind === "fallback");
}

/** Whether the rule's word-prefix match claims `token` — the glyph test the
 * completion walker applies to the partial token under the cursor; routing
 * reads the same prefix test through `claimTier`'s own claim. */
export function selectsByPrefix(
	rule: Rule,
	token: string,
): rule is Rule & { match: { kind: "word-prefix"; prefix: string } } {
	return (
		rule.match.kind === "word-prefix" && token.startsWith(rule.match.prefix)
	);
}

/** The two claim tiers: an own claim wins routing immediately, while an
 * absorber is held until the level pass finds no own claim. */
type ClaimTier = "own" | "absorb";

/** Whether the rule claims `token`, and at which tier: a words match by
 * equality, a word-prefix by prefix, a match choice by a fixed or glyph
 * option's claim (own), or a fallback / a match choice's free option
 * (absorb). Bare rules claim no token; they answer empty input below. */
function claimTier(rule: Rule, token: string): ClaimTier | undefined {
	switch (rule.match.kind) {
		case "words":
			return rule.match.word === token ? "own" : undefined;
		case "word-prefix":
			return selectsByPrefix(rule, token) ? "own" : undefined;
		case "choice": {
			const filled = classifyOption(token, rule.match.options);
			if (filled === undefined) return undefined;
			return filled.option.kind === "free" ? "absorb" : "own";
		}
		case "fallback":
			return "absorb";
		case "bare":
			return undefined;
	}
}

/** How a rule claims the words remaining at its level: own claims first, then
 * absorption; `settle` applies this one reading for the router and the
 * completion walker. The first committed word decides through `claimTier` —
 * the tier split the completion walker's contested-position filter also reads
 * (own claims only); a quoted "" is a committed value there, as everywhere
 * (the tokenizer keeps it, and a free option fills one like any other). A
 * bare rule is the exception: it owns flag-free empty input at the own tier,
 * and `--help` still renders the level menu, so a help request defers to the
 * level's epilogue. Returns the payload the claimed rule runs with (a words
 * rule's words after its selector, the whole run for every other claiming
 * kind) and its tier, or undefined when the rule does not claim this input. */
function claim(
	rule: Rule,
	words: readonly string[],
	help: boolean,
): { payload: string[]; tier: ClaimTier } | undefined {
	if (rule.match.kind === "bare") {
		return words.length === 0 && !help
			? { payload: [], tier: "own" }
			: undefined;
	}
	const token = words[0];
	if (token === undefined) return undefined;
	const tier = claimTier(rule, token);
	if (tier === undefined) return undefined;
	// The claimed token rides the payload whole (a bare glyph included — the
	// judge's pre-scan refuses it there), so the materialized first slot binds
	// it at args index 0 as typed; a words rule's payload is the words after
	// its selector.
	return {
		payload: rule.match.kind === "words" ? words.slice(1) : [...words],
		tier,
	};
}

/** Whether any rule in `level` other than `mine` own-claims `word` — the one
 * own-claim reading the completion walker's contested-position filter applies
 * to offered values: an absorber-sourced value must avoid every sibling's own
 * claim, at any position, since an own claim takes the token an absorber
 * would otherwise fill. Absorbers are not checked: two absorbers cannot
 * coexist at a level, and `mine` is the only absorber whose offers pass
 * through this filter. */
export function claimedBySibling(
	level: Level,
	mine: Rule,
	word: string,
): boolean {
	for (const rule of level.command.rules) {
		if (rule === mine) continue;
		if (claimTier(rule, word) === "own") return true;
	}
	return false;
}

/** The one select-and-descend step the router and the completion walker
 * share: resolve `level`'s rules by claim strength — an own claim wins
 * immediately, an absorber is held and released only when the pass ends with
 * no own claim (`claim`). Declaration order never affects routing.
 * Returns what the claimed rule does — a leaf rule runs its payload, a words
 * rule carrying `sub` descends to the child level with the words after its
 * selector (`sub` appears only on a words match; spec validation rejects it
 * elsewhere). `undefined` when no rule claims the words: the caller's
 * epilogue answers. */
type Selection =
	| { kind: "sub"; level: Level; payload: string[] }
	| { kind: "leaf"; level: Level; rule: Rule; payload: string[] };

function select(rule: Rule, payload: string[], level: Level): Selection {
	if (rule.sub) {
		return {
			kind: "sub",
			level: {
				command: rule.sub,
				path: joinRoute(level.path, rule.id),
				addr: addressOf(rule, level.addr),
			},
			payload,
		};
	}
	return { kind: "leaf", level, rule, payload };
}

export function settle(
	level: Level,
	words: readonly string[],
	help: boolean,
): Selection | undefined {
	let absorbed: { rule: Rule; payload: string[] } | undefined;
	for (const rule of level.command.rules) {
		const claimed = claim(rule, words, help);
		if (claimed === undefined) continue;
		if (claimed.tier === "absorb") {
			absorbed ??= { rule, payload: claimed.payload };
			continue;
		}
		return select(rule, claimed.payload, level);
	}
	return absorbed === undefined
		? undefined
		: select(absorbed.rule, absorbed.payload, level);
}

/** The rule the line's verdict comes from when `rule` claims the committed
 * words: the leaf rule itself, or, for a `sub`, the nested level's bare
 * rule — whose verdict is what the router answers when the line stops
 * there. `undefined` for a sub level with no bare rule. */
export function claimerOf(rule: Rule): Rule | undefined {
	return rule.sub === undefined ? rule : bareRule(rule.sub);
}
