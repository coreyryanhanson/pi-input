/**
 * The completion value assembly — the grammar's write half. The walker in
 * `completions.ts` decides what to offer; this module spells each chosen
 * candidate as the value pi splices over the typed prefix, so an assembled
 * value tokenizes back to the intended arguments. The quoting consumes the
 * `escape` half of the `escape`/`unescape` rule stated once in `parse.ts`.
 */

import type { AutocompleteItem } from "@earendil-works/pi-tui";
import { escape, type ScanTail } from "./parse.ts";

/** One completion candidate before value assembly: the logical word to
 * offer, and whether it leaves its token incomplete — a word-prefix glyph
 * with its subject still empty, or a value flag's `=` with its value still
 * empty — where a trailing space would terminate the token prematurely. */
export interface CompletionCandidate {
	word: string;
	openEnded?: boolean;
}

/** Assembles each candidate into the value pi splices over the whole prefix,
 * deduplicating the union first-occurrence-wins. An empty list is null — pi
 * treats it identically, and the callback's type keeps the popup's absence
 * explicit. */
export function emitCandidates(
	prefix: string,
	tail: ScanTail,
	candidates: CompletionCandidate[],
): AutocompleteItem[] | null {
	const seen = new Set<string>();
	const items: AutocompleteItem[] = [];
	// A quoted token cannot end in a backslash: the closing quote the value
	// assembly appends would be escaped by it, and the grammar has no other
	// escape. Under an open quote every candidate is emitted quoted; outside
	// one, only when isQuoted holds — unquoted, the backslash is literal data.
	const openQuote = tail.kind === "partial" && tail.quote !== null;
	for (const candidate of candidates) {
		if (
			candidate.word.endsWith("\\") &&
			(openQuote || isQuoted(candidate.word))
		)
			continue;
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

/** Whether the candidate needs its own double quotes: it contains whitespace
 * or begins with a quote character, which would otherwise open a quote at
 * token start. */
function isQuoted(candidate: string): boolean {
	return /\s/.test(candidate) || /^["']/.test(candidate);
}

/** The candidate in raw text: wrapped in double quotes when isQuoted holds. */
function quoted(candidate: string): string {
	if (!isQuoted(candidate)) return candidate;
	return `"${escape(candidate, '"')}"`;
}
