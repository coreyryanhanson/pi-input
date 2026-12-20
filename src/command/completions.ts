/**
 * The argument-completion walker: walks committed words down the levels with
 * the shared verdict and answers the position the partial token would fill.
 * `emit.ts` assembles each candidate into the value pi splices over the prefix.
 */

import type { AutocompleteItem } from "@earendil-works/pi-tui";
import { scan, unescape, type ScanTail } from "../internal/parse.ts";
import { isFlagNamespace, splitHead } from "./line.ts";
import { joinRoute } from "./paths.ts";
import { acceptsFlags, flagNameOf, setClash } from "./flags.ts";
import { acceptsWord, reservedVocabulary, verdict } from "./judge.ts";
import {
	choicesOf,
	claimsFixedOrGlyph,
	flagsOf,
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
	claimedBySibling,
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
 * word slot or no choice option leaves the field out. */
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
	const walk: Walk = { suppliers, reserved: reservedVocabulary(command) };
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
 * semantics — own claims before absorption; declaration order never affects
 * routing — and returns the candidates for the position the partial token
 * would fill. The partial commits nothing, so every decision here reads the
 * committed words alone; descending into a sub carries the flag tokens
 * through, as the router does. */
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
 * empty here: every rule's closed vocabulary in declaration order (selector
 * words and a match choice's fixed words), then the open-ended glyph rows in
 * declaration order (a word-prefix glyph while it is still being typed and a
 * match choice's bare glyph row), then the absorber's supplied values, the
 * bare rule's declared flags, and `--help` last. An absorber's values are a
 * separate phase — a fallback's words or a free-carrying choice's free-option
 * values, whichever the level declares — so they follow every rule's own
 * vocabulary regardless of where the absorber sits. Each candidate is gated by
 * the rule that would claim it — committing it must keep the line routable,
 * since no continuation removes a committed token; with every source gated
 * off, `--help` alone remains. */
async function contestedCandidates(
	level: Level,
	pos: Keystroke,
	walk: Walk,
): Promise<CompletionCandidate[]> {
	const { flagTokens, partial } = pos;
	const { suppliers, reserved } = walk;
	const bare = bareRule(level.command);
	// Flags need the bare rule's acceptance; `--help` is offered regardless.
	const flags =
		bare !== undefined && acceptsFlags(bare, flagTokens)
			? bare.flags
			: undefined;
	// A `--`-prefixed partial is the engine's flag/help namespace: no spec
	// word or glyph may claim it, and supplier `--` words are dropped, so only
	// flags and `--help` can answer it.
	if (isFlagNamespace(partial)) {
		const candidates: CompletionCandidate[] = [];
		appendFlagsAndHelp(candidates, flags, flagTokens, partial);
		return candidates;
	}
	const glyphOffers = async (
		rule: Rule,
		stripped: string,
		slot: CompletionSlot,
		glyph: string,
	): Promise<CompletionCandidate[]> =>
		acceptsFlags(rule, flagTokens)
			? await supplierCandidates(
					suppliers,
					joinRoute(level.path, rule.id),
					stripped,
					slot,
					(word) => acceptsWord(rule, 0, word, reserved),
					glyph,
				)
			: [];
	// A rule whose glyph the payload partial has reached owns the position and
	// is answered through its supplier, not sibling vocabulary or absorbers
	// (`selectsByPrefix`/`glyphOptionOf`, the shared glyph invariant's supplier
	// half). No vocabulary can be masked: selector/prefix/glyph overlaps are
	// refused at declaration (`assertSpec`), and `--`-prefixed partials took
	// the engine path above. Flags and `--help` still close the list, since a
	// single-dash prefix or glyph's partial is also a prefix of every flag.
	for (const rule of level.command.rules) {
		if (selectsByPrefix(rule, partial)) {
			const candidates = await glyphOffers(
				rule,
				partial.slice(rule.match.prefix.length),
				supplierSlot(0, [], flagTokens, slotsOf(rule)[0]),
				rule.match.prefix,
			);
			appendFlagsAndHelp(candidates, flags, flagTokens, partial);
			return candidates;
		}
		if (rule.match.kind === "choice") {
			const glyph = glyphOptionOf(partial, rule.match.options);
			if (glyph !== undefined) {
				const candidates = await glyphOffers(
					rule,
					glyph.rest,
					supplierSlot(0, [], flagTokens, undefined, glyph.option.name),
					glyph.option.glyph,
				);
				appendFlagsAndHelp(candidates, flags, flagTokens, partial);
				return candidates;
			}
		}
	}
	const candidates: CompletionCandidate[] = [];
	const glyphs: CompletionCandidate[] = [];
	// A value offered for a choice's free option — or for the level's fallback
	// supplier — must avoid every sibling's own first-token claim, at any
	// position: an own claim wins the token the absorber would otherwise
	// fill, so the popup would offer what routing refuses.
	let absorber:
		| { rule: Rule; choice: { index: number; slot: ChoiceSlot } }
		| undefined;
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
			glyphs.push({ word: rule.match.prefix, openEnded: true });
		} else if (rule.match.kind === "choice" && acceptsFlags(rule, flagTokens)) {
			// The match kind is decided above, so the first choice pair is the
			// match form's (`choicesOf` materializes it at index 0).
			const matchChoice = choicesOf(rule)[0];
			if (matchChoice !== undefined) {
				// The match choice's fixed words stand beside the sibling selectors'
				// and its bare glyph joins the glyph rows below. Its free option is
				// the level's absorber, so its supplied values wait for the absorber
				// phase below.
				for (const candidate of choiceVocabularyCandidates(
					rule,
					matchChoice,
					pos,
					walk,
				)) {
					(candidate.openEnded === true ? glyphs : candidates).push(candidate);
				}
				if (matchChoice.slot.options.some((option) => option.kind === "free")) {
					absorber = { rule, choice: matchChoice };
				}
			}
		}
	}
	// The open-ended glyph rows join after every rule's closed vocabulary and
	// before the absorber's supplied values, flags and `--help`.
	candidates.push(...glyphs);
	// The absorber's supplied values join after every rule's own vocabulary,
	// before flags and `--help`; validation permits only one absorber per level.
	if (absorber !== undefined) {
		candidates.push(
			...(await choiceSupplierCandidates(
				absorber.rule,
				absorber.choice,
				[],
				pos,
				walk,
				joinRoute(level.path, absorber.rule.id),
				(word) => !claimedBySibling(level, absorber.rule, word),
			)),
		);
	}
	// The fallback absorber's supplied values join the same absorber phase,
	// before flags and `--help`; validation forbids it beside a free-carrying
	// choice.
	const fallback = fallbackRule(level.command);
	if (fallback !== undefined && acceptsFlags(fallback, flagTokens)) {
		candidates.push(
			...(await supplierCandidates(
				suppliers,
				joinRoute(level.path, fallback.id),
				partial,
				supplierSlot(0, [], flagTokens, slotsOf(fallback)[0]),
				(word) =>
					acceptsWord(fallback, 0, word, reserved) &&
					!claimedBySibling(level, fallback, word),
			)),
		);
	}
	appendFlagsAndHelp(candidates, flags, flagTokens, partial);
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
	// A `--`-prefixed partial is the engine's flag/help namespace: no positional
	// word, glyph, or supplier answer can match it, so only flags and `--help`
	// are offered.
	if (isFlagNamespace(partial)) {
		const candidates: CompletionCandidate[] = [];
		appendFlagsAndHelp(candidates, rule.flags, flagTokens, partial);
		return candidates;
	}

	const candidates: CompletionCandidate[] = [];
	const room = slotsOf(rule).length;
	const position = verdicted.args.length;
	const choice = choicesOf(rule).find((entry) => entry.index === position);
	if (position < room) {
		if (choice !== undefined) {
			candidates.push(...choiceVocabularyCandidates(rule, choice, pos, walk));
			candidates.push(
				...(await choiceSupplierCandidates(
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
						position,
						verdicted.args,
						flagTokens,
						slotsOf(rule)[position],
					),
					(word) => acceptsWord(rule, position, word, reserved),
				)),
			);
		}
	}
	appendFlagsAndHelp(candidates, rule.flags, flagTokens, partial);
	return candidates;
}

