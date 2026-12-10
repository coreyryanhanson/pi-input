// oxlint-disable no-thenable -- `then` is the spec's closed-verb-slot field, not a promise
import {
	argumentCompletions,
	type Command,
	CommandPaths,
	defineCommand,
	defineGroup,
	describe as describeCommand,
	Handlers,
	helpText,
	pointer,
	reservedLiterals,
	route,
	type Rule,
	type Route,
	usageLine,
} from "../src/command/index.ts";
import { describe, expect, test } from "vitest";
import { expectRow, sweepLiveness } from "./helpers.ts";

// Main engine fixture: /web with two verb families.
const cookies = defineGroup({
	usage:
		"list | clear [--confirm] | import [file] | export [file] | remove <name> [--confirm] | forget <domain> [--confirm]",
	rules: [
		{ id: "home", match: { kind: "bare" } },
		{
			id: "list",
			match: { kind: "words", word: "list" },
			summary: "list stored cookies",
		},
		{
			id: "clear",
			match: { kind: "words", word: "clear" },
			flags: { known: ["confirm"] },
			summary: "clear stored cookies",
		},
		{
			id: "import",
			match: { kind: "words", word: "import" },
			args: "[file]",
			maxPositional: 1,
			summary: "import cookies",
		},
		{
			id: "export",
			match: { kind: "words", word: "export" },
			args: "[file]",
			maxPositional: 1,
			summary: "export cookies",
		},
		{
			id: "remove",
			match: { kind: "words", word: "remove" },
			args: "<name>",
			maxPositional: 1,
			flags: { known: ["confirm"] },
			summary: "remove one cookie",
		},
		{
			id: "forget",
			match: { kind: "words", word: "forget" },
			args: "<domain>",
			maxPositional: 1,
			flags: { known: ["confirm"] },
			summary: "forget a domain",
		},
	],
});

const profile = defineGroup({
	usage:
		"list | create <name> | <name> | none | session | clear <name> | clear-all [--confirm] | delete <name> | prune [--confirm]",
	rules: [
		{ id: "home", match: { kind: "bare" } },
		{
			id: "list",
			match: { kind: "words", word: "list" },
			summary: "list profiles",
		},
		{
			id: "create",
			match: { kind: "words", word: "create" },
			args: "<name>",
			maxPositional: 1,
			summary: "create a profile",
		},
		{
			id: "none",
			match: { kind: "words", word: "none" },
			summary: "use no profile",
		},
		{
			id: "session",
			match: { kind: "words", word: "session" },
			summary: "use the session profile",
		},
		{
			id: "clear",
			match: { kind: "words", word: "clear" },
			args: "<name>",
			maxPositional: 1,
			summary: "clear a profile",
		},
		{
			id: "clear-all",
			match: { kind: "words", word: "clear-all" },
			flags: { known: ["confirm"] },
			summary: "clear all profiles",
		},
		{
			id: "delete",
			match: { kind: "words", word: "delete" },
			args: "<name>",
			maxPositional: 1,
			summary: "delete a profile",
		},
		{
			id: "prune",
			match: { kind: "words", word: "prune" },
			flags: { known: ["confirm"] },
			summary: "prune profiles",
		},
		{
			id: "switch",
			match: { kind: "fallback" },
			args: "<name>",
			maxPositional: 1,
			summary: "switch to a profile",
		},
	],
});

const web = defineCommand({
	name: "web",
	usage:
		"on | off | learn | profile | cookies | install [chromium|firefox] | status",
	notes: ["Focus mode: /web on|off are refused while focus holds the line."],
	rules: [
		{ id: "home", match: { kind: "bare" } },
		{ id: "on", match: { kind: "words", word: "on" }, summary: "turn on" },
		{
			id: "off",
			match: { kind: "words", word: "off" },
			summary: "turn off",
		},
		{
			id: "learn",
			match: { kind: "words", word: "learn" },
			summary: "learn mode",
		},
		{
			id: "status",
			match: { kind: "words", word: "status" },
			summary: "detailed status",
		},
		{
			id: "install",
			match: { kind: "words", word: "install" },
			args: "[chromium|firefox]",
			maxPositional: 1,
			then: { enum: ["chromium", "firefox"], optional: true },
			summary: "install a browser",
		},
		{
			id: "profile",
			match: { kind: "words", word: "profile" },
			sub: profile,
			summary: "manage browser profiles",
		},
		{
			id: "cookies",
			match: { kind: "words", word: "cookies" },
			sub: cookies,
			summary: "manage stored cookies",
		},
		{ id: "unknown", match: { kind: "fallback" }, maxPositional: 1 },
	],
});

// A tbox-shaped spec: word-prefix heads, subject rules, per-rule flags.
const tboxish = defineCommand({
	name: "tboxish",
	usage:
		"list [--flat] | +<toolset> [on|off] | group <name> [edit|remove] | <group> [on|off]",
	rules: [
		{
			id: "list",
			match: { kind: "words", word: "list" },
			args: "[--flat]",
			flags: { known: ["flat", "active", "inactive"] },
			summary: "list tools",
		},
		{
			id: "toolset",
			match: { kind: "word-prefix", prefix: "+" },
			args: "+<toolset> [on|off]",
			subject: true,
			maxPositional: 2,
			then: { enum: ["on", "off"], optional: true },
		},
		{
			id: "group",
			match: { kind: "words", word: "group" },
			args: "<name> [edit|remove]",
			subject: true,
			maxPositional: 2,
			then: { enum: ["edit", "remove"], optional: true },
		},
		{
			id: "toggle",
			match: { kind: "fallback" },
			args: "<group> [on|off]",
			subject: true,
			maxPositional: 2,
			then: { enum: ["on", "off"], optional: true },
		},
	],
});

