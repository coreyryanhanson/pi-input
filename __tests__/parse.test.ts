import { tokenize } from "../src/parse.ts";
import { describe, expect, test } from "vitest";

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
});
