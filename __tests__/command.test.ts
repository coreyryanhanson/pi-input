// oxlint-disable no-thenable -- `then` is the spec's closed-verb-slot field, not a promise
import {
	defineCommand,
	describe as describeCommand,
	Handlers,
	helpText,
	menuLines,
	pointer,
	reservedLiterals,
	route,
	usageLine,
} from "../src/command.ts";
import { describe, expect, test } from "vitest";

// A spec transcribed from PLAN §5.2's /web sketches, used as the engine
// matrix's main fixture.
const cookies = defineCommand({
	name: "cookies",
	usage:
		"list | clear [--confirm] | import [file] | export [file] | remove <name> [--confirm] | forget <domain> [--confirm]",
	rules: [
		{ id: "home", match: { kind: "bare" } },
		{
			id: "list",
			match: { kind: "words", words: ["list"] },
			summary: "list stored cookies",
		},
		{
			id: "clear",
			match: { kind: "words", words: ["clear"] },
			flags: { known: ["confirm"] },
			summary: "clear stored cookies",
		},
		{
			id: "import",
			match: { kind: "words", words: ["import"] },
			args: "[file]",
			maxPositional: 1,
			summary: "import cookies",
		},
		{
			id: "export",
			match: { kind: "words", words: ["export"] },
			args: "[file]",
			maxPositional: 1,
			summary: "export cookies",
		},
		{
			id: "remove",
			match: { kind: "words", words: ["remove"] },
			args: "<name>",
			maxPositional: 1,
			flags: { known: ["confirm"] },
			summary: "remove one cookie",
		},
		{
			id: "forget",
			match: { kind: "words", words: ["forget"] },
			args: "<domain>",
			maxPositional: 1,
			flags: { known: ["confirm"] },
			summary: "forget a domain",
		},
	],
});