// A kb-shaped spec: a literal words rule that must shadow a like-named
// fallback subject, and a required `then` slot.
const kbish = defineCommand({
	name: "kbish",
	usage: "all on|off | <name> on|off",
	rules: [
		{ id: "home", match: { kind: "bare" } },
		{
			id: "all",
			match: { kind: "words", word: "all" },
			args: "on|off",
			maxPositional: 1,
			then: { enum: ["on", "off"] },
			summary: "toggle all KBs",
		},
		{
			id: "toggle",
			match: { kind: "fallback" },
			args: "<name> on|off",
			subject: true,
			maxPositional: 2,
			then: { enum: ["on", "off"] },
		},
	],
});

// A level with no bare rule: bare input renders the menu, flags-only input
// resolves against an empty declared set.
const bareless = defineCommand({
	name: "bareless",
	usage: "on | off",
	rules: [
		{ id: "on", match: { kind: "words", word: "on" }, summary: "turn on" },
		{
			id: "off",
			match: { kind: "words", word: "off" },
			summary: "turn off",
		},
	],
});

// A value-flag rule for the `=` grammar and the no-quoting-inside-a-value trio.
const valish = defineCommand({
	name: "valish",
	usage: "grab <a> [b] [--code=<code>]",
	rules: [
		{
			id: "grab",
			match: { kind: "words", word: "grab" },
			args: "<a> [b]",
			maxPositional: 2,
			flags: { known: ["confirm"], values: ["code"] },
		},
	],
});

describe("route: help tiers", () => {
	test("--help at the root renders the root usage, even where a bare rule exists", () => {
		const r = asHelp(route(web, "--help"));
		expect(r.level).toBe("info");
		expect(r.message).toContain(`Usage: /web ${web.usage}`);
	});

	test("--help with a family word renders the family block, not the root", () => {
		const r = asHelp(route(web, "cookies --help"));
		expect(r.message).toContain(`Usage: /web cookies ${cookies.usage}`);
		expect(r.message).toContain(
			"  /web cookies remove <name> --help — remove one cookie",
		);
		expect(r.message).not.toContain("Usage: /web on | off");
	});

	test("--help with payload words renders the rule block and does not run", () => {
		const r = asHelp(route(web, "cookies import x --help"));
		expect(r.message).toBe("Usage: /web cookies import [file]");
		// --help wins over arity too: the help check precedes the arity check.
		const over = route(web, "cookies import a b --help");
		expect(over).toMatchObject({
			kind: "help",
			message: "Usage: /web cookies import [file]",
		});
	});

	test("--help on a closed verb renders its rule block", () => {
		const r = asHelp(route(web, "on --help"));
		expect(r.message).toBe("Usage: /web on");
	});

	test("--help when no rule matches renders the deepest matched level", () => {
		const r = asHelp(route(web, "cookies bogus --help"));
		expect(r.message).toContain(`Usage: /web cookies ${cookies.usage}`);
	});

	test("--help on a matched fallback renders the fallback's rule block", () => {
		// tbox pins `mygroup --help` → `Usage: /tbox <group> on`.
		const r = asHelp(route(kbish, "mykb --help"));
		expect(r.message).toBe("Usage: /kbish <name> on|off");
	});

	test("a bare help word is payload, not help", () => {
		const r = asRun(route(web, "cookies forget help"));
		expect(r.args).toEqual(["help"]);
	});
});

describe("route: bare rules", () => {
	test("a lone quoted-empty token is a word, not bare input", () => {
		const r = asRun(route(web, '""'));
		expect(r.args).toEqual([""]);
	});
	test("bare input runs the top-level bare rule with args: []", () => {
		const r = route(web, "");
		expect(r).toEqual({
			kind: "run",
			path: "home",
			args: [],
			flags: new Map(),
		});
	});

	test("bare input at a sub runs the sub's bare rule", () => {
		const r = route(web, "cookies");
		expect(r).toEqual({
			kind: "run",
			path: "cookies/home",
			args: [],
			flags: new Map(),
		});
	});

	test("a level without a bare rule renders the menu/help block", () => {
		const r = asHelp(route(bareless, ""));
		expect(r.message).toContain("Usage: /bareless on | off");
		expect(r.message).toContain("  /bareless on --help — turn on");
	});

	test("flags-only input at a level with a bare rule resolves against the bare rule", () => {
		// cookies' bare rule declares no flags, so --confirm is unknown.
		const r = asError(route(web, "cookies --confirm"));
		expect(r.reason).toBe("unknown-flag");
		expect(r.path).toBe("cookies/home");
		expect(r.message).toBe("Unknown flag --confirm. See: /web cookies --help.");
	});

	test("flags-only input at a level without a bare rule is an error, not the menu", () => {
		const r = asError(route(bareless, "--bogus"));
		expect(r.reason).toBe("unknown-flag");
		expect(r.path).toBe("");
		expect(r.message).toBe("Unknown flag --bogus. See: /bareless --help.");
	});
});

describe("route: match kinds and ordering", () => {
	test("a closed words rule runs with no payload", () => {
		const r = route(web, "on");
		expect(r).toEqual({
			kind: "run",
			path: "on",
			args: [],
			flags: new Map(),
		});
	});

	test("over-arity on a closed words rule is an arity error that does not fall through", () => {
		const r = asError(route(web, "on junk"));
		expect(r.reason).toBe("arity");
		expect(r.message).toBe(
			"Too many arguments for /web on. See: /web on --help.",
		);
	});

	test("a literal words rule declared before the fallback shadows a like-named subject", () => {
		const r = asRun(route(kbish, "all on"));
		expect(r.args).toEqual(["on"]);
	});

	test("fallback ordering: words rules win over the terminal fallback", () => {
		const r = asRun(route(web, "profile clear"));
		expect(r.path).toBe("profile/clear");
	});

	test("unknown input at a level with no fallback is the unknown-input error", () => {
		const r = asError(route(bareless, "bogus"));
		expect(r.reason).toBe("unknown-input");
		expect(r.path).toBe("");
		expect(r.form).toBe("bareless on | off");
		expect(r.message).toBe(
			"Unknown input for /bareless. See: /bareless --help.",
		);
	});

	test("flags are diagnosed before unknown input when no rule matches", () => {
		const r = asError(route(bareless, "bogus --nope"));
		expect(r).toMatchObject({ kind: "error", reason: "unknown-flag" });
		expect(r.path).toBe("");
		expect(r.message).toBe("Unknown flag --nope. See: /bareless --help.");
	});

	test("an error at an intermediate level carries that level's path", () => {
		const r = asError(route(web, "cookies bogus"));
		expect(r.reason).toBe("unknown-input");
		expect(r.path).toBe("cookies");
	});

	test("case is strict: a mis-cased verb falls through to the fallback", () => {
		const r = asRun(route(web, "ON"));
		expect(r.args).toEqual(["ON"]);
	});

	test("quoted rule words match — quotes are stripped by the tokenizer", () => {
		const r = asRun(route(web, '"cookies" "import"'));
		expect(r.path).toBe("cookies/import");
		expect(r.args).toEqual([]);
	});

	test("a -- token before the verb still finds the level, then errors at the leaf", () => {
		const r = asError(route(web, "--bogus cookies"));
		expect(r.reason).toBe("unknown-flag");
		expect(r.path).toBe("cookies/home");
	});
});

