import { completionValue } from "../src/command/emit.ts";
import { scan, type ScanTail } from "../src/command/parse.ts";
import {
	argumentCompletions,
	defineCommand,
	type CompletionSlot,
} from "../src/command/index.ts";
import { expectRow } from "./helpers.ts";
import { describe, expect, test } from "vitest";

// ---------------------------------------------------------------------------
// Tail state — the completion-position view of one prefix, read from the same
// scan pass. One row per tail kind plus the recovery edges; the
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
// round-tripped through `scan`, so a value that never tokenizes to the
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
			expect(
				scan(assembled).tokens.map((t) => t.text),
				"tokenized",
			).toEqual(tokens);
		},
	);
});

// ---------------------------------------------------------------------------
// The declared slot's identity: a supplier filling a word slot sees the
// slot's `name` — the identity a later slot's candidates can key on — while
// a contested position (no settled slot yet) carries none.
// ---------------------------------------------------------------------------

describe("CompletionSlot.name", () => {
	test("a supplier sees the declared word slot's name at its position", async () => {
		const spec = defineCommand({
			name: "named",
			usage: "set <key> <on | off>",
			rules: [
				{
					id: "set",
					match: { kind: "words", word: "set" },
					slots: [
						{ kind: "word", name: "key" },
						{ kind: "choice", options: ["on", "off"] },
					],
				},
			],
		});
		const seen: CompletionSlot[] = [];
		const complete = argumentCompletions(spec, {
			set: (partial, slot) => {
				seen.push(slot);
				return [partial.toUpperCase() || "KEY"];
			},
		});
		await expectRow(complete, "set ", ["set KEY ", "set --help "]);
		// Position 0 is the word slot `key`; the choice slot owns position 1
		// and never consults the supplier.
		expect(seen).toEqual([{ position: 0, words: [], flags: [], name: "key" }]);
	});
});
