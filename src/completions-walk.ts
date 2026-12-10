/**
 * The argument-completion walker: walks the committed words down the levels
 * with the grammar's positional semantics (via `judge`) and answers the
 * position the partial token would fill, then assembles each candidate into
 * the value pi splices over the prefix.
 */

import type { AutocompleteItem } from "@earendil-works/pi-tui";
import { escape, scan, unescape, type ScanTail } from "./parse.ts";
import {
	addressOf,
	joinRoute,
	type Command,
	type CommandPaths,
	type Rule,
	type RuleFlags,
} from "./spec.ts";
import {
	claim,
	classifyTokens,
	judge,
	resolveFlags,
	type Level,
} from "./grammar.ts";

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
 * `--`-prefixed word is the one drop, unreachable as a positional. Suppliers
 * run per keystroke with requests serialized editor-side and no abort signal
 * reaching the callback, so stick to cheap, cached reads. A throwing supplier
 * counts as no candidates, and an empty candidate counts as no candidate. At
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
 * the line routable — or leaves the token mid-word, where the completed token
 * routes once the user finishes it — so the popup never offers a line the
 * router can never accept. At a dead prefix (over-arity, an unrepairable
 * enum mismatch, an empty subject, a rejected committed flag token) nothing
 * is offered but `--help`.
 *
 * Free-form payload positions have no spec vocabulary: the optional supplier
 * map answers them, keyed by leaf-rule path. At every position the word
 * candidates — spec vocabulary first, then supplier candidates — precede the
 * run's declared flags, and `--help` closes the list; the union dedupes
 * first-occurrence-wins. Spec vocabulary is filtered by `startsWith` against
 * the partial token under the cursor (case-sensitive); supplier candidates
 * arrive pre-filtered and pass through untouched. A candidate containing
 * whitespace is emitted quoted; the trailing space is omitted only for the
 * two incomplete-token candidates. The returned callback is
 * promise-returning, which pi's `Awaitable` contract accepts, so it wires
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
			{ root: command, command, path: "", addr: command.name },
			words,
			flagTokens,
			partialText(prefix, tail),
			suppliers,
		);
		return emitCandidates(prefix, tail, candidates);
	};
}

/** Walks the committed words down the levels with the grammar's claiming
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
	for (const rule of level.command.rules) {
		// Help is already retired: a committed `--help` token ended the walk
		// before any level was entered, so `claim`'s help deferral never fires.
		const payload = claim(rule, words, false);
		if (payload === undefined) continue;
		// A claimed rule owns the position; `sub` appears only on a words match
		// (spec validation rejects it elsewhere), and a claimed words rule
		// descends with the words after its selector.
		if (rule.sub) {
			return walkLevel(
				{
					root: level.root,
					command: rule.sub,
					path: joinRoute(level.path, rule.id),
					addr: addressOf(rule, level.addr),
				},
				payload,
				flagTokens,
				partial,
				suppliers,
			);
		}
		return leafCandidates(level, rule, payload, flagTokens, partial, suppliers);
	}
	// No selector matches the committed words and no fallback takes them: the
	// level's epilogue answers unknown-input, and no continuation repairs it.
	return helpOnly(partial);
}

/** Candidates at a contested position — the level's first word, committed
 * empty here: every selector word in declaration order, a word-prefix glyph
 * while it is still being typed, the level's fallback supplier's candidates,
 * the bare rule's declared flags, and `--help` last. */
