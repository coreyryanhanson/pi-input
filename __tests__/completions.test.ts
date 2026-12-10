import { completionValue } from "../src/completions-walk.ts";
import { scan, tokenize, type ScanTail } from "../src/parse.ts";
import { describe, expect, test } from "vitest";

// ---------------------------------------------------------------------------
// Tail state — the completion-position view of one prefix, read from the same
// scan `tokenize` wraps. Every row is a quote or flag edge from the
// tokenizer's fixture table, plus the two boundary kinds.
// ---------------------------------------------------------------------------

interface TailCase {
	name: string;
	prefix: string;
	committed: string[];
	tail: ScanTail;
}

const tailCases: TailCase[] = [
	// Boundary: whitespace — every token committed, none in progress.
	{
		name: "empty prefix",
		prefix: "",
		committed: [],
		tail: { kind: "whitespace" },
	},
	{
		name: "whitespace-only prefix",
		prefix: "   ",
		committed: [],
		tail: { kind: "whitespace" },
	},
	{
		name: "trailing space after one token",
		prefix: "verify ",
		committed: ["verify"],
		tail: { kind: "whitespace" },
	},
	{
		name: "trailing space after several tokens",
		prefix: "verify on ",
		committed: ["verify", "on"],
		tail: { kind: "whitespace" },
	},

	// Boundary: just-closed quote — the quoted token is committed.
	{
		name: "closed double quote at end",
		prefix: 'verify "a b"',
		committed: ["verify", "a b"],
		tail: { kind: "closed-quote" },
	},
	{
		name: "closed quote then whitespace",
		prefix: 'verify "a b" ',
		committed: ["verify", "a b"],
		tail: { kind: "whitespace" },
	},
	{
		name: "closed quote after escaped quotes",
		prefix: '"say \\"hi\\""',
		committed: ['say "hi"'],
		tail: { kind: "closed-quote" },
	},
	{
		name: "closed quote over backslash path",
		prefix: '"C:\\dir\\file"',
		committed: ["C:\\dir\\file"],
		tail: { kind: "closed-quote" },
	},
	{
		name: "quoted empty string at end",
		prefix: "a ''",
		committed: ["a", ""],
		tail: { kind: "closed-quote" },
	},
	{
		name: "quoted empties mid-input",
		prefix: '"" " "',
		committed: ["", " "],
		tail: { kind: "closed-quote" },
	},

	// Partial, unquoted — the token under the cursor is in progress.
	{
		name: "apostrophe inside word never opens a quote",
		prefix: "it's",
		committed: [],
		tail: { kind: "partial", start: 0, quote: null },
	},
	{
		name: "mid-word prefix",
		prefix: "verify coo",
		committed: ["verify"],
		tail: { kind: "partial", start: 7, quote: null },
	},
	{
		name: "mid-input closed quotes recover nothing",
		prefix: 'verify "a "b c',
		committed: ["verify", "a b"],
		tail: { kind: "partial", start: 13, quote: null },
	},
	{
		name: "bare flag dashes",
		prefix: "--",
		committed: [],
		tail: { kind: "partial", start: 0, quote: null },
	},
	{
		name: "flag with value partial",
		prefix: "grab --code=",
		committed: ["grab"],
		tail: { kind: "partial", start: 5, quote: null },
	},
	{
		name: "help flag partial",
		prefix: "verify --help",
		committed: ["verify"],
		tail: { kind: "partial", start: 7, quote: null },
	},

	// Partial, quote open — an unterminated tail is one partial token
	// beginning at its opening quote, whatever the recovered view pushes.
	{
		name: "unterminated double quote at start",
		prefix: '"a b',
		committed: [],
		tail: { kind: "partial", start: 0, quote: '"' },
	},
	{
		name: "unterminated double quote mid-input",
		prefix: 'say "a b',
		committed: ["say"],
		tail: { kind: "partial", start: 4, quote: '"' },
	},
	{
		name: "bare opening quote",
		prefix: 'import "',
		committed: ["import"],
		tail: { kind: "partial", start: 7, quote: '"' },
	},
	{
		name: "unterminated quote after escaped quotes",
		prefix: '"say \\"h',
		committed: [],
		tail: { kind: "partial", start: 0, quote: '"' },
	},
	{
		name: "unterminated quote over backslash path",
		prefix: 'verify "C:\\dir\\file',
		committed: ["verify"],
		tail: { kind: "partial", start: 7, quote: '"' },
	},
	{
		name: "unterminated single quote",
		prefix: "import 'coo",
		committed: ["import"],
		tail: { kind: "partial", start: 7, quote: "'" },
	},
	{
		name: "quote inside unterminated quote is literal",
		prefix: "a \"x 'y",
		committed: ["a"],
		tail: { kind: "partial", start: 2, quote: '"' },
	},
	{
		name: "a quote the recovery re-read closes does not move the tail",
		prefix: "a \"x 'y'",
		committed: ["a"],
		tail: { kind: "partial", start: 2, quote: '"' },
	},
];

