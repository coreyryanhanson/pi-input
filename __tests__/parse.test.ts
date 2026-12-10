import { escape, tokenize, unescape } from "../src/parse.ts";
import { describe, expect, test } from "vitest";

/**
 * A frozen copy of pi's tokenizer. This suite is differential against it
 * because pi is not a dependency and its exports map blocks deep imports.
 */
function piPort(raw: string): string[] {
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

describe("tokenize", () => {
	// Ported verbatim from pi's fixture table for parseCommandArgs
	// (pi/packages/coding-agent/test/prompt-templates.test.ts:356-459).
	// MIT License, Copyright (c) 2026 Earendil Inc. The conformance rule
	// these rows pin is stated in src/parse.ts.
	const piFixtures: { name: string; input: string; tokens: string[] }[] = [
		{
			name: "space-separated arguments",
			input: "a b c",
			tokens: ["a", "b", "c"],
		},
		{
			name: "double-quoted argument with spaces",
			input: '"first arg" second',
			tokens: ["first arg", "second"],
		},
		{
			name: "single-quoted argument with spaces",
			input: "'first arg' second",
			tokens: ["first arg", "second"],
		},
		{
			name: "mixed quote styles",
			input: '"double" \'single\' "double again"',
			tokens: ["double", "single", "double again"],
		},
		{ name: "extra spaces", input: "a  b   c", tokens: ["a", "b", "c"] },
		{ name: "tabs as separators", input: "a\tb\tc", tokens: ["a", "b", "c"] },
		// Empty quotes keep their position as an empty token
		{ name: "quoted empty strings", input: '"" " "', tokens: ["", " "] },
		{
			name: "single-quoted empty string mid-input",
			input: "a '' c",
			tokens: ["a", "", "c"],
		},
		{ name: "quoted empty string at end", input: 'a ""', tokens: ["a", ""] },
		{
			name: "special characters",
			input: "$100 @user #tag",
			tokens: ["$100", "@user", "#tag"],
		},
		{
			name: "unicode characters",
			input: "日本語 🎉 café",
			tokens: ["日本語", "🎉", "café"],
		},
		{
			name: "newlines inside quotes",
			input: '"line1\nline2" second',
			tokens: ["line1\nline2", "second"],
		},
		{
			name: "unquoted newlines as separators",
			input: "label-2\n\nHere is some description #2.",
			tokens: ["label-2", "Here", "is", "some", "description", "#2."],
		},
		{
			name: "mixed unquoted whitespace",
			input: "a\n\n\tb  c",
			tokens: ["a", "b", "c"],
		},
		// A backslash escapes the enclosing quote character inside a quoted token;
		// other backslashes stay literal, so paths keep them, and outside quotes a
		// backslash is literal
		{
			name: "escaped quotes inside double quotes",
			input: '"quoted \\"text\\""',
			tokens: ['quoted "text"'],
		},
		{
			name: "escaped quotes inside single quotes",
			input: "'it\\'s here' next",
			tokens: ["it's here", "next"],
		},
		{
			name: "backslash paths keep their backslashes",
			input: "\"C:\\dir\\file\" '\\\\server\\share'",
			tokens: ["C:\\dir\\file", "\\\\server\\share"],
		},
		{
			name: "mixed quotes and escapes",
			input: "\"it's\" 'a\\\"b'",
			tokens: ["it's", 'a\\"b'],
		},
		{
			name: "backslash outside quotes",
			input: 'say \\"hi',
			tokens: ["say", '\\"hi'],
		},
		// Apostrophes in normal words must not open a quote
		{
			name: "apostrophes inside words",
			input: "why doesn't the user's cache work",
			tokens: ["why", "doesn't", "the", "user's", "cache", "work"],
		},
		{
			name: "apostrophe mid-word",
			input: "why doesn't this work",
			tokens: ["why", "doesn't", "this", "work"],
		},
		// A quote without a closing match is kept as text
		{
			name: "unterminated single quote at token start",
			input: "'tis the season",
			tokens: ["'tis", "the", "season"],
		},
		{
			name: "unterminated double quote mid-input",
			input: 'say "hello world',
			tokens: ["say", '"hello', "world"],
		},
		{
			name: "unterminated single quote at end",
			input: "a '",
			tokens: ["a", "'"],
		},
		{
			name: "unterminated quote after escape",
			input: '"abc\\"',
			tokens: ['"abc\\"'],
		},
		{
			name: "unterminated quote after closed quote",
			input: "\"it's\" 'x",
			tokens: ["it's", "'x"],
		},
		{ name: "trailing spaces", input: "a b c   ", tokens: ["a", "b", "c"] },
		{ name: "leading spaces", input: "   a b c", tokens: ["a", "b", "c"] },
	];

	test.each(piFixtures)("$name", ({ input, tokens }) => {
		expect(tokenize(input)).toEqual(tokens);
	});

	test("empty and whitespace-only input yield no tokens", () => {
		// Same as pi: parseCommandArgs("") returns []
		expect(tokenize("")).toEqual([]);
		expect(tokenize("   \t\n ")).toEqual([]);
	});

	// A measured-grammar row pi's table does not contain.
	test("quote never opens mid-token, so adjacent quotes stay literal", () => {
		expect(tokenize('"a""b"')).toEqual(['a"b"']);
	});

	// The grammar's character set: a word character, whitespace, both quote
	// characters, the escape character, `=` for flag values, and `-` for flag
	// dashes.
	const corpusAlphabet = ["a", " ", '"', "'", "\\", "=", "-"];

	// Every string of length 0 through 5 over the alphabet, plus the fixture
	// inputs — short enough to enumerate exhaustively, long enough to reach
	// every recovery and escape shape the grammar admits.
	function buildCorpus(): string[] {
		const corpus = piFixtures.map((fixture) => fixture.input);
		corpus.push("");
		let layer = [""];
		for (let length = 1; length <= 5; length++) {
			const next: string[] = [];
			for (const prefix of layer) {
				for (const char of corpusAlphabet) next.push(prefix + char);
			}
			corpus.push(...next);
			layer = next;
		}
		return corpus;
	}

	test("tokenize matches the frozen pi port over the fixture table and a generated corpus", () => {
		for (const raw of buildCorpus()) {
			expect(tokenize(raw), JSON.stringify(raw)).toEqual(piPort(raw));
		}
	});
});

// `escape` and `unescape` are the paired statement of scan's in-quote
// escape rule; the round trip must hold wherever a supplier's candidate
// is quoted for the line and later read back.
describe("escape and unescape", () => {
	test("round-trip and match the lexer's in-quote decode", () => {
		for (const quote of ['"', "'"]) {
			for (const text of [
				"",
				"a",
				"a b",
				`a${quote}b`,
				`a\\${quote}b`,
				"a\\\\b",
				`a\\b${quote}`,
				`\\${quote}`,
				"日本語 🎉",
			]) {
				expect(unescape(escape(text, quote), quote), JSON.stringify(text)).toBe(
					text,
				);
			}
		}
		// unescape collapses exactly `\quote`, matching scan's in-quote branch:
		// an escaped quote becomes the quote...
		expect(unescape('a\\"b', '"')).toBe('a"b');
		// ...a doubled backslash keeps its backslashes (C:\dir\file style)...
		expect(unescape("a\\\\b", '"')).toBe("a\\\\b");
		// ...and any other backslash stays literal.
		expect(unescape("a\\b", '"')).toBe("a\\b");
		// The documented exception: text ending in a backslash cannot be quoted
		// representably — the assembled form `a\"` reads back as `a"` — so a
		// supplier must not emit one.
		expect(unescape('a\\"', '"')).toBe('a"');
	});
});