describe("route: fallback arity bound", () => {
	test("the menu-echo fallback carries its first unmatched word", () => {
		const r = asRun(route(web, "bogus"));
		expect(r.args).toEqual(["bogus"]);
	});

	test("words beyond the echo fallback's bound are an arity error", () => {
		const r = asError(route(web, "bogus extra"));
		expect(r.reason).toBe("arity");
		expect(r.message).toBe("Too many arguments for /web. See: /web --help.");
	});
});

describe("route: word-prefix rules", () => {
	test("the stripped word is the subject and first payload word", () => {
		const r = asRun(route(tboxish, "+paint"));
		expect(r.args).toEqual(["paint"]);
	});

	test("the subject counts as the first payload word for arity", () => {
		const r = asRun(route(tboxish, "+paint on"));
		expect(r.args).toEqual(["paint", "on"]);
	});

	test("words beyond maxPositional are an arity error", () => {
		const r = asError(route(tboxish, "+paint on extra"));
		expect(r.reason).toBe("arity");
	});

	test("a bare prefix token is refused as an empty subject", () => {
		const r = asError(route(tboxish, "+"));
		expect(r.reason).toBe("empty-subject");
		expect(r.message).toBe(
			"Expected /tboxish +<toolset> [on|off]. See: /tboxish + --help.",
		);
	});

	// A word-prefix rule is subject-shaped without declaring subject: true.
	const glyphThen = defineCommand({
		name: "glyphthen",
		usage: "+<kb> [on|off]",
		rules: [
			{
				id: "toggle",
				match: { kind: "word-prefix", prefix: "+" },
				args: "+<kb> [on|off]",
				maxPositional: 2,
				then: { enum: ["on", "off"], optional: true },
			},
		],
	});

	test("an optional then slot runs on the stripped subject alone", () => {
		const r = asRun(route(glyphThen, "+paint"));
		expect(r.args).toEqual(["paint"]);
	});

	test("a wrong slot word after the subject is a dead enum refusal", () => {
		const r = asError(route(glyphThen, "+paint junk"));
		expect(r.reason).toBe("enum");
		expect(r.form).toBe("glyphthen +<kb> [on|off]");
		expect(r.message).toBe(
			'Expected /glyphthen +<kb> [on|off]; got "junk". See: /glyphthen + --help.',
		);
	});

	test("a required then slot missing after the subject is an arity refusal", () => {
		const required = defineCommand({
			name: "glyphthen",
			usage: "+<kb> on|off",
			rules: [
				{
					id: "toggle",
					match: { kind: "word-prefix", prefix: "+" },
					args: "+<kb> on|off",
					maxPositional: 2,
					then: { enum: ["on", "off"], optional: false },
				},
			],
		});
		const r = asError(route(required, "+paint"));
		expect(r.reason).toBe("arity");
		expect(r.message).toBe(
			"Expected /glyphthen +<kb> on|off. See: /glyphthen + --help.",
		);
	});
});

describe("route: enum slots (then)", () => {
	test("an accepted slot word runs", () => {
		const r = asRun(route(web, "install firefox"));
		expect(r.args).toEqual(["firefox"]);
	});

	test("a refused slot word quotes the rule's args grammar", () => {
		const r = asError(route(web, "install junk"));
		expect(r.reason).toBe("enum");
		expect(r.message).toBe(
			'Expected /web install [chromium|firefox]; got "junk". See: /web install --help.',
		);
	});

	test("a required slot with zero payload is an under-arity refusal", () => {
		const r = asError(route(kbish, "all"));
		expect(r.reason).toBe("arity");
		expect(r.message).toBe(
			"Expected /kbish all on|off. See: /kbish all --help.",
		);
	});

	test("a subject rule with optional then runs with args: [] on zero payload", () => {
		const r = asRun(route(tboxish, "group"));
		expect(r.args).toEqual([]);
	});

	test("a subject rule with optional then runs with the subject alone", () => {
		const r = asRun(route(tboxish, "group g1"));
		expect(r.args).toEqual(["g1"]);
	});

	test("a subject rule's enum word follows the subject", () => {
		const accepted = asRun(route(tboxish, "group g1 edit"));
		expect(accepted.args).toEqual(["g1", "edit"]);

		const refused = asError(route(tboxish, "group g1 junk"));
		expect(refused.reason).toBe("enum");
	});

	test("a subject rule with a required then refuses the subject alone", () => {
		const r = asError(route(kbish, "mykb"));
		expect(r.reason).toBe("arity");
	});

	test("a subject rule with a required then accepts subject + slot word", () => {
		const r = asRun(route(kbish, "mykb off"));
		expect(r.args).toEqual(["mykb", "off"]);
	});

	test("over-arity wins over the enum slot", () => {
		const r = asError(route(kbish, "mykb on extra"));
		expect(r.reason).toBe("arity");
	});
});

