/**
 * The argument-completion walker: walks the committed words down the levels
 * with the shared run-a-rule verdict (`verdict`) and answers the
 * position the partial token would fill, then assembles each candidate into
 * the value pi splices over the prefix.
 */

import type { AutocompleteItem } from "@earendil-works/pi-tui";
import { escape, scan, unescape, type ScanTail } from "./parse.ts";
import {
	joinRoute,
	positionalRoom,
	type Command,
	type CommandPaths,
	type Rule,
	type RuleFlags,
} from "./spec.ts";
import {
	bareRule,
	classifyTokens,
	claimerOf,
	fallbackRule,
	resolveFlags,
	rootLevel,
	selectsByPrefix,
	settle,
	verdict,
	type Level,
} from "./matching.ts";

/** What a supplier sees for the free-form slot being completed.
 *
 * `position` is the 0-based free-payload index the partial word fills
 * (0 = subject, 1 = the second positional such as the `/api` fallback's
 * `[grant]`), because one rule can carry several free-form slots and the
 * supplier must know which is being completed. `words` lists the payload
 * words already committed at this rule, exactly as the handler will receive
 * them — the same list `route` hands over as `args`, a word-prefix rule's
 * glyph never included and its stripped subject the first entry — so a later
 * slot's candidates can depend on an earlier one (`words[position - 1]` is
 * always the value committed at the previous free slot). `flags` lists the
 * raw flag tokens seen so far, verbatim as typed and in order (`--verbose`,
 * `--grant=x`) — not resolved against a leaf, because at a contested position
 * the leaf that would give them semantics is not yet known.
 *
 * At a contested position — a level's first word, where branch selectors and
 * a fallback's supplier stand side by side — the fallback's supplier is
 * consulted with `position: 0` and empty `words`; once words are committed
 * the fallback owns the position and `position` is the count of payload words
 * already committed. A word-prefix rule's supplier is first consulted once
 * its glyph is completely typed — never mid-glyph, where the stripped partial
 * does not exist — so it sees an empty `partial` at the bare glyph and
 * `position: 0`. */
export type CompletionSlot = {
	position: number;
	words: readonly string[];
	flags: readonly string[];
};

/** One supplier's signature: the partial text under the cursor and the slot
 * it fills, answered with candidate words — directly or as a Promise. */
type CompletionSupplier = (
	partial: string,
	slot: CompletionSlot,
) => readonly string[] | Promise<readonly string[]>;

/** Candidate lists for free-form slots, keyed by leaf-rule path — the same
 * identity the `Handlers` record uses, so a typo'd key in an inline literal
 * is a compile error (excess-property check), never a silently dead supplier.
 * The check is TypeScript's literal-only mechanism: a map assembled as a
 * wider-typed variable compiles while its unknown keys silently never fire,
 * so wire inline literals. A path absent from the map completes nothing at
 * its free-form positions.
 *
 * The supplier receives the `partial` the user is typing: the token text with
 * any opening quote stripped and in-quote escapes unescaped (`"coo` → `coo`),
 * and under a word-prefix rule the glyph stripped too (`+pai` → `pai`) — for
 * that rule's supplier alone, since the glyph is only its token's selector.
 * Value assembly re-escapes with the same rule and re-adds the glyph.
 *
 * Filtering is the supplier's job: candidates pass through the helper
 * unfiltered, which only wraps them (quote, glyph, trailing space) — a
 * `--`-prefixed word is the one drop, unreachable as a positional. At
 * a contested position a fallback's candidates join the branch selectors;
 * spec vocabulary is offered first and the union dedupes first-occurrence-
 * wins, so a word both a selector and a supplier own is offered once, in its
 * spec position. */
export type CompletionSuppliers<C extends Command> = Partial<
	Record<CommandPaths<C>, CompletionSupplier>
>;

/** The supplier map as the runtime path lookup reads it: keyed by leaf-rule
 * path strings. The compile-time key guarantee lives at the wiring site's
 * inline literal (`CompletionSuppliers<typeof spec>`); inside the walker the
 * lookup is inherently string-keyed. */
type SupplierMap = CompletionSuppliers<Command>;

/** One completion candidate before value assembly: the logical word to
 * offer, and whether it leaves its token incomplete — a word-prefix glyph
 * with its subject still empty, or a value flag's `=` with its value still
 * empty — where a trailing space would terminate the token prematurely. */
interface CompletionCandidate {
	word: string;
	openEnded?: boolean;
}

