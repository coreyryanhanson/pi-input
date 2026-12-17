import {
	DEFAULT_FOOTER,
	DEFAULT_TAIL,
	defineCommand,
	describeCommand,
	helpText,
	pointer,
	route,
	usageLine,
} from "../src/command/index.ts";
import { describe, expect, test } from "vitest";
import { asError } from "./helpers.ts";
import { web, fallbackish, duotail, notish } from "./specs.ts";

const bareish = defineCommand({
	name: "bareish",
	rules: [{ id: "home", match: { kind: "bare" } }],
});

describe("help renderers", () => {
	test("the flag area: singles in one Flags: section, each set a named section, one member per line", () => {
		const flagged = defineCommand({
			name: "flagged",
			rules: [
				{
					id: "go",
					match: { kind: "words", word: "go" },
					flags: [
						{
							kind: "bool",
							name: "force",
							description: "skip the confirmation prompt",
						},
						{
							kind: "set",
							label: "Engine",
							flags: [
								{
									kind: "bool",
									name: "chromium",
									description: "install Chromium",
								},
								{
									kind: "bool",
									name: "firefox",
									description: "install Firefox",
								},
							],
						},
						{
							kind: "value",
							name: "code",
							description: "the authorization code",
						},
					],
				},
			],
		});
		expect(helpText(flagged, "go")).toBe(
			[
				"go",
				"  /flagged go",
				"  Flags:",
				"    --force — skip the confirmation prompt",
				"    --code=<value> — the authorization code",
				"  Engine (mutually exclusive):",
				"    --chromium — install Chromium",
				"    --firefox — install Firefox",
				"",
				DEFAULT_FOOTER,
			].join("\n"),
		);
	});

	test("usageLine renders a family's usage", () => {
		expect(usageLine(web, "cookies")).toBe(
			"Usage: /web cookies list | clear | import [<file>] | export [<file>] | remove <name> | forget <domain>",
		);
	});

	test("usageLine renders a leaf rule's args grammar", () => {
		expect(usageLine(web, "cookies/remove")).toBe(
			"Usage: /web cookies remove <name>",
		);
		expect(usageLine(web, "on")).toBe("Usage: /web on");
	});

	test("helpText renders the family page: the bare block leads, blocks, notes, footer", () => {
		expect(helpText(web)).toBe(
			[
				"web",
				"  /web",
				"",
				"on — turn on",
				"  /web on",
				"",
				"off — turn off",
				"  /web off",
				"",
				"learn — learn mode",
				"  /web learn",
				"",
				"status — detailed status",
				"  /web status",
				"",
				"install — install a browser",
				"  /web install [chromium | firefox]",
				"",
				"profile — manage browser profiles",
				"  /web profile",
				"",
				"cookies — manage stored cookies",
				"  /web cookies",
				"",
				"verb",
				"  /web <verb>",
				"",
				"Focus mode: /web on|off are refused while focus holds the line.",
				"",
				DEFAULT_FOOTER,
			].join("\n"),
		);
	});

	test("a leaf with no details flows straight into the mechanics half", () => {
		const flagless = defineCommand({
			name: "flagless",
			rules: [
				{
					id: "go",
					match: { kind: "words", word: "go" },
					flags: [],
					summary: "go",
				},
			],
		});
		// `flags: []` renders exactly what an absent field renders: no flag
		// area, the form line closing the block.
		expect(helpText(flagless, "go")).toBe(
			["go — go", "  /flagless go", "", DEFAULT_FOOTER].join("\n"),
		);
	});

	test("pointer targets the given path or the root", () => {
		expect(pointer(web)).toBe("See: /web --help.");
		expect(pointer(web, "cookies/remove")).toBe(
			"See: /web cookies remove --help.",
		);
	});

	test("renderers reject malformed paths", () => {
		// The paths are type-checked (`CommandNodePaths`); resolve's throw stays
		// as the runtime guard for dynamically built strings, exercised here.
		// @ts-expect-error — "bogus" is not a rule path of web
		expect(() => usageLine(web, "bogus")).toThrow();
		// @ts-expect-error — not a path under cookies
		expect(() => usageLine(web, "cookies/bogus")).toThrow();
		// @ts-expect-error — continues past a leaf rule
		expect(() => usageLine(web, "cookies/remove/extra")).toThrow();
		// @ts-expect-error — "bogus" is not a rule path of web
		expect(() => pointer(web, "bogus")).toThrow();
	});

	test("a freeform tail renders the declared suffix", () => {
		const note = defineCommand({
			name: "note",
			rules: [
				{
					id: "add",
					match: { kind: "bare" },
					summary: "take a note",
					freeform: { label: "<message>" },
				},
			],
		});
		expect(usageLine(note, "add")).toBe("Usage: /note [-- <message>]");
		// The bare rule's own page: the level's name heads it, the tail rides
		// the form line, the Free text line beneath, the footer closing as on
		// every page.
		expect(helpText(note, "add")).toBe(
			[
				"note — take a note",
				"  /note [-- <message>]",
				`  Free text: ${DEFAULT_TAIL}`,
				"",
				DEFAULT_FOOTER,
			].join("\n"),
		);
	});

	test("a bare rule beside a tail-carrying words rule: the bare form stated only by its block", () => {
		// The collapsed line opens with the address and carries only the words
		// rule's tail token — no entry for the bare rule's address.
		expect(describeCommand(duotail)).toBe("/duotail add [-- <message>]");
		// The bare block leads the page and states the bare form; the words
		// rule's block carries its tail.
		expect(helpText(duotail)).toBe(
			[
				"duotail",
				"  /duotail",
				"",
				"add — add an entry",
				"  /duotail add [-- <message>]",
				`  Free text: ${DEFAULT_TAIL}`,
				"",
				DEFAULT_FOOTER,
			].join("\n"),
		);
	});

	test("an error route's form renders the freeform suffix", () => {
		const err = asError(route(fallbackish, "a b"));
		expect(err.reason).toBe("arity");
		expect(err.form).toBe("fallbackish <group> [-- <message>]");
	});

	test("the block page whose only block is the bare rule's closes with the footer like every page", () => {
		// The bare rule is the page's one block — the footer still closing the
		// page.
		expect(helpText(bareish)).toBe(
			["bareish", "  /bareish", "", DEFAULT_FOOTER].join("\n"),
		);
	});

	test("a level with no blocks degrades to its collapsed floor, with notes and the footer", () => {
		const only = defineCommand({ name: "only", rules: [] });
		expect(helpText(only)).toBe(
			["Usage: /only", "", DEFAULT_FOOTER].join("\n"),
		);

		const floory = defineCommand({
			name: "floory",
			notes: ["Keep the line."],
			rules: [],
		});
		// No rules, no blocks; the body is the collapsed floor, the notes and
		// the footer following.
		expect(helpText(floory)).toBe(
			["Usage: /floory", "", "Keep the line.", "", DEFAULT_FOOTER].join("\n"),
		);
	});

	test("the wording record overrides the tail sentence and the footer; the defaults compose when called without it", () => {
		const page = helpText(notish, "add");
		// The composed tail line: the library-owned marker and the pinned
		// default sentence together.
		expect(page).toContain(`Free text: ${DEFAULT_TAIL}`);
		expect(page).toContain(DEFAULT_FOOTER);
		// The record called with neither key composes the same page.
		expect(helpText(notish, "add", {})).toBe(page);
		// An override replaces the sentence alone — the marker and the
		// structure stay the library's.
		expect(helpText(notish, "add", { tail: "the rest is text." })).toBe(
			[
				"add",
				"  /notish add [-- <message>]",
				"  Flags:",
				"    --loud — verbose output",
				"  Free text: the rest is text.",
				"",
				DEFAULT_FOOTER,
			].join("\n"),
		);
		expect(
			helpText(notish, "add", { footer: "Every command takes --help." }),
		).toContain("\n\nEvery command takes --help.");
	});
});
