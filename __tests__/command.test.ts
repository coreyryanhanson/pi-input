import {
	argumentCompletions,
	type Command,
	CommandPaths,
	defineCommand,
	defineGroup,
	describeCommand,
	Handlers,
	helpText,
	menuLines,
	pointer,
	reservedLiterals,
	route,
	type Rule,
	usageLine,
} from "../src/command/index.ts";
import { describe, expect, test } from "vitest";
import { asError, asHelp, asRun, expectRow, sweepLiveness } from "./helpers.ts";

// Main engine fixture: /web with two verb families.
const cookies = defineGroup({
	usage:
		"list | clear [--confirm] | import [<file>] | export [<file>] | remove <name> [--confirm] | forget <domain> [--confirm]",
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
			slots: [{ kind: "word", name: "file", optional: true }],
			summary: "import cookies",
		},
		{
			id: "export",
			match: { kind: "words", word: "export" },
			slots: [{ kind: "word", name: "file", optional: true }],
			summary: "export cookies",
		},
		{
			id: "remove",
			match: { kind: "words", word: "remove" },
			slots: [{ kind: "word", name: "name" }],
			flags: { known: ["confirm"] },
			summary: "remove one cookie",
		},
		{
			id: "forget",
			match: { kind: "words", word: "forget" },
			slots: [{ kind: "word", name: "domain" }],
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
			slots: [{ kind: "word", name: "name" }],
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
			slots: [{ kind: "word", name: "name" }],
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
			slots: [{ kind: "word", name: "name" }],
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
			slots: [{ kind: "word", name: "name" }],
			summary: "switch to a profile",
		},
	],
});

const web = defineCommand({
	name: "web",
	usage:
		"on | off | learn | profile | cookies | install [chromium | firefox] | status",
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
			slots: [
				{ kind: "choice", options: ["chromium", "firefox"], optional: true },
			],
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
		{
			id: "unknown",
			match: { kind: "fallback" },
			slots: [{ kind: "word", name: "verb" }],
		},
	],
});

// A tbox-shaped spec: word-prefix heads, subject rules, per-rule flags.
const tboxish = defineCommand({
	name: "tboxish",
	usage:
		"list | +<toolset> [on | off] | group <name> [edit | remove] | <group> [on | off]",
	rules: [
		{
			id: "list",
			match: { kind: "words", word: "list" },
			flags: { known: ["flat", "active", "inactive"] },
			summary: "list tools",
		},
		{
			id: "toolset",
			match: { kind: "word-prefix", prefix: "+" },
			slots: [
				{ kind: "word", name: "toolset" },
				{ kind: "choice", options: ["on", "off"], optional: true },
			],
		},
		{
			id: "group",
			match: { kind: "words", word: "group" },
			slots: [
				{ kind: "word", name: "name" },
				{ kind: "choice", options: ["edit", "remove"], optional: true },
			],
		},
		{
			id: "toggle",
			match: { kind: "fallback" },
			slots: [
				{ kind: "word", name: "group" },
				{ kind: "choice", options: ["on", "off"], optional: true },
			],
		},
	],
});

