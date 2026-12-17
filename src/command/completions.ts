/**
 * The argument-completion walker: walks the committed words down the levels
 * with the shared run-a-rule verdict (`verdict`) and answers the position the
 * partial token would fill; `emit.ts` assembles each candidate into the value
 * pi splices over the prefix.
 */

import type { AutocompleteItem } from "@earendil-works/pi-tui";
import { scan, unescape, type ScanTail } from "../internal/parse.ts";
import { splitHead } from "./line.ts";
import { joinRoute } from "./paths.ts";
import { acceptsFlags, flagCandidates, flagNamesOf } from "./flags.ts";
import { acceptsWord, reservedLiterals, verdict } from "./judge.ts";
import {
	choicesOf,
	classifyOption,
	glyphOptionOf,
	slotsOf,
	type ChoiceOption,
	type ChoiceSlot,
	type Command,
	type FlagEntry,
	type Rule,
	type Slot,
} from "./spec.ts";
import type { CommandPaths } from "./paths.ts";
import {
	bareRule,
	claimedEarlier,
	claimerOf,
	fallbackRule,
	rootLevel,
	selectsByPrefix,
	settle,
	type Level,
} from "./matching.ts";
import { emitCandidates, type CompletionCandidate } from "./emit.ts";

/** What a supplier sees for the free-form slot being completed — the fields'
 * semantics at each kind of call are the root README's Suppliers section.
 * `name` and `option` are omitted, never `undefined`: a call that answers no
 * word slot or no choice option leaves the field out, and the contested
 * fallback call carries neither — no slot identity is settled while the
 * position is still contested. */
export type CompletionSlot = {
	position: number;
	words: readonly string[];
	flags: readonly string[];
	/** The declared word slot's name, when the filled position reads one. */
	name?: string;
	/** The choice option this call answers — a free or glyph option's `name` —
	 * when the filled position is a choice slot with supplied values; a fixed
	 * word is the spec's own vocabulary and never reaches a supplier. */
	option?: string;
};

/** One supplier's signature: the partial text under the cursor and the slot
 * it fills, answered with candidate words — directly or as a Promise. */
export type CompletionSupplier = (
	partial: string,
	slot: CompletionSlot,
) => readonly string[] | Promise<readonly string[]>;

/** Candidate lists for free-form slots, keyed by leaf-rule path — the same
 * identity the `Handlers` record uses, so a typo'd key in an inline literal
 * is a compile error (excess-property check); wire inline literals. The
 * supplier contract — what `partial` carries, the wrapping and drops, the
 * lifecycle — is the root README's Suppliers section; a path absent from the
 * map completes nothing at its free-form positions. */
export type CompletionSuppliers<C extends Command> = Partial<
	Record<CommandPaths<C>, CompletionSupplier>
>;

/** The supplier map as the runtime path lookup reads it: keyed by leaf-rule
 * path strings. The compile-time key guarantee lives at the wiring site's
 * inline literal (`CompletionSuppliers<typeof spec>`); inside the walker the
 * lookup is inherently string-keyed. */
type SupplierMap = CompletionSuppliers<Command>;

/** The walker's registration-time context, fixed when the command is wired:
 * the supplier map and the reserved vocabulary. */
type Walk = {
	suppliers: SupplierMap | undefined;
	reserved: ReadonlySet<string>;
};

/** The walker's per-keystroke position: the carried flag tokens and the
 * partial text under the cursor, both fixed for one `argumentCompletions`
 * call. A helper answering a derived region takes the stripped text as its
 * own `partial` argument instead of a rebuilt record. */
type Keystroke = {
	flagTokens: readonly string[];
	partial: string;
};

/**
 * The argument-completion callback for pi's `/command` machinery, derived
 * from the spec — no per-command completion code. The splice-over-the-prefix
 * contract is the root README's Command argument completions section; the
 * walk applies `route`'s positional logic, so the popup never offers a line
 * the router can never accept, and a dead prefix offers nothing but
 * `--help`.
 */