// A trailing then slot with payload room: the slot word is the last payload
// word wherever the line ends, so a wrong word before the room is full is
// repairable — the router refuses the stopped line, the completer stays live.
const tailish = defineCommand({
	name: "tailish",
	usage: "set <key> [on|off]",
	rules: [
		{
			id: "set",
			match: { kind: "words", word: "set" },
			args: "<key> [on|off]",
			maxPositional: 2,
			then: { enum: ["on", "off"] },
		},
	],
});

describe("route: a trailing then slot moves as words commit", () => {
	test("a wrong word with payload room left is refused as enum", () => {
		const r = asError(route(tailish, "set junk"));
		expect(r.reason).toBe("enum");
		expect(r.message).toBe(
			'Expected /tailish set <key> [on|off]; got "junk". See: /tailish set --help.',
		);
	});

	test("the line runs once the trailing slot word lands", () => {
		const r = asRun(route(tailish, "set junk on"));
		expect(r.args).toEqual(["junk", "on"]);
	});

	test("the completer stays live after the repairable wrong word", async () => {
		const complete = argumentCompletions(tailish);
		await expectRow(complete, "set junk ", [
			"set junk on ",
			"set junk off ",
			"set junk --help ",
		]);
	});
});

describe("route: value flags and the = grammar", () => {
	test("a value flag maps to its value without the =", () => {
		const r = asRun(route(valish, "grab --code=abc"));
		expect(r.flags.get("code")).toBe("abc");
	});

	test("a bare value flag is a missing-value error", () => {
		const r = asError(route(valish, "grab --code"));
		expect(r.reason).toBe("missing-value");
		expect(r.message).toBe(
			"Flag --code is missing its value; use --code=<value>. See: /valish grab --help.",
		);
	});

	test("an empty = value is an empty-value error", () => {
		const r = asError(route(valish, "grab --code="));
		expect(r.reason).toBe("empty-value");
		expect(r.message).toBe(
			"Flag --code has an empty value; use --code=<value>. See: /valish grab --help.",
		);
	});

	test("--name=value on a bool flag is unknown", () => {
		const r = asError(route(valish, "grab x --confirm=true"));
		expect(r.reason).toBe("unknown-flag");
		expect(r.message).toBe(
			"Unknown flag --confirm=true. See: /valish grab --help.",
		);
	});

	test("a bool flag maps to true", () => {
		const r = asRun(route(valish, "grab x --confirm"));
		expect(r.flags.get("confirm")).toBe(true);
	});

	test('no quoting inside a value: --code="a b" yields the value "a plus a stray positional b"', () => {
		const r = asRun(route(valish, 'grab --code="a b"'));
		expect(r.flags.get("code")).toBe('"a');
		expect(r.args).toEqual(['b"']);
	});

	test("quoting the whole flag token makes inner whitespace part of the value", () => {
		const r = asRun(route(valish, 'grab "--code=a b"'));
		expect(r.flags.get("code")).toBe("a b");
		expect(r.args).toEqual([]);
	});
});

describe("route: the flag invariant", () => {
	test("a flag-shaped payload is unaddressable and fails loud", () => {
		const r = asError(route(web, "cookies import --help.txt"));
		expect(r.reason).toBe("unknown-flag");
		expect(r.message).toBe(
			"Unknown flag --help.txt. See: /web cookies import --help.",
		);
	});

	test("./-prefixed and absolute paths address the file", () => {
		for (const file of ["./--help.txt", "/abs/path"]) {
			const r = asRun(route(web, `cookies import ${file}`));
			expect(r.args).toEqual([file]);
		}
	});

	test("--code=--help is a value, not help", () => {
		const r = asRun(route(valish, "grab x --code=--help"));
		expect(r.flags.get("code")).toBe("--help");
	});

	test("flags resolve at the leaf across an intermediate sub-carrying rule that declares none", () => {
		const r = asRun(route(web, "cookies remove x --confirm"));
		expect(r.path).toBe("cookies/remove");
		expect(r.args).toEqual(["x"]);
		expect(r.flags.get("confirm")).toBe(true);
	});

	test("flags may appear anywhere among the words", () => {
		const r = asRun(route(web, "cookies --confirm remove x"));
		expect(r.flags.get("confirm")).toBe(true);
	});
});

describe("route: free-form payloads", () => {
	test("a quoted path with spaces arrives as one argument", () => {
		const r = asRun(route(web, 'cookies import "/tmp/my cookies.txt"'));
		expect(r.args).toEqual(["/tmp/my cookies.txt"]);
	});
});

