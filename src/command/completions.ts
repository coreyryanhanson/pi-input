/**
 * The argument-completion walker: walks the committed words down the levels
 * with the shared run-a-rule verdict (`verdict`) and answers the position the
 * partial token would fill; `emit.ts` assembles each candidate into the value
 * pi splices over the prefix.
 */

import type { AutocompleteItem } from "@earendil-works/pi-tui";
import { scan, unescape, type ScanTail } from "./parse.ts";
import { splitHead } from "./line.ts";
import { joinRoute } from "./paths.ts";
import { reservedLiterals } from "./matching.ts";
import {
	choicesOf,
	classifyOption,
	flagsOf,
	glyphOptionOf,
	positionalRoom,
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
	acceptsFlags,
	acceptsWord,
	bareRule,
	claimerOf,
	claimsToken,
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
	/** The choice option this call answers, when the filled position is a
	 * choice slot and the option takes supplied values — a free or glyph
	 * option, named by the option's `name`. A fixed word is the spec's own
	 * vocabulary and never reaches a supplier; every call that answers no
	 * choice option — a plain word slot's, a contested fallback's, a
	 * word-prefix subject's — omits the field, never passes `undefined`. */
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
	// completes nothing past it. The same early return answers a match
	// choice whose glyph the partial has reached: that glyph option owns the
	// position, its supplier sees the stripped partial and its values re-add
	// the glyph. A selector word starting with a sibling prefix, a selector
	// word beginning with a match-choice glyph, and any overlap between a
	// match-choice glyph and a sibling prefix or match-choice option are
	// rejected at declaration, so no vocabulary can be masked by these early
	// returns.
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
	// supplier — must avoid every earlier rule's first-token claim —
	// first-claim routing would hand the token to the earlier rule, and the
	// popup offers exactly what the router accepts.
	const claimedEarlier = (mine: Rule, word: string): boolean => {
		for (const rule of level.command.rules) {
			if (rule === mine) return false;
			if (claimsToken(rule, word)) return true;
		}
		return false;
	};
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
						flagTokens,
						partial,
						suppliers,
						reserved,
						joinRoute(level.path, rule.id),
						(word) => !claimedEarlier(rule, word),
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
					!claimedEarlier(fallback, word),
			)),
		);
	}
	const bare = bareRule(level.command);
	if (bare !== undefined && acceptsFlags(bare, flagTokens)) {
		for (const candidate of ruleFlagCandidates(
			bare.flags,
			committedFlagNames(flagTokens),
		)) {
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
	const choice = choicesOf(rule).find((entry) => entry.index === position);
	if (position < room) {
		if (choice !== undefined) {
			candidates.push(
				...(await choiceCandidates(
					rule,
					choice,
					verdicted.args,
					flagTokens,
					partial,
					suppliers,
					reserved,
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
	for (const candidate of ruleFlagCandidates(
		rule.flags,
		committedFlagNames(flagTokens),
	)) {
		if (candidate.word.startsWith(partial)) candidates.push(candidate);
	}
	candidates.push(...helpOnly(partial));
	return candidates;
}

/** The offers at a choice position: every option's values the offer test
 * accepts, in declared order — the fixed words from the spec (never from the
 * supplier), a glyph option's bare glyph as a candidate that does not end the
 * token, and the free and glyph options' supplied values from the rule's
 * supplier, consulted by the partial token's state: empty, once per free and
 * glyph option in declared order; beginning with one of the choice's glyphs,
 * that glyph option alone, answered the partial stripped of its glyph; any
 * other partial word, the free option alone — a glyph option's values carry
 * the glyph in front, so no other partial can match them. Each call names
 * the option it answers in `option`, sees the words committed before the
 * choice as the handler will receive them; an option the supplier answers
 * with nothing offers nothing. The library re-adds a glyph option's glyph in front
 * of the values it supplies before the offer test judges them, so the test
 * sees the value as typed; a free-option value another option would claim —
 * one equal to a fixed word or beginning with a choice glyph fills that
 * option, not the free one — is not offered, so the popup offers exactly
 * what the router accepts. `guard`, when passed, additionally drops a
 * free-option value — the completion walker's contested-position filter,
 * which refuses a supplied value an earlier sibling's match would claim
 * first; glyph-option values need no guard, since every overlap between a
 * match-choice glyph and a sibling's first-token claim is refused at
 * declaration. */
async function choiceCandidates(
	rule: Rule,
	choice: { index: number; slot: ChoiceSlot },
	args: readonly string[],
	flagTokens: readonly string[],
	partial: string,
	suppliers: SupplierMap | undefined,
	reserved: ReadonlySet<string>,
	path: string,
	guard?: (word: string) => boolean,
): Promise<CompletionCandidate[]> {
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
			option.glyph.startsWith(partial) &&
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
	if (partial === "") {
		for (const option of options) {
			if (option.kind === "free") {
				candidates.push(...(await call(option, "")));
			} else if (option.kind === "glyph") {
				candidates.push(...(await call(option, "", option.glyph)));
			}
		}
	} else {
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

/** The rule's declared flags as candidates, entries in declared order: bools
 * as `--name`, value flags as `--name=` — pi's grammar has no space-separated
 * flag values, so the `=` is mandatory and the candidate ends at it,
 * mid-token. A flag that another committed member of its exclusive set would
 * make refused is not offered; the rule's other candidates are unaffected —
 * the same flag again is no conflict, so a committed member stays offered. */
function ruleFlagCandidates(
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
				members.some(
					(other) => other.name !== flag.name && committed.has(other.name),
				)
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

/** The flag names committed so far, from the raw tokens (`--a=b` names `a`):
 * the committed names the popup suppression reads. */
function committedFlagNames(flagTokens: readonly string[]): Set<string> {
	const names = new Set<string>();
	for (const token of flagTokens) {
		const eq = token.indexOf("=");
		names.add(eq === -1 ? token.slice(2) : token.slice(2, eq));
	}
	return names;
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
