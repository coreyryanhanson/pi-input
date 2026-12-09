// oxlint-disable no-thenable -- `then` is the spec's closed-verb-slot field, not a promise
import {
	defineCommand,
	describe as describeCommand,
	Handlers,
	Group,
	helpText,
	pointer,
	reservedLiterals,
	route,
	usageLine,
} from "../src/command.ts";
import { describe, expect, test } from "vitest";

// Main engine fixture: /web with two verb families.
const cookies = {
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
} as const satisfies Group;

const profile = {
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
} as const satisfies Group;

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
		expect(r.message).toContain(`Usage: /web ${web.usage}`);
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
		// --help wins over arity too: the help check precedes the arity check.
		const over = route(web, "cookies import a b --help");
		expect(over).toMatchObject({
			kind: "help",
			message: "Usage: /web cookies import [file]",
		});
	});

	test("--help on a closed verb renders its rule block", () => {
		const r = route(web, "on --help");
		expect(r.kind).toBe("help");
		if (r.kind !== "help") return;
		expect(r.message).toBe("Usage: /web on");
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
		expect(r.message).toBe("Usage: /kbish <name> on|off");
	});

	test("a bare help word is payload, not help", () => {
		const r = route(web, "cookies forget help");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.args).toEqual(["help"]);
	});
});

describe("route: bare rules", () => {
	test("a lone quoted-empty token is a word, not bare input", () => {
		const r = route(web, '""');
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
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
		expect(r.path).toBe("cookies/home");
		expect(r.message).toBe("Unknown flag --confirm. See: /web cookies --help.");
	});

	test("flags-only input at a level without a bare rule is an error, not the menu", () => {
		const r = route(bareless, "--bogus");
		expect(r.kind).toBe("error");
		if (r.kind !== "error") return;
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
		const r = route(web, "on junk");
		expect(r.kind).toBe("error");
		if (r.kind !== "error") return;
		expect(r.reason).toBe("arity");
		expect(r.message).toBe(
			"Too many arguments for /web on. See: /web on --help.",
		);
	});

	test("a literal words rule declared before the fallback shadows a like-named subject", () => {
		const r = route(kbish, "all on");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.args).toEqual(["on"]);
	});

	test("the fallback runs when no words rule matched", () => {
		const r = route(kbish, "mykb on");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.args).toEqual(["mykb", "on"]);
	});

	test("fallback ordering: words rules win over the terminal fallback", () => {
		const r = route(web, "profile clear");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.path).toBe("profile/clear");
	});

	test("unknown input at a level with no fallback is the unknown-input error", () => {
		const r = route(bareless, "bogus");
		expect(r.kind).toBe("error");
		if (r.kind !== "error") return;
		expect(r.reason).toBe("unknown-input");
		expect(r.path).toBe("");
		expect(r.message).toBe(
			"Unknown input for /bareless. See: /bareless --help.",
		);
	});

	test("flags are diagnosed before unknown input when no rule matches", () => {
		const r = route(bareless, "bogus --nope");
		expect(r).toMatchObject({ kind: "error", reason: "unknown-flag" });
		if (r.kind !== "error") return;
		expect(r.path).toBe("");
		expect(r.message).toBe("Unknown flag --nope. See: /bareless --help.");
	});

	test("an error at an intermediate level carries that level's path", () => {
		const r = route(web, "cookies bogus");
		expect(r.kind).toBe("error");
		if (r.kind !== "error") return;
		expect(r.reason).toBe("unknown-input");
		expect(r.path).toBe("cookies");
	});

	test("case is strict: a mis-cased verb falls through to the fallback", () => {
		const r = route(web, "ON");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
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
		expect(r.path).toBe("cookies/home");
	});
});

describe("route: fallback arity bound", () => {
	test("the menu-echo fallback carries its first unmatched word", () => {
		const r = route(web, "bogus");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.args).toEqual(["bogus"]);
	});

	test("words beyond the echo fallback's bound are an arity error", () => {
		const r = route(web, "bogus extra");
		expect(r.kind).toBe("error");
		if (r.kind !== "error") return;
		expect(r.reason).toBe("arity");
		expect(r.message).toBe("Too many arguments for /web. See: /web --help.");
	});
});

describe("route: word-prefix rules", () => {
	test("the stripped word is the subject and first payload word", () => {
		const r = route(tboxish, "+paint");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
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
			"Expected /tboxish +<toolset> [on|off]. See: /tboxish + --help.",
		);
	});
});