describe("help renderers", () => {
	test("usageLine renders the root usage", () => {
		expect(usageLine(web)).toBe(`Usage: /web ${web.usage}`);
	});

	test("usageLine renders a family's usage", () => {
		expect(usageLine(web, "cookies")).toBe(
			`Usage: /web cookies ${cookies.usage}`,
		);
	});

	test("usageLine renders a leaf rule's args grammar", () => {
		expect(usageLine(web, "cookies/remove")).toBe(
			"Usage: /web cookies remove <name>",
		);
		expect(usageLine(web, "on")).toBe("Usage: /web on");
	});

	test("helpText renders the family block: usage, menu, notes", () => {
		expect(helpText(web)).toBe(
			[
				`Usage: /web ${web.usage}`,
				"",
				"  /web on --help — turn on",
				"  /web off --help — turn off",
				"  /web learn --help — learn mode",
				"  /web status --help — detailed status",
				"  /web install [chromium|firefox] --help — install a browser",
				"  /web profile --help — manage browser profiles",
				"  /web cookies --help — manage stored cookies",
				"",
				"Focus mode: /web on|off are refused while focus holds the line.",
			].join("\n"),
		);
	});

	test("helpText renders a leaf rule block with flags and details", () => {
		const verify = defineCommand({
			name: "verifyish",
			usage: "<domain> [guide]",
			rules: [
				{
					id: "verify",
					match: { kind: "words", word: "verify" },
					args: "<domain> [guide]",
					maxPositional: 2,
					flags: { known: ["force"] },
					summary: "verify a guide",
					details: ["Not free: N live HTTP requests.", "Reuses the 429 retry."],
				},
			],
		});
		expect(helpText(verify, "verify")).toBe(
			[
				"Usage: /verifyish verify <domain> [guide]",
				"",
				"Not free: N live HTTP requests.",
				"Reuses the 429 retry.",
				"",
				"Flags: --force",
			].join("\n"),
		);
	});

	test("helpText omits the Flags line when a rule declares no flags", () => {
		const flagless = defineCommand({
			name: "flagless",
			usage: "x",
			rules: [
				{
					id: "go",
					match: { kind: "words", word: "go" },
					flags: {},
					summary: "go",
				},
			],
		});
		expect(helpText(flagless, "go")).toBe("Usage: /flagless go");
	});

	test("pointer targets the given path or the root", () => {
		expect(pointer(web)).toBe("See: /web --help.");
		expect(pointer(web, "cookies/remove")).toBe(
			"See: /web cookies remove --help.",
		);
	});

	test("describe renders the grammar from the spec", () => {
		expect(describeCommand(web)).toBe(
			"/web on | off | learn | profile | cookies | install [chromium|firefox] | status",
		);
	});

	test("renderers reject malformed paths", () => {
		expect(() => usageLine(web, "bogus")).toThrow();
		expect(() => usageLine(web, "cookies/bogus")).toThrow();
		expect(() => usageLine(web, "cookies/remove/extra")).toThrow();
		expect(() => pointer(web, "bogus")).toThrow();
	});
});

describe("route: display round-trip", () => {
	// Display text derives from the typed match, not the rule id, so every
	// invocation the engine renders must be typeable: an error pointer typed
	// back with `--help` routes to the same rule's help block — or to the
	// rule's level for bare and fallback, whose selector is the absence of
	// input and whose help is the level menu.
	function typedOf(name: string, pointer: string): string {
		return pointer.slice(name.length + 2); // strips the "/name " prefix
	}

	function pointerOf(message: string): string {
		const m = /See: (\/.+?) --help/.exec(message);
		if (m === null) throw new Error(`no pointer in: ${message}`);
		return m[1] as string;
	}

	/** Rounds one error pointer back to its help block and asserts the
	 * destination. */
	function roundTrips<C extends Command>(
		spec: C,
		input: string,
		pointer: string,
		help: string,
	): void {
		const r = asError(route(spec, input));
		expect(pointerOf(r.message)).toBe(pointer);
		const back = asHelp(
			route(spec, `${typedOf(spec.name, pointerOf(r.message))} --help`),
		);
		expect(back.message).toBe(help);
	}

	test("a words leaf's pointer routes back to its own block", () => {
		roundTrips(web, "on junk", "/web on", helpText(web, "on"));
	});

	test("a word-prefix leaf's pointer routes back to its own block", () => {
		roundTrips(tboxish, "+", "/tboxish +", helpText(tboxish, "toolset"));
	});

	test("a bare rule's pointer routes back to its level's help", () => {
		roundTrips(
			web,
			"cookies --confirm",
			"/web cookies",
			helpText(web, "cookies"),
		);
	});

	test("a fallback's pointer routes back to its level's help", () => {
		roundTrips(kbish, "mykb on extra", "/kbish", helpText(kbish));
	});

	test("a handler re-rendering its own path gets the typed form", () => {
		const r = asRun(route(tboxish, "+paint on"));
		expect(r.path).toBe("toolset");
		expect(helpText(tboxish, r.path).split("\n")[0]).toBe(
			"Usage: /tboxish +<toolset> [on|off]",
		);
	});
});

describe("reservedLiterals", () => {
	test("derives the declared words plus enum values at one level, excluding bare and fallback rules", () => {
		const literals = [...reservedLiterals(tboxish)].sort();
		// words: list, group; enums: on, off, edit, remove. Bare and fallback
		// rules contribute no selector words; the word-prefix rule's enum does.
		expect(literals).toEqual(["edit", "group", "list", "off", "on", "remove"]);
	});

	test("collects literals of the passed level only — reservation is level-scoped", () => {
		const literals = [...reservedLiterals(web)].sort();
		// root-level words and enums only: the cookies and profile words belong
		// to the root level; the subs' own literals (list, clear, create, …)
		// never reserve at the root level.
		expect(literals).toEqual([
			"chromium",
			"cookies",
			"firefox",
			"install",
			"learn",
			"off",
			"on",
			"profile",
			"status",
		]);
	});
});

/** Declares a spec named "bad" carrying these rules and asserts the
 * declaration throws with the given message fragment. */
function badSpec(rules: Rule[], pattern: RegExp): void {
	expect(() => defineCommand({ name: "bad", usage: "x", rules })).toThrow(
		pattern,
	);
}

/** Narrowing helpers: assert the route's kind and return it narrowed, so a
 * test body reads the arm's fields without a guard line per assertion. The
 * kind assertion is the failure; the throw carries the whole route. The cast
 * carries only the narrowing TS cannot express on a generic union — the
 * guard has already thrown on every other arm. */
function asRun<R extends Route<string>>(r: R): Extract<R, { kind: "run" }> {
	if (r.kind !== "run") throw new Error(JSON.stringify(r));
	return r as Extract<R, { kind: "run" }>;
}

function asError<R extends Route<string>>(r: R): Extract<R, { kind: "error" }> {
	if (r.kind !== "error") throw new Error(JSON.stringify(r));
	return r as Extract<R, { kind: "error" }>;
}

function asHelp<R extends Route<string>>(r: R): Extract<R, { kind: "help" }> {
	if (r.kind !== "help") throw new Error(JSON.stringify(r));
	return r as Extract<R, { kind: "help" }>;
}