const profile = defineCommand({
	name: "profile",
	usage:
		"list | create <name> | <name> | none | session | clear <name> | clear-all [--confirm] | delete <name> | prune [--confirm]",
	rules: [
		{ id: "home", match: { kind: "bare" } },
		{
			id: "list",
			match: { kind: "words", words: ["list"] },
			summary: "list profiles",
		},
		{
			id: "create",
			match: { kind: "words", words: ["create"] },
			args: "<name>",
			maxPositional: 1,
			summary: "create a profile",
		},
		{
			id: "none",
			match: { kind: "words", words: ["none"] },
			summary: "use no profile",
		},
		{
			id: "session",
			match: { kind: "words", words: ["session"] },
			summary: "use the session profile",
		},
		{
			id: "clear",
			match: { kind: "words", words: ["clear"] },
			args: "<name>",
			maxPositional: 1,
			summary: "clear a profile",
		},
		{
			id: "clear-all",
			match: { kind: "words", words: ["clear-all"] },
			flags: { known: ["confirm"] },
			summary: "clear all profiles",
		},
		{
			id: "delete",
			match: { kind: "words", words: ["delete"] },
			args: "<name>",
			maxPositional: 1,
			summary: "delete a profile",
		},
		{
			id: "prune",
			match: { kind: "words", words: ["prune"] },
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
		{ id: "on", match: { kind: "words", words: ["on"] }, summary: "turn on" },
		{
			id: "off",
			match: { kind: "words", words: ["off"] },
			summary: "turn off",
		},
		{
			id: "learn",
			match: { kind: "words", words: ["learn"] },
			summary: "learn mode",
		},
		{
			id: "status",
			match: { kind: "words", words: ["status"] },
			summary: "detailed status",
		},
		{
			id: "install",
			match: { kind: "words", words: ["install"] },
			args: "[chromium|firefox]",
			maxPositional: 1,
			then: { enum: ["chromium", "firefox"], optional: true },
			summary: "install a browser",
		},
		{
			id: "profile",
			match: { kind: "words", words: ["profile"] },
			sub: profile,
			summary: "manage browser profiles",
		},
		{
			id: "cookies",
			match: { kind: "words", words: ["cookies"] },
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
			match: { kind: "words", words: ["list"] },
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
			match: { kind: "words", words: ["group"] },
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
			match: { kind: "words", words: ["all"] },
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
		{ id: "on", match: { kind: "words", words: ["on"] }, summary: "turn on" },
		{
			id: "off",
			match: { kind: "words", words: ["off"] },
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
			match: { kind: "words", words: ["grab"] },
			args: "<a> [b]",
			maxPositional: 2,
			flags: { known: ["confirm"], values: ["code"] },
		},
	],
});

describe("route: help tiers", () => {
	test("--help at the root renders the root usage, even where a bare rule exists", () => {
		const r = route(web, "--help");
		expect(r.kind).toBe("help");
		if (r.kind !== "help") return;
		expect(r.level).toBe("info");
		expect(r.message).toContain(
			"Usage: /web on | off | learn | profile | cookies | install [chromium|firefox] | status",
		);
		expect(r.message).toContain("Focus mode: /web on|off are refused");
	});

	test("--help with a family word renders the family block, not the root", () => {
		const r = route(web, "cookies --help");
		expect(r.kind).toBe("help");
		if (r.kind !== "help") return;
		expect(r.message).toContain(`Usage: /web cookies ${cookies.usage}`);
		expect(r.message).toContain(
			"  /web cookies remove <name> --help — remove one cookie",
		);
		expect(r.message).not.toContain("Usage: /web on | off");
	});

	test("--help with payload words renders the rule block and does not run", () => {
		const r = route(web, "cookies import x --help");
		expect(r.kind).toBe("help");
		if (r.kind !== "help") return;
		expect(r.message).toBe("Usage: /web cookies import [file]");
	});

	test("--help on a closed verb renders its rule block", () => {
		const r = route(web, "on --help");
		expect(r.kind).toBe("help");
		if (r.kind !== "help") return;
		expect(r.message).toBe("Usage: /web on");
	});

	test("--help over arity still renders the rule block", () => {
		const r = route(web, "cookies import a b --help");
		expect(r.kind).toBe("help");
		if (r.kind !== "help") return;
		expect(r.message).toBe("Usage: /web cookies import [file]");
	});

	test("--help when no rule matches renders the deepest matched level", () => {
		const r = route(web, "cookies bogus --help");
		expect(r.kind).toBe("help");
		if (r.kind !== "help") return;
		expect(r.message).toContain(`Usage: /web cookies ${cookies.usage}`);
	});

	test("--help on a matched fallback renders the fallback's rule block", () => {
		// tbox pins `mygroup --help` → `Usage: /tbox <group> on`.
		const r = route(kbish, "mykb --help");
		expect(r.kind).toBe("help");
		if (r.kind !== "help") return;
		expect(r.message).toBe("Usage: /kbish toggle <name> on|off");
	});

	test("a bare help word is payload, not help", () => {
		const r = route(web, "cookies forget help");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.id).toBe("forget");
		expect(r.args).toEqual(["help"]);
	});
});

describe("route: bare rules", () => {
	test("a lone quoted-empty token is a word, not bare input", () => {
		const r = route(web, '""');
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.id).toBe("unknown");
		expect(r.args).toEqual([""]);
	});
	test("bare input runs the top-level bare rule with args: []", () => {
		const r = route(web, "");
		expect(r).toEqual({
			kind: "run",
			path: "home",
			id: "home",
			args: [],
			flags: new Map(),
		});
	});

	test("bare input at a sub runs the sub's bare rule", () => {
		const r = route(web, "cookies");
		expect(r).toEqual({
			kind: "run",
			path: "cookies/home",
			id: "home",
			args: [],
			flags: new Map(),
		});
	});

	test("a level without a bare rule renders the menu/help block", () => {
		const r = route(bareless, "");
		expect(r.kind).toBe("help");
		if (r.kind !== "help") return;
		expect(r.message).toContain("Usage: /bareless on | off");
		expect(r.message).toContain("  /bareless on --help — turn on");
	});

	test("flags-only input at a level with a bare rule resolves against the bare rule", () => {
		// cookies' bare rule declares no flags, so --confirm is unknown.
		const r = route(web, "cookies --confirm");
		expect(r.kind).toBe("error");
		if (r.kind !== "error") return;
		expect(r.reason).toBe("unknown-flag");
		expect(r.message).toBe(
			"Unknown flag --confirm. See: /web cookies home --help.",
		);
	});

	test("flags-only input at a level without a bare rule is an error, not the menu", () => {
		const r = route(bareless, "--bogus");
		expect(r.kind).toBe("error");
		if (r.kind !== "error") return;
		expect(r.reason).toBe("unknown-flag");
		expect(r.message).toBe("Unknown flag --bogus. See: /bareless --help.");
	});
});