async function contestedCandidates(
	level: Level,
	flagTokens: string[],
	partial: string,
	suppliers: SupplierMap | undefined,
): Promise<CompletionCandidate[]> {
	// Committed flags resolve where the committed words would run: the bare
	// rule where one exists, else the epilogue's unknown-flag. A rejection is
	// a dead prefix — no continuation removes a committed token — and the
	// check precedes every candidate source, the glyph-selected slot
	// included: a dead prefix completes nothing but `--help`.
	const bare = level.command.rules.find((rule) => rule.match.kind === "bare");
	if (flagTokens.length > 0) {
		if (bare === undefined) return helpOnly(partial);
		const resolved = resolveFlags(bare, flagTokens);
		if (!resolved.ok) return helpOnly(partial);
	}
	// A word-prefix rule whose glyph the partial token has reached is
	// selected — the router's own startsWith test already matches it — so the
	// position is that rule's subject slot: the supplier sees the
	// glyph-stripped partial (empty at the bare glyph) and its values re-add
	// the glyph; a supplier-less rule completes nothing past it. A selector
	// word starting with a sibling prefix is rejected at declaration
	// (spec.ts), so no vocabulary can be masked by this early return.
	for (const rule of level.command.rules) {
		if (
			rule.match.kind === "word-prefix" &&
			partial.startsWith(rule.match.prefix)
		) {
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
			if (rule.match.word.startsWith(partial)) {
				candidates.push({ word: rule.match.word });
			}
		} else if (
			rule.match.kind === "word-prefix" &&
			rule.match.prefix.startsWith(partial)
		) {
			// The completed glyph is a candidate while the partial token is
			// empty or still short of it, ending at the glyph with no trailing
			// space — the user keeps typing the subject in the same token.
			candidates.push({ word: rule.match.prefix, openEnded: true });
		}
	}
	// The level's fallback supplies the position beside the selectors, before
	// the spec vocabulary's flags: the words join the word candidates.
	const fallback = level.command.rules.find(
		(rule) => rule.match.kind === "fallback",
	);
	if (fallback !== undefined) {
		candidates.push(
			...(await supplierCandidates(
				suppliers,
				joinRoute(level.path, fallback.id),
				partial,
				{ position: 0, words: [], flags: flagTokens },
			)),
		);
	}
	if (bare !== undefined) {
		for (const candidate of ruleFlagCandidates(bare.flags)) {
			if (candidate.word.startsWith(partial)) candidates.push(candidate);
		}
	}
	if ("--help".startsWith(partial)) candidates.push({ word: "--help" });
	return candidates;
}

/** Candidates at a rule the committed words own: the `then` enum at the
 * closed verb slot, the rule's declared flags at any position, and
 * `--help`. The positional verdict comes from `judge`: a dead state offers
 * `--help` alone, a pending one stays live — the missing or replacement
 * word can still be typed. */
async function leafCandidates(
	level: Level,
	rule: Rule,
	payload: string[],
	flagTokens: string[],
	partial: string,
	suppliers: SupplierMap | undefined,
): Promise<CompletionCandidate[]> {
	const judged = judge(rule, payload);
	if (judged.kind === "dead") return helpOnly(partial);
	const resolved = resolveFlags(rule, flagTokens);
	if (!resolved.ok) return helpOnly(partial);

	const candidates: CompletionCandidate[] = [];
	const maxPositional = rule.maxPositional ?? 0;
	const position = payload.length;
	if (position < maxPositional) {
		if (
			rule.then &&
			judged.slotAt !== undefined &&
			position === judged.slotAt
		) {
			// The closed verb slot: the enum words not already committed.
			for (const word of rule.then.enum) {
				if (!judged.args.includes(word) && word.startsWith(partial)) {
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
						position: judged.args.length,
						words: judged.args,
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

/** Consults one supplier by leaf-rule path. A missing supplier, a throw, and
 * an empty candidate all count as no candidates; the survivors pass through
 * unfiltered — filtering is the vocabulary owner's job — except that a
 * `--`-prefixed candidate is dropped: the grammar classifies any `--` token
 * as a flag, so a positional starting with `--` could never route. The glyph
 * is re-added in front first (the word-prefix rule's subject token), so a
 * subject value like `--quartz` survives as the addressable `+--quartz`. */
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

/** The logical text under the cursor: the partial token with any opening
 * quote stripped and its escapes unescaped, so a filter sees the text the
 * user is typing. */
function partialText(prefix: string, tail: ScanTail): string {
	if (tail.kind !== "partial") return "";
	const raw = prefix.slice(tail.start);
	if (tail.quote === null) return raw;
	return unescape(raw.slice(1), tail.quote);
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
	openEnded = false,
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