describe("scan tail", () => {
	test.each(tailCases)("$name", ({ prefix, committed, tail }) => {
		const result = scan(prefix);
		expect(
			result.committed.map((token) => token.text),
			"committed",
		).toEqual(committed);
		expect(result.tail, "tail").toEqual(tail);
	});

	// The recovered view stays what tokenize returns; the raw tail view
	// absorbs the recovery into the partial. These rows pin the recovery
	// shapes themselves, including one re-read opening a further quote.
	test("recovered tokens keep the tokenizer's shapes", () => {
		expect(scan('say "a b').tokens.map((token) => token.text)).toEqual([
			"say",
			'"a',
			"b",
		]);
		expect(scan("a \"x 'y").tokens.map((token) => token.text)).toEqual([
			"a",
			'"x',
			"'y",
		]);
		expect(scan('verify "a "b c').tokens.map((token) => token.text)).toEqual([
			"verify",
			"a b",
			"c",
		]);
	});

	// Spans are raw offsets: the completer splices candidates in at the
	// partial's start, so the offsets must be the prefix's own indexes.
	test("token spans are raw offsets into the prefix", () => {
		const result = scan('verify "a b" coo');
		expect(result.tokens).toEqual([
			{ text: "verify", start: 0, end: 6 },
			{ text: "a b", start: 7, end: 12 },
			{ text: "coo", start: 13, end: 16 },
		]);
	});
});

// ---------------------------------------------------------------------------
// Value assembly — the completed line for one candidate, asserted exactly and
// round-tripped through tokenize, so a value that never tokenizes to the
// intended arguments cannot pass.
// ---------------------------------------------------------------------------

interface ValueCase {
	name: string;
	prefix: string;
	candidate: string;
	boundary: ScanTail;
	openEnded?: boolean;
	value: string;
	tokens: string[];
}

