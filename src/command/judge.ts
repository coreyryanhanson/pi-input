/**
 * The run-a-rule judge shared by routing and completion: the one verdict
 * both consumers read in the same order (`verdict` — positional judgment,
 * with flag rejection outranking the pending state only), the
 * reserved-word vocabulary the judge matches against (`reservedLiterals`)
 * and the exemption it applies (`reservedExempt`), and the offer test the
 * completer reads (`acceptsWord`). Flag resolution and the flag-acceptance
 * probing the unknown-flag sentence reads live in `flags.ts`; the router
 * and the completion walker read the same verdict and the same flag home,
 * so they cannot drift. It sees structure only — the raw line was already
 * split and classified by `parse.ts`; reasons are codes, and the sentences
 * live in `messages.ts`.
 */

import { resolveFlags } from "./flags.ts";
import {
	choicesOf,
	classifyOption,
	glyphOptionOf,
	requiredPrefix,
	slotsOf,
	type Command,
	type Group,
	type Rule,
} from "./spec.ts";
import type { Flags, Rejection } from "./route.ts";

/** The judge's refusal states: `pending` is an error if the line stopped
 * here but live for completion — the user can still type the missing word —
 * and `dead` states no continuation repairs, carrying the shared `Rejection`
 * payload whole. The pending set is `missing` alone: a choice mismatch is
 * always `dead("enum")` and over-supply always `dead("arity")`. */
type Refusal =
	| { kind: "pending"; args: string[]; reason: "missing" }
	| ({ kind: "dead" } & Rejection);

/** The positional verdict for a rule and a committed payload — the judge
 * produces the positional refusal arms alone; flag reasons enter at
 * `verdict`, which wraps the judgment with flag resolution. */
type Judgment = Refusal | { kind: "run"; args: string[] };

/** The reserved literals of the passed command tree: every declared `word`
 * plus every choice slot's fixed options, at every level — the root and all
 * nested `sub`s, deduplicated. A `bare` rule contributes nothing — only
 * literals the router matches against are reserved: a literal a sibling of
 * this level own-claims routes to that sibling, and the rest of the
 * tree-wide vocabulary is reserved because a spec word captured in an
 * unprefixed slot is never handler data. Takes the command root —
 * a nested group would derive a partial vocabulary and under-refuse. The
 * router refuses a reserved word captured in a positional slot against this
 * full vocabulary; your write gate owns creation-time exclusion beyond it.
 *
 * Memoized per command root: the router calls this per routed line and the
 * completion walker once per registration — one walk serves both lifetimes.
 * The spec is deep-frozen at definition (`define.ts`), so a declared
 * command's cache cannot go stale. */
const reservedCache = new WeakMap<Command, ReadonlySet<string>>();

export function reservedLiterals(command: Command): ReadonlySet<string> {
	const cached = reservedCache.get(command);
	if (cached !== undefined) return cached;
	const literals = new Set<string>();
	const walk = (level: Group): void => {
		for (const rule of level.rules) {
			if (rule.match.kind === "words") literals.add(rule.match.word);
			for (const slot of slotsOf(rule)) {
				if (slot.kind === "choice") {
					// Only fixed words join the reserved vocabulary — a free
					// option's name and a glyph option's glyph are not words the
					// router matches against.
					for (const option of slot.options) {
						if (option.kind === "fixed") literals.add(option.word);
					}
				}
			}
			if (rule.sub) walk(rule.sub);
		}
	};
	walk(command);
	reservedCache.set(command, literals);
	return literals;
}

/** Whether the word at `index` is exempt from the reserved-word refusal —
 * the two structural exemptions the judge applies: a word-prefix rule's
 * stripped first word (the glyph claims the rule, so it can never be
 * mistaken for a bare spec word) and the word at a choice's position, read
 * over every choice position through `choicesOf`. The choice clause is
 * value-aware where the choice declares a free option: the fixed words and
 * the glyph-prefixed values are the choice's declared grammar and exempt,
 * while a word only the free option would fill is data — the refusal any
 * supplied value draws. A choice without a free option stays value-blind:
 * every word at its position is grammar, whatever it spells. Static across
 * the args either way — a committed word cannot demote another slot into or
 * out of exemption, only the judged word's own position is read. */
function reservedExempt(rule: Rule, index: number, word: string): boolean {
	if (rule.match.kind === "word-prefix" && index === 0) return true;
	const choice = choicesOf(rule).find((entry) => entry.index === index);
	if (choice === undefined) return false;
	if (!choice.slot.options.some((option) => option.kind === "free")) {
		return true;
	}
	const filled = classifyOption(word, choice.slot.options);
	return filled !== undefined && filled.option.kind !== "free";
}

