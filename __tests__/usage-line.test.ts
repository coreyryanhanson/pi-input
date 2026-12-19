import {
	describeCommand,
	defineCommand,
	defineGroup,
	fixed,
	usageLine,
} from "../src/command/index.ts";
import type { LeafRule } from "../src/command/spec.ts";
import { describe, expect, test } from "vitest";
import { duotail, notebare, prefixish, web, wideish } from "./specs.ts";

// The level-line composer: every level's usage line derives from its rules —
// no level declares one. These pin the composer's edge cases; the renderers
// (usageLine, describeCommand, the error's grammar form) all read the one
// composer, so each case is asserted through whichever site names it best.

describe("the usage line derived from the rules", () => {
	test("a level whose only rule is the bare home rule renders the address alone", () => {
		const spec = defineCommand({
			name: "only",
			rules: [
				{
					id: "home",
					match: { kind: "bare" },
					summary: "print state",
				},
			],
		});
		expect(describeCommand(spec)).toBe("/only");
		expect(usageLine(spec)).toBe("Usage: /only");
	});

	test("a bare rule declaring a freeform tail contributes it — the line is not empty", () => {
		expect(describeCommand(notebare)).toBe("/notebare [-- <message>]");
		expect(usageLine(notebare, "note")).toBe("Usage: /notebare [-- <message>]");
	});

	test("a bare rule beside a tail-carrying words rule omits the bare address", () => {
		expect(describeCommand(duotail)).toBe("/duotail add [-- <message>]");
	});

	test("usageLine renders a family's usage and a leaf rule's args grammar", () => {
		expect(usageLine(web, "cookies")).toBe(
			"Usage: /web cookies list | clear | import [<file>] | export [<file>] | remove <name> | forget <domain>",
		);
		expect(usageLine(web, "cookies/remove")).toBe(
			"Usage: /web cookies remove <name>",
		);
		expect(usageLine(web, "on")).toBe("Usage: /web on");
	});

	test("usageLine rejects malformed paths", () => {
		// The paths are type-checked (`CommandNodePaths`); resolve's throw stays
		// as the runtime guard for dynamically built strings, exercised here.
		// @ts-expect-error — "bogus" is not a rule path of web
		expect(() => usageLine(web, "bogus")).toThrow();
		// @ts-expect-error — not a path under cookies
		expect(() => usageLine(web, "cookies/bogus")).toThrow();
		// @ts-expect-error — continues past a leaf rule
		expect(() => usageLine(web, "cookies/remove/extra")).toThrow();
	});

	test("an omitted freeform label renders the spec default `<free text>`", () => {
		const spec = defineCommand({
			name: "note",
			rules: [
				{
					id: "note",
					match: { kind: "bare" },
					summary: "take a note",
					freeform: {},
				},
			],
		});
		expect(describeCommand(spec)).toBe("/note [-- <free text>]");
	});

	test("a level whose only grammar is a catch-all renders its payload", () => {
		expect(describeCommand(wideish)).toBe("/wideish <a> <b> <c>");
	});

	test("a prefix rule glues the glyph to its subject; the address is not part of the entry", () => {
		expect(describeCommand(prefixish)).toBe(
			"/prefixish +<toolset> [-- <message>]",
		);
	});

	test("a family renders its selector plus <subcommand>; its children stay in its own line", () => {
		const sub = defineGroup({
			rules: [
				{
					id: "home",
					match: { kind: "bare" },
					summary: "manage cookies",
				},
				{
					id: "list",
					match: { kind: "words", word: "list" },
					slots: [{ kind: "word", name: "file" }],
					summary: "list cookies",
				},
			],
		});
		const spec = defineCommand({
			name: "fam",
			rules: [
				{
					id: "cookies",
					match: { kind: "words", word: "cookies" },
					sub,
					summary: "manage cookies",
				},
			],
		});
		expect(describeCommand(spec)).toBe("/fam cookies <subcommand>");
		expect(usageLine(spec, "cookies")).toBe("Usage: /fam cookies list <file>");
	});

	test("a family whose own rules contribute nothing still renders <subcommand> in its parent's line", () => {
		const sub = defineGroup({
			rules: [
				{
					id: "home",
					match: { kind: "bare" },
					summary: "print kids state",
				},
			],
		});
		const spec = defineCommand({
			name: "fam",
			rules: [
				{
					id: "kids",
					match: { kind: "words", word: "kids" },
					sub,
					summary: "manage kids",
				},
			],
		});
		expect(describeCommand(spec)).toBe("/fam kids <subcommand>");
		expect(usageLine(spec, "kids")).toBe("Usage: /fam kids");
	});

	test("order is declaration order, and flags never enter the line", () => {
		const spec = defineCommand({
			name: "ord",
			rules: [
				{
					id: "first",
					match: { kind: "words", word: "first" },
					summary: "first command",
					flags: [
						{
							kind: "bool",
							name: "confirm",
							description: "confirm without prompting",
						},
					],
				},
				{
					id: "second",
					match: { kind: "words", word: "second" },
					summary: "second command",
				},
			],
		});
		expect(describeCommand(spec)).toBe("/ord first | second");
	});

	function usageOf(
		extra: Partial<Omit<LeafRule, "id" | "match">> = {},
	): string {
		const spec = defineCommand({
			name: "d",
			rules: [
				{
					id: "go",
					match: { kind: "words", word: "go" },
					summary: "go",
					...extra,
				},
			],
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
			usageOf({
				slots: [
					{
						kind: "choice",
						options: [fixed("on"), fixed("off")],
					},
				],
			}),
		).toBe("Usage: /d go <on | off>");
		expect(
			usageOf({
				slots: [
					{
						kind: "choice",
						options: [fixed("on"), fixed("off")],
						optional: true,
					},
				],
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

	test("the freeform suffix appends to the grammar", () => {
		expect(
			usageOf({
				slots: [
					{ kind: "word", name: "domain", optional: true },
					{ kind: "word", name: "name", optional: true },
				],
				freeform: { label: "<note>" },
			}),
		).toBe("Usage: /d go [<domain>] [<name>] [-- <note>]");
		expect(
			usageOf({
				slots: [{ kind: "word", name: "a" }],
				freeform: { label: "<note>" },
			}),
		).toBe("Usage: /d go <a> [-- <note>]");
	});

	// The full root line at its largest, so a composer regression cannot
	// shrink the derived line silently.
	test("the root level's full derived line renders through the usage renderer", () => {
		expect(usageLine(web)).toBe(
			"Usage: /web on | off | learn | status | install [chromium | firefox] | profile <subcommand> | cookies <subcommand> | <verb>",
		);
	});
});