describe("defineCommand spec validation", () => {
	test("a duplicate sibling rule id throws (two rules with one id collapse onto one handler)", () => {
		badSpec(
			[
				{ id: "dup", match: { kind: "words", word: "a" } },
				{ id: "dup", match: { kind: "words", word: "b" } },
			],
			/duplicated/,
		);
	});

	test("a duplicate selector word throws (routing stops at the first match, so the second handler would be unreachable)", () => {
		badSpec(
			[
				{ id: "first", match: { kind: "words", word: "go" } },
				{ id: "second", match: { kind: "words", word: "go" } },
			],
			/already declares/,
		);
	});

	test("a selector word starting with a sibling prefix throws (the prefix rule owns every token beginning with the prefix, so the selector is unaddressable)", () => {
		badSpec(
			[
				{
					id: "glyph",
					match: { kind: "word-prefix", prefix: "+" },
					args: "+<subject>",
					maxPositional: 1,
				},
				{ id: "plus", match: { kind: "words", word: "+custom" } },
			],
			/unaddressable/,
		);
		// Declaration order does not rescue it: the words rule first loses the
		// popup to the prefix slot, the prefix rule first loses the router.
		badSpec(
			[
				{ id: "plus", match: { kind: "words", word: "+custom" } },
				{
					id: "glyph",
					match: { kind: "word-prefix", prefix: "+" },
					args: "+<subject>",
					maxPositional: 1,
				},
			],
			/unaddressable/,
		);
	});

	test("overlapping sibling prefixes throw (routing stops at the first match, so the later rule never claims the shared tokens)", () => {
		badSpec(
			[
				{
					id: "plus",
					match: { kind: "word-prefix", prefix: "+" },
					args: "+<subject>",
					maxPositional: 1,
				},
				{
					id: "plusplus",
					match: { kind: "word-prefix", prefix: "++" },
					args: "++<subject>",
					maxPositional: 1,
				},
			],
			/never claims them/,
		);
		// The reversed declaration is contested too: the shorter prefix
		// claims everything the longer one would.
		badSpec(
			[
				{
					id: "plusplus",
					match: { kind: "word-prefix", prefix: "++" },
					args: "++<subject>",
					maxPositional: 1,
				},
				{
					id: "plus",
					match: { kind: "word-prefix", prefix: "+" },
					args: "+<subject>",
					maxPositional: 1,
				},
			],
			/never claims them/,
		);
	});

	test("a duplicate id inside a sub throws", () => {
		badSpec(
			[
				{
					id: "sub",
					match: { kind: "words", word: "sub" },
					sub: {
						usage: "x",
						rules: [
							{ id: "dup", match: { kind: "fallback" } },
							{ id: "dup", match: { kind: "fallback" } },
						],
					},
				},
			],
			/duplicated/,
		);
	});

	test("an always-matching rule throws (an empty selector word, or an empty prefix)", () => {
		badSpec(
			[{ id: "empty", match: { kind: "words", word: "" } }],
			/empty selector word/,
		);
		badSpec(
			[{ id: "empty", match: { kind: "word-prefix", prefix: "" } }],
			/empty prefix/,
		);
	});

	test("a `--`-prefixed selector throws (the token is flag or help territory before selectors match)", () => {
		badSpec(
			[{ id: "flaggy", match: { kind: "words", word: "--mode" } }],
			/could never match/,
		);
		badSpec(
			[{ id: "flaggy", match: { kind: "word-prefix", prefix: "--" } }],
			/could never match/,
		);
	});

	test("a rule id must be non-empty and free of / and whitespace (paths and handler keys derive from ids)", () => {
		badSpec(
			[{ id: "", match: { kind: "words", word: "a" } }],
			/must be non-empty/,
		);
		badSpec([{ id: "a/b", match: { kind: "words", word: "a" } }], /free of/);
		badSpec([{ id: "a b", match: { kind: "words", word: "a" } }], /free of/);
	});

	test("sub on a non-words match throws (only a words match recurses, so the nested handlers would be unreachable)", () => {
		badSpec(
			[
				{
					id: "fb",
					match: { kind: "fallback" },
					sub: { usage: "y", rules: [] },
				},
			],
			/unreachable/,
		);
		badSpec(
			[
				{
					id: "pre",
					match: { kind: "word-prefix", prefix: "+" },
					maxPositional: 1,
					sub: { usage: "y", rules: [] },
				},
			],
			/unreachable/,
		);
	});

	test("a second fallback throws (the first owns all remaining input at the level)", () => {
		badSpec(
			[
				{ id: "fb", match: { kind: "fallback" } },
				{ id: "fb2", match: { kind: "fallback" } },
			],
			/second fallback/,
		);
	});

	test("a non-bare rule declared after a fallback throws, while a bare rule after a fallback stays reachable", () => {
		badSpec(
			[
				{ id: "fb", match: { kind: "fallback" } },
				{ id: "late", match: { kind: "words", word: "a" } },
			],
			/can never match/,
		);
		expect(() =>
			defineCommand({
				name: "ok",
				usage: "x",
				rules: [
					{ id: "fb", match: { kind: "fallback" } },
					{ id: "home", match: { kind: "bare" } },
				],
			}),
		).not.toThrow();
	});

	test("a second bare rule throws (the first owns flag-free empty input at the level)", () => {
		badSpec(
			[
				{ id: "home", match: { kind: "bare" } },
				{ id: "home2", match: { kind: "bare" } },
			],
			/second bare/,
		);
	});

	test("a word-prefix rule without payload room throws (the stripped word is the first positional)", () => {
		badSpec(
			[{ id: "pre", match: { kind: "word-prefix", prefix: "+" } }],
			/arity error/,
		);
	});

	test("a negative or fractional maxPositional throws (positional room counts payload words)", () => {
		badSpec(
			[
				{
					id: "neg",
					match: { kind: "words", word: "go" },
					maxPositional: -1,
				},
			],
			/maxPositional -1/,
		);
		badSpec(
			[
				{
					id: "frac",
					match: { kind: "words", word: "go" },
					maxPositional: 1.5,
				},
			],
			/maxPositional 1.5/,
		);
	});

	test("a word-prefix rule whose args does not begin with its prefix throws (the usage line would route nothing)", () => {
		badSpec(
			[
				{
					id: "pre",
					match: { kind: "word-prefix", prefix: "+" },
					args: "<toolset>",
					maxPositional: 1,
				},
			],
			/must begin with the prefix/,
		);
	});

	test("a then slot without payload room throws (the enum word must fit in the payload)", () => {
		badSpec(
			[
				{
					id: "mode",
					match: { kind: "words", word: "mode" },
					then: { enum: ["on", "off"] },
				},
			],
			/at least 1/,
		);
		badSpec(
			[
				{
					id: "mode",
					match: { kind: "words", word: "mode" },
					subject: true,
					maxPositional: 1,
					then: { enum: ["on", "off"] },
				},
			],
			/at least 2/,
		);
		badSpec(
			[
				{
					id: "pre",
					match: { kind: "word-prefix", prefix: "+" },
					args: "+<toolset>",
					maxPositional: 1,
					then: { enum: ["on", "off"] },
				},
			],
			/at least 2/,
		);
	});

	test("a then slot with payload words past the slot throws (they would be silently unvalidated)", () => {
		badSpec(
			[
				{
					id: "mode",
					match: { kind: "words", word: "mode" },
					args: "<g> <on>",
					subject: true,
					maxPositional: 3,
					then: { enum: ["on", "off"] },
				},
			],
			/silently unvalidated/,
		);
		// A word-prefix rule is subject-shaped without the flag: the stripped
		// glyph word is the subject, so the slot pins the payload at two words.
		badSpec(
			[
				{
					id: "pre",
					match: { kind: "word-prefix", prefix: "+" },
					args: "+<toolset> <on>",
					maxPositional: 3,
					then: { enum: ["on", "off"] },
				},
			],
			/silently unvalidated/,
		);
	});

	test("a field the rule's shape never reads throws (it would be silently ignored at run time)", () => {
		// A sub-carrying rule never runs; only its nested rules do. Its `args`
		// would render in the menu while nothing routes it.
		badSpec(
			[
				{
					id: "fam",
					match: { kind: "words", word: "fam" },
					args: "<x>",
					sub: {
						usage: "y",
						rules: [{ id: "leaf", match: { kind: "fallback" } }],
					},
				},
			],
			/never does/,
		);
		// A carried flag would be dead for the same reason: the sub runs, not
		// the rule that declares it.
		badSpec(
			[
				{
					id: "fam",
					match: { kind: "words", word: "fam" },
					flags: { known: ["confirm"] },
					sub: {
						usage: "y",
						rules: [{ id: "leaf", match: { kind: "fallback" } }],
					},
				},
			],
			/never does/,
		);
		// A bare rule runs only on empty input; payload fields never apply.
		badSpec(
			[{ id: "home", match: { kind: "bare" }, maxPositional: 1 }],
			/only on empty input/,
		);
		// A bare rule's `args` would render usage grammar no input reaches.
		badSpec(
			[{ id: "home", match: { kind: "bare" }, args: "<x>" }],
			/only on empty input/,
		);
	});

	test("a field name the spec types do not know is dead too (a typo cannot silently no-op)", () => {
		const rule = {
			id: "typo",
			match: { kind: "words", word: "a" } as const,
			maxPositonal: 1,
		};
		badSpec([rule], /maxPositonal.*its words rule never reads/);
	});

	test("a then slot without args or with an empty enum throws, and subject without then throws", () => {
		badSpec(
			[
				{
					id: "mode",
					match: { kind: "words", word: "mode" },
					maxPositional: 1,
					then: { enum: ["on", "off"] },
				},
			],
			/without args/,
		);
		badSpec(
			[
				{
					id: "mode",
					match: { kind: "words", word: "mode" },
					args: "<mode>",
					maxPositional: 1,
					then: { enum: [] },
				},
			],
			/empty enum/,
		);
		badSpec(
			[{ id: "s", match: { kind: "words", word: "s" }, subject: true }],
			/subject without a then slot/,
		);
	});

	test("a dead field inside a sub names its route path", () => {
		badSpec(
			[
				{
					id: "fam",
					match: { kind: "words", word: "fam" },
					sub: {
						usage: "y",
						rules: [{ id: "leaf", match: { kind: "fallback" }, subject: true }],
					},
				},
			],
			/"fam\/leaf" declares subject/,
		);
	});
});