export function argumentCompletions<C extends Command>(
	command: C,
	suppliers?: CompletionSuppliers<C>,
): (prefix: string) => Promise<AutocompleteItem[] | null> {
	const walk: Walk = { suppliers, reserved: reservedLiterals(command) };
	return async (prefix: string) => {
		const { committed, tail } = scan(prefix);
		// Past a committed separator the region is silent — nothing, including
		// the file-path fallback, leaks into a freeform tail. `splitHead` reads
		// the committed tokens here: the token under the cursor is excluded, so
		// an uncommitted `--` there is still a flag token being typed and the
		// popup keeps offering flags.
		const { words, flagTokens, help, sep } = splitHead(committed, tail);
		if (sep !== undefined) return null;
		// A committed `--help` token ends every route: the router never runs a
		// rule past one, so no continuation reaches `run`. The check reads the
		// head's tokens only — a `--help` inside a committed tail is tail data
		// and never reaches this classification.
		if (help) return null;
		const pos: Keystroke = { flagTokens, partial: partialText(prefix, tail) };
		const candidates = await walkLevel(rootLevel(command), words, pos, walk);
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
	pos: Keystroke,
	walk: Walk,
): Promise<CompletionCandidate[]> {
	if (words[0] === undefined) {
		return contestedCandidates(level, pos, walk);
	}
	// Help is already retired: a committed `--help` token ended the walk
	// before any level was entered, so `claim`'s help deferral never fires.
	const settled = settle(level, words, false);
	if (settled === undefined) {
		// No selector matches the committed words and no fallback takes them:
		// the level's epilogue answers unknown-input, and no continuation
		// repairs it.
		return helpOnly(pos.partial);
	}
	if (settled.kind === "sub") {
		return walkLevel(settled.level, settled.payload, pos, walk);
	}
	return leafCandidates(
		settled.level,
		settled.rule,
		settled.payload,
		pos,
		walk,
	);
}

/** The shared glyph invariant — a `word-prefix` rule's prefix and a choice
 * glyph option's glyph read the same: the bare glyph is a candidate only
 * while the partial is a strict prefix of it (this function, the offer
 * half), and the supplier is first consulted once the glyph is completely
 * typed, the stripped partial, empty exactly at the bare glyph
 * (`glyphOptionOf`, the supplier half). */
function typingGlyph(glyph: string, partial: string): boolean {
	return glyph.startsWith(partial) && partial !== glyph;
}

/** Candidates at a contested position — the level's first word, committed
 * empty here: every selector word in declaration order, a word-prefix glyph
 * while it is still being typed, the match choice's offers, the fallback
 * supplier's values, the bare rule's declared flags, and `--help` last. Each
 * candidate is gated by the rule that would claim it — committing it must
 * keep the line routable, since no continuation removes a committed token;
 * with every source gated off, `--help` alone remains. */
async function contestedCandidates(
	level: Level,
	pos: Keystroke,
	walk: Walk,
): Promise<CompletionCandidate[]> {
	const { flagTokens, partial } = pos;
	const { suppliers, reserved } = walk;
	// A rule whose glyph the partial token has reached owns the position and
	// is answered through its supplier alone (`selectsByPrefix`/`glyphOptionOf`,
	// the shared glyph invariant's supplier half); the early return also keeps
	// the level's fallback supplier silent here — the glyph owner's values are
	// the only data offered at its own partial. No vocabulary can be masked:
	// selector/prefix/glyph overlaps are refused at declaration (`assertSpec`).
	for (const rule of level.command.rules) {
		if (selectsByPrefix(rule, partial)) {
			if (!acceptsFlags(rule, flagTokens)) return helpOnly(partial);
			return supplierCandidates(
				suppliers,
				joinRoute(level.path, rule.id),
				partial.slice(rule.match.prefix.length),
				supplierSlot(0, [], flagTokens, slotsOf(rule)[0]),
				(word) => acceptsWord(rule, 0, word, reserved),
				rule.match.prefix,
			);
		}
		if (rule.match.kind === "choice") {
			const glyph = glyphOptionOf(partial, rule.match.options);
			if (glyph !== undefined) {
				if (!acceptsFlags(rule, flagTokens)) return helpOnly(partial);
				return supplierCandidates(
					suppliers,
					joinRoute(level.path, rule.id),
					glyph.rest,
					supplierSlot(0, [], flagTokens, undefined, glyph.option.name),
					(word) => acceptsWord(rule, 0, glyph.option.glyph + word, reserved),
					glyph.option.glyph,
				);
			}
		}
	}
	const candidates: CompletionCandidate[] = [];
	// A value offered for a later rule's option — or for the level's fallback
	// supplier — must avoid every earlier rule's first-token claim, or the
	// popup offers exactly what first-claim routing refuses to accept.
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
			typingGlyph(rule.match.prefix, partial) &&
			acceptsFlags(rule, flagTokens)
		) {
			// The bare glyph ends the token with no trailing space — the user
			// keeps typing the subject in the same token.
			candidates.push({ word: rule.match.prefix, openEnded: true });
		} else if (rule.match.kind === "choice" && acceptsFlags(rule, flagTokens)) {
			// The match kind is decided above, so the first choice pair is the
			// match form's (`choicesOf` materializes it at index 0).
			const matchChoice = choicesOf(rule)[0];
			if (matchChoice !== undefined) {
				// The match choice's offers stand beside the sibling selectors':
				// the fixed words as selector words are, the glyph as a prefix glyph
				// is, and the free and glyph options' supplied values through the
				// rule's supplier, filtered by the earlier claims.
				candidates.push(
					...(await choiceCandidates(
						rule,
						matchChoice,
						[],
						pos,
						walk,
						joinRoute(level.path, rule.id),
						(word) => !claimedEarlier(level, rule, word),
					)),
				);
			}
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
				(word) =>
					acceptsWord(fallback, 0, word, reserved) &&
					!claimedEarlier(level, fallback, word),
			)),
		);
	}
	const bare = bareRule(level.command);
	// Flags need the bare rule's acceptance; `--help` is offered regardless.
	appendFlagsAndHelp(
		candidates,
		bare !== undefined && acceptsFlags(bare, flagTokens)
			? bare.flags
			: undefined,
		flagTokens,
		partial,
	);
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
	pos: Keystroke,
	walk: Walk,
): Promise<CompletionCandidate[]> {
	const { flagTokens, partial } = pos;
	const { suppliers, reserved } = walk;
	const verdicted = verdict(rule, payload, flagTokens, reserved);
	if (verdicted.kind === "dead") return helpOnly(partial);

	const candidates: CompletionCandidate[] = [];
	const room = slotsOf(rule).length;
	const position = payload.length;
	const choice = choicesOf(rule).find((entry) => entry.index === position);
	if (position < room) {
		if (choice !== undefined) {
			candidates.push(
				...(await choiceCandidates(
					rule,
					choice,
					verdicted.args,
					pos,
					walk,
					joinRoute(level.path, rule.id),
				)),
			);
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
						slotsOf(rule)[position],
					),
					(word) => acceptsWord(rule, payload.length, word, reserved),
				)),
			);
		}
	}
	appendFlagsAndHelp(candidates, rule.flags, flagTokens, partial);
	return candidates;
}

