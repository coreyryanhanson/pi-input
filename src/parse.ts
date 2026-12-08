/**
 * The command-argument tokenizer for `pi-input/command`.
 *
 * Conformance rule: for any input containing at least one token,
 * `[verb, ...args]` deep-equals pi's `parseCommandArgs`
 * (`pi/packages/coding-agent/src/core/prompt-templates.ts`). The grammar is
 * pinned by the fixture table in `__tests__/parse.test.ts`; pi itself is not a
 * dependency and its exports map blocks deep imports, so parity is verified
 * out-of-band rather than in CI. The single divergence is empty or
 * whitespace-only input, where pi returns `[]` and this API returns
 * `{ verb: "", args: [] }`.
 */

export interface ParsedCommand {
	/** The first token after quote processing; `""` for empty input. */
	verb: string;
	/** Quote-aware split of the remainder. */
	args: string[];
}

/**
 * Split a raw command string into its verb and arguments.
 *
 * Whitespace delimits tokens; `"…"` and `'…'` quoting makes inner whitespace
 * significant; a backslash immediately before the enclosing quote character
 * escapes that quote, and every other backslash, inside or outside quotes, is
 * literal. Quotes open only at token start, so `it's` stays whole.
 * Unterminated quotes recover: the quote becomes literal text and the space
 * still splits. Because quotes never open mid-token, a value cannot be
 * quoted — a token starting with `--` is always a flag token, never a
 * positional (`--code="a b"` yields the value `"a` plus a stray `b"`).
 */
export function parseCommand(raw: string): ParsedCommand {
	const tokens = tokenize(raw);
	const verb = tokens[0] ?? "";
	return { verb, args: tokens.slice(1) };
}

function tokenize(raw: string): string[] {
	const tokens: string[] = [];
	let current = "";
	// Whether a token has started, so quoted empty strings ("") are kept as tokens
	let hasToken = false;
	let inQuote: string | null = null;
	// Where the open quote started, so an unclosed quote can be re-read as literal text
	let quoteStart = 0;

	for (let i = 0; i < raw.length; i++) {
		const char = raw[i] as string;

		if (inQuote) {
			if (char === "\\" && raw[i + 1] === inQuote) {
				// A backslash before the open quote's character keeps it as text:
				// "say \"hi\"" gives say "hi"
				current += inQuote;
				i++;
			} else if (char === inQuote) {
				inQuote = null;
			} else {
				current += char;
			}
		} else if ((char === '"' || char === "'") && !hasToken) {
			// Quotes only open at the start of a token, so apostrophes inside
			// words stay literal
			inQuote = char;
			quoteStart = i;
			hasToken = true;
		} else if (/\s/.test(char)) {
			if (hasToken) {
				tokens.push(current);
				current = "";
				hasToken = false;
			}
		} else {
			current += char;
			hasToken = true;
		}

		if (inQuote && i === raw.length - 1) {
			// Unclosed quote: keep the quote character as text and re-read the
			// rest normally (current was empty when the quote opened, because
			// quotes only open a new token)
			inQuote = null;
			current = raw[quoteStart] as string;
			i = quoteStart;
		}
	}

	if (hasToken) {
		tokens.push(current);
	}

	return tokens;
}