describe("route: match kinds and ordering", () => {
	test("a closed words rule runs with no payload", () => {
		const r = route(web, "on");
		expect(r).toEqual({
			kind: "run",
			path: "on",
			id: "on",
			args: [],
			flags: new Map(),
		});
	});

	test("over-arity on a closed words rule is an arity error that does not fall through", () => {
		const r = route(web, "on junk");
		expect(r.kind).toBe("error");
		if (r.kind !== "error") return;
		expect(r.reason).toBe("arity");
		expect(r.message).toBe(
			"Too many arguments for /web on. See: /web on --help.",
		);
	});

	test("a payload word is bounded by maxPositional", () => {
		const r = route(web, "cookies import a b");
		expect(r.kind).toBe("error");
		if (r.kind !== "error") return;
		expect(r.reason).toBe("arity");
	});

	test("a literal words rule declared before the fallback shadows a like-named subject", () => {
		const r = route(kbish, "all on");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.id).toBe("all");
		expect(r.args).toEqual(["on"]);
	});

	test("the fallback runs when no words rule matched", () => {
		const r = route(kbish, "mykb on");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.id).toBe("toggle");
		expect(r.args).toEqual(["mykb", "on"]);
	});

	test("fallback ordering: words rules win over the terminal fallback", () => {
		const r = route(web, "profile clear");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.id).toBe("clear");
	});

	test("unknown input at a level with no fallback is the unknown-input error", () => {
		const r = route(bareless, "bogus");
		expect(r.kind).toBe("error");
		if (r.kind !== "error") return;
		expect(r.reason).toBe("unknown-input");
		expect(r.message).toBe(
			"Unknown input for /bareless — see /bareless --help.",
		);
	});

	test("case is strict: a mis-cased verb falls through to the fallback", () => {
		const r = route(web, "ON");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.id).toBe("unknown");
		expect(r.args).toEqual(["ON"]);
	});

	test("quoted rule words match — quotes are stripped by the tokenizer", () => {
		const r = route(web, '"cookies" "import"');
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.path).toBe("cookies/import");
		expect(r.args).toEqual([]);
	});

	test("a -- token before the verb still finds the level, then errors at the leaf", () => {
		const r = route(web, "--bogus cookies");
		expect(r.kind).toBe("error");
		if (r.kind !== "error") return;
		expect(r.reason).toBe("unknown-flag");
		expect(r.message).toBe(
			"Unknown flag --bogus. See: /web cookies home --help.",
		);
	});
});

describe("route: fallback arity bound", () => {
	test("the menu-echo fallback carries its first unmatched word", () => {
		const r = route(web, "bogus");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.id).toBe("unknown");
		expect(r.args).toEqual(["bogus"]);
	});

	test("words beyond the echo fallback's bound are an arity error", () => {
		const r = route(web, "bogus extra");
		expect(r.kind).toBe("error");
		if (r.kind !== "error") return;
		expect(r.reason).toBe("arity");
		expect(r.message).toBe(
			"Too many arguments for /web unknown. See: /web unknown --help.",
		);
	});
});

describe("route: word-prefix rules", () => {
	test("the stripped word is the subject and first payload word", () => {
		const r = route(tboxish, "+paint");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.id).toBe("toolset");
		expect(r.args).toEqual(["paint"]);
	});

	test("the subject counts as the first payload word for arity", () => {
		const r = route(tboxish, "+paint on");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.args).toEqual(["paint", "on"]);
	});

	test("words beyond maxPositional are an arity error", () => {
		const r = route(tboxish, "+paint on extra");
		expect(r.kind).toBe("error");
		if (r.kind !== "error") return;
		expect(r.reason).toBe("arity");
	});

	test("a bare prefix token is refused as an empty subject", () => {
		const r = route(tboxish, "+");
		expect(r.kind).toBe("error");
		if (r.kind !== "error") return;
		expect(r.reason).toBe("empty-subject");
		expect(r.message).toBe(
			"Expected /tboxish toolset +<toolset> [on|off]. See: /tboxish toolset --help.",
		);
	});

	test("word-prefix combined with then: the enum word follows the subject", () => {
		const accepted = route(tboxish, "+paint on");
		expect(accepted.kind).toBe("run");
		const refused = route(tboxish, "+paint junk");
		expect(refused.kind).toBe("error");
		if (refused.kind !== "error") return;
		expect(refused.reason).toBe("enum");
		expect(refused.message).toBe(
			'Expected /tboxish toolset +<toolset> [on|off]; got "junk". See: /tboxish toolset --help.',
		);
	});
});