/** The spec-vocabulary offers at a choice position: every option's fixed word
 * the offer test accepts, then every bare glyph row, each in declared order
 * under the shared glyph invariant. Supplied values are the separate supplier
 * phase. */
function choiceVocabularyCandidates(
	rule: Rule,
	choice: { index: number; slot: ChoiceSlot },
	pos: Keystroke,
	walk: Walk,
): CompletionCandidate[] {
	const { partial } = pos;
	const { reserved } = walk;
	const candidates: CompletionCandidate[] = [];
	const glyphs: CompletionCandidate[] = [];
	for (const option of choice.slot.options) {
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
			glyphs.push({ word: option.glyph, openEnded: true });
		}
	}
	candidates.push(...glyphs);
	return candidates;
}

/** The supplied values at a choice position — the call protocol is the
 * reference's Completion mechanics section. A free-option value another option
 * would claim — one equal to a fixed word or beginning with a choice glyph —
 * is not offered, so the popup offers exactly what the router accepts;
 * `guard`, when passed, additionally drops a free-option value (the
 * contested-position filter), and glyph-option values need no guard, since
 * every glyph/sibling overlap is refused at declaration. */
async function choiceSupplierCandidates(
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
	const { options } = choice.slot;
	// The choice's already-filled values — the supplier slot's prefix and the
	// claim filter's baseline; `acceptsWord` reads the position alone.
	const committed = args.slice(0, choice.index);
	// A free-option value another option would claim is dropped before the
	// offer test: the classification fills the fixed word or the glyph option
	// first, so offering it "for" the free option would misname its fill.
	const claimed = (word: string): boolean => claimsFixedOrGlyph(word, options);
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
			// supplierCandidates prepends the glyph before `keep`; the free-option
			// checks apply only to unprefixed values.
			glyph === undefined
				? (word) =>
						acceptsWord(rule, choice.index, word, reserved) &&
						!claimed(word) &&
						(guard?.(word) ?? true)
				: (word) => acceptsWord(rule, choice.index, word, reserved),
			glyph,
		);
	// The shared glyph invariant's supplier half (`glyphOptionOf`): the glyph
	// option owning the partial answers through its supplier, otherwise the
	// free option's is consulted at every partial that does not begin with a
	// glyph, the empty one included.
	const partialGlyph = glyphOptionOf(partial, options);
	if (partialGlyph !== undefined) {
		return call(
			partialGlyph.option,
			partialGlyph.rest,
			partialGlyph.option.glyph,
		);
	}
	const free = options.find(
		(option): option is Extract<ChoiceOption, { kind: "free" }> =>
			option.kind === "free",
	);
	return free !== undefined ? call(free, partial) : [];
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

