import { completionValue } from "../src/command/completions.ts";
import { scan, tokenize, type ScanTail } from "../src/command/parse.ts";
import { describe, expect, test } from "vitest";

// ---------------------------------------------------------------------------
// Tail state — the completion-position view of one prefix, read from the same
// scan `tokenize` wraps. One row per tail kind plus the recovery edges; the
// tokenizer's full fixture table lives in `parse.test.ts`.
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
	// Boundary: just-closed quote — the quoted token is committed.
	{
		name: "closed double quote at end",
		prefix: 'verify "a b"',
		committed: ["verify", "a b"],
		tail: { kind: "closed-quote" },
	},
	// Partial, unquoted — the token under the cursor is in progress.
	{
		name: "mid-word prefix",
		prefix: "verify coo",
		committed: ["verify"],
		tail: { kind: "partial", start: 7, quote: null, text: "coo" },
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
		name: "unterminated single quote",
		prefix: "import 'coo",
		committed: ["import"],
		tail: { kind: "partial", start: 7, quote: "'" },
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
	// partial's start, and scan's recovery splits the committed view at the
	// tail quote, so the offsets must be the prefix's own indexes.
	test("token spans end at raw offsets into the prefix", () => {
		const result = scan('verify "a b" coo');
		expect(result.tokens).toEqual([
			{ text: "verify", end: 6 },
			{ text: "a b", end: 12 },
			{ text: "coo", end: 16 },
		]);
	});
});

// ---------------------------------------------------------------------------
// Value assembly — the completed line for one candidate, asserted exactly and
// round-tripped through tokenize, so a value that never tokenizes to the
// intended arguments cannot pass. One row per assembly branch: the trailing
// space, quoting and escaping, both incomplete-token shapes (no trailing
// space), and each boundary's separator rule.
// ---------------------------------------------------------------------------

interface ValueCase {
	name: string;
	prefix: string;
	candidate: string;
	boundary: ScanTail;
	openEnded: boolean;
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
		openEnded: false,
		value: "verify cookies ",
		tokens: ["verify", "cookies"],
	},
	{
		name: "quote characters in the candidate are escaped",
		prefix: "import ",
		candidate: 'say "hi"',
		boundary: { kind: "whitespace" },
		openEnded: false,
		value: 'import "say \\"hi\\"" ',
		tokens: ["import", 'say "hi"'],
	},
	// Closed-quote boundary: a separator space goes between the quote and
	// the candidate.
	{
		name: "candidate after a just-closed quote",
		prefix: 'verify "a b"',
		candidate: "cookies",
		boundary: { kind: "closed-quote" },
		openEnded: false,
		value: 'verify "a b" cookies ',
		tokens: ["verify", "a b", "cookies"],
	},
	// Incomplete-token candidates end at the glyph and at the `=`.
	{
		name: "word-prefix glyph completes without a trailing space",
		prefix: "/tbox x",
		candidate: "xx",
		boundary: { kind: "partial", start: 6, quote: null, text: "x" },
		openEnded: true,
		value: "/tbox xx",
		tokens: ["/tbox", "xx"],
	},
	{
		name: "value flag completes at the equals sign",
		prefix: "grab --co",
		candidate: "--code=",
		boundary: { kind: "partial", start: 5, quote: null, text: "--co" },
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
		openEnded: false,
		value: 'import "cookies" ',
		tokens: ["import", "cookies"],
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
