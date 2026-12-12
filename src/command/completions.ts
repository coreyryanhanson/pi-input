/**
 * The argument-completion walker: walks the committed words down the levels
 * with the shared run-a-rule verdict (`verdict`) and answers the position the
 * partial token would fill; `emit.ts` assembles each candidate into the value
 * pi splices over the prefix.
 */

import type { AutocompleteItem } from "@earendil-works/pi-tui";
import { scan, unescape, type ScanTail } from "./parse.ts";
import { splitHead } from "./line.ts";
import { joinRoute, reservedLiterals } from "./derive.ts";
import {
	choiceSlot,
	positionalRoom,
	type Command,
	type Rule,
	type RuleFlags,
	type Slot,
} from "./spec.ts";
import type { CommandPaths } from "./validate.ts";
import {
	acceptsFlags,
	acceptsWord,
	bareRule,
	claimerOf,
	fallbackRule,
	rootLevel,
	selectsByPrefix,
	settle,
	verdict,
	type Level,
} from "./matching.ts";
import { emitCandidates, type CompletionCandidate } from "./emit.ts";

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
 * `name`, when present, is the declared word slot's name (`"toolset"`,
 * `"guide"`, …) — the identity a supplier keys a later slot's candidates on.
 * Only word slots carry names, and the contested fallback call carries
 * none: there the position is still contested between the selectors and
 * the fallback, so no slot identity is settled yet.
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
	/** The declared word slot's name, when the filled position reads one. */
	name?: string;
};

/** One supplier's signature: the partial text under the cursor and the slot
 * it fills, answered with candidate words — directly or as a Promise. */
export type CompletionSupplier = (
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
 * Filtering is the supplier's job; the helper only wraps candidates (quote,
 * glyph, trailing space) and drops a `--`-prefixed word and a reserved word
 * outside the exempt slots (`acceptsWord`) — the contract that README's
 * Command argument completions section states in full. */
export type CompletionSuppliers<C extends Command> = Partial<
	Record<CommandPaths<C>, CompletionSupplier>
>;

/** The supplier map as the runtime path lookup reads it: keyed by leaf-rule
 * path strings. The compile-time key guarantee lives at the wiring site's
 * inline literal (`CompletionSuppliers<typeof spec>`); inside the walker the
 * lookup is inherently string-keyed. */
type SupplierMap = CompletionSuppliers<Command>;

/**
 * The argument-completion callback for pi's `/command` machinery, derived
 * from the spec — no per-command completion code. pi calls the callback per
 * keystroke with the raw argument text before the cursor (everything after
 * the command name and its separating space), untokenized, and splices the
 * returned item's `value` over that whole prefix; every value is therefore
 * the completed line so far with a trailing space, never a bare next token.
 *
 * The prefix is walked with the same positional logic `route` applies, so
 * the popup never offers a line the router can never accept; free-form
 * payload positions are answered by the optional supplier map
 * (`CompletionSuppliers`), and a dead prefix offers nothing but `--help`.
 */