/** The offers at a choice position: every option's values the offer test
 * accepts, in declared order, under the shared glyph invariant — the call
 * protocol is the reference's Completion mechanics section. A free-option value
 * another option would claim — one equal to a fixed word or beginning with a
 * choice glyph — is not offered, so the popup offers exactly what the router
 * accepts; `guard`, when passed, additionally drops a free-option value (the
 * contested-position filter), and glyph-option values need no guard, since
 * every glyph/sibling overlap is refused at declaration. */
async function choiceCandidates(
	rule: Rule,
	choice: { index: number; slot: ChoiceSlot },
	args: readonly string[],
	pos: Keystroke,
	walk: Walk,
	path: string,
	guard?: (word: string) => boolean,
): Promise<CompletionCandidate[]> {
	const { flagTokens, partial } = pos;
	const { suppliers, reserved } = walk;
	const candidates: CompletionCandidate[] = [];
	const { options } = choice.slot;
	// The choice's already-filled values — the supplier slot's prefix and the
	// claim filter's baseline; `acceptsWord` reads the position alone.
	const committed = args.slice(0, choice.index);
	for (const option of options) {
		if (option.kind === "fixed") {
			if (
				option.word.startsWith(partial) &&
				acceptsWord(rule, choice.index, option.word, reserved)
			) {
				candidates.push({ word: option.word });
			}
		} else if (
			option.kind === "glyph" &&
			typingGlyph(option.glyph, partial) &&
			acceptsWord(rule, choice.index, option.glyph, reserved)
		) {
			candidates.push({ word: option.glyph, openEnded: true });
		}
	}
	// A free-option value another option would claim is dropped before the
	// offer test: the classification fills the fixed word or the glyph option
	// first, so offering it "for" the free option would misname its fill.
	const claimed = (word: string): boolean => {
		const filled = classifyOption(word, options);
		return filled !== undefined && filled.option.kind !== "free";
	};
	const call = async (
		option: Extract<ChoiceOption, { kind: "free" | "glyph" }>,
		callPartial: string,
		glyph?: string,
	): Promise<CompletionCandidate[]> =>
		supplierCandidates(
			suppliers,
			path,
			callPartial,
			supplierSlot(choice.index, committed, flagTokens, undefined, option.name),
			// A glyph option's keep judges the finished token — the glyph the
			// assembly re-adds is part of the value the router classifies.
			glyph === undefined
				? (word) =>
						acceptsWord(rule, choice.index, word, reserved) &&
						!claimed(word) &&
						(guard?.(word) ?? true)
				: (word) => acceptsWord(rule, choice.index, glyph + word, reserved),
			glyph,
		);
	// The shared glyph invariant's supplier half (`glyphOptionOf`): the glyph
	// option owning the partial answers through its supplier, otherwise the
	// free option's is consulted at every partial that does not begin with a
	// glyph, the empty one included.
	const partialGlyph = glyphOptionOf(partial, options);
	if (partialGlyph !== undefined) {
		candidates.push(
			...(await call(
				partialGlyph.option,
				partialGlyph.rest,
				partialGlyph.option.glyph,
			)),
		);
	} else {
		const free = options.find(
			(option): option is Extract<ChoiceOption, { kind: "free" }> =>
				option.kind === "free",
		);
		if (free !== undefined) candidates.push(...(await call(free, partial)));
	}
	return candidates;
}

