/**
 * pi-input's own line structure, as opposed to `parse.ts`'s pinned lexer:
 * the `--`/`--help` classification, the freeform separator, and the head/tail
 * split both entry points share — the router and the completion walker read
 * this one home, so they cannot disagree about where the head ends.
 */

import type { SpanToken, ScanTail } from "../internal/parse.ts";

/** Whether a token — or the partial token under the cursor — belongs to the
 * engine's `--` flag/help namespace rather than payload words. */
export function isFlagNamespace(token: string): boolean {
	return token.startsWith("--");
}

/** The shared `--`/`--help` classification of a token run: a bare `--help`
 * token is a help request, any other `--`-prefixed token is a flag, and the
 * rest are words. The router and the completion walker both read it. */
function classifyTokens(tokens: readonly string[]): {
	words: string[];
	flagTokens: string[];
	help: boolean;
} {
	let help = false;
	const words: string[] = [];
	const flagTokens: string[] = [];
	for (const token of tokens) {
		if (token === "--help") help = true;
		else if (isFlagNamespace(token)) flagTokens.push(token);
		else words.push(token);
	}
	return { words, flagTokens, help };
}

/** The index of the freeform separator: the first token whose dequoted text
 * is exactly `--` (a quoted `"--"` counts) and whose span ends within the
 * structured region — before the lexer's unterminated-quote recovery, whose
 * re-read yields text, not structure — or -1 when the line has none.
 *
 * The two callers pass different token sets on purpose. Submitted text
 * passes the full `scan(raw).tokens`: the token at the end of the line
 * counts, so a submitted `add --` is itself the separator and the tail is
 * `""`. In-progress text passes `scan(prefix).committed`: the token under
 * the cursor is excluded, so an uncommitted `--` there is still a flag
 * token being typed and the popup keeps offering flags. */
function separatorIndex(tokens: readonly SpanToken[], tail: ScanTail): number {
	const bound =
		tail.kind === "partial" && tail.quote !== null ? tail.start : Infinity;
	return tokens.findIndex((token) => token.text === "--" && token.end <= bound);
}

/** The entry split the freeform grammar defines, shared by the router and
 * the completion walker: find the first `--` separator in the structured
 * region and classify the head — every token before it, or every token when
 * the line has none. Returns the separator token itself, `undefined` when
 * the line has none, so each caller derives its own tail: the router
 * amputates the freeform text one past the separator's span, the completion
 * walker goes silent past a committed one.
 * The amputation is positional and global, made before any rule is
 * consulted: the tail never re-enters matching, and callers route the head
 * alone. */
export function splitHead(
	tokens: readonly SpanToken[],
	tail: ScanTail,
): {
	words: string[];
	flagTokens: string[];
	help: boolean;
	sep: SpanToken | undefined;
} {
	const sepAt = separatorIndex(tokens, tail);
	const sep = sepAt === -1 ? undefined : tokens[sepAt];
	const head = sep === undefined ? tokens : tokens.slice(0, sepAt);
	return { sep, ...classifyTokens(head.map((token) => token.text)) };
}