describe("path-typed dispatch", () => {
	interface Ctx {
		notify: (message: string, level: string) => void;
	}

	// The handlers under test are typed, not executed: every leaf needs a key
	// so the record typechecks, and only `home` asserts behavior.
	const noop = async () => undefined;

	test("handlers[route.path] is a total lookup with no undefined branch", async () => {
		const handlers: Handlers<typeof web, Ctx> = {
			home: async (ctx, input) => {
				ctx.notify(`home ${String(input.path)}`, "info");
			},
			on: noop,
			off: noop,
			learn: noop,
			status: noop,
			install: noop,
			"profile/home": noop,
			"profile/list": noop,
			"profile/create": noop,
			"profile/none": noop,
			"profile/session": noop,
			"profile/clear": noop,
			"profile/clear-all": noop,
			"profile/delete": noop,
			"profile/prune": noop,
			"profile/switch": noop,
			"cookies/home": noop,
			"cookies/list": noop,
			"cookies/clear": noop,
			"cookies/import": noop,
			"cookies/export": noop,
			"cookies/remove": noop,
			"cookies/forget": noop,
			unknown: noop,
		};

		const r = asRun(route(web, "cookies remove x --confirm"));
		const handler = handlers[r.path];
		await handler(
			{ notify: () => undefined },
			{ path: r.path, args: r.args, flags: r.flags },
		);
	});

	test("a handler record missing a leaf path is a type error (compile-checked)", () => {
		// tsc-only: the record omits "cookies/export", so this must not typecheck.
		const incomplete = {
			home: noop,
		};
		// @ts-expect-error — missing leaf paths must not typecheck
		const broken: Handlers<typeof web, Ctx> = incomplete;
		void broken;
	});

	test("a split-const sub keeps the path guarantee (compile-checked)", () => {
		// The subs are declared as their own consts via defineGroup, not inline
		// in the spec — the derivation must still reach the nested paths, so a
		// key outside the union must not typecheck (tsc-only).
		const bogus = { "cookies/nope": noop };
		// @ts-expect-error — a key outside the derived path union must not typecheck
		const broken: Handlers<typeof web, Ctx> = bogus;
		void broken;
		// And the derived union contains the nested paths.
		const paths: CommandPaths<typeof web>[] = [
			"cookies/list",
			"profile/switch",
		];
		void paths;
	});
});