const valueCases: ValueCase[] = [
	// Whitespace boundary: the candidate continues the line, then the
	// trailing space.
	{
		name: "plain candidate after whitespace",
		prefix: "verify ",
		candidate: "cookies",
		boundary: { kind: "whitespace" },
		value: "verify cookies ",
		tokens: ["verify", "cookies"],
	},
	{
		name: "whitespace candidate wrapped in its own quotes",
		prefix: "import ",
		candidate: "/tmp/my cookies.txt",
		boundary: { kind: "whitespace" },
		value: 'import "/tmp/my cookies.txt" ',
		tokens: ["import", "/tmp/my cookies.txt"],
	},
	{
		name: "quote characters in the candidate are escaped",
		prefix: "import ",
		candidate: 'say "hi"',
		boundary: { kind: "whitespace" },
		value: 'import "say \\"hi\\"" ',
		tokens: ["import", 'say "hi"'],
	},
	{
		name: "backslashes stay literal outside quotes",
		prefix: "import ",
		candidate: "C:\\dir\\file",
		boundary: { kind: "whitespace" },
		value: "import C:\\dir\\file ",
		tokens: ["import", "C:\\dir\\file"],
	},

	// Closed-quote boundary: a separator space goes between the quote and
	// the candidate.
	{
		name: "candidate after a just-closed quote",
		prefix: 'verify "a b"',
		candidate: "cookies",
		boundary: { kind: "closed-quote" },
		value: 'verify "a b" cookies ',
		tokens: ["verify", "a b", "cookies"],
	},
	{
		name: "whitespace candidate after a just-closed quote",
		prefix: 'verify "a b"',
		candidate: "my file",
		boundary: { kind: "closed-quote" },
		value: 'verify "a b" "my file" ',
		tokens: ["verify", "a b", "my file"],
	},

	// Partial, unquoted: the candidate replaces the token under the cursor.
	{
		name: "mid-word candidate replaces the partial",
		prefix: "verify coo",
		candidate: "cookies",
		boundary: { kind: "partial", start: 7, quote: null },
		value: "verify cookies ",
		tokens: ["verify", "cookies"],
	},
	{
		name: "mid-word whitespace candidate is quoted",
		prefix: "verify /tmp/my",
		candidate: "/tmp/my cookies.txt",
		boundary: { kind: "partial", start: 7, quote: null },
		value: 'verify "/tmp/my cookies.txt" ',
		tokens: ["verify", "/tmp/my cookies.txt"],
	},
	{
		name: "word-prefix glyph completes without a trailing space",
		prefix: "/tbox x",
		candidate: "xx",
		boundary: { kind: "partial", start: 6, quote: null },
		openEnded: true,
		value: "/tbox xx",
		tokens: ["/tbox", "xx"],
	},
	{
		name: "glyph at an empty partial also ends at the glyph",
		prefix: "/tbox ",
		candidate: "xx",
		boundary: { kind: "whitespace" },
		openEnded: true,
		value: "/tbox xx",
		tokens: ["/tbox", "xx"],
	},
	{
		name: "value flag completes at the equals sign",
		prefix: "grab --co",
		candidate: "--code=",
		boundary: { kind: "partial", start: 5, quote: null },
		openEnded: true,
		value: "grab --code=",
		tokens: ["grab", "--code="],
	},
	{
		name: "value flag from a whitespace boundary",
		prefix: "grab ",
		candidate: "--code=",
		boundary: { kind: "whitespace" },
		openEnded: true,
		value: "grab --code=",
		tokens: ["grab", "--code="],
	},

	// Partial, quote open: the open quote is the candidate's opener, closed
	// again before the trailing space.
	{
		name: "candidate closes the open quote",
		prefix: 'import "coo',
		candidate: "cookies",
		boundary: { kind: "partial", start: 7, quote: '"' },
		value: 'import "cookies" ',
		tokens: ["import", "cookies"],
	},
	{
		name: "whitespace candidate rides under the open quote",
		prefix: 'import "my coo',
		candidate: "my cookies",
		boundary: { kind: "partial", start: 7, quote: '"' },
		value: 'import "my cookies" ',
		tokens: ["import", "my cookies"],
	},
	{
		name: "single-quoted tail closes with its own character",
		prefix: "import 'coo",
		candidate: "cookies",
		boundary: { kind: "partial", start: 7, quote: "'" },
		value: "import 'cookies' ",
		tokens: ["import", "cookies"],
	},
	{
		name: "quote characters escape under the open quote",
		prefix: 'verify "say \\"h',
		candidate: 'say "hi"',
		boundary: { kind: "partial", start: 7, quote: '"' },
		value: 'verify "say \\"hi\\"" ',
		tokens: ["verify", 'say "hi"'],
	},
];

describe("completionValue", () => {
	test.each(valueCases)(
		"$name",
		({ prefix, candidate, boundary, openEnded, value, tokens }) => {
			const assembled = completionValue(prefix, candidate, boundary, openEnded);
			expect(assembled, "value").toEqual(value);
			// The committed line must tokenize to the intended arguments.
			expect(tokenize(assembled), "tokenized").toEqual(tokens);
		},
	);
});
