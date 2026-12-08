import { parseCommand } from "../src/parse.ts";
import { describe, expect, test } from "vitest";

describe("parseCommand", () => {
	// Ported verbatim from pi's fixture table for parseCommandArgs
	// (pi/packages/coding-agent/test/prompt-templates.test.ts:356-459).
	// MIT License, Copyright (c) 2026 Earendil Inc.
	//
	// Conformance: for every row, [verb, ...args] deep-equals pi's
	// parseCommandArgs(input). pi is not a dependency and its exports map
	// blocks deep imports, so this relation is verified out-of-band against
	// pi's parser rather than asserted in CI. Out-of-band run: all rows below
	// plus the named fixtures and additional probes matched exactly; the only
	// divergence is empty and whitespace-only input, where pi returns [] and
	// this API returns { verb: "", args: [] } (its own test below).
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
		const parsed = parseCommand(input);
		expect(parsed.verb).toBe(tokens[0] ?? "");
		expect(parsed.args).toEqual(tokens.slice(1));
	});

	test("empty input yields an empty verb and no args", () => {
		// Divergence from pi: pi's parseCommandArgs("") returns [], while this
		// API keeps the verb slot with an empty string
		expect(parseCommand("")).toEqual({ verb: "", args: [] });
		expect(parseCommand("   \t\n ")).toEqual({ verb: "", args: [] });
	});

	// Named fixtures for the measured-grammar rows pi's table does not
	// contain, each verified against pi's parser out-of-band (same conformance
	// rule as the table above)
	test("quote at token start still splits after close", () => {
		const parsed = parseCommand('"on" off');
		expect(parsed.verb).toBe("on");
		expect(parsed.args).toEqual(["off"]);
	});

	test("quote never opens mid-token, so adjacent quotes stay literal", () => {
		const parsed = parseCommand('"a""b"');
		expect(parsed.verb).toBe('a"b"');
		expect(parsed.args).toEqual([]);
	});

	test("escaped closing quote at end of input recovers verbatim", () => {
		const parsed = parseCommand('"C:\\"');
		expect(parsed.verb).toBe('"C:\\"');
		expect(parsed.args).toEqual([]);
	});

	test("escaped quotes produce the quoted text verbatim", () => {
		const parsed = parseCommand('"say \\"hi\\""');
		expect(parsed.verb).toBe('say "hi"');
		expect(parsed.args).toEqual([]);
	});

	// Quote-stripping changes today's splitters: a payload's surrounding
	// quotes are removed, so a quoted value arrives without them
	test("quoted payload loses its surrounding quotes", () => {
		const parsed = parseCommand('name "my kb"');
		expect(parsed.verb).toBe("name");
		expect(parsed.args).toEqual(["my kb"]);
	});
});