// ---------------------------------------------------------------------------
// Argument completions over the word-prefix/subject/then specs: the constructs
// the hardest matrix rows need. No suppliers — free-form payload positions
// complete nothing, and the closed verb slot offers the enum words.
// ---------------------------------------------------------------------------

describe("argumentCompletions: tboxish", () => {
	const complete = argumentCompletions(tboxish);

	test("contested root with a glyph candidate", async () => {
		const rows: Array<[string, string[] | null]> = [
			// Declaration order: list, the + glyph (no trailing space), group.
			["", ["list ", "+", "group ", "--help "]],
			["l", ["list "]],
		];
		for (const [prefix, expected] of rows) {
			await expectRow(complete, prefix, expected);
		}
	});

	test("the then slot after a committed subject, and the room-full states", async () => {
		const rows: Array<[string, string[] | null]> = [
			["+paint on ", ["+paint on --help "]],
			["+paint on x ", ["+paint on x --help "]],
			[
				"list ",
				["list --flat ", "list --active ", "list --inactive ", "list --help "],
			],
			["list --fl", ["list --flat "]],
			["group ", ["group --help "]],
			["group g1 ", ["group g1 edit ", "group g1 remove ", "group g1 --help "]],
			["group g1 e", ["group g1 edit "]],
			["group g1 junk ", ["group g1 junk --help "]],
		];
		for (const [prefix, expected] of rows) {
			await expectRow(complete, prefix, expected);
		}
	});
});

describe("argumentCompletions: kbish", () => {
	const complete = argumentCompletions(kbish);

	test("required-then liveness and dead prefixes", async () => {
		const rows: Array<[string, string[] | null]> = [
			["", ["all ", "--help "]],
			["a", ["all "]],
			// Committing the fallback name leaves the line under-arity,
			// awaiting the enum word: live, not dead.
			["mykb ", ["mykb on ", "mykb off ", "mykb --help "]],
			// A rejected committed flag dooms the line even while the enum slot
			// is still typeable — no continuation removes a committed token —
			// so a pending state with dead flags offers --help alone.
			["all --bogus ", ["all --bogus --help "]],
			// Enum mismatch with the room full: dead.
			["all bad ", ["all bad --help "]],
			// Room full with the slot filled: live, but no next word.
			["all on ", ["all on --help "]],
			// Over-arity: dead.
			["all on extra ", ["all on extra --help "]],
		];
		for (const [prefix, expected] of rows) {
			await expectRow(complete, prefix, expected);
		}
	});
});

// ---------------------------------------------------------------------------
// Argument completions with suppliers over the word-prefix/subject/then
// specs: the slots own their words and the supplier waits. The glyph timing
// and the contested-fallback union live in fixtures.test.ts.
// ---------------------------------------------------------------------------

describe("argumentCompletions: tboxish with suppliers", () => {
	const complete = argumentCompletions(tboxish, {
		group: (partial: string) =>
			["alpha", "beta"].filter((n) => n.startsWith(partial)),
	});

	test("subjects and then slots own their words; the supplier waits", async () => {
		const rows: Array<[string, string[] | null]> = [
			["group ", ["group alpha ", "group beta ", "group --help "]],
			["group a", ["group alpha "]],
			// The then slot owns position 1 — the supplier is not consulted.
			[
				"group alpha ",
				["group alpha edit ", "group alpha remove ", "group alpha --help "],
			],
			// A committed fallback word is its subject; the next slot is the enum's.
			["foo ", ["foo on ", "foo off ", "foo --help "]],
			["+paint ", ["+paint on ", "+paint off ", "+paint --help "]],
		];
		for (const [prefix, expected] of rows) {
			await expectRow(complete, prefix, expected);
		}
	});
});

describe("argumentCompletions: kbish with a supplier", () => {
	test("a supplier sees the decoded partial even when the token holds a closed quote", async () => {
		// The raw partial is `"a b"c` — a closed quote with typing continued
		// past it — and the token's logical text is `a bc`; a supplier must
		// filter against the decode, not the raw region.
		const seen: string[] = [];
		const decoding = argumentCompletions(kbish, {
			toggle: (partial) => {
				seen.push(partial);
				return [];
			},
		});
		await decoding('"a b"c');
		expect(seen).toEqual(["a bc"]);
	});
});

// The liveness sweep over the spec carrying the hardest constructs:
// word-prefix subjects, subject-ordered then slots both optional and
// required, and a required-then words rule. The property itself is
// spec-independent — fixtures.test.ts runs it over the /api grammar with and
// without suppliers — and the spot-checks keep it from passing vacuously:
// the glyph path, the enum slot behind a subject, and the under-arity states
// the walker must keep offering candidates at.
describe("argumentCompletions: liveness property", () => {
	test("tboxish: every offered whole-word line routes or awaits a word", async () => {
		const reachable = await sweepLiveness(tboxish, {
			toolset: (partial) =>
				["paint", "shell"].filter((t) => t.startsWith(partial)),
			group: (partial) => ["g1", "g2"].filter((t) => t.startsWith(partial)),
			toggle: (partial) => ["kb1"].filter((t) => t.startsWith(partial)),
		});
		expect(reachable.has("+paint on")).toBe(true);
		expect(reachable.has("group g1 edit")).toBe(true);
		expect(reachable.has("kb1 on")).toBe(true);
	});
});
