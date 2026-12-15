import {
	describeCommand,
	defineCommand,
	defineGroup,
	route,
	usageLine,
} from "../src/command/index.ts";
import { describe, expect, test } from "vitest";
import { asError } from "./helpers.ts";
import { bareless, notebare, prefixish, web, wideish } from "./specs.ts";

// The level-line composer: every level's usage line derives from its rules —
// no level declares one. These pin the composer's edge cases; the renderers
// (usageLine, describeCommand, the error's grammar form) all read the one
// composer, so each case is asserted through whichever site names it best.

describe("the usage line derived from the rules", () => {
	test("a level whose only rule is the bare home rule renders the address alone", () => {
		const spec = defineCommand({
			name: "only",
			rules: [{ id: "home", match: { kind: "bare" } }],
		});
		expect(describeCommand(spec)).toBe("/only");
		expect(usageLine(spec)).toBe("Usage: /only");
	});

	test("a bare rule declaring a freeform tail contributes it — the line is not empty", () => {
		expect(describeCommand(notebare)).toBe("/notebare [-- <message>]");
	});

	test("an omitted freeform label renders the spec default `<free text>`", () => {
		const spec = defineCommand({
			name: "note",
			rules: [{ id: "note", match: { kind: "bare" }, freeform: {} }],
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
				{ id: "home", match: { kind: "bare" } },
				{
					id: "list",
					match: { kind: "words", word: "list" },
					slots: [{ kind: "word", name: "file" }],
				},
			],
		});
		const spec = defineCommand({
			name: "fam",
			rules: [
				{ id: "cookies", match: { kind: "words", word: "cookies" }, sub },
			],
		});
		expect(describeCommand(spec)).toBe("/fam cookies <subcommand>");
		expect(usageLine(spec, "cookies")).toBe("Usage: /fam cookies list <file>");
	});

	test("a family whose own rules contribute nothing still renders <subcommand> in its parent's line", () => {
		const sub = defineGroup({
			rules: [{ id: "home", match: { kind: "bare" } }],
		});
		const spec = defineCommand({
			name: "fam",
			rules: [{ id: "kids", match: { kind: "words", word: "kids" }, sub }],
		});
		expect(describeCommand(spec)).toBe("/fam kids <subcommand>");
		expect(usageLine(spec, "kids")).toBe("Usage: /fam kids");
	});

	test("a rule that declares only flags contributes its selector alone", () => {
		const spec = defineCommand({
			name: "inst",
			rules: [
				{
					id: "install",
					match: { kind: "words", word: "install" },
					flags: [
						{
							kind: "bool",
							name: "force",
							description: "skip the confirmation prompt",
						},
					],
				},
			],
		});
		expect(describeCommand(spec)).toBe("/inst install");
	});

	test("order is declaration order, and flags never enter the line", () => {
		const spec = defineCommand({
			name: "ord",
			rules: [
				{
					id: "first",
					match: { kind: "words", word: "first" },
					flags: [
						{
							kind: "bool",
							name: "confirm",
							description: "confirm without prompting",
						},
					],
				},
				{ id: "second", match: { kind: "words", word: "second" } },
			],
		});
		expect(describeCommand(spec)).toBe("/ord first | second");
	});
});

describe("the derived line at the three render sites", () => {
	test("a level's derived line renders through the collapsed projection", () => {
		// <cmd> --help is a block page; the derived line's one-line sites are
		// the usage renderer, the registration description and the error's
		// grammar form.
		expect(usageLine(web)).toBe(
			"Usage: /web on | off | learn | status | install [chromium | firefox] | profile <subcommand> | cookies <subcommand> | <verb>",
		);
		expect(describeCommand(web)).toBe(
			"/web on | off | learn | status | install [chromium | firefox] | profile <subcommand> | cookies <subcommand> | <verb>",
		);
	});

	test("an error at a level carries the derived line as its grammar form", () => {
		const err = asError(route(bareless, "bogus"));
		expect(err.form).toBe("bareless on | off");
		// The error's form is the level's usage line minus the command glyph —
		// one composer feeds both sites, so they cannot drift.
		expect(usageLine(bareless)).toBe(`Usage: /${err.form}`);
		const family = asError(route(web, "cookies bogus"));
		expect(usageLine(web, "cookies")).toBe(`Usage: /${family.form}`);
	});
});