/**
 * The argument-completion callback for pi's `/command` machinery, derived
 * from the spec — no per-command completion code. pi calls the callback per
 * keystroke with the raw argument text before the cursor (everything after
 * the command name and its separating space), untokenized, and splices the
 * returned item's `value` over that whole prefix; every value is therefore
 * the completed line so far with a trailing space, never a bare next token.
 *
 * The prefix is lexed with the same scan `tokenize` wraps and walked with the
 * same positional logic `route` applies. Each position emits its legal
 * continuations: every selector word at a contested first position (plus a
 * word-prefix glyph while it is still being typed), the `then` enum at the
 * closed verb slot, the owning rule's declared flags at any position, and
 * `--help` everywhere. A candidate is offered only when committing it keeps
 * the line routable, leaves it under its payload room (an arity error the
 * next words repair), or leaves the token mid-word, where the completed
 * token routes once the user finishes it — so the popup never offers a line
 * the router can never accept. At a dead prefix (over-arity, an unrepairable
 * enum mismatch, an empty subject, a rejected committed flag token) nothing
 * is offered but `--help`.
 *
 * Free-form payload positions have no spec vocabulary: the optional supplier
 * map answers them (see `CompletionSuppliers` for the supplier contract). At
 * every position the word candidates — spec vocabulary first, then supplier
 * candidates — precede the run's declared flags, and `--help` closes the
 * list; the union dedupes first-occurrence-wins. Spec vocabulary is filtered
 * by `startsWith` against the partial token under the cursor (case-sensitive).
 * A candidate containing whitespace is emitted quoted; the trailing space is
 * omitted only for the two incomplete-token candidates. The returned callback
 * is promise-returning, which pi's `Awaitable` contract accepts, so it wires
 * directly onto `RegisteredCommand.getArgumentCompletions`.
 */
export function argumentCompletions<C extends Command>(
	command: C,
	suppliers?: CompletionSuppliers<C>,
): (prefix: string) => Promise<AutocompleteItem[] | null> {
	return async (prefix: string) => {
		const { committed, tail } = scan(prefix);
		// A committed `--help` token ends every route: the router never runs a
		// rule past one, so no continuation reaches `run`.
		if (committed.some((token) => token.text === "--help")) return null;
		const { words, flagTokens } = classifyTokens(
			committed.map((token) => token.text),
		);
		const candidates = await walkLevel(
			rootLevel(command),
			words,
			flagTokens,
			partialText(prefix, tail),
			suppliers,
		);
		return emitCandidates(prefix, tail, candidates);
	};
}

/** Walks the committed words down the levels with the shared claiming
 * semantics — declaration order, the first claim wins — and returns the
 * candidates for the position the partial token would fill. The partial
 * commits nothing, so every decision here reads the committed words alone;
 * descending into a sub carries the flag tokens through, as the router
 * does. */
async function walkLevel(
	level: Level,
	words: string[],
	flagTokens: string[],
	partial: string,
	suppliers: SupplierMap | undefined,
): Promise<CompletionCandidate[]> {
	if (words[0] === undefined) {
		return contestedCandidates(level, flagTokens, partial, suppliers);
	}
	// Help is already retired: a committed `--help` token ended the walk
	// before any level was entered, so `claim`'s help deferral never fires.
	const settled = settle(level, words, false);
	if (settled === undefined) {
		// No selector matches the committed words and no fallback takes them:
		// the level's epilogue answers unknown-input, and no continuation
		// repairs it.
		return helpOnly(partial);
	}
	if (settled.kind === "sub") {
		return walkLevel(
			settled.level,
			settled.payload,
			flagTokens,
			partial,
			suppliers,
		);
	}
	return leafCandidates(
		settled.level,
		settled.rule,
		settled.payload,
		flagTokens,
		partial,
		suppliers,
	);
}

/** Whether a candidate that hands `rule` the committed flags keeps the line
 * routable: with no flags committed there is nothing to reject, and an
 * absent claimer — a sub level with no bare rule — leaves the router's
 * stop-here verdict `unknown-flag`, so nothing is live. */
function flagsLive(
	rule: Rule | undefined,
	flagTokens: readonly string[],
): boolean {
	return (
		flagTokens.length === 0 ||
		(rule !== undefined && resolveFlags(rule, flagTokens).ok)
	);
}

/** Candidates at a contested position — the level's first word, committed
 * empty here: every selector word in declaration order, a word-prefix glyph
 * while it is still being typed, the level's fallback supplier's candidates,
 * the bare rule's declared flags, and `--help` last.
 *
 * Committed flags resolve where the committed words would run, so each
 * candidate is gated by the rule that would claim it: a selector word by its
 * own rule — the leaf itself, or, for a `sub`, the nested level's bare rule,
 * whose verdict is what the router answers when the line stops there — the
 * glyph and its subject slot by the glyph-selected rule, the fallback's
 * candidates by the fallback, the bare rule's flag candidates by the bare
 * rule. A candidate whose claimer rejects the committed flags is not
 * offered: committing it would hand the router a dead line, and no
 * continuation removes a committed token. Flags committed ahead of a
 * selector can still revive one level deeper (a fallback there may accept
 * them), but the intermediate line is dead and stays unoffered; with every
 * source gated off, `--help` alone remains. */
