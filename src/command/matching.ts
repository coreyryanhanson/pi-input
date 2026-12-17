/**
 * The command matching shared by routing and completion: how a rule claims
 * the words at its level and whether the claimed rule descends or runs
 * (`settle`), plus the claimer lookup the verdict and the completion walker
 * read (`claimerOf`). The run-a-rule verdict — positional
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

/** The level's fallback rule, when one is declared — the claimer for every
 * remaining run of committed words, a lone quoted \"\" included. */
export function fallbackRule(group: Group): Rule | undefined {
	return group.rules.find((rule) => rule.match.kind === "fallback");
}

/** Whether the rule's word-prefix match claims `token` — the glyph test the
 * completion walker applies to the partial token under the cursor; routing
 * reads the same prefix test through `claimsToken`. */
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
 * completion walker. The first committed word decides through `claimsToken`
 * — the one first-token test the completion walker's contested-position
 * filter also reads; a quoted "" is a committed value there, as everywhere
 * (the tokenizer keeps it, and a free option fills one like any other). A
 * bare rule is the exception: it owns flag-free empty input, and `--help`
 * still renders the level menu, so a help request defers to the level's
 * epilogue. Returns the payload the claimed rule runs with (a words rule's
 * words after its selector, the whole run for every other claiming kind) or
 * undefined when the rule does not claim this input. */
function claim(
	rule: Rule,
	words: readonly string[],
	help: boolean,
): string[] | undefined {
	if (rule.match.kind === "bare") {
		return words.length === 0 && !help ? [] : undefined;
	}
	const token = words[0];
	if (token === undefined || !claimsToken(rule, token)) return undefined;
	// The claimed token rides the payload whole (a bare glyph included — the
	// judge's pre-scan refuses it there), so the materialized first slot binds
	// it at args index 0 as typed; a words rule's payload is the words after
	// its selector.
	return rule.match.kind === "words" ? words.slice(1) : [...words];
}

/** Whether the rule's match claims `token` — the one first-token test, read
 * by `claim` over the committed head and by `claimedEarlier`'s
 * contested-position filter over a supplied word. A words
 * match claims by equality, a word-prefix by prefix, a match choice by the
 * classifier's three-test order (fixed and glyph options by their own
 * claims, a free option claiming every token, a quoted "" included), and a
 * fallback claims every token — its arm is only ever read over committed
 * words, since a fallback is the level's last claiming rule. Bare rules
 * claim only empty input and answer false here. */
function claimsToken(rule: Rule, token: string): boolean {
	switch (rule.match.kind) {
		case "words":
			return rule.match.word === token;
		case "word-prefix":
			return selectsByPrefix(rule, token);
		case "choice":
			return classifyOption(token, rule.match.options) !== undefined;
		case "fallback":
			return true;
		case "bare":
			return false;
	}
}

/** Whether a rule before `mine` in `level`'s declaration order claims `word`
 * — the one first-claim reading the completion walker's contested-position
 * filter applies to offered values: first-claim routing would hand the
 * token to the earlier rule, so a value offered for a later rule's option or
 * for the level's fallback supplier must avoid every earlier claimant. The
 * scan stops at `mine` — later rules cannot take the token from it. */
export function claimedEarlier(
	level: Level,
	mine: Rule,
	word: string,
): boolean {
	for (const rule of level.command.rules) {
		if (rule === mine) return false;
		if (claimsToken(rule, word)) return true;
	}
	return false;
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

/** The rule the line's verdict comes from when `rule` claims the committed
 * words: the leaf rule itself, or, for a `sub`, the nested level's bare
 * rule — whose verdict is what the router answers when the line stops
 * there. `undefined` for a sub level with no bare rule. */
export function claimerOf(rule: Rule): Rule | undefined {
	return rule.sub === undefined ? rule : bareRule(rule.sub);
}
