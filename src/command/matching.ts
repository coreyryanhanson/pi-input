/**
 * The command matching shared by dispatch and completion: how a rule claims
 * the words at its level and whether the claimed rule descends or runs
 * (`settle`), the one run-a-rule verdict both consumers read in the same
 * order (`verdict`: positional judgment, with flag rejection outranking the
 * pending state only), how carried flags resolve against a rule
 * (`resolveFlags`), the reserved-word vocabulary the judge matches against
 * (`reservedLiterals`) and the exemption it applies (`reservedExempt`), and
 * the offer test the completer reads (`acceptsWord`). The router and the
 * completion walker both read this
 * one home, so they cannot drift. It sees structure only — the raw line was
 * already split and classified by `parse.ts`; reasons are codes, and the
 * sentences live in `messages.ts`. The completion walker assembles its own
 * candidates (`completions.ts`).
 */

import { addressOf } from "./derive.ts";
import { joinRoute } from "./paths.ts";
import {
	choicesOf,
	classifyOption,
	flagsOf,
	glyphOptionOf,
	positionalRoom,
	requiredPrefix,
	slotsOf,
	type Command,
	type Flag,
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
 * by the router's `claim` over the committed head and by the completion
 * walker's contested-position filter over a supplier's offered word. A words
 * match claims by equality, a word-prefix by prefix, a match choice by the
 * classifier's three-test order (fixed and glyph options by their own
 * claims, a free option claiming every token, a quoted "" included), and a
 * fallback claims every token — its arm is only ever read over committed
 * words, since a fallback is the level's last claiming rule. Bare rules
 * claim only empty input and answer false here. */
export function claimsToken(rule: Rule, token: string): boolean {
	switch (rule.match.kind) {
		case "words":
			return rule.match.word === token;
		case "word-prefix":
			return token.startsWith(rule.match.prefix);
		case "choice":
			return classifyOption(token, rule.match.options) !== undefined;
		case "fallback":
			return true;
		case "bare":
			return false;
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
			reason: "incomplete-glyph" | "arity" | "enum" | "reserved";
			slot: string | undefined;
	  };

/** The positional verdict for a rule and a committed payload — the judgment
 * `verdict` wraps with flag resolution. */
type Judgment = Refusal | { kind: "run"; args: string[] };

/** The reserved literals of the passed command tree: every declared `word`
 * plus every choice slot's fixed options, at every level — the root and all
 * nested `sub`s, deduplicated. A `bare` rule contributes nothing — only
 * literals the router matches against are reserved, so a literal declared
 * before a fallback shadows data of the same name. Takes the command root —
 * a nested group would derive a partial vocabulary and under-refuse. The
 * router refuses a reserved word captured in a positional slot against this
 * full vocabulary; your write gate owns creation-time exclusion beyond it.
 *
 * Memoized per command root: the router calls this per routed line and the
 * completion walker once per registration, and both read the same immutable
 * spec — one walk serves both lifetimes. The immutability is the plugin
 * lifecycle: a spec is authored once at activation and is never edited in
 * place; a plugin update reloads the module, builds a fresh spec, and lands
 * a fresh cache entry here. */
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
	const room = positionalRoom(rule);
	// A word-prefix rule's stripped word is its first args entry: what the
	// handler receives and what the slot list fills.
	const subject =
		rule.match.kind === "word-prefix"
			? (payload[0] ?? "").slice(rule.match.prefix.length)
			: undefined;
	if (subject === "") {
		return { kind: "dead", reason: "incomplete-glyph", slot: undefined };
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
			return { kind: "dead", reason: "incomplete-glyph", slot: undefined };
		}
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
	// pending, nothing repairs it. The stripped subject and a choice's word
	// are grammar, not data: `reservedExempt`'s exemptions, the choice clause
	// reading the judged word's own value. The scan precedes the
	// required-prefix minimum, so a reserved word in an earlier slot outranks
	// a missing one.
	for (const [index, word] of args.entries()) {
		if (!acceptsWord(rule, index, word, reserved)) {
			return { kind: "dead", reason: "reserved", slot: undefined };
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
 * incomplete-glyph refusal (the subject rides the glyph). */
export function flagAcceptors(group: Group, token: string): Rule[] {
	return group.rules.filter(
		(rule) =>
			(rule.match.kind === "words" || rule.match.kind === "bare") &&
			acceptsFlags(claimerOf(rule), [token]),
	);
}

/** The sibling addresses whose line re-routes with the flag typed back —
 * the unknown-flag sentence's enumeration. */
export function knownOnFor(level: Level, token: string): string[] {
	return flagAcceptors(level.command, token).map((rule) =>
		addressOf(rule, level.addr),
	);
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

/** How a rule's carried flags resolve: the collected map, or a structural
 * failure — the reason code and the offending flag (for `exclusive`, the
 * conflicting set's committed members in declared order), which the router
 * renders (the completer reads only `ok`). */
type FlagResolution =
	| { ok: true; flags: Flags }
	| { ok: false; reason: "missing-value"; name: string }
	| { ok: false; reason: "empty-value"; name: string }
	| { ok: false; reason: "unknown-flag"; token: string }
	| {
			ok: false;
			reason: "exclusive";
			names: readonly [string, string, ...string[]];
	  };

function resolveFlags(
	rule: Rule,
	flagTokens: readonly string[],
): FlagResolution {
	const map = new Map<string, string | true>();

	for (const token of flagTokens) {
		const eq = token.indexOf("=");
		if (eq === -1) {
			const name = token.slice(2);
			const declared = singleFlag(rule, name);
			if (declared?.kind === "bool") {
				map.set(name, true);
				continue;
			}
			if (declared?.kind === "value") {
				return { ok: false, reason: "missing-value", name };
			}
		} else {
			const name = token.slice(2, eq);
			const declared = singleFlag(rule, name);
			if (declared?.kind === "value") {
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
	// Two committed members of one exclusive set refuse the line; the same
	// flag twice is not a conflict (the map deduplicates), and the members
	// report in declared order, the sentence naming the first two.
	for (const entry of rule.flags ?? []) {
		if (entry.kind !== "set") continue;
		const together = entry.flags
			.map((flag) => flag.name)
			.filter((name) => map.has(name));
		if (together.length >= 2) {
			// The guard proves the first two exist; the defaults only satisfy
			// the indexed-access type.
			const [first = "", second = "", ...rest] = together;
			return {
				ok: false,
				reason: "exclusive",
				names: [first, second, ...rest],
			};
		}
	}
	return { ok: true, flags: map };
}

/** The rule's entry declaring `name`, whatever entry it sits in — a set
 * declares its members, so each member resolves by its own shape. */
function singleFlag(rule: Rule, name: string): Flag | undefined {
	for (const entry of rule.flags ?? []) {
		for (const flag of flagsOf(entry)) {
			if (flag.name === name) return flag;
		}
	}
	return undefined;
}