describe("route: enum slots (then)", () => {
	test("an accepted slot word runs", () => {
		const r = route(web, "install firefox");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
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
			expect(r.args).toEqual([file]);
		}
	});

	test("--code=--help is a value, not help", () => {
		const r = route(valish, "grab x --code=--help");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		expect(r.flags.get("code")).toBe("--help");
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
					match: { kind: "words", words: ["verify"] },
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

	test("a words leaf's pointer routes back to its own block", () => {
		const r = route(web, "on junk");
		expect(r.kind).toBe("error");
		if (r.kind !== "error") return;
		expect(pointerOf(r.message)).toBe("/web on");
		const back = route(web, `${typedOf("web", pointerOf(r.message))} --help`);
		expect(back.kind).toBe("help");
		if (back.kind !== "help") return;
		expect(back.message).toBe(helpText(web, "on"));
	});

	test("a word-prefix leaf's pointer routes back to its own block", () => {
		const r = route(tboxish, "+");
		expect(r.kind).toBe("error");
		if (r.kind !== "error") return;
		expect(pointerOf(r.message)).toBe("/tboxish +");
		const back = route(
			tboxish,
			`${typedOf("tboxish", pointerOf(r.message))} --help`,
		);
		expect(back.kind).toBe("help");
		if (back.kind !== "help") return;
		expect(back.message).toBe(helpText(tboxish, "toolset"));
		expect(back.message).toBe("Usage: /tboxish +<toolset> [on|off]");
	});

	test("a bare rule's pointer routes back to its level's help", () => {
		const r = route(web, "cookies --confirm");
		expect(r.kind).toBe("error");
		if (r.kind !== "error") return;
		expect(pointerOf(r.message)).toBe("/web cookies");
		const back = route(web, `${typedOf("web", pointerOf(r.message))} --help`);
		expect(back.kind).toBe("help");
		if (back.kind !== "help") return;
		expect(back.message).toBe(helpText(web, "cookies"));
	});

	test("a fallback's pointer routes back to its level's help", () => {
		const r = route(kbish, "mykb on extra");
		expect(r.kind).toBe("error");
		if (r.kind !== "error") return;
		expect(pointerOf(r.message)).toBe("/kbish");
		const back = route(
			kbish,
			`${typedOf("kbish", pointerOf(r.message))} --help`,
		);
		expect(back.kind).toBe("help");
		if (back.kind !== "help") return;
		expect(back.message).toBe(helpText(kbish));
	});

	test("a handler re-rendering its own path gets the typed form", () => {
		const r = route(tboxish, "+paint on");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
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

describe("defineCommand spec validation", () => {
	test("a duplicate sibling rule id throws (two rules with one id collapse onto one handler)", () => {
		expect(() =>
			defineCommand({
				name: "bad",
				usage: "x",
				rules: [
					{ id: "dup", match: { kind: "words", words: ["a"] } },
					{ id: "dup", match: { kind: "words", words: ["b"] } },
				],
			}),
		).toThrow(/duplicated/);
	});

	test("a duplicate id inside a sub throws", () => {
		expect(() =>
			defineCommand({
				name: "bad",
				usage: "x",
				rules: [
					{
						id: "sub",
						match: { kind: "words", words: ["sub"] },
						sub: {
							usage: "x",
							rules: [
								{ id: "dup", match: { kind: "fallback" } },
								{ id: "dup", match: { kind: "fallback" } },
							],
						},
					},
				],
			}),
		).toThrow(/duplicated/);
	});

	test("an always-matching rule throws (empty words, or an empty prefix)", () => {
		expect(() =>
			defineCommand({
				name: "bad",
				usage: "x",
				rules: [{ id: "empty", match: { kind: "words", words: [] } }],
			}),
		).toThrow(/empty words/);
		expect(() =>
			defineCommand({
				name: "bad",
				usage: "x",
				rules: [{ id: "empty", match: { kind: "word-prefix", prefix: "" } }],
			}),
		).toThrow(/empty prefix/);
	});

	test("a rule id must be non-empty and free of / and whitespace (paths and handler keys derive from ids)", () => {
		expect(() =>
			defineCommand({
				name: "bad",
				usage: "x",
				rules: [{ id: "", match: { kind: "words", words: ["a"] } }],
			}),
		).toThrow(/must be non-empty/);
		expect(() =>
			defineCommand({
				name: "bad",
				usage: "x",
				rules: [{ id: "a/b", match: { kind: "words", words: ["a"] } }],
			}),
		).toThrow(/free of/);
		expect(() =>
			defineCommand({
				name: "bad",
				usage: "x",
				rules: [{ id: "a b", match: { kind: "words", words: ["a"] } }],
			}),
		).toThrow(/free of/);
	});

	test("sub on a non-words match throws (only a words match recurses, so the nested handlers would be unreachable)", () => {
		expect(() =>
			defineCommand({
				name: "bad",
				usage: "x",
				rules: [
					{
						id: "fb",
						match: { kind: "fallback" },
						sub: { usage: "y", rules: [] },
					},
				],
			}),
		).toThrow(/unreachable/);
		expect(() =>
			defineCommand({
				name: "bad",
				usage: "x",
				rules: [
					{
						id: "pre",
						match: { kind: "word-prefix", prefix: "+" },
						maxPositional: 1,
						sub: { usage: "y", rules: [] },
					},
				],
			}),
		).toThrow(/unreachable/);
	});

	test("a second fallback throws (the first owns all remaining input at the level)", () => {
		expect(() =>
			defineCommand({
				name: "bad",
				usage: "x",
				rules: [
					{ id: "fb", match: { kind: "fallback" } },
					{ id: "fb2", match: { kind: "fallback" } },
				],
			}),
		).toThrow(/second fallback/);
	});

	test("a non-bare rule declared after a fallback throws, while a bare rule after a fallback stays reachable", () => {
		expect(() =>
			defineCommand({
				name: "bad",
				usage: "x",
				rules: [
					{ id: "fb", match: { kind: "fallback" } },
					{ id: "late", match: { kind: "words", words: ["a"] } },
				],
			}),
		).toThrow(/can never match/);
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
		expect(() =>
			defineCommand({
				name: "bad",
				usage: "x",
				rules: [
					{ id: "home", match: { kind: "bare" } },
					{ id: "home2", match: { kind: "bare" } },
				],
			}),
		).toThrow(/second bare/);
	});

	test("a word-prefix rule without payload room throws (the stripped word is the first positional)", () => {
		expect(() =>
			defineCommand({
				name: "bad",
				usage: "x",
				rules: [{ id: "pre", match: { kind: "word-prefix", prefix: "+" } }],
			}),
		).toThrow(/arity error/);
	});

	test("a then slot without payload room throws (the enum word must fit in the payload)", () => {
		expect(() =>
			defineCommand({
				name: "bad",
				usage: "x",
				rules: [
					{
						id: "mode",
						match: { kind: "words", words: ["mode"] },
						then: { enum: ["on", "off"] },
					},
				],
			}),
		).toThrow(/at least 1/);
		expect(() =>
			defineCommand({
				name: "bad",
				usage: "x",
				rules: [
					{
						id: "mode",
						match: { kind: "words", words: ["mode"] },
						subject: true,
						maxPositional: 1,
						then: { enum: ["on", "off"] },
					},
				],
			}),
		).toThrow(/at least 2/);
	});

	test("a field the rule's shape never reads throws (it would be silently ignored at run time)", () => {
		// A sub-carrying rule never runs; only its nested rules do.
		expect(() =>
			defineCommand({
				name: "bad",
				usage: "x",
				rules: [
					{
						id: "fam",
						match: { kind: "words", words: ["fam"] },
						flags: { known: ["confirm"] },
						sub: {
							usage: "y",
							rules: [{ id: "leaf", match: { kind: "fallback" } }],
						},
					},
				],
			}),
		).toThrow(/never does/);
		// A bare rule runs only on empty input; payload fields never apply.
		expect(() =>
			defineCommand({
				name: "bad",
				usage: "x",
				rules: [{ id: "home", match: { kind: "bare" }, maxPositional: 1 }],
			}),
		).toThrow(/only on empty input/);
	});

	test("a field name the spec types do not know is dead too (a typo cannot silently no-op)", () => {
		const rule = {
			id: "typo",
			match: { kind: "words", words: ["a"] } as const,
			maxPositonal: 1,
		};
		expect(() =>
			defineCommand({ name: "bad", usage: "x", rules: [rule] }),
		).toThrow(/maxPositonal/);
	});

	test("a then slot without args or with an empty enum throws, and subject without then throws", () => {
		expect(() =>
			defineCommand({
				name: "bad",
				usage: "x",
				rules: [
					{
						id: "mode",
						match: { kind: "words", words: ["mode"] },
						maxPositional: 1,
						then: { enum: ["on", "off"] },
					},
				],
			}),
		).toThrow(/without args/);
		expect(() =>
			defineCommand({
				name: "bad",
				usage: "x",
				rules: [
					{
						id: "mode",
						match: { kind: "words", words: ["mode"] },
						args: "<mode>",
						maxPositional: 1,
						then: { enum: [] },
					},
				],
			}),
		).toThrow(/empty enum/);
		expect(() =>
			defineCommand({
				name: "bad",
				usage: "x",
				rules: [
					{ id: "s", match: { kind: "words", words: ["s"] }, subject: true },
				],
			}),
		).toThrow(/subject without a then slot/);
	});

	test("a dead field inside a sub names its route path", () => {
		expect(() =>
			defineCommand({
				name: "bad",
				usage: "x",
				rules: [
					{
						id: "fam",
						match: { kind: "words", words: ["fam"] },
						sub: {
							usage: "y",
							rules: [
								{ id: "leaf", match: { kind: "fallback" }, subject: true },
							],
						},
					},
				],
			}),
		).toThrow(/"fam\/leaf" declares subject/);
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
			"cookies/remove": async () => undefined,
			"cookies/forget": async () => undefined,
			unknown: async () => undefined,
		};

		const r = route(web, "cookies remove x --confirm");
		expect(r.kind).toBe("run");
		if (r.kind !== "run") return;
		const handler = handlers[r.path];
		await handler(
			{ notify: () => undefined },
			{ path: r.path, args: r.args, flags: r.flags },
		);
	});

	test("a handler record missing a leaf path is a type error (compile-checked)", () => {
		// tsc-only: the record omits "cookies/export", so this must not typecheck.
		const incomplete = {
			home: async () => undefined,
		};
		// @ts-expect-error — missing leaf paths must not typecheck
		const broken: Handlers<typeof web, Ctx> = incomplete;
		void broken;
	});
});