// A kb-shaped spec: a literal words rule that must shadow a like-named
// fallback subject, and a required choice slot behind a required word.
const kbish = defineCommand({
	name: "kbish",
	usage: "all <on | off> | <name> <on | off>",
	rules: [
		{ id: "home", match: { kind: "bare" } },
		{
			id: "all",
			match: { kind: "words", word: "all" },
			slots: [{ kind: "choice", options: ["on", "off"] }],
			summary: "toggle all KBs",
		},
		{
			id: "toggle",
			match: { kind: "fallback" },
			slots: [
				{ kind: "word", name: "name" },
				{ kind: "choice", options: ["on", "off"] },
			],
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
	usage: "grab <a> [b]",
	rules: [
		{
			id: "grab",
			match: { kind: "words", word: "grab" },
			slots: [
				{ kind: "word", name: "a" },
				{ kind: "word", name: "b", optional: true },
			],
			flags: { known: ["confirm"], values: ["code"] },
		},
	],
});

describe("route: help tiers", () => {
	test("--help at the root renders the root usage, even where a bare rule exists", () => {
		const r = asHelp(route(web, "--help"));
		expect(r.level).toBe("info");
		expect(r.path).toBe("");
		expect(r.message).toContain(`Usage: /web ${web.usage}`);
	});

	test("--help with a family word renders the family block, not the root", () => {
		const r = asHelp(route(web, "cookies --help"));
		expect(r.path).toBe("cookies");
		expect(r.message).toContain(`Usage: /web cookies ${cookies.usage}`);
		expect(r.message).toContain(
			"  /web cookies remove <name> --help — remove one cookie",
		);
		expect(r.message).not.toContain("Usage: /web on | off");
	});

	test("--help with payload words renders the rule block and does not run", () => {
		const r = asHelp(route(web, "cookies import x --help"));
		expect(r.message).toBe("Usage: /web cookies import [<file>]");
		// --help wins over arity too: the help check precedes the arity check.
		const over = route(web, "cookies import a b --help");
		expect(over).toMatchObject({
			kind: "help",
			path: "cookies/import",
			message: "Usage: /web cookies import [<file>]",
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
		expect(r.message).toBe("Usage: /kbish <name> <on | off>");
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
		expect(r.path).toBe("");
		expect(r.message).toContain("Usage: /bareless on | off");
		expect(r.message).toContain("  /bareless on --help — turn on");
	});

	test("flags-only input at a level with a bare rule resolves against the bare rule", () => {
		// Three words siblings declare it: enumerated, no pointer.
		const r = asError(route(web, "cookies --confirm"));
		expect(r.reason).toBe("unknown-flag");
		expect(r.path).toBe("cookies/home");
		expect(r.message).toBe(
			"Unknown flag --confirm for /web cookies. Known on: /web cookies clear, /web cookies remove, /web cookies forget.",
		);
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
		const r = asRun(route(web, "profile clear x"));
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

	test("words beyond the slot room are an arity error", () => {
		const r = asError(route(tboxish, "+paint on extra"));
		expect(r.reason).toBe("arity");
	});

	test("a bare prefix token is refused as an empty subject", () => {
		const r = asError(route(tboxish, "+"));
		expect(r.reason).toBe("empty-subject");
		expect(r.message).toBe(
			"Expected /tboxish +<toolset> [on | off]. See: /tboxish + --help.",
		);
	});

	// A word-prefix rule whose choice slot follows the stripped subject.
	const glyphThen = defineCommand({
		name: "glyphthen",
		usage: "+<kb> [on | off]",
		rules: [
			{
				id: "toggle",
				match: { kind: "word-prefix", prefix: "+" },
				slots: [
					{ kind: "word", name: "kb" },
					{ kind: "choice", options: ["on", "off"], optional: true },
				],
			},
		],
	});

	test("a wrong slot word after the subject is a dead enum refusal", () => {
		const r = asError(route(glyphThen, "+paint junk"));
		expect(r.reason).toBe("enum");
		expect(r.form).toBe("glyphthen +<kb> [on | off]");
		expect(r.message).toBe(
			'Expected /glyphthen +<kb> [on | off]; got "junk". See: /glyphthen + --help.',
		);
	});

	test("an unfilled required slot after the subject is the missing refusal", () => {
		const required = defineCommand({
			name: "glyphthen",
			usage: "+<kb> <on | off>",
			rules: [
				{
					id: "toggle",
					match: { kind: "word-prefix", prefix: "+" },
					slots: [
						{ kind: "word", name: "kb" },
						{ kind: "choice", options: ["on", "off"] },
					],
				},
			],
		});
		const r = asError(route(required, "+paint"));
		expect(r.reason).toBe("missing");
		expect(r.message).toBe(
			"Expected /glyphthen +<kb> <on | off>. See: /glyphthen + --help.",
		);
	});
});

describe("route: choice slots", () => {
	test("an accepted slot word runs", () => {
		const r = asRun(route(web, "install firefox"));
		expect(r.args).toEqual(["firefox"]);
	});

	test("a refused slot word quotes the rule's derived grammar", () => {
		const r = asError(route(web, "install junk"));
		expect(r.reason).toBe("enum");
		expect(r.message).toBe(
			'Expected /web install [chromium | firefox]; got "junk". See: /web install --help.',
		);
	});

	test("a required slot with zero payload is the missing refusal", () => {
		const r = asError(route(kbish, "all"));
		expect(r.reason).toBe("missing");
		expect(r.message).toBe(
			"Expected /kbish all <on | off>. See: /kbish all --help.",
		);
	});

	// A rejected flag outranks the repairable missing state: no continuation
	// removes a committed token, so the flag is diagnosed first. A flag that
	// resolves against the claimed rule leaves the line pending.
	test("an unknown flag on an incomplete line is the unknown-flag refusal", () => {
		const r = asError(route(kbish, "all --bogus"));
		expect(r.reason).toBe("unknown-flag");
		expect(r.message).toBe("Unknown flag --bogus. See: /kbish all --help.");
		const valid = asError(route(valish, "grab --confirm"));
		expect(valid.reason).toBe("missing");
		expect(valid.message).toBe(
			"Expected /valish grab <a> [<b>]. See: /valish grab --help.",
		);
	});

	test("a rule whose first slot is required refuses zero payload as missing", () => {
		const r = asError(route(tboxish, "group"));
		expect(r.reason).toBe("missing");
		expect(r.message).toBe(
			"Expected /tboxish group <name> [edit | remove]. See: /tboxish group --help.",
		);
	});

	test("an optional choice slot runs with the word alone", () => {
		const r = asRun(route(tboxish, "group g1"));
		expect(r.args).toEqual(["g1"]);
	});

	test("a choice slot's word follows the word slot", () => {
		const accepted = asRun(route(tboxish, "group g1 edit"));
		expect(accepted.args).toEqual(["g1", "edit"]);

		const refused = asError(route(tboxish, "group g1 junk"));
		expect(refused.reason).toBe("enum");
	});

	test("a rule with a required choice behind a required word refuses the word alone", () => {
		const r = asError(route(kbish, "mykb"));
		expect(r.reason).toBe("missing");
		expect(r.message).toBe(
			"Expected /kbish <name> <on | off>. See: /kbish --help.",
		);
	});

	test("a required choice behind a required word accepts word + verb", () => {
		const r = asRun(route(kbish, "mykb off"));
		expect(r.args).toEqual(["mykb", "off"]);
	});

	test("over-arity wins over the choice slot", () => {
		const r = asError(route(kbish, "mykb on extra"));
		expect(r.reason).toBe("arity");
	});
});

// A required choice behind a required word: the required prefix is two, so
// a one-word line stops as missing while a continuation is possible, and a
// reserved word in the word slot is refused — the static reading the slots
// shape judges by.
const tailish = defineCommand({
	name: "tailish",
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

describe("route: the required prefix and the static choice index", () => {
	test("a line short of the required prefix is the missing refusal", () => {
		const r = asError(route(tailish, "set junk"));
		expect(r.reason).toBe("missing");
		expect(r.message).toBe(
			"Expected /tailish set <key> <on | off>. See: /tailish set --help.",
		);
	});

	test("the line runs once the required prefix is filled", () => {
		const r = asRun(route(tailish, "set junk on"));
		expect(r.args).toEqual(["junk", "on"]);
	});

	test("the completer keeps the short line live for the choice slot", async () => {
		// The missing refusal is pending while the line may continue: the
		// choice slot's options stay offerable at their declared position.
		const complete = argumentCompletions(tailish);
		await expectRow(complete, "set junk ", [
			"set junk on ",
			"set junk off ",
			"set junk --help ",
		]);
	});

	test("a reserved word in the word slot is refused — the choice index alone is exempt", () => {
		// The reserved scan precedes the required-prefix minimum, and the
		// exemption is static: "on" is the choice slot's own word, but at the
		// word slot's index 0 it is supplier data — refused, not pending.
		const r = asError(route(tailish, "set on"));
		expect(r.reason).toBe("reserved");
	});

	test("the completer offers --help alone for the reserved word slot", async () => {
		const complete = argumentCompletions(tailish);
		await expectRow(complete, "set on ", ["set on --help "]);
	});

	test("an earlier reserved word stays refused once the slot word lands", () => {
		const r = asError(route(tailish, "set off on"));
		expect(r.reason).toBe("reserved");
	});

	test("the choice slot's own word is exempt from the reserved scan", () => {
		// "on" is tree-reserved, but at the choice slot's index it is the
		// declared grammar: the line runs.
		const r = asRun(route(tboxish, "g1 on"));
		expect(r.args).toEqual(["g1", "on"]);
	});

	test("the glyph subject is exempt from the reserved scan", () => {
		// "list" is tree-reserved, but the glyph claims the token — the
		// word-prefix rule's subject exemption — so "+list" routes.
		const r = asRun(route(tboxish, "+list"));
		expect(r.args).toEqual(["list"]);
	});
});

describe("route: value flags and the = grammar", () => {
	test("a value flag maps to its value without the =", () => {
		const r = asRun(route(valish, "grab x --code=abc"));
		expect(r.flags.get("code")).toBe("abc");
	});

	test("a bare value flag is a missing-value error", () => {
		const r = asError(route(valish, "grab x --code"));
		expect(r.reason).toBe("missing-value");
		expect(r.message).toBe(
			"Flag --code is missing its value; use --code=<value>. See: /valish grab --help.",
		);
	});

	test("an empty = value is an empty-value error", () => {
		const r = asError(route(valish, "grab x --code="));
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
		const r = asRun(route(valish, 'grab x --code="a b"'));
		expect(r.flags.get("code")).toBe('"a');
		expect(r.args).toEqual(["x", 'b"']);
	});

	test("quoting the whole flag token makes inner whitespace part of the value", () => {
		const r = asRun(route(valish, 'grab x "--code=a b"'));
		expect(r.flags.get("code")).toBe("a b");
		expect(r.args).toEqual(["x"]);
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

// Four words siblings declare --f, a fifth does not: the cap case.
const manyish = defineCommand({
	name: "manyish",
	usage: "a | b | c | d | e",
	rules: [
		{ id: "a", match: { kind: "words", word: "a" }, flags: { known: ["f"] } },
		{ id: "b", match: { kind: "words", word: "b" }, flags: { known: ["f"] } },
		{ id: "c", match: { kind: "words", word: "c" }, flags: { known: ["f"] } },
		{ id: "d", match: { kind: "words", word: "d" }, flags: { known: ["f"] } },
		{ id: "e", match: { kind: "words", word: "e" } },
	],
});

// A bare sibling that declares the flag a words sibling rejects: enumerated,
// its address — the level itself — typeable with the token.
const mixedish = defineCommand({
	name: "mixedish",
	usage: "a | +t<toolset>",
	rules: [
		{ id: "home", match: { kind: "bare" }, flags: { known: ["v"] } },
		{ id: "a", match: { kind: "words", word: "a" } },
		{
			id: "toolset",
			match: { kind: "word-prefix", prefix: "+t" },
			slots: [{ kind: "word", name: "toolset" }],
			flags: { known: ["v"] },
		},
	],
});

describe("route: unknown-flag sibling enumeration", () => {
	test("more than three accepting siblings cap the list at the family block", () => {
		const r = asError(route(manyish, "e --f"));
		expect(r.reason).toBe("unknown-flag");
		expect(r.path).toBe("e");
		expect(r.message).toBe(
			"Unknown flag --f for /manyish e. See: /manyish --help.",
		);
	});

	test("a bare sibling that accepts the token is enumerated — its address is the level itself", () => {
		const r = asError(route(mixedish, "a --v"));
		expect(r.message).toBe(
			"Unknown flag --v for /mixedish a. Known on: /mixedish.",
		);
		// The listed address typed with the token runs; the word-prefix sibling
		// also declares --v but stays unlisted — its address is the bare prefix,
		// and prefix plus token is an empty-subject error, not a run.
		expect(route(mixedish, "--v")).toMatchObject({ kind: "run" });
		expect(asError(route(mixedish, "+t --v")).reason).toBe("empty-subject");
	});

	test("flags carried to a level with no bare rule enumerate at the epilogue", () => {
		const r = asError(route(tboxish, "--flat"));
		expect(r.message).toBe(
			"Unknown flag --flat for /tboxish. Known on: /tboxish list.",
		);
	});

	test("every enumerated address accepts the offending token when typed back", () => {
		// Each verb's own payload grammar rides along: clear takes none, remove
		// and forget one.
		for (const [verb, arg] of [
			["clear", ""],
			["remove", " x"],
			["forget", " d"],
		]) {
			expect(route(web, `cookies ${verb}${arg} --confirm`)).toMatchObject({
				kind: "run",
				flags: new Map([["confirm", true]]),
			});
		}
	});
});

// The freeform tail: after a `--` separator the raw remainder is one text
// field — unsplit, undecoded, flag-free — amputated at the entry before any
// rule is consulted. A bare `--` on a rule without the field refuses with
// the `Unknown flag --.` sentence; the head's own errors outrank it.
const notish = defineCommand({
	name: "notish",
	usage: "add [-- <message>]",
	rules: [
		{
			id: "add",
			match: { kind: "words", word: "add" },
			flags: { known: ["loud"] },
			freeform: { label: "<message>" },
		},
	],
});

const wideish = defineCommand({
	name: "wideish",
	usage: "<a> <b> <c>",
	rules: [
		{
			id: "hold",
			match: { kind: "fallback" },
			slots: [
				{ kind: "word", name: "a" },
				{ kind: "word", name: "b" },
				{ kind: "word", name: "c" },
			],
		},
	],
});

const sendish = defineCommand({
	name: "sendish",
	usage: "send <target> [on | off] [-- <note>]",
	rules: [
		{
			id: "send",
			match: { kind: "words", word: "send" },
			slots: [
				{ kind: "word", name: "target" },
				{ kind: "choice", options: ["on", "off"], optional: true },
			],
			freeform: { label: "<note>" },
		},
	],
});

const fallbackish = defineCommand({
	name: "fallbackish",
	usage: "<group> [-- <message>]",
	rules: [
		{
			id: "say",
			match: { kind: "fallback" },
			slots: [{ kind: "word", name: "group" }],
			freeform: { label: "<message>" },
		},
	],
});

const prefixish = defineCommand({
	name: "prefixish",
	usage: "+<toolset> [-- <message>]",
	rules: [
		{
			id: "tool",
			match: { kind: "word-prefix", prefix: "+" },
			slots: [{ kind: "word", name: "toolset" }],
			freeform: { label: "<message>" },
		},
	],
});

const notebare = defineCommand({
	name: "notebare",
	usage: "[-- <message>]",
	rules: [
		{
			id: "note",
			match: { kind: "bare" },
			freeform: { label: "<message>" },
		},
	],
});

describe("route: freeform tail", () => {
	test("the raw tail reaches the run as text, whitespace and quotes intact", () => {
		const r = asRun(route(notish, "add -- hello  world "));
		expect(r.text).toBe("hello  world ");
		const led = asRun(route(notish, "add -- \t x"));
		expect(led.text).toBe("x"); // one whole leading run, no more
		const mid = asRun(route(notish, "add -- a \t b"));
		expect(mid.text).toBe("a \t b");
		const quoted = asRun(route(notish, 'add -- "quoted note" C:\\path'));
		expect(quoted.text).toBe('"quoted note" C:\\path');
	});

	test("a quoted -- is the separator, as the flag token it would refuse as", () => {
		const r = asRun(route(notish, 'add "--" body'));
		expect(r.text).toBe("body");
	});

	test("a -- typed inside an unterminated quote is not the separator", () => {
		// The recovery re-read is text, not structure: the -- stays a flag
		// token and the line refuses as unknown-flag, never amputating a tail
		// out of the quoted region.
		const r = asError(route(sendish, 'send "a -- on'));
		expect(r.reason).toBe("unknown-flag");
		expect(r.message).toBe("Unknown flag --. See: /sendish send --help.");
	});

	test("only the first -- is the separator; a second one is data", () => {
		const r = asRun(route(notish, "add -- a -- b"));
		expect(r.text).toBe("a -- b");
	});

	test("a freeform run carries the tail as text: undefined without the separator, empty when committed-but-empty", () => {
		const body = asRun(route(notebare, "-- body"));
		expect(body.text).toBe("body");
		const bare = asRun(route(notebare, ""));
		expect(bare.text).toBe(undefined);
		const empty = asRun(route(notebare, "--"));
		expect(empty.text).toBe("");
		const spaced = asRun(route(notebare, "-- "));
		expect(spaced.text).toBe("");
		const plain = asRun(route(notish, "add"));
		expect(plain.text).toBe(undefined);
	});

	test("flags before the separator resolve against the rule's own flags", () => {
		const ok = asRun(route(notish, "add --loud -- note"));
		expect(ok.flags).toEqual(new Map([["loud", true]]));
		expect(ok.text).toBe("note");
		const bad = asError(route(notish, "add --bogus -- y"));
		expect(bad.reason).toBe("unknown-flag");
		expect(bad.message).toBe("Unknown flag --bogus. See: /notish add --help.");
	});

	test("--help in the head wins at every tier even with a separator present", () => {
		expect(route(notish, "add --help -- x")).toMatchObject({ kind: "help" });
		expect(route(web, "--help -- x")).toMatchObject({ kind: "help" });
	});

	test("--help in the tail is text on a freeform rule", () => {
		const free = asRun(route(notish, "add -- --help"));
		expect(free.text).toBe("--help");
	});

	test("a bare -- on a rule without freeform refuses at the run site at every tier, never at a menu", () => {
		const rows: Array<[string, string]> = [
			// [line, message] — leaf, root and sub-level sites.
			["on -- x", "Unknown flag --. See: /web on --help."],
			["-- body", "Unknown flag --. See: /web --help."],
			["cookies -- show edit", "Unknown flag --. See: /web cookies --help."],
		];
		for (const [line, message] of rows) {
			const r = asError(route(web, line));
			expect(r.reason).toBe("unclaimed-tail");
			expect(r.message).toBe(message);
		}
		// The multi-level descent refuses at the sub level instead of its menu.
		const sub = asError(route(web, "cookies -- show edit"));
		expect(sub.path).toBe("cookies/home");
		expect(sub.form).toBe("web cookies");
		const bare = asError(route(bareless, "-- x"));
		expect(bare.reason).toBe("unclaimed-tail");
		expect(bare.message).toBe("Unknown flag --. See: /bareless --help.");
		// The epilogue site: the level's path and form, not a rule's.
		expect(bare.path).toBe("");
		expect(bare.form).toBe("bareless on | off");
	});

	test("the tail's word does not count toward the payload", () => {
		// The tail's word is not payload: three head words fill the slot room,
		// so the line refuses at the rule's site.
		const r = asError(route(wideish, "a b c -- d"));
		expect(r.reason).toBe("unclaimed-tail");
		expect(r.message).toBe("Unknown flag --. See: /wideish --help.");
		// A head that still dies on its own keeps its judgment: arity outranks.
		const over = asError(route(wideish, "a b c d -- e"));
		expect(over.reason).toBe("arity");
	});

	test("head judgment errors outrank the refusal", () => {
		// The enum mismatch dies at the claimed rule before the tail decision.
		const enumDead = asError(route(kbish, "all bogus -- y"));
		expect(enumDead.reason).toBe("enum");
		expect(enumDead.message).toBe(
			'Expected /kbish all <on | off>; got "bogus". See: /kbish all --help.',
		);
	});

	test("composition: the choice slot judges the pre-separator payload only", () => {
		const run = asRun(route(sendish, "send alice on -- remember the milk"));
		expect(run.args).toEqual(["alice", "on"]);
		expect(run.text).toBe("remember the milk");
		// A choice value after the separator is data, not the slot.
		const tailSlot = asRun(route(sendish, "send alice -- on"));
		expect(tailSlot.args).toEqual(["alice"]);
		expect(tailSlot.text).toBe("on");
		const slotDead = asError(route(sendish, "send alice bogus -- x"));
		expect(slotDead.reason).toBe("enum");
	});

	test("a reserved word in the tail routes as data", () => {
		const data = asRun(route(sendish, "send alice -- status"));
		expect(data.text).toBe("status");
	});

	test("fallback and word-prefix rules run their freeform tail", () => {
		const fb = asRun(route(fallbackish, "group -- note"));
		expect(fb.args).toEqual(["group"]);
		expect(fb.text).toBe("note");
		const px = asRun(route(prefixish, "+edit -- m"));
		expect(px.args).toEqual(["edit"]);
		expect(px.text).toBe("m");
	});
});

describe("help renderers", () => {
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
				"  /web install [chromium | firefox] --help — install a browser",
				"  /web profile --help — manage browser profiles",
				"  /web cookies --help — manage stored cookies",
				"",
				"Focus mode: /web on|off are refused while focus holds the line.",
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

	test("describeCommand renders the grammar from the spec", () => {
		expect(describeCommand(web)).toBe(
			"/web on | off | learn | profile | cookies | install [chromium | firefox] | status",
		);
	});

	test("renderers reject malformed paths", () => {
		expect(() => usageLine(web, "bogus")).toThrow();
		expect(() => usageLine(web, "cookies/bogus")).toThrow();
		expect(() => usageLine(web, "cookies/remove/extra")).toThrow();
		expect(() => pointer(web, "bogus")).toThrow();
	});

	test("a freeform tail renders the declared suffix, and the menu line keeps --help outside it", () => {
		const note = defineCommand({
			name: "note",
			usage: "take a note",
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
		expect(helpText(note, "add")).toBe("Usage: /note [-- <message>]");
		// menuLines composes the bare form (address plus args) with a trailing
		// --help, which sits where the tail would go; formOf keeps the tail.
		expect(menuLines(note)).toEqual(["  /note --help — take a note"]);
	});

	test("a word-prefix rule's slot 0 renders glued to the glyph, and a summary puts it on the menu", () => {
		const glyph = defineCommand({
			name: "tool",
			usage: "manage tools",
			rules: [
				{
					id: "set",
					match: { kind: "word-prefix", prefix: "+" },
					slots: [{ kind: "word", name: "name" }],
					summary: "set a tool",
				},
			],
		});
		expect(usageLine(glyph, "set")).toBe("Usage: /tool +<name>");
		expect(menuLines(glyph)).toEqual(["  /tool +<name> --help — set a tool"]);
	});

	test("an error route's form renders the freeform suffix", () => {
		const err = asError(route(fallbackish, "a b"));
		expect(err.reason).toBe("arity");
		expect(err.form).toBe("fallbackish <group> [-- <message>]");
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
		// No sibling declares --nope, so this sentence keeps the pointer the
		// enumerated one drops.
		roundTrips(web, "cookies --nope", "/web cookies", helpText(web, "cookies"));
	});

	test("a fallback's pointer routes back to its level's help", () => {
		roundTrips(kbish, "mykb on extra", "/kbish", helpText(kbish));
	});

	test("a handler re-rendering its own path gets the typed form", () => {
		const r = asRun(route(tboxish, "+paint on"));
		expect(r.path).toBe("toolset");
		expect(helpText(tboxish, r.path).split("\n")[0]).toBe(
			"Usage: /tboxish +<toolset> [on | off]",
		);
	});
});

describe("reservedLiterals", () => {
	test("derives words plus enum values, excluding a fallback's selector", () => {
		const literals = [...reservedLiterals(tboxish)].sort();
		// words: list, group; enums: on, off, edit, remove. The fallback rule
		// contributes no selector words; the word-prefix rule's enum does.
		expect(literals).toEqual(["edit", "group", "list", "off", "on", "remove"]);
	});

	test("collects the literals of the whole tree — reservation is tree-scoped", () => {
		const literals = reservedLiterals(web);
		// the root's words, install's enum, and both subs' words and enums —
		// one set.
		for (const literal of [
			"on",
			"install",
			"firefox",
			"clear-all",
			"forget",
			"session",
		]) {
			expect(literals.has(literal)).toBe(true);
		}
	});
});

describe("route: reserved words in supplier slots", () => {
	test("a reserved word captured by the root fallback is refused before any handler", () => {
		// "edit" is the group rule's enum value — tree-reserved, unclaimed at
		// the root, so the fallback captures it and the judge refuses it.
		const r = asError(route(tboxish, "edit on"));
		expect(r.reason).toBe("reserved");
		expect(r.path).toBe("");
		expect(r.form).toBe(
			"tboxish list | +<toolset> [on | off] | group <name> [edit | remove] | <group> [on | off]",
		);
		// Rendered byte-identically to unknown-input — same sentence, same level
		// site; `reason` is the only carrier of the distinction.
		expect(r.message).toBe("Unknown input for /tboxish. See: /tboxish --help.");
	});

	test("a cross-level word captured as a sub-level subject is refused", () => {
		const r = asError(route(web, "profile import"));
		expect(r.reason).toBe("reserved");
		expect(r.path).toBe("profile");
		expect(r.message).toBe(
			"Unknown input for /web profile. See: /web profile --help.",
		);
	});

	test("an own-enum value typed into the subject slot is refused — no value-based exemption", () => {
		const r = asError(route(tboxish, "group edit"));
		expect(r.reason).toBe("reserved");
	});
});

describe("argumentCompletions: candidates the value cannot express", () => {
	test("a trailing backslash drops from a quoted emission and survives unquoted", async () => {
		// A quoted token cannot end in a backslash (the trailing backslash escapes
		// the closing quote; the grammar has no other escape), so candidates the
		// value would quote drop and unquoted ones survive.
		const complete = argumentCompletions(tailish, {
			set: () => ["a b\\", "dir\\", "plain"],
		});
		await expectRow(complete, "set ", [
			"set dir\\ ",
			"set plain ",
			"set --help ",
		]);
		await expectRow(complete, 'set "', ['set "plain" ', 'set "--help" ']);
	});
});

describe("argumentCompletions: reserved words", () => {
	test("a reserved supplier word is not offered at a fallback slot; a legal name is", async () => {
		// "all" and "on" are the tree's own words — the router refuses them in
		// the <name> slot, so the supplier's copies drop; the spec's own "all"
		// still heads the list.
		const complete = argumentCompletions(kbish, {
			toggle: () => ["all", "on", "mine"],
		});
		await expectRow(complete, "", ["all ", "mine ", "--help "]);
	});

	test("a reserved supplier word is not offered at a positional slot", async () => {
		const complete = argumentCompletions(web, {
			"profile/create": () => ["import", "mine"],
		});
		await expectRow(complete, "profile create ", [
			"profile create mine ",
			"profile create --help ",
		]);
	});

	test("a prefixed subject slot keeps offering reserved words", async () => {
		// "list" is tree-reserved, but the glyph claims the rule — the judge's
		// subject exemption — so "+list" stays addressable.
		const complete = argumentCompletions(tboxish, {
			toolset: () => ["list", "legal"],
		});
		await expectRow(complete, "+", ["+list ", "+legal "]);
	});

	test("a trailing slot's supplier word is offered only at the choice index", async () => {
		// "on" is tree-reserved and the exemption is static — the choice slot's
		// index (1), not wherever the line ends — so at "set " the word slot
		// (index 0) refuses it and the popup drops the supplier's copy.
		const complete = argumentCompletions(tailish, {
			set: () => ["junk", "on"],
		});
		await expectRow(complete, "set ", ["set junk ", "set --help "]);
	});
});

/** Declares a spec named "bad" carrying these rules and asserts the
 * declaration throws with the given message fragment. */
function badSpec(rules: Rule[], pattern: RegExp): void {
	expect(() => defineCommand({ name: "bad", usage: "x", rules })).toThrow(
		pattern,
	);
}

describe("defineCommand spec validation", () => {
	// Rule builders: a canonical rule with `extra` merged in, so each case
	// states only the fields it varies.
	const words = (extra: Partial<Rule> = {}): Rule => ({
		id: "go",
		match: { kind: "words", word: "go" },
		...extra,
	});
	const bare = (extra: Partial<Rule> = {}): Rule => ({
		id: "home",
		match: { kind: "bare" },
		...extra,
	});
	const prefixed = (prefix: string, extra: Partial<Rule> = {}): Rule => ({
		id: "pre",
		match: { kind: "word-prefix", prefix },
		...extra,
	});
	const fallback = (extra: Partial<Rule> = {}): Rule => ({
		id: "fb",
		match: { kind: "fallback" },
		...extra,
	});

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
			[words({ id: "first" }), words({ id: "second" })],
			/already declares/,
		);
	});

	test("a selector word starting with a sibling prefix throws (the prefix rule owns every token beginning with the prefix, so the selector is unaddressable)", () => {
		badSpec(
			[
				prefixed("+", {
					id: "glyph",
					slots: [{ kind: "word", name: "subject" }],
				}),
				{ id: "plus", match: { kind: "words", word: "+custom" } },
			],
			/unaddressable/,
		);
		// Declaration order does not rescue it: the words rule first loses the
		// popup to the prefix slot, the prefix rule first loses the router.
		badSpec(
			[
				{ id: "plus", match: { kind: "words", word: "+custom" } },
				prefixed("+", {
					id: "glyph",
					slots: [{ kind: "word", name: "subject" }],
				}),
			],
			/unaddressable/,
		);
	});

	test("overlapping sibling prefixes throw (routing stops at the first match, so the later rule never claims the shared tokens)", () => {
		badSpec(
			[
				prefixed("+", {
					id: "plus",
					slots: [{ kind: "word", name: "subject" }],
				}),
				prefixed("++", {
					id: "plusplus",
					slots: [{ kind: "word", name: "subject" }],
				}),
			],
			/never claims them/,
		);
		// The reversed declaration is contested too: the shorter prefix
		// claims everything the longer one would.
		badSpec(
			[
				prefixed("++", {
					id: "plusplus",
					slots: [{ kind: "word", name: "subject" }],
				}),
				prefixed("+", {
					id: "plus",
					slots: [{ kind: "word", name: "subject" }],
				}),
			],
			/never claims them/,
		);
	});

	test("a duplicate id inside a sub throws", () => {
		badSpec(
			[
				words({
					id: "sub",
					sub: {
						usage: "x",
						rules: [
							{ id: "dup", match: { kind: "fallback" } },
							{ id: "dup", match: { kind: "fallback" } },
						],
					},
				}),
			],
			/duplicated/,
		);
	});

	test("an always-matching rule throws (an empty selector word, or an empty prefix)", () => {
		badSpec(
			[{ id: "empty", match: { kind: "words", word: "" } }],
			/empty selector/,
		);
		badSpec(
			[{ id: "empty", match: { kind: "word-prefix", prefix: "" } }],
			/empty selector/,
		);
	});

	test("a command name that cannot prefix a rendered line throws", () => {
		expect(() => defineCommand({ name: "", usage: "x", rules: [] })).toThrow(
			/command name "" must be non-empty/,
		);
		expect(() => defineCommand({ name: "a b", usage: "x", rules: [] })).toThrow(
			/free of "\/" and whitespace/,
		);
		expect(() => defineCommand({ name: "a/b", usage: "x", rules: [] })).toThrow(
			/free of "\/" and whitespace/,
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
		badSpec([prefixed("+", { sub: { usage: "y", rules: [] } })], /unreachable/);
	});

	test("a second fallback throws (the first owns all remaining input at the level)", () => {
		badSpec([fallback(), fallback({ id: "fb2" })], /second fallback/);
	});

	test("a non-bare rule declared after a fallback throws, while a bare rule after a fallback stays reachable", () => {
		badSpec([fallback(), words({ id: "late" })], /can never match/);
		expect(() =>
			defineCommand({
				name: "ok",
				usage: "x",
				rules: [fallback(), bare()],
			}),
		).not.toThrow();
	});

	test("a second bare rule throws (the first owns flag-free empty input at the level)", () => {
		badSpec([bare(), bare({ id: "home2" })], /second bare/);
	});

	test("a word-prefix rule without slots throws (the stripped word is slot 0, whose name renders the usage line)", () => {
		badSpec([prefixed("+")], /no slots/);
	});

	test("a word slot name that cannot render as a token or cannot fill throws, and a repeated name throws", () => {
		badSpec(
			[words({ id: "x", slots: [{ kind: "word", name: "" }] })],
			/word slot name ""/,
		);
		badSpec(
			[words({ id: "x", slots: [{ kind: "word", name: "a b" }] })],
			/word slot name "a b"/,
		);
		badSpec(
			[words({ id: "x", slots: [{ kind: "word", name: "<a>" }] })],
			/word slot name "<a>"/,
		);
		badSpec(
			[words({ id: "x", slots: [{ kind: "word", name: "--on" }] })],
			/word slot name "--on", which no payload word can fill/,
		);
		badSpec(
			[
				words({
					id: "x",
					slots: [
						{ kind: "word", name: "a" },
						{ kind: "word", name: "a" },
					],
				}),
			],
			/declares the word slot name "a" twice/,
		);
	});

	test("a required slot behind an optional one throws (binding is positional, so it could only fill when the optional slot does)", () => {
		badSpec(
			[
				words({
					id: "x",
					slots: [
						{ kind: "word", name: "a", optional: true },
						{ kind: "word", name: "b" },
					],
				}),
			],
			/required slot behind an optional one/,
		);
	});

	test("requires on a required slot throws (a required slot binds whenever its predecessors bind)", () => {
		badSpec(
			[
				words({
					id: "x",
					slots: [{ kind: "word", name: "a", requires: 1 }],
				}),
			],
			/requires on a required slot/,
		);
	});

	test("requires on a slot whose predecessor is not an optional throws (there is no bracket to nest into)", () => {
		badSpec(
			[
				words({
					id: "x",
					slots: [
						{ kind: "word", name: "a" },
						{ kind: "word", name: "b", optional: true, requires: 1 },
					],
				}),
			],
			/predecessor is not an optional/,
		);
		badSpec(
			[
				words({
					id: "x",
					slots: [{ kind: "word", name: "a", optional: true, requires: 1 }],
				}),
			],
			/predecessor is not an optional/,
		);
	});

	test("a requires chain must increase by one per slot (the fold renders one bracket level deeper)", () => {
		badSpec(
			[
				words({
					id: "x",
					slots: [
						{ kind: "word", name: "a", optional: true },
						{ kind: "word", name: "b", optional: true, requires: 2 },
					],
				}),
			],
			/chain must increase by one/,
		);
	});

	test("a nested chain runs to the end of the slot list (a later word slot could only fill behind the nested one)", () => {
		badSpec(
			[
				words({
					id: "x",
					slots: [
						{ kind: "word", name: "a", optional: true },
						{ kind: "word", name: "b", optional: true, requires: 1 },
						{ kind: "word", name: "c", optional: true },
					],
				}),
			],
			/run to the end of the slot list/,
		);
	});

	test("a word-prefix rule whose head slot is optional or a choice throws (the glyph demands a word at slot 0, and a choice there is never offered)", () => {
		badSpec(
			[
				prefixed("+", {
					slots: [{ kind: "word", name: "toolset", optional: true }],
				}),
			],
			/optional first slot/,
		);
		badSpec(
			[
				prefixed("+", {
					slots: [{ kind: "choice", options: ["on", "off"] }],
				}),
			],
			/first slot is a choice/,
		);
	});

	test("a choice slot throws unless it is the rule's single last slot", () => {
		badSpec(
			[
				words({
					id: "x",
					slots: [
						{ kind: "choice", options: ["on", "off"] },
						{ kind: "word", name: "a" },
					],
				}),
			],
			/not last/,
		);
		// An optional choice anywhere but last is unrepresentable: a positional
		// slot cannot be skipped, so the following word is indistinguishable
		// from the verb.
		badSpec(
			[
				words({
					id: "x",
					slots: [
						{ kind: "word", name: "a" },
						{ kind: "choice", options: ["on", "off"], optional: true },
						{ kind: "word", name: "b", optional: true },
					],
				}),
			],
			/not last/,
		);
		badSpec(
			[
				words({
					id: "x",
					slots: [
						{ kind: "choice", options: ["on", "off"] },
						{ kind: "choice", options: ["up", "down"], optional: true },
					],
				}),
			],
			/second choice slot/,
		);
	});

	test("a fallback whose first slot is a choice throws (the level's first token is claim territory, and the completer offers it through the supplier map alone)", () => {
		badSpec(
			[fallback({ slots: [{ kind: "choice", options: ["on", "off"] }] })],
			/first slot is a choice/,
		);
	});

	test("a sub-carrying rule declaring slots throws (the sub runs, not the rule)", () => {
		badSpec(
			[
				words({
					id: "fam",
					slots: [{ kind: "word", name: "x" }],
					sub: { usage: "y", rules: [fallback({ id: "leaf" })] },
				}),
			],
			/never does/,
		);
	});

	test("a bare rule declaring payload fields throws (it runs only on empty input)", () => {
		badSpec(
			[bare({ slots: [{ kind: "word", name: "x" }] })],
			/only on empty input/,
		);
	});

	test("a field name the spec types do not know is dead too (a typo cannot silently no-op)", () => {
		const rule = {
			id: "typo",
			match: { kind: "words", word: "a" } as const,
			maxPositional: 1,
		};
		badSpec([rule], /maxPositional.*its words rule never reads/);
	});

	test('a choice slot with an empty option list, a "--"-prefixed option, or an option that cannot render as one grammar token throws', () => {
		badSpec(
			[words({ id: "mode", slots: [{ kind: "choice", options: [] }] })],
			/empty option list/,
		);
		badSpec(
			[
				words({
					id: "mode",
					slots: [{ kind: "choice", options: ["--on"] }],
				}),
			],
			/no payload word can equal/,
		);
		badSpec(
			[
				words({
					id: "mode",
					slots: [{ kind: "choice", options: ["on off"] }],
				}),
			],
			/choice option "on off"/,
		);
	});

	test("a dead field inside a sub names its route path", () => {
		// The const launders object freshness, so the unknown field passes the
		// type's excess-property check and the runtime dead-key check throws.
		const leaf = {
			id: "leaf",
			match: { kind: "fallback" } as const,
			subject: true,
		};
		badSpec(
			[
				words({
					id: "fam",
					sub: { usage: "y", rules: [leaf] },
				}),
			],
			/"fam\/leaf" declares "subject"/,
		);
	});

	test("a bare rule declaring freeform declares cleanly; sub carrying it, or a misspelled freeForm, throws the role's dead-key message", () => {
		// The sole-word shape's rule: a bare rule plus the tail field.
		expect(() =>
			defineCommand({
				name: "note",
				usage: "take a note",
				rules: [bare({ id: "add", freeform: { label: "<message>" } })],
			}),
		).not.toThrow();
		// A sub-carrying rule never runs; its nested rules do.
		badSpec(
			[
				words({
					id: "fam",
					freeform: { label: "<message>" },
					sub: { usage: "y", rules: [fallback({ id: "leaf" })] },
				}),
			],
			/never does/,
		);
		// The typo cannot silently no-op. The const launders object freshness,
		// so the literal passes the type's excess-property check and the
		// runtime dead-key check is what throws.
		const bareTypo = {
			id: "home",
			match: { kind: "bare" } as const,
			freeForm: { label: "<message>" },
		};
		badSpec([bareTypo], /only on empty input/);
	});

	test("an empty freeform label throws (it would read as an undeclared field)", () => {
		badSpec([words({ id: "add", freeform: { label: "" } })], /empty label/);
	});

	test("a fallback declaring freeform without slots throws (the rendered form would describe a line no input routes to)", () => {
		badSpec([fallback({ freeform: { label: "<message>" } })], /without slots/);
	});

	test("a word-prefix rule declaring freeform renders its head word (the head check above refuses a slotless one)", () => {
		expect(() =>
			defineCommand({
				name: "ok",
				usage: "x",
				rules: [
					prefixed("+x", {
						slots: [{ kind: "word", name: "toolset" }],
						freeform: { label: "<message>" },
					}),
				],
			}),
		).not.toThrow();
	});

	test("an empty flag name throws (a bare -- would resolve as the flag and the amputation would silently strip it)", () => {
		badSpec([words({ flags: { known: [""] } })], /empty flag name/);
		badSpec([words({ flags: { values: [""] } })], /empty flag name/);
	});

	test("a bool flag named help throws (a bare --help is a help request before flags resolve)", () => {
		badSpec([words({ flags: { known: ["help"] } })], /unreachable/);
		// A value flag named help is reachable: --help=x is not the help token.
		expect(() =>
			defineCommand({
				name: "ok",
				usage: "x",
				rules: [words({ flags: { values: ["help"] } })],
			}),
		).not.toThrow();
		// Declared in both lists, the bool entry is still unreachable: the bare
		// token is a help request either way.
		badSpec(
			[words({ flags: { known: ["help"], values: ["help"] } })],
			/unreachable/,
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
			{ path: r.path, args: r.args, flags: r.flags, text: r.text },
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
// Argument completions over the word-prefix/subject/choice-slot specs: the
// constructs the hardest matrix rows need. No suppliers — free-form payload
// positions complete nothing, and the closed verb slot offers the enum words.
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

	test("the choice slot after a committed subject, and the room-full states", async () => {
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

	test("required-choice liveness and dead prefixes", async () => {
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
// Argument completions with suppliers over the word-prefix/subject/
// choice-slot specs: the slots own their words and the supplier waits. The
// glyph timing and the contested-fallback union live in fixtures.test.ts.
// ---------------------------------------------------------------------------

describe("argumentCompletions: tboxish with suppliers", () => {
	const complete = argumentCompletions(tboxish, {
		group: (partial: string) =>
			["alpha", "beta"].filter((n) => n.startsWith(partial)),
	});

	test("word and choice slots own their words; the supplier waits", async () => {
		const rows: Array<[string, string[] | null]> = [
			["group ", ["group alpha ", "group beta ", "group --help "]],
			["group a", ["group alpha "]],
			// The choice slot owns position 1 — the supplier is not consulted.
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

// The freeform tail is silent to the completer: the walker applies the
// router's split — one rule, two readers — so past a committed `--` nothing
// is offered (pi collapses null and [] to the same silence), while an
// uncommitted `--` under the cursor is still a flag token being typed and
// keeps its flag offers.
describe("argumentCompletions: the freeform silent region", () => {
	const complete = argumentCompletions(notish);
	const bareComplete = argumentCompletions(notebare);

	test("past a committed separator nothing is offered, for both claimant shapes", async () => {
		const rows: Array<[string, string[] | null]> = [
			["add -- ", null],
			["add -- x ", null],
			// A `--help` inside a committed tail is tail data, not a help
			// request: the region is silent all the same.
			["add -- --help ", null],
			// The boundary is positional and global: even a head that matches
			// nothing goes silent past the separator.
			["note -- ", null],
		];
		for (const [prefix, expected] of rows) {
			await expectRow(complete, prefix, expected);
		}
		const bareRows: Array<[string, string[] | null]> = [
			["note -- ", null],
			["note -- body ", null],
		];
		for (const [prefix, expected] of bareRows) {
			await expectRow(bareComplete, prefix, expected);
		}
	});

	test("a quoted -- starts the region exactly as the router's separator does", async () => {
		const rows: Array<[string, string[] | null]> = [
			// Closed-quote cursor: the token is committed, and the router
			// already reads it as the separator, so the region has begun.
			['add "--"', null],
			['add "--" ', null],
		];
		for (const [prefix, expected] of rows) {
			await expectRow(complete, prefix, expected);
		}
	});

	test("an uncommitted -- under the cursor keeps its flag offers", async () => {
		await expectRow(complete, "add --", ["add --loud ", "add --help "]);
		// The bare claimant's contested position.
		await expectRow(bareComplete, "", ["--help "]);
	});

	test("the head before the separator walks unchanged", async () => {
		const rows: Array<[string, string[] | null]> = [
			["", ["add ", "--help "]],
			["add ", ["add --loud ", "add --help "]],
			["add --l", ["add --loud "]],
			// A committed `--help` in the head still ends the walk.
			["add --help ", null],
		];
		for (const [prefix, expected] of rows) {
			await expectRow(complete, prefix, expected);
		}
	});
});

// The liveness property lives on `sweepLiveness`; this spot-checks it over
// the spec carrying the hardest constructs — the glyph path, the choice slot
// behind the stripped word, and the missing-prefix states the walker must
// keep offering candidates at — so it cannot pass vacuously.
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
	});
});

// ---------------------------------------------------------------------------
// The derivation table: each slot kind required and optional, the nested
// optional fold, and the freeform suffix's composition.
// ---------------------------------------------------------------------------

describe("derive: the grammar rendered from the slots", () => {
	function usageOf(extra: Partial<Rule> = {}): string {
		const spec = defineCommand({
			name: "d",
			usage: "x",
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
			usage: "x",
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
			usage: "x",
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
// Suite equivalence: the consumer grammar rows as slot declarations, asserted
// on the rendered form and the route.
// ---------------------------------------------------------------------------

describe("suite equivalence: the consumer grammar rows", () => {
	const eq = defineCommand({
		name: "eq",
		usage:
			"all <on | off> | install [chromium | firefox] | tools [read | write | off] | file [<file>] | guide <domain> [<guide>] | spec <domain> <spec> | solo <target> | +<toolset> [on | off] | <verb>",
		rules: [
			{
				id: "all",
				match: { kind: "words", word: "all" },
				slots: [{ kind: "choice", options: ["on", "off"] }],
			},
			{
				id: "install",
				match: { kind: "words", word: "install" },
				slots: [
					{ kind: "choice", options: ["chromium", "firefox"], optional: true },
				],
			},
			{
				id: "tools",
				match: { kind: "words", word: "tools" },
				slots: [
					{ kind: "choice", options: ["read", "write", "off"], optional: true },
				],
			},
			{
				id: "file",
				match: { kind: "words", word: "file" },
				slots: [{ kind: "word", name: "file", optional: true }],
			},
			{
				id: "guide",
				match: { kind: "words", word: "guide" },
				slots: [
					{ kind: "word", name: "domain" },
					{ kind: "word", name: "guide", optional: true },
				],
			},
			{
				id: "spec",
				match: { kind: "words", word: "spec" },
				slots: [
					{ kind: "word", name: "domain" },
					{ kind: "word", name: "spec" },
				],
			},
			{
				id: "solo",
				match: { kind: "words", word: "solo" },
				slots: [{ kind: "word", name: "target" }],
			},
			{
				id: "glyph",
				match: { kind: "word-prefix", prefix: "+" },
				slots: [
					{ kind: "word", name: "toolset" },
					{ kind: "choice", options: ["on", "off"], optional: true },
				],
			},
			{
				id: "echo",
				match: { kind: "fallback" },
				slots: [{ kind: "word", name: "verb" }],
			},
		],
	});

	test("each row renders its slot grammar", () => {
		expect(usageLine(eq, "all")).toBe("Usage: /eq all <on | off>");
		expect(usageLine(eq, "install")).toBe(
			"Usage: /eq install [chromium | firefox]",
		);
		expect(usageLine(eq, "tools")).toBe(
			"Usage: /eq tools [read | write | off]",
		);
		expect(usageLine(eq, "file")).toBe("Usage: /eq file [<file>]");
		expect(usageLine(eq, "guide")).toBe("Usage: /eq guide <domain> [<guide>]");
		expect(usageLine(eq, "spec")).toBe("Usage: /eq spec <domain> <spec>");
		expect(usageLine(eq, "solo")).toBe("Usage: /eq solo <target>");
		expect(usageLine(eq, "glyph")).toBe("Usage: /eq +<toolset> [on | off]");
	});

	test("each row routes the lines its grammar states", () => {
		// `all on | off`: the required choice.
		expect(asRun(route(eq, "all on")).args).toEqual(["on"]);
		expect(asError(route(eq, "all")).reason).toBe("missing");
		expect(asError(route(eq, "all junk")).reason).toBe("enum");
		// Optional choices: bare tools runs (the state print), a verb sets it,
		// a wrong one dies as enum.
		expect(asRun(route(eq, "install firefox")).args).toEqual(["firefox"]);
		expect(asRun(route(eq, "install")).args).toEqual([]);
		expect(asRun(route(eq, "tools")).args).toEqual([]);
		expect(asRun(route(eq, "tools write")).args).toEqual(["write"]);
		expect(asError(route(eq, "tools bogus")).reason).toBe("enum");
		// Optional words.
		expect(asRun(route(eq, "file")).args).toEqual([]);
		expect(asRun(route(eq, "file f")).args).toEqual(["f"]);
		expect(asRun(route(eq, "guide d g")).args).toEqual(["d", "g"]);
		expect(asRun(route(eq, "guide d")).args).toEqual(["d"]);
		// Two required words.
		expect(asRun(route(eq, "spec d s")).args).toEqual(["d", "s"]);
		expect(asError(route(eq, "spec d")).reason).toBe("missing");
		// The tbox solo/focus target: one required word, `+` stays handler-owned.
		expect(asRun(route(eq, "solo mygroup")).args).toEqual(["mygroup"]);
		expect(asError(route(eq, "solo")).reason).toBe("missing");
		// The glyph rule: stripped word first, optional choice last.
		expect(asRun(route(eq, "+paint on")).args).toEqual(["paint", "on"]);
		expect(asRun(route(eq, "+paint")).args).toEqual(["paint"]);
		// The menu-echo fallback: one required word, over-supply refused.
		expect(asRun(route(eq, "bogus")).args).toEqual(["bogus"]);
		expect(asError(route(eq, "bogus extra")).reason).toBe("arity");
	});
});