describe("route: enum slots (then)", () => {
	test("an accepted slot word runs", () => {
		const r = route(web, "install firefox");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.id).toBe("install");
		expect(r.args).toEqual(["firefox"]);
	});

	test("a refused slot word quotes the rule's args grammar", () => {
		const r = route(web, "install junk");
		expect(r.kind).toBe("error");
		if (r.kind !== "error") return;
		expect(r.reason).toBe("enum");
		expect(r.message).toBe(
			'Expected /web install [chromium|firefox]; got "junk". See: /web install --help.',
		);
	});

	test("a required slot with zero payload is an under-arity refusal", () => {
		const r = route(kbish, "all");
		expect(r.kind).toBe("error");
		if (r.kind !== "error") return;
		expect(r.reason).toBe("arity");
		expect(r.message).toBe(
			"Expected /kbish all on|off. See: /kbish all --help.",
		);
	});

	test("a subject rule with optional then runs with args: [] on zero payload", () => {
		const r = route(tboxish, "group");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.id).toBe("group");
		expect(r.args).toEqual([]);
	});

	test("a subject rule with optional then runs with the subject alone", () => {
		const r = route(tboxish, "group g1");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.args).toEqual(["g1"]);
	});

	test("a subject rule's enum word follows the subject", () => {
		const accepted = route(tboxish, "group g1 edit");
		expect(accepted.kind).toBe("run");
		if (accepted.kind !== "run") return;
		expect(accepted.args).toEqual(["g1", "edit"]);

		const refused = route(tboxish, "group g1 junk");
		expect(refused.kind).toBe("error");
		if (refused.kind !== "error") return;
		expect(refused.reason).toBe("enum");
	});

	test("a subject rule with a required then refuses the subject alone", () => {
		const r = route(kbish, "mykb");
		expect(r.kind).toBe("error");
		if (r.kind !== "error") return;
		expect(r.reason).toBe("arity");
	});

	test("a subject rule with a required then accepts subject + slot word", () => {
		const r = route(kbish, "mykb off");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.args).toEqual(["mykb", "off"]);
	});

	test("over-arity wins over the enum slot", () => {
		const r = route(kbish, "mykb on extra");
		expect(r.kind).toBe("error");
		if (r.kind !== "error") return;
		expect(r.reason).toBe("arity");
	});
});

describe("route: value flags and the = grammar", () => {
	test("a value flag maps to its value without the =", () => {
		const r = route(valish, "grab --code=abc");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.flags.get("code")).toBe("abc");
	});

	test("a bare value flag is a missing-value error", () => {
		const r = route(valish, "grab --code");
		expect(r.kind).toBe("error");
		if (r.kind !== "error") return;
		expect(r.reason).toBe("missing-value");
		expect(r.message).toBe(
			"Flag --code is missing its value; use --code=<value>. See: /valish grab --help.",
		);
	});

	test("an empty = value is an empty-value error", () => {
		const r = route(valish, "grab --code=");
		expect(r.kind).toBe("error");
		if (r.kind !== "error") return;
		expect(r.reason).toBe("empty-value");
		expect(r.message).toBe(
			"Flag --code has an empty value; use --code=<value>. See: /valish grab --help.",
		);
	});

	test("--name=value on a bool flag is unknown", () => {
		const r = route(valish, "grab x --confirm=true");
		expect(r.kind).toBe("error");
		if (r.kind !== "error") return;
		expect(r.reason).toBe("unknown-flag");
		expect(r.message).toBe(
			"Unknown flag --confirm=true. See: /valish grab --help.",
		);
	});

	test("a bool flag maps to true", () => {
		const r = route(valish, "grab x --confirm");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.flags.get("confirm")).toBe(true);
	});

	test('no quoting inside a value: --code="a b" yields the value "a plus a stray positional b"', () => {
		const r = route(valish, 'grab --code="a b"');
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.flags.get("code")).toBe('"a');
		expect(r.args).toEqual(['b"']);
	});

	test('no quoting inside a value: --code="abc" stores literal quotes', () => {
		const r = route(valish, 'grab x --code="abc"');
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.flags.get("code")).toBe('"abc"');
	});

	test("quoting the whole flag token makes inner whitespace part of the value", () => {
		const r = route(valish, 'grab "--code=a b"');
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.flags.get("code")).toBe("a b");
		expect(r.args).toEqual([]);
	});
});