function judge(
	rule: Rule,
	payload: string[],
	reserved: ReadonlySet<string>,
): Judgment {
	const room = slotsOf(rule).length;
	// A word-prefix rule's stripped word is its first args entry: what the
	// handler receives and what the slot list fills.
	const subject =
		rule.match.kind === "word-prefix"
			? (payload[0] ?? "").slice(rule.match.prefix.length)
			: undefined;
	if (subject === "") {
		return { kind: "dead", reason: "incomplete-glyph" };
	}
	// A bare glyph at a choice position is the same event — a glyph demanding
	// a remainder it did not get — and outranks every judgment below: the
	// choice's options sit at payload indexes (a word-prefix rule's choice
	// never sits at its stripped slot 0), so the scan reads the payload
	// directly before the arity check narrows it.
	for (const { index, slot } of choicesOf(rule)) {
		const word = payload[index];
		if (word === undefined) continue;
		const glyph = glyphOptionOf(word, slot.options);
		if (glyph !== undefined && glyph.rest === "") {
			return { kind: "dead", reason: "incomplete-glyph" };
		}
	}
	if (payload.length > room) {
		return { kind: "dead", reason: "arity" };
	}
	// One index space from here on: every judgment below reads args, and a
	// word-prefix rule's stripped word is args[0], so slot indexes are args
	// indexes without a payload caveat.
	const args =
		subject === undefined
			? payload.slice(0, room)
			: [subject, ...payload.slice(1, room)];
	// A reserved word captured in a supplier slot is always dead — never
	// pending, nothing repairs it. The stripped subject and a choice's word
	// are grammar, not data: `reservedExempt`'s exemptions, the choice clause
	// reading the judged word's own value. The scan precedes the
	// required-prefix minimum, so a reserved word in an earlier slot outranks
	// a missing one.
	for (const [index, word] of args.entries()) {
		if (!acceptsWord(rule, index, word, reserved)) {
			return { kind: "dead", reason: "reserved" };
		}
	}
	// The required prefix is the args minimum: an unfilled required slot
	// stays repairable while the line may continue — pending, not dead.
	if (args.length < requiredPrefix(rule)) {
		return { kind: "pending", args, reason: "missing" };
	}
	// Each choice position's word, once present, must fill one of the
	// choice's options; a mismatch is dead — no continuation repairs a
	// committed wrong verb. The classifier is the one three-test order the
	// route shares — the offer test reads its grammar half through the
	// exemption predicate: a value beginning with a glyph fills that glyph
	// option (the bare glyph was refused above), a value equal to a fixed
	// word fills that fixed option, and the free option fills any value the
	// first two leave — so a choice declaring one never enums. An optional
	// choice the line has not reached yet is absent, not wrong.
	for (const { index, slot } of choicesOf(rule)) {
		const word = args[index];
		if (word === undefined) continue;
		if (classifyOption(word, slot.options) === undefined) {
			return { kind: "dead", reason: "enum", slot: word };
		}
	}
	return { kind: "run", args };
}

/** The verdict for a claimed rule and its input, consumed by the router and
 * the completer in the order both apply it: the positional judgment first,
 * with flag rejection outranking only the repairable pending state — a line
 * missing a required slot still cannot be repaired past a committed bad
 * token — while a committed positional refusal answers before flags. Flag
 * rejection rides `Refusal`'s dead arm whole, and a run carries the
 * resolved `flags`. */
type Verdict = Refusal | { kind: "run"; args: string[]; flags: Flags };

export function verdict(
	rule: Rule,
	payload: string[],
	flagTokens: readonly string[],
	reserved: ReadonlySet<string>,
): Verdict {
	const judged = judge(rule, payload, reserved);
	if (judged.kind === "dead") return judged;
	const resolved = resolveFlags(rule, flagTokens);
	if (!resolved.ok) return resolved.refusal;
	if (judged.kind === "pending") return judged;
	return { kind: "run", args: judged.args, flags: resolved.flags };
}

/** Whether the judge accepts `word` at the given args position — the offer
 * test, so a candidate is offered iff the router takes it. Only the judged
 * word's own position is read — a committed word cannot demote another slot
 * into or out of exemption — and the choice clause reads the word's own
 * value, so a free-option choice exempts exactly the words the router would
 * accept there: the popup never advertises a line the router refuses. The
 * judge reads the same predicate (negated), so the exemption invariant is
 * enforced by construction, not by two spellings agreeing. */
export function acceptsWord(
	rule: Rule,
	position: number,
	word: string,
	reserved: ReadonlySet<string>,
): boolean {
	return !reserved.has(word) || reservedExempt(rule, position, word);
}
