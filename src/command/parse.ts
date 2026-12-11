/**
 * The command-argument tokenizer for `pi-input/command`.
 *
 * Conformance rule: `tokenize(raw)` deep-equals pi's `parseCommandArgs(raw)`
 * (`pi/packages/coding-agent/src/core/prompt-templates.ts`) for every input.
 * pi itself is not a dependency and its exports map blocks deep imports, so
 * parity is pinned in CI by the frozen port of pi's tokenizer and the
 * generated corpus in `__tests__/parse.test.ts`.
 *
 * `scan` is the same lexer with spans and tail state: the completion walker
 * reads the committed tokens and the raw tail — the token under the cursor
 * and its quote state — from the one pass `tokenize` wraps. The escaping
 * rule exists here and only here, stated once as the `escape`/`unescape`
 * pair below; everything that assembles or filters quoted text consumes it.
 *
 * The entry split lives here too: `classifyTokens` sorts a token run into
 * words, flags and a help request, `separatorIndex` locates the freeform
 * separator, and `splitLine` cuts a raw line into the routed head and the
 * freeform tail — the submitted-text entry, whose reading `route` alone
 * consumes; the completer composes the primitives itself, because it needs
 * the spans and tail state the submitted split discards.
 */

/** One lexed token: the dequoted logical text plus `end`, one past the
 * token's last raw character — an opening quote counts, so a quoted token's
 * span is wider than its text. A token recovered from an unterminated quote
 * keeps the quote character in its text. */
export interface SpanToken {
	text: string;
	end: number;
}

/** How the raw text ends:
 *
 * - `whitespace` — after whitespace, or before any input: every token is
 *   committed and the next token has not begun.
 * - `closed-quote` — directly after a closing quote: the quoted token is
 *   committed, and because quotes never reopen mid-token the next character
 *   typed would splice onto it, so a continuation needs a separator space.
 * - `partial` — mid-token: the token from raw offset `start` on is still
 *   being typed. `quote` is the open quote character when the partial began
 *   with one and that quote is still open — an unterminated tail is one
 *   partial token beginning at its opening quote. Once the token's own
 *   decode is in hand — its quote closed, later characters literal — `quote`
 *   is `null` and `text` carries the lexer's decode of the token in progress
 *   (in-quote regions concatenated, quote characters dropped, escapes
 *   resolved): the logical text a filter should see, derivable no other way
 *   when the raw region holds a closed quote.
 */
export type ScanTail =
	| { kind: "whitespace" }
	| { kind: "closed-quote" }
	| { kind: "partial"; start: number; quote: null; text: string }
	| { kind: "partial"; start: number; quote: string };

interface Scan {
	/** The tokens before the partial tail — the committed prefix. At a
	 * `partial` tail this excludes the token under the cursor, and, when a
	 * quote is open there, everything the recovery re-read pushed inside the
	 * quote region; at a boundary it is every token. */
	committed: SpanToken[];
	/** Every token the raw text yields — the recovered view `tokenize`
	 * returns, with the tail's in-progress token pushed at the end. */
	tokens: SpanToken[];
	/** The tail state at the raw end. */
	tail: ScanTail;
}

/**
 * Lex a raw argument string into spanned tokens plus the tail state at the
 * raw end. The grammar — quoting, escaping, the recovery of unterminated
 * quotes — is documented in README §Tokenizer and pinned by the fixture
 * table in `parse.test.ts`.
 */