async function contestedCandidates(
	level: Level,
	flagTokens: string[],
	partial: string,
	suppliers: SupplierMap | undefined,
): Promise<CompletionCandidate[]> {
	// A word-prefix rule whose glyph the partial token has reached is
	// selected — `claim`'s own glyph test — so the position is that rule's
	// subject slot: the supplier sees the glyph-stripped partial (empty at
	// the bare glyph) and its values re-add the glyph; a supplier-less rule
	// completes nothing past it. A selector word starting with a sibling
	// prefix is rejected at declaration (spec.ts), so no vocabulary can be
	// masked by this early return.
	for (const rule of level.command.rules) {
		if (selectsByPrefix(rule, partial)) {
			if (!flagsLive(rule, flagTokens)) return helpOnly(partial);
			return supplierCandidates(
				suppliers,
				joinRoute(level.path, rule.id),
				partial.slice(rule.match.prefix.length),
				{ position: 0, words: [], flags: flagTokens },
				rule.match.prefix,
			);
		}
	}
	const candidates: CompletionCandidate[] = [];
	for (const rule of level.command.rules) {
		if (rule.match.kind === "words") {
			if (
				rule.match.word.startsWith(partial) &&
				flagsLive(claimerOf(rule), flagTokens)
			) {
				candidates.push({ word: rule.match.word });
			}
		} else if (
			rule.match.kind === "word-prefix" &&
			rule.match.prefix.startsWith(partial) &&
			flagsLive(rule, flagTokens)
		) {
			// The completed glyph is a candidate while the partial token is
			// empty or still short of it, ending at the glyph with no trailing
			// space — the user keeps typing the subject in the same token.
			candidates.push({ word: rule.match.prefix, openEnded: true });
		}
	}
	// The level's fallback supplies the position beside the selectors, before
	// the spec vocabulary's flags: the words join the word candidates.
	const fallback = fallbackRule(level.command);
	if (fallback !== undefined && flagsLive(fallback, flagTokens)) {
		candidates.push(
			...(await supplierCandidates(
				suppliers,
				joinRoute(level.path, fallback.id),
				partial,
				{ position: 0, words: [], flags: flagTokens },
			)),
		);
	}
	const bare = bareRule(level.command);
	if (bare !== undefined && flagsLive(bare, flagTokens)) {
		for (const candidate of ruleFlagCandidates(bare.flags)) {
			if (candidate.word.startsWith(partial)) candidates.push(candidate);
		}
	}
	if ("--help".startsWith(partial)) candidates.push({ word: "--help" });
	return candidates;
}

/** Candidates at a rule the committed words own: the `then` enum at the
 * closed verb slot, the rule's declared flags at any position, and
 * `--help`. The run-a-rule verdict comes from `verdict` — the same judgment
 * the router applies, in the same order: a dead state offers `--help`
 * alone, a pending one stays live — the missing or replacement word can
 * still be typed. */
async function leafCandidates(
	level: Level,
	rule: Rule,
	payload: string[],
	flagTokens: string[],
	partial: string,
	suppliers: SupplierMap | undefined,
): Promise<CompletionCandidate[]> {
	const verdicted = verdict(rule, payload, flagTokens);
	if (verdicted.kind === "dead") return helpOnly(partial);
	// A pending state is live only while its committed flags resolve: the
	// missing slot is still typeable, but no continuation removes a committed
	// token, so a rejected flag dooms the line. The router renders the pending
	// error before flags — a rendering order, not a liveness one.
	if (verdicted.kind === "pending" && !flagsLive(rule, flagTokens)) {
		return helpOnly(partial);
	}

	const candidates: CompletionCandidate[] = [];
	const maxPositional = positionalRoom(rule);
	const position = payload.length;
	if (position < maxPositional) {
		if (
			rule.then &&
			verdicted.slotAt !== undefined &&
			position === verdicted.slotAt
		) {
			// The closed verb slot: the enum words not already committed.
			for (const word of rule.then.enum) {
				if (!verdicted.args.includes(word) && word.startsWith(partial)) {
					candidates.push({ word });
				}
			}
		} else {
			// A free-form payload slot: the rule's supplier answers it with the
			// words the handler will receive and the raw flag tokens.
			candidates.push(
				...(await supplierCandidates(
					suppliers,
					joinRoute(level.path, rule.id),
					partial,
					{
						position: verdicted.args.length,
						words: verdicted.args,
						flags: flagTokens,
					},
				)),
			);
		}
	}
	for (const candidate of ruleFlagCandidates(rule.flags)) {
		if (candidate.word.startsWith(partial)) candidates.push(candidate);
	}
	if ("--help".startsWith(partial)) candidates.push({ word: "--help" });
	return candidates;
}