/** A supplier's slot literal; `name` is omitted when the filled position
 * reads no word slot — only word slots carry names — and `option` is present
 * only on a choice option's call; under `exactOptionalPropertyTypes` an
 * absent field is omitted, never passed as `undefined`. */
function supplierSlot(
	position: number,
	words: readonly string[],
	flags: readonly string[],
	slot: Slot | undefined,
	option?: string,
): CompletionSlot {
	if (option !== undefined) return { position, words, flags, option };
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

/** The walkers' shared tail: the rule's own flag candidates that extend the
 * partial, then `--help`. */
function appendFlagsAndHelp(
	candidates: CompletionCandidate[],
	flags: readonly FlagEntry[] | undefined,
	flagTokens: readonly string[],
	partial: string,
): void {
	for (const candidate of flagCandidates(flags, flagNamesOf(flagTokens))) {
		if (candidate.word.startsWith(partial)) candidates.push(candidate);
	}
	candidates.push(...helpOnly(partial));
}

/** Consults one supplier by leaf-rule path — the supplier contract (throw,
 * empty, filtering) is the root README's Command argument completions
 * section — re-adding the word-prefix glyph in front first (the rule's
 * subject token), so a subject value like `--quartz` survives as the
 * addressable `+--quartz`. `keep` is the caller's offer test for the slot
 * being completed (`acceptsWord`), keyed on the slot — judging the finished
 * candidate would miss the glyph and over-filter. */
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