export function scan(raw: string): Scan {
	const tokens: SpanToken[] = [];
	let current = "";
	// Whether a token has started, so quoted empty strings ("") are kept as tokens
	let hasToken = false;
	let inQuote: string | null = null;
	// Where the open quote started, so an unclosed quote can be re-read as literal text
	let quoteStart = 0;
	// Where the token in progress began, so an unquoted partial tail can
	// report the token's raw start
	let tokenStart = 0;
	// Whether the character just consumed closed a quote, so the tail tells a
	// completed quoted token from one still being typed
	let closedQuote = false;
	// The raw offset of a quote still open at the raw end, recorded when the
	// recovery re-read first runs; a further quote the re-read itself leaves
	// open does not overwrite it, because the raw text's unterminated region
	// begins at the first quote
	let tailQuote: number | null = null;

	for (let i = 0; i < raw.length; i++) {
		const char = raw[i] as string;
		closedQuote = false;

		if (inQuote) {
			if (char === "\\" && raw[i + 1] === inQuote) {
				// A backslash before the open quote's character keeps it as text:
				// "say \"hi\"" gives say "hi"
				current += inQuote;
				i++;
			} else if (char === inQuote) {
				inQuote = null;
				closedQuote = true;
			} else {
				current += char;
			}
		} else if ((char === '"' || char === "'") && !hasToken) {
			// Quotes only open at the start of a token, so apostrophes inside
			// words stay literal
			inQuote = char;
			quoteStart = i;
			tokenStart = i;
			hasToken = true;
		} else if (/\s/.test(char)) {
			if (hasToken) {
				tokens.push({ text: current, end: i });
				current = "";
				hasToken = false;
			}
		} else {
			if (!hasToken) tokenStart = i;
			current += char;
			hasToken = true;
		}

		if (inQuote && i === raw.length - 1) {
			// Unclosed quote: keep the quote character as text and re-read the
			// rest normally (current was empty when the quote opened, because
			// quotes only open a new token). The re-read yields the recovered
			// tokens pi's contract pins; the completer reads the quote region
			// itself as one partial tail.
			if (tailQuote === null) tailQuote = quoteStart;
			inQuote = null;
			current = raw[quoteStart] as string;
			i = quoteStart;
		}
	}

	if (hasToken) {
		tokens.push({ text: current, end: raw.length });
	}

	let tail: ScanTail;
	let committed: SpanToken[];
	if (tailQuote !== null) {
		const at = tailQuote;
		tail = { kind: "partial", start: at, quote: raw[at] as string };
		committed = tokens.filter((token) => token.end <= at);
	} else if (!hasToken) {
		tail = { kind: "whitespace" };
		committed = tokens;
	} else if (closedQuote) {
		tail = { kind: "closed-quote" };
		committed = tokens;
	} else {
		// `current` is the in-progress token's decode as the loop built it — carry it, don't re-derive.
		tail = { kind: "partial", start: tokenStart, quote: null, text: current };
		committed = tokens.slice(0, -1);
	}

	return { committed, tokens, tail };
}

/** Escapes `quote` inside `text` with a backslash — the inverse of `scan`'s
 * in-quote branch — so the text reads back literally inside a region quoted
 * with `quote`; a backslash itself stays literal. The one shape this cannot
 * express is text ending in a backslash — the backslash would escape the
 * closing quote — so a supplier must not emit one. */
export function escape(text: string, quote: string): string {
	return text.replaceAll(quote, `\\${quote}`);
}

/** Undoes `escape` on quoted-region text: collapses `\quote` to the quote
 * and leaves every other backslash literal, matching `scan`'s in-quote
 * branch. */
export function unescape(text: string, quote: string): string {
	return text.replaceAll(`\\${quote}`, quote);
}

/** Split a raw command string into the dequoted texts of the tokens `scan`
 * lexes — the pi-shape view of the one grammar `scan` documents. Kept as the
 * function the pi-parity conformance claim in `parse.test.ts` is stated
 * against; module code reads `scan` directly. */
export function tokenize(raw: string): string[] {
	return scan(raw).tokens.map((token) => token.text);
}

/** The shared `--`/`--help` classification of a token run: a bare `--help`
 * token is a help request, any other `--`-prefixed token is a flag, and the
 * rest are words. The router and the completion walker both read it. */
export function classifyTokens(tokens: readonly string[]): {
	words: string[];
	flagTokens: string[];
	help: boolean;
} {
	let help = false;
	const words: string[] = [];
	const flagTokens: string[] = [];
	for (const token of tokens) {
		if (token === "--help") help = true;
		else if (token.startsWith("--")) flagTokens.push(token);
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
export function separatorIndex(
	tokens: readonly SpanToken[],
	tail: ScanTail,
): number {
	const bound =
		tail.kind === "partial" && tail.quote !== null ? tail.start : Infinity;
	return tokens.findIndex((token) => token.text === "--" && token.end <= bound);
}

/** The entry split the freeform grammar defines: scan the raw line, amputate
 * the freeform tail at the first `--` separator in the structured region
 * (the full token run — a trailing `--` in submitted text is itself the
 * separator), classify the head, and return the tail as the `text` value:
 * the raw line from one past the separator's span with one leading
 * whitespace run removed, `""` when the separator is committed but the tail
 * is empty, `undefined` when the line has no separator. The amputation is
 * positional and global, made before any rule is consulted: the tail never
 * re-enters matching, and callers route the head alone. */
export function splitLine(raw: string): {
	words: string[];
	flagTokens: string[];
	help: boolean;
	text: string | undefined;
} {
	const scanned = scan(raw);
	const sepAt = separatorIndex(scanned.tokens, scanned.tail);
	const sep = scanned.tokens[sepAt];
	const head =
		sep === undefined ? scanned.tokens : scanned.tokens.slice(0, sepAt);
	const text =
		sep === undefined ? undefined : raw.slice(sep.end).replace(/^\s+/, "");
	const { words, flagTokens, help } = classifyTokens(
		head.map((token) => token.text),
	);
	return { words, flagTokens, help, text };
}