/** The rule's declared flags as candidates: bools as `--name`, value flags
 * as `--name=` — pi's grammar has no space-separated flag values, so the
 * `=` is mandatory and the candidate ends at it, mid-token. */
function ruleFlagCandidates(
	flags: RuleFlags | undefined,
): CompletionCandidate[] {
	if (flags === undefined) return [];
	const candidates: CompletionCandidate[] = [];
	for (const name of flags.known ?? []) candidates.push({ word: `--${name}` });
	for (const name of flags.values ?? []) {
		candidates.push({ word: `--${name}=`, openEnded: true });
	}
	return candidates;
}

/** A dead prefix completes nothing; `--help` alone stays live there — it is
 * the router's own vocabulary, answered before every check. */
function helpOnly(partial: string): CompletionCandidate[] {
	return "--help".startsWith(partial) ? [{ word: "--help" }] : [];
}

/** Consults one supplier by leaf-rule path — the supplier contract (throw,
 * empty, filtering) lives on `CompletionSuppliers` — re-adding the word-prefix
 * glyph in front first (the rule's subject token), so a subject value like
 * `--quartz` survives as the addressable `+--quartz`. */
async function supplierCandidates(
	suppliers: SupplierMap | undefined,
	path: string,
	partial: string,
	slot: CompletionSlot,
	glyph?: string,
): Promise<CompletionCandidate[]> {
	const supplier = suppliers?.[path];
	if (supplier === undefined) return [];
	try {
		const supplied = await supplier(partial, slot);
		return (
			supplied
				.filter((word) => word !== "")
				.map((word) => ({ word: glyph === undefined ? word : glyph + word }))
				// The router's own classification test, applied to the emitted
				// token: a `--` prefix makes the position unaddressable.
				.filter((candidate) => !candidate.word.startsWith("--"))
		);
	} catch {
		return [];
	}
}

/** The logical text under the cursor, so a filter sees the text the user is
 * typing: an unquoted partial arrives decoded from the lexer, while an open
 * quote leaves the tail region raw — the opening quote is stripped and its
 * escapes unescaped. */
function partialText(prefix: string, tail: ScanTail): string {
	if (tail.kind !== "partial") return "";
	if (tail.quote === null) return tail.text;
	return unescape(prefix.slice(tail.start + 1), tail.quote);
}

/** Assembles each candidate into the value pi splices over the whole prefix,
 * deduplicating the union first-occurrence-wins. An empty list is null — pi
 * treats it identically, and the callback's type keeps the popup's absence
 * explicit. */
function emitCandidates(
	prefix: string,
	tail: ScanTail,
	candidates: CompletionCandidate[],
): AutocompleteItem[] | null {
	const seen = new Set<string>();
	const items: AutocompleteItem[] = [];
	for (const candidate of candidates) {
		if (seen.has(candidate.word)) continue;
		seen.add(candidate.word);
		items.push({
			value: completionValue(
				prefix,
				candidate.word,
				tail,
				candidate.openEnded === true,
			),
			label: candidate.word,
		});
	}
	return items.length > 0 ? items : null;
}

/**
 * Assemble the completed line for one candidate.
 *
 * Every value ends in a literal trailing space, so the user keeps typing at
 * the next slot — unless the candidate leaves the token incomplete, where a
 * space would terminate it prematurely: a word-prefix glyph with its subject
 * still empty, or a value flag's `=` with its value still empty
 * (`openEnded`); those candidates end at the glyph and at the `=`.
 *
 * A candidate containing whitespace, or beginning with a quote character,
 * is emitted inside its own double quotes, closed before the trailing space;
 * under an open quote the open quote is the candidate's opener and none is
 * added. Inside a quoted region the region's quote character is escaped with
 * a backslash — the tokenizer's own escape rule — so an assembled value
 * tokenizes back to the intended arguments.
 */
export function completionValue(
	prefix: string,
	candidate: string,
	boundary: ScanTail,
	openEnded: boolean,
): string {
	const suffix = openEnded ? "" : " ";
	if (boundary.kind === "partial") {
		const head = prefix.slice(0, boundary.start);
		if (boundary.quote === null) {
			return `${head}${quoted(candidate)}${suffix}`;
		}
		return `${head}${boundary.quote}${escape(candidate, boundary.quote)}${boundary.quote}${suffix}`;
	}
	const separator = boundary.kind === "closed-quote" ? " " : "";
	return `${prefix}${separator}${quoted(candidate)}${suffix}`;
}

/** The candidate in raw text: wrapped in double quotes when it contains
 * whitespace or begins with a quote character, which would otherwise open a
 * quote at token start. */
function quoted(candidate: string): string {
	if (!/\s/.test(candidate) && !/^["']/.test(candidate)) return candidate;
	return `"${escape(candidate, '"')}"`;
}