export function argumentCompletions<C extends Command>(
	command: C,
	suppliers?: CompletionSuppliers<C>,
): (prefix: string) => Promise<AutocompleteItem[] | null> {
	const reserved = reservedLiterals(command);
	return async (prefix: string) => {
		const { committed, tail } = scan(prefix);
		// Past a committed separator the region is silent — nothing, including
		// the file-path fallback, leaks into a freeform tail. `splitHead` reads
		// the committed tokens here: the token under the cursor is excluded, so
		// an uncommitted `--` there is still a flag token being typed and the
		// popup keeps offering flags.
		const { words, flagTokens, help, sepAt } = splitHead(committed, tail);
		if (sepAt !== -1) return null;
		// A committed `--help` token ends every route: the router never runs a
		// rule past one, so no continuation reaches `run`. The check reads the
		// head's tokens only — a `--help` inside a committed tail is tail data
		// and never reaches this classification.
		if (help) return null;
		const candidates = await walkLevel(
			rootLevel(command),
			words,
			flagTokens,
			partialText(prefix, tail),
			suppliers,
			reserved,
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
	reserved: ReadonlySet<string>,
): Promise<CompletionCandidate[]> {
	if (words[0] === undefined) {
		return contestedCandidates(level, flagTokens, partial, suppliers, reserved);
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
			reserved,
		);
	}
	return leafCandidates(
		settled.level,
		settled.rule,
		settled.payload,
		flagTokens,
		partial,
		suppliers,
		reserved,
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
	reserved: ReadonlySet<string>,
): Promise<CompletionCandidate[]> {
	// A word-prefix rule whose glyph the partial token has reached is
	// selected — `claim`'s own glyph test — so the position is that rule's
	// subject slot: the supplier sees the glyph-stripped partial (empty at
	// the bare glyph) and its values re-add the glyph; a supplier-less rule
	// completes nothing past it. A selector word starting with a sibling
	// prefix is rejected at declaration (validate.ts), so no vocabulary can be
	// masked by this early return.
	for (const rule of level.command.rules) {
		if (selectsByPrefix(rule, partial)) {
			if (!acceptsFlags(rule, flagTokens)) return helpOnly(partial);
			return supplierCandidates(
				suppliers,
				joinRoute(level.path, rule.id),
				partial.slice(rule.match.prefix.length),
				supplierSlot(0, [], flagTokens, rule.slots?.[0]),
				(word) => acceptsWord(rule, [], word, reserved),
				rule.match.prefix,
			);
		}
	}
	const candidates: CompletionCandidate[] = [];
	for (const rule of level.command.rules) {
		if (rule.match.kind === "words") {
			if (
				rule.match.word.startsWith(partial) &&
				acceptsFlags(claimerOf(rule), flagTokens)
			) {
				candidates.push({ word: rule.match.word });
			}
		} else if (
			rule.match.kind === "word-prefix" &&
			rule.match.prefix.startsWith(partial) &&
			acceptsFlags(rule, flagTokens)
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
	if (fallback !== undefined && acceptsFlags(fallback, flagTokens)) {
		candidates.push(
			...(await supplierCandidates(
				suppliers,
				joinRoute(level.path, fallback.id),
				partial,
				{ position: 0, words: [], flags: flagTokens },
				(word) => acceptsWord(fallback, [], word, reserved),
			)),
		);
	}
	const bare = bareRule(level.command);
	if (bare !== undefined && acceptsFlags(bare, flagTokens)) {
		for (const candidate of ruleFlagCandidates(bare.flags)) {
			if (candidate.word.startsWith(partial)) candidates.push(candidate);
		}
	}
	candidates.push(...helpOnly(partial));
	return candidates;
}

/** Candidates at a rule the committed words own: the choice slot's options
 * at the closed verb slot, the rule's declared flags at any position, and
 * `--help`. The run-a-rule verdict comes from `verdict` — the same judgment
 * the router applies, in the same order: a dead state offers `--help` alone
 * (a pending state with rejected flags is dead — no continuation removes a
 * committed token), a live pending one stays typeable. */
async function leafCandidates(
	level: Level,
	rule: Rule,
	payload: string[],
	flagTokens: string[],
	partial: string,
	suppliers: SupplierMap | undefined,
	reserved: ReadonlySet<string>,
): Promise<CompletionCandidate[]> {
	const verdicted = verdict(rule, payload, flagTokens, reserved);
	if (verdicted.kind === "dead") return helpOnly(partial);

	const candidates: CompletionCandidate[] = [];
	const room = positionalRoom(rule);
	const position = payload.length;
	const choice = choiceSlot(rule);
	if (position < room) {
		if (choice !== undefined && position === choice.index) {
			// The closed verb slot: every option word the offer test accepts.
			for (const word of choice.slot.options) {
				if (
					word.startsWith(partial) &&
					acceptsWord(rule, payload, word, reserved)
				) {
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
					supplierSlot(
						verdicted.args.length,
						verdicted.args,
						flagTokens,
						rule.slots?.[position],
					),
					(word) => acceptsWord(rule, payload, word, reserved),
				)),
			);
		}
	}
	for (const candidate of ruleFlagCandidates(rule.flags)) {
		if (candidate.word.startsWith(partial)) candidates.push(candidate);
	}
	candidates.push(...helpOnly(partial));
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

/** A supplier's slot literal; `name` is omitted when the filled position
 * reads no word slot — only word slots carry names, and under
 * `exactOptionalPropertyTypes` it must never be passed as `undefined`. */
function supplierSlot(
	position: number,
	words: readonly string[],
	flags: readonly string[],
	slot: Slot | undefined,
): CompletionSlot {
	const name = slot?.kind === "word" ? slot.name : undefined;
	return name === undefined
		? { position, words, flags }
		: { position, words, flags, name };
}

/** A dead prefix completes nothing; `--help` alone stays live there — it is
 * the router's own vocabulary, answered before every check. */
function helpOnly(partial: string): CompletionCandidate[] {
	return "--help".startsWith(partial) ? [{ word: "--help" }] : [];
}

/** Consults one supplier by leaf-rule path — the supplier contract (throw,
 * empty, filtering) is README's Command argument completions section —
 * re-adding the word-prefix glyph in front first (the rule's subject token),
 * so a subject value like
 * `--quartz` survives as the addressable `+--quartz`. `keep` is the caller's
 * offer test for the slot being completed (`acceptsWord`), keyed on the
 * slot — judging the finished candidate would miss the glyph and
 * over-filter. */
async function supplierCandidates(
	suppliers: SupplierMap | undefined,
	path: string,
	partial: string,
	slot: CompletionSlot,
	keep: (word: string) => boolean,
	glyph?: string,
): Promise<CompletionCandidate[]> {
	const supplier = suppliers?.[path];
	if (supplier === undefined) return [];
	try {
		const supplied = await supplier(partial, slot);
		return (
			supplied
				.filter((word) => word !== "")
				.filter(keep)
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
