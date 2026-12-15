import { blockNameOf } from "../src/command/help.ts";
import {
	defineCommand,
	type Command,
	type Rule,
	type RuleInput,
	usageLine,
} from "../src/command/index.ts";
import { describe, expect, test } from "vitest";

// ---------------------------------------------------------------------------
// The derivation table: each slot kind required and optional, the nested
// optional fold, and the freeform suffix's composition.
// ---------------------------------------------------------------------------

describe("derive: the grammar rendered from the slots", () => {
	function usageOf(extra: Partial<Omit<RuleInput, "match">> = {}): string {
		const spec = defineCommand({
			name: "d",
			rules: [{ id: "go", match: { kind: "words", word: "go" }, ...extra }],
		});
		return usageLine(spec, "go");
	}

	test("each slot kind renders by declared requiredness only", () => {
		expect(usageOf({ slots: [{ kind: "word", name: "name" }] })).toBe(
			"Usage: /d go <name>",
		);
		expect(
			usageOf({ slots: [{ kind: "word", name: "name", optional: true }] }),
		).toBe("Usage: /d go [<name>]");
		expect(
			usageOf({ slots: [{ kind: "choice", options: ["on", "off"] }] }),
		).toBe("Usage: /d go <on | off>");
		expect(
			usageOf({
				slots: [{ kind: "choice", options: ["on", "off"], optional: true }],
			}),
		).toBe("Usage: /d go [on | off]");
		expect(
			usageOf({
				slots: [
					{ kind: "word", name: "a" },
					{ kind: "word", name: "b", optional: true },
				],
			}),
		).toBe("Usage: /d go <a> [<b>]");
	});

	test("empty slots render the bare address", () => {
		expect(usageOf({})).toBe("Usage: /d go");
	});

	test("a word-prefix rule's slot 0 glues to the glyph", () => {
		const spec = defineCommand({
			name: "d",
			rules: [
				{
					id: "go",
					match: { kind: "word-prefix", prefix: "+" },
					slots: [
						{ kind: "word", name: "toolset" },
						{ kind: "choice", options: ["on", "off"], optional: true },
					],
				},
			],
		});
		expect(usageLine(spec, "go")).toBe("Usage: /d +<toolset> [on | off]");
	});

	test("a nested optional folds into the preceding optional's brackets", () => {
		expect(
			usageOf({
				slots: [
					{ kind: "word", name: "domain", optional: true },
					{ kind: "word", name: "name", optional: true, requires: 1 },
				],
			}),
		).toBe("Usage: /d go [<domain> [<name>]]");
		expect(
			usageOf({
				slots: [
					{ kind: "word", name: "a", optional: true },
					{ kind: "word", name: "b", optional: true, requires: 1 },
					{ kind: "word", name: "c", optional: true, requires: 2 },
				],
			}),
		).toBe("Usage: /d go [<a> [<b> [<c>]]]");
		expect(
			usageOf({
				slots: [
					{ kind: "word", name: "a", optional: true },
					{ kind: "word", name: "b", optional: true, requires: 1 },
					{ kind: "choice", options: ["on", "off"], optional: true },
				],
			}),
		).toBe("Usage: /d go [<a> [<b>]] [on | off]");
		const prefixedNest = defineCommand({
			name: "d",
			rules: [
				{
					id: "go",
					match: { kind: "word-prefix", prefix: "+" },
					slots: [
						{ kind: "word", name: "toolset" },
						{ kind: "word", name: "domain", optional: true },
						{ kind: "word", name: "name", optional: true, requires: 1 },
					],
				},
			],
		});
		expect(usageLine(prefixedNest, "go")).toBe(
			"Usage: /d +<toolset> [<domain> [<name>]]",
		);
	});

	test("the freeform suffix still appends to the folded grammar", () => {
		expect(
			usageOf({
				slots: [
					{ kind: "word", name: "domain", optional: true },
					{ kind: "word", name: "name", optional: true, requires: 1 },
				],
				freeform: { label: "<note>" },
			}),
		).toBe("Usage: /d go [<domain> [<name>]] [-- <note>]");
		expect(
			usageOf({
				slots: [{ kind: "word", name: "a" }],
				freeform: { label: "<note>" },
			}),
		).toBe("Usage: /d go <a> [-- <note>]");
	});
});

// ---------------------------------------------------------------------------
// The block-membership predicate and the heading chain the help blocks
// compose through.
// ---------------------------------------------------------------------------

describe("block membership and heading derivation", () => {
	const shapes = defineCommand({
		name: "shapes",
		rules: [
			{ id: "home", match: { kind: "bare" } },
			{ id: "go", match: { kind: "words", word: "go" } },
			{
				id: "pick",
				match: { kind: "choice", label: "Picker", options: ["on", "off"] },
			},
			{
				id: "grab",
				match: { kind: "fallback" },
				slots: [{ kind: "word", name: "thing" }],
			},
		],
	});

	function ruleAt(command: Command, id: string): Rule {
		const rule = command.rules.find((candidate) => candidate.id === id);
		if (rule === undefined) throw new Error(`no rule "${id}" in the fixture`);
		return rule;
	}

	test("blockNameOf derives the heading identity by match shape", () => {
		expect(blockNameOf(ruleAt(shapes, "go"), "shapes")).toBe("go");
		expect(blockNameOf(ruleAt(shapes, "pick"), "shapes")).toBe("Picker");
		expect(blockNameOf(ruleAt(shapes, "grab"), "shapes")).toBe("thing");
		expect(blockNameOf(ruleAt(shapes, "home"), "shapes")).toBe("shapes");
	});
});