/** The names the raw flag tokens carry (`--a=b` names `a`) — the committed
 * names the offer suppression reads. */
function flagNamesOf(flagTokens: readonly string[]): Set<string> {
	const names = new Set<string>();
	for (const token of flagTokens) {
		names.add(flagNameOf(token));
	}
	return names;
}

/** The rule's declared flags as candidates, entries in declared order: bools
 * as `--name`, value flags as `--name=` — pi's grammar has no space-separated
 * flag values, so the `=` is mandatory and the candidate ends at it,
 * mid-token. A flag that another committed member of its exclusive set would
 * make refused is not offered; the rule's other candidates are unaffected —
 * the same flag again is no conflict, so a committed member stays offered. */
function flagCandidates(
	flags: readonly FlagEntry[] | undefined,
	committed: ReadonlySet<string>,
): CompletionCandidate[] {
	if (flags === undefined) return [];
	const candidates: CompletionCandidate[] = [];
	for (const entry of flags) {
		const members = flagsOf(entry);
		for (const flag of members) {
			if (
				entry.kind === "set" &&
				setClash(entry, committed).some((name) => name !== flag.name)
			) {
				continue;
			}
			candidates.push(
				flag.kind === "bool"
					? { word: `--${flag.name}` }
					: { word: `--${flag.name}=`, openEnded: true },
			);
		}
	}
	return candidates;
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
		if (
			candidate.word.startsWith(partial) &&
			!(candidate.openEnded === true && candidate.word === partial)
		) {
			candidates.push(candidate);
		}
	}
	candidates.push(...helpOnly(partial));
}

/** Consults one supplier by leaf-rule path — the supplier contract (throw,
 * empty, filtering) is the root README's Command argument completions
 * section — re-adding the word-prefix glyph in front first (the rule's
 * subject token), so a subject value like `--quartz` survives as the
 * addressable `+--quartz`. `keep` is the caller's offer test over the
 * finished token (`acceptsWord`), glyph included. */
async function supplierCandidates(
	suppliers: SupplierMap | undefined,
	path: string,
	partial: string,
	slot: CompletionSlot,
	keep: (token: string) => boolean,
	glyph?: string,
): Promise<CompletionCandidate[]> {
	const supplier = suppliers?.[path];
	if (supplier === undefined) return [];
	try {
		const supplied = await supplier(partial, slot);
		return (
			supplied
				.filter((word) => word !== "")
				.map((word) => (glyph === undefined ? word : glyph + word))
				.filter(keep)
				// The router's own classification test, applied to the emitted
				// token: a `--` prefix makes the position unaddressable.
				.filter((word) => !word.startsWith("--"))
				.map((word) => ({ word }))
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