describe("route: the flag invariant", () => {
	test("a flag-shaped payload is unaddressable and fails loud", () => {
		const r = route(web, "cookies import --help.txt");
		expect(r.kind).toBe("error");
		if (r.kind !== "error") return;
		expect(r.reason).toBe("unknown-flag");
		expect(r.message).toBe(
			"Unknown flag --help.txt. See: /web cookies import --help.",
		);
	});

	test("./-prefixed and absolute paths address the file", () => {
		for (const file of ["./--help.txt", "/abs/path"]) {
			const r = route(web, `cookies import ${file}`);
			expect(r.kind).toBe("run");
			if (r.kind !== "run") return;
			expect(r.id).toBe("import");
			expect(r.args).toEqual([file]);
		}
	});

	test("--code=--help is a value, not help", () => {
		const r = route(valish, "grab x --code=--help");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.flags.get("code")).toBe("--help");
	});

	test("unknown flags are rejected even when they appear before the verb", () => {
		const r = route(valish, "--nope grab");
		expect(r.kind).toBe("error");
		if (r.kind !== "error") return;
		expect(r.reason).toBe("unknown-flag");
	});

	test("flags resolve at the leaf across an intermediate sub-carrying rule that declares none", () => {
		const r = route(web, "cookies remove x --confirm");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.path).toBe("cookies/remove");
		expect(r.args).toEqual(["x"]);
		expect(r.flags.get("confirm")).toBe(true);
	});

	test("flags may appear anywhere among the words", () => {
		const r = route(web, "cookies --confirm remove x");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.flags.get("confirm")).toBe(true);
	});
});

describe("route: free-form payloads", () => {
	test("a quoted path with spaces arrives as one argument", () => {
		const r = route(web, 'cookies import "/tmp/my cookies.txt"');
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.args).toEqual(["/tmp/my cookies.txt"]);
	});
});

describe("help renderers", () => {
	test("usageLine renders the root usage", () => {
		expect(usageLine(web)).toBe(
			"Usage: /web on | off | learn | profile | cookies | install [chromium|firefox] | status",
		);
	});

	test("usageLine renders a family's usage", () => {
		expect(usageLine(web, "web cookies")).toBe(
			`Usage: /web cookies ${cookies.usage}`,
		);
	});

	test("usageLine renders a leaf rule's args grammar", () => {
		expect(usageLine(web, "web cookies remove")).toBe(
			"Usage: /web cookies remove <name>",
		);
		expect(usageLine(web, "web on")).toBe("Usage: /web on");
	});

	test("helpText renders the family block: usage, menu, notes", () => {
		expect(helpText(web)).toBe(
			[
				"Usage: /web on | off | learn | profile | cookies | install [chromium|firefox] | status",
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
					match: { kind: "words", words: ["verify"] },
					args: "<domain> [guide]",
					maxPositional: 2,
					flags: { known: ["force"] },
					summary: "verify a guide",
					details: ["Not free: N live HTTP requests.", "Reuses the 429 retry."],
				},
			],
		});
		expect(helpText(verify, "verifyish verify")).toBe(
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

	test("menuLines renders only rules that declare a summary", () => {
		const lines = menuLines(web);
		expect(lines).toHaveLength(7);
		expect(lines.some((l) => l.includes("unknown"))).toBe(false);
		expect(lines.some((l) => l.includes("home"))).toBe(false);
	});

	test("pointer targets the given path or the root", () => {
		expect(pointer(web)).toBe("See: /web --help.");
		expect(pointer(web, "web cookies remove")).toBe(
			"See: /web cookies remove --help.",
		);
	});

	test("describe renders the grammar from the spec", () => {
		expect(describeCommand(web)).toBe(
			"/web on | off | learn | profile | cookies | install [chromium|firefox] | status",
		);
	});

	test("renderers reject malformed paths", () => {
		expect(() => usageLine(web, "cookies")).toThrow();
		expect(() => usageLine(web, "web bogus")).toThrow();
		expect(() => usageLine(web, "web cookies remove extra")).toThrow();
	});
});

describe("reservedLiterals", () => {
	test("derives the declared words plus enum values, excluding bare and fallback rules", () => {
		const literals = [...reservedLiterals(tboxish)].sort();
		// words: list, group; enums: on, off, edit, remove. The bare/fallback
		// ids ("toggle") and the word-prefix id ("toolset") contribute nothing.
		expect(literals).toEqual(["edit", "group", "list", "off", "on", "remove"]);
	});

	test("collects literals across nested subs", () => {
		const literals = [...reservedLiterals(web)].sort();
		// top-level words: on, off, learn, status, install, profile, cookies;
		// profile sub: list, create, none, session, clear, clear-all, delete,
		// prune; cookies sub: list, clear, import, export, remove, forget;
		// enums: chromium, firefox.
		expect(literals).toEqual([
			"chromium",
			"clear",
			"clear-all",
			"cookies",
			"create",
			"delete",
			"export",
			"firefox",
			"forget",
			"import",
			"install",
			"learn",
			"list",
			"none",
			"off",
			"on",
			"profile",
			"prune",
			"remove",
			"session",
			"status",
		]);
	});
});

describe("defineCommand spec validation", () => {
	test("a sub name that diverges from the carrying rule's id throws", () => {
		expect(() =>
			defineCommand({
				name: "bad",
				usage: "cookies",
				rules: [
					{
						id: "cookies",
						match: { kind: "words", words: ["cookies"] },
						sub: { name: "cookie", usage: "list", rules: [] },
					},
				],
			}),
		).toThrow(/must equal the carrying rule's id/);
	});
});

describe("path-typed dispatch", () => {
	interface Ctx {
		notify: (message: string, level: string) => void;
	}

	test("handlers[route.path] is a total lookup with no undefined branch", async () => {
		const handlers: Handlers<typeof web, Ctx> = {
			home: async (ctx, input) => {
				ctx.notify(`home ${String(input.path)}`, "info");
			},
			on: async () => undefined,
			off: async () => undefined,
			learn: async () => undefined,
			status: async () => undefined,
			install: async () => undefined,
			"profile/home": async () => undefined,
			"profile/list": async () => undefined,
			"profile/create": async () => undefined,
			"profile/none": async () => undefined,
			"profile/session": async () => undefined,
			"profile/clear": async () => undefined,
			"profile/clear-all": async () => undefined,
			"profile/delete": async () => undefined,
			"profile/prune": async () => undefined,
			"profile/switch": async () => undefined,
			"cookies/home": async () => undefined,
			"cookies/list": async () => undefined,
			"cookies/clear": async () => undefined,
			"cookies/import": async () => undefined,
			"cookies/export": async () => undefined,
			"cookies/remove": async (_ctx, input) => ({
				message: `removed ${input.args[0] ?? ""}`,
				level: "info",
			}),
			"cookies/forget": async () => undefined,
			unknown: async () => undefined,
		};

		const r = route(web, "cookies remove x --confirm");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		const handler = handlers[r.path];
		const notice = await handler(
			{ notify: () => undefined },
			{ path: r.path, args: r.args, flags: r.flags },
		);
		expect(notice).toEqual({ message: "removed x", level: "info" });
	});

	test("a handler record missing a leaf path is a type error (compile-checked)", () => {
		// Type-level only: the record below omits "cookies/export", which tsc
		// rejects under Handlers<typeof web, Ctx>. Kept as a typed assignment
		// assertion via a helper that never runs.
		const incomplete = {
			home: async () => undefined,
		};
		// @ts-expect-error — missing leaf paths must not typecheck
		const broken: Handlers<typeof web, Ctx> = incomplete;
		expect(broken).toBeDefined();
	});
});
