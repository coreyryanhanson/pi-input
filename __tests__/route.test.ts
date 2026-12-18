import {
	argumentCompletions,
	type Command,
	DEFAULT_FOOTER,
	defineCommand,
	fixed,
	free,
	glyph,
	helpText,
	optionOf,
	pointer,
	renderRoute,
	reservedLiterals,
	route,
} from "../src/command/index.ts";
import { describe, expect, test } from "vitest";
import { asError, asHelp, asRun, expectRow } from "./helpers.ts";
import {
	web,
	tboxish,
	kbish,
	bareless,
	valish,
	glyphish,
	freeish,
	soloCmd,
	tailish,
	manyish,
	mixedish,
	notish,
	wideish,
	sendish,
	fallbackish,
	prefixish,
	notebare,
	choicy,
	actuatish,
} from "./specs.ts";

describe("route: help tiers", () => {
	test("--help at the root renders the root page, even where a bare rule exists", () => {
		const r = asHelp(route(web, "--help"));
		expect(r.level).toBe("info");
		expect(r.path).toBe("");
		// The bare block leads the page; the collapsed projection appears
		// nowhere on a block page.
		expect(
			renderRoute(web, r).startsWith("manage browser settings\n  /web\n"),
		).toBe(true);
	});

	test("--help with a family word renders the family page, not the root", () => {
		const r = asHelp(route(web, "cookies --help"));
		expect(r.path).toBe("cookies");
		expect(
			renderRoute(web, r).startsWith("manage stored cookies\n  /web cookies\n"),
		).toBe(true);
		expect(renderRoute(web, r)).toContain(
			"remove one cookie\n  /web cookies remove <name>\n  Flags:\n    --confirm — confirm without prompting",
		);
	});

	test("--help with payload words renders the rule page and does not run", () => {
		const r = asHelp(route(web, "cookies import x --help"));
		expect(renderRoute(web, r)).toBe(
			[
				"import cookies",
				"  /web cookies import [<file>]",
				"",
				DEFAULT_FOOTER,
			].join("\n"),
		);
		// --help wins over arity too: the help check precedes the arity check.
		const over = asHelp(route(web, "cookies import a b --help"));
		expect(over).toMatchObject({ kind: "help", path: "cookies/import" });
		expect(renderRoute(web, over)).toBe(renderRoute(web, r));
	});

	test("--help on a closed verb renders its rule page", () => {
		const r = asHelp(route(web, "on --help"));
		expect(renderRoute(web, r)).toBe(
			["turn on", "  /web on", "", DEFAULT_FOOTER].join("\n"),
		);
	});

	test("--help when no rule matches renders the deepest matched level", () => {
		const r = asHelp(route(web, "cookies bogus --help"));
		expect(
			renderRoute(web, r).startsWith("manage stored cookies\n  /web cookies\n"),
		).toBe(true);
		expect(renderRoute(web, r)).toContain("list stored cookies");
	});

	test("--help on a matched fallback renders the fallback's rule page", () => {
		// The block heads by the fallback rule's summary.
		const r = asHelp(route(kbish, "mykb --help"));
		expect(renderRoute(kbish, r)).toBe(
			["toggle a KB", "  /kbish <name> <on | off>", "", DEFAULT_FOOTER].join(
				"\n",
			),
		);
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

	test("a level without a bare rule renders its family page", () => {
		const r = asHelp(route(bareless, ""));
		expect(r.path).toBe("");
		expect(renderRoute(bareless, r)).toContain("turn on\n  /bareless on");
	});

	test("flags-only input at a level with a bare rule resolves against the bare rule", () => {
		// Three words siblings declare it: enumerated, no pointer.
		const r = asError(route(web, "cookies --confirm"));
		expect(r.reason).toBe("unknown-flag");
		expect(r.path).toBe("cookies/home");
		expect(renderRoute(web, r)).toBe(
			"Unknown flag --confirm for /web cookies. Known on: /web cookies clear, /web cookies remove, /web cookies forget.",
		);
	});

	test("flags-only input at a level without a bare rule is an error, not the menu", () => {
		const r = asError(route(bareless, "--bogus"));
		expect(r.reason).toBe("unknown-flag");
		expect(r.path).toBe("");
		expect(renderRoute(bareless, r)).toBe(
			"Unknown flag --bogus. See: /bareless --help.",
		);
	});
});

describe("route: match kinds and claim strength", () => {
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
		expect(renderRoute(web, r)).toBe(
			"Too many arguments for /web on. See: /web on --help.",
		);
	});

	test("a words rule owns its selector ahead of a fallback's subject slot", () => {
		const r = asRun(route(kbish, "all on"));
		expect(r.args).toEqual(["on"]);
	});

	test("words rules own their selector tokens ahead of the fallback", () => {
		const r = asRun(route(web, "profile clear x"));
		expect(r.path).toBe("profile/clear");
	});

	test("unknown input at a level with no fallback is the unknown-input error", () => {
		const r = asError(route(bareless, "bogus"));
		expect(r.reason).toBe("unknown-input");
		expect(r.path).toBe("");
		expect(r.form).toBe("bareless on | off");
		expect(renderRoute(bareless, r)).toBe(
			"Unknown input for /bareless. See: /bareless --help.",
		);
	});

	test("flags are diagnosed before unknown input when no rule matches", () => {
		const r = asError(route(bareless, "bogus --nope"));
		expect(r).toMatchObject({ kind: "error", reason: "unknown-flag" });
		expect(r.path).toBe("");
		expect(renderRoute(bareless, r)).toBe(
			"Unknown flag --nope. See: /bareless --help.",
		);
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

describe("route: absorber-first levels", () => {
	const fallbackFirst = defineCommand({
		name: "fallbackfirst",
		rules: [
			{
				id: "catch",
				match: { kind: "fallback" },
				slots: [{ kind: "word", name: "rest" }],
				summary: "catch all",
			},
			{
				id: "like",
				match: { kind: "words", word: "like" },
				summary: "like something",
			},
			{
				id: "home",
				match: { kind: "bare" },
				summary: "print fallbackfirst state",
			},
		],
	});

	test("a fallback declared before a words rule routes the word to the later rule", () => {
		const r = asRun(route(fallbackFirst, "like"));
		expect(r.path).toBe("like");
		expect(asRun(route(fallbackFirst, "other")).path).toBe("catch");
	});

	test("a free-carrying choice declared before literal siblings routes each token by claim strength", () => {
		expect(asRun(route(actuatish, "list")).path).toBe("list");
		expect(asRun(route(actuatish, "@tools")).path).toBe("toolset");
		expect(asRun(route(actuatish, "kb1"))).toMatchObject({
			path: "actuate",
			args: ["kb1"],
		});
	});

	test("a free-carrying choice's fixed and glyph options still claim their own words when it sits first", () => {
		expect(asRun(route(actuatish, "all")).args).toEqual(["all"]);
		expect(asRun(route(actuatish, "+tools")).args).toEqual(["+tools"]);
	});

	test("bare input after an absorber still answers through the level's bare rule", () => {
		expect(asRun(route(fallbackFirst, ""))).toMatchObject({
			path: "home",
			args: [],
		});
	});

	test("an own claim's refusal does not fall through to an earlier absorber", () => {
		expect(asError(route(fallbackFirst, "like extra"))).toMatchObject({
			reason: "arity",
			path: "like",
		});
	});

	test("help resolves through own claims and the level ahead of an earlier absorber", () => {
		expect(asHelp(route(fallbackFirst, "--help")).path).toBe("");
		expect(asHelp(route(fallbackFirst, "like --help")).path).toBe("like");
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
		expect(renderRoute(web, r)).toBe(
			"Too many arguments for /web. See: /web --help.",
		);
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

	test("a bare prefix token is refused as an incomplete glyph", () => {
		const r = asError(route(tboxish, "+"));
		expect(r.reason).toBe("incomplete-glyph");
		expect(renderRoute(tboxish, r)).toBe(
			"Expected /tboxish +<toolset> [on | off]. See: /tboxish + --help.",
		);
	});

	// A word-prefix rule whose choice slot follows the stripped subject.
	const glyphThen = (optional: boolean) =>
		defineCommand({
			name: "glyphthen",
			rules: [
				{
					id: "toggle",
					match: { kind: "word-prefix", prefix: "+" },
					slots: [
						{ kind: "word", name: "kb" },
						{
							kind: "choice",
							options: [fixed("on"), fixed("off")],
							optional,
						},
					],
					summary: "toggle with a glyph",
				},
			],
		});

	test("a wrong slot word after the subject is a dead enum refusal", () => {
		const spec = glyphThen(true);
		const r = asError(route(spec, "+paint junk"));
		expect(r.reason).toBe("enum");
		expect(r.form).toBe("glyphthen +<kb> [on | off]");
		expect(renderRoute(spec, r)).toBe(
			'Expected /glyphthen +<kb> [on | off]; got "junk". See: /glyphthen + --help.',
		);
	});

	test("an unfilled required slot after the subject is the missing refusal", () => {
		const spec = glyphThen(false);
		const r = asError(route(spec, "+paint"));
		expect(r.reason).toBe("missing");
		expect(renderRoute(spec, r)).toBe(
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
		expect(renderRoute(web, r)).toBe(
			'Expected /web install [chromium | firefox]; got "junk". See: /web install --help.',
		);
	});

	test("a required slot with zero payload is the missing refusal", () => {
		const r = asError(route(kbish, "all"));
		expect(r.reason).toBe("missing");
		expect(renderRoute(kbish, r)).toBe(
			"Expected /kbish all <on | off>. See: /kbish all --help.",
		);
	});

	// A rejected flag outranks the repairable missing state: no continuation
	// removes a committed token, so the flag is diagnosed first. A flag that
	// resolves against the claimed rule leaves the line pending.
	test("an unknown flag on an incomplete line is the unknown-flag refusal", () => {
		const r = asError(route(kbish, "all --bogus"));
		expect(r.reason).toBe("unknown-flag");
		expect(renderRoute(kbish, r)).toBe(
			"Unknown flag --bogus. See: /kbish all --help.",
		);
		const valid = asError(route(valish, "grab --confirm"));
		expect(valid.reason).toBe("missing");
		expect(renderRoute(valish, valid)).toBe(
			"Expected /valish grab <a> [<b>]. See: /valish grab --help.",
		);
	});

	test("a rule whose first slot is required refuses zero payload as missing", () => {
		const r = asError(route(tboxish, "group"));
		expect(r.reason).toBe("missing");
		expect(renderRoute(tboxish, r)).toBe(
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
		expect(renderRoute(kbish, r)).toBe(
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

describe("route: glyph options at choice slots", () => {
	test("a glyph-prefixed value fills the glyph option as typed", () => {
		const r = asRun(route(glyphish, "solo +paint"));
		expect(r.args).toEqual(["+paint"]);
	});

	test("a fixed word still fills its fixed option", () => {
		const r = asRun(route(glyphish, "solo all"));
		expect(r.args).toEqual(["all"]);
	});

	test("a bare glyph at the choice is the incomplete-glyph refusal", () => {
		const r = asError(route(glyphish, "solo +"));
		expect(r.reason).toBe("incomplete-glyph");
		expect(renderRoute(glyphish, r)).toBe(
			"Expected /glyphish solo <all | +<toolset>>. See: /glyphish solo --help.",
		);
	});

	test("the bare glyph outranks the arity judgment", () => {
		const r = asError(route(glyphish, "solo + extra"));
		expect(r.reason).toBe("incomplete-glyph");
	});

	test("a glyph value that spells a reserved word is exempt — the glyph is grammar", () => {
		const r = asRun(route(glyphish, "solo +list"));
		expect(r.args).toEqual(["+list"]);
	});

	test("a value no option claims is the enum refusal", () => {
		const r = asError(route(glyphish, "solo junk"));
		expect(r.reason).toBe("enum");
		expect(renderRoute(glyphish, r)).toBe(
			'Expected /glyphish solo <all | +<toolset>>; got "junk". See: /glyphish solo --help.',
		);
	});

	test("a supplier-less glyph option offers the bare glyph only at the empty partial", async () => {
		const complete = argumentCompletions(glyphish);
		// The bare glyph is the discovery half: with no supplier wired, the
		// empty partial's strict-prefix row is the only advertisement of the
		// form — the user types the rest blind. The glyph ends mid-token: no
		// trailing space, the caret stays inside the word being typed.
		await expectRow(complete, "solo ", ["solo all ", "solo +", "solo --help "]);
		// The glyph is complete and no supplier answers it: the bare row has
		// yielded and nothing replaces it — the popup closes.
		await expectRow(complete, "solo +", null);
		await expectRow(complete, "solo a", ["solo all "]);
	});

	test("a glyph option's supplied reserved word routes behind its glyph", () => {
		// "+list" classifies as the glyph option — grammar, exempt from the
		// reserved-word refusal the bare "list" data value draws.
		const r = asRun(route(choicy, "pick on +list"));
		expect(r.args).toEqual(["on", "+list"]);
	});

	test("a leading choice fills before the trailing word slot; a bare glyph outranks missing", () => {
		expect(asRun(route(choicy, "pick value target")).args).toEqual([
			"value",
			"target",
		]);
		expect(asRun(route(choicy, "pick +paint target")).args).toEqual([
			"+paint",
			"target",
		]);
		for (const line of ["pick", "pick on"]) {
			expect(asError(route(choicy, line)).reason, line).toBe("missing");
		}
		expect(renderRoute(choicy, asError(route(choicy, "pick on")))).toBe(
			"Expected /choicy pick <on | <value> | +<toolset>> <name>. See: /choicy pick --help.",
		);
		expect(asError(route(choicy, "pick +")).reason).toBe("incomplete-glyph");
		expect(asError(route(choicy, "pick + extra")).reason).toBe(
			"incomplete-glyph",
		);
	});
});

describe("route: free options at choice slots", () => {
	test("a value the fixed words leave fills the free option as typed", () => {
		const r = asRun(route(freeish, "solo g1"));
		expect(r.args).toEqual(["g1"]);
	});

	test("a fixed word still fills its fixed option beside a free one", () => {
		const r = asRun(route(freeish, "solo all"));
		expect(r.args).toEqual(["all"]);
	});

	test("a glyph-prefixed value at a choice with no glyph option fills free as typed", () => {
		// The classification runs over the options declared; no value is edited.
		const r = asRun(route(freeish, "solo +g1"));
		expect(r.args).toEqual(["+g1"]);
	});

	test("a reserved word only the free option would fill is refused as data", () => {
		// "list" is the sibling selector's word — tree-reserved. The fixed
		// word "all" would exempt it by equality, but "list" claims no option
		// but the free one, so the value is data: refused, never a fill.
		const r = asError(route(freeish, "solo list"));
		expect(r.reason).toBe("reserved");
		expect(renderRoute(freeish, r)).toBe(
			"Unknown input for /freeish. See: /freeish --help.",
		);
	});

	test("the free option's declared name is not reserved vocabulary", () => {
		// Only fixed words join the reserved set: a group named like the
		// option's placeholder is data like any other.
		const r = asRun(route(freeish, "solo group"));
		expect(r.args).toEqual(["group"]);
	});

	test("a committed empty word fills the free option", () => {
		// A quoted "" is a token the tokenizer keeps: a committed value, never
		// an absence — the free option fills it like any other value.
		const r = asRun(route(freeish, 'solo ""'));
		expect(r.args).toEqual([""]);
	});

	test("the completer offers the fixed words and the bare glyph, never the reserved data", async () => {
		const complete = argumentCompletions(freeish);
		await expectRow(complete, "solo ", ["solo all ", "solo --help "]);
		// A reserved word only the free option would fill is not offered —
		// the offer test and the refusal read one value-aware predicate. No
		// supplier is wired, so the free option offers nothing at all here.
		await expectRow(complete, "solo list", null);
	});
});

// The classifier a handler reads instead of testing a value's glyph itself:
// the option's identity — a fixed option by its word, a free or glyph option
// by its name — and `undefined` for an unfilled slot, passed through uncast.

describe("optionOf", () => {
	const choice = {
		options: [fixed("on"), free("group"), glyph("+", "toolset")] as const,
	};

	test("answers a fixed option by its word, constructor or literal", () => {
		expect(optionOf("on", choice)).toBe("on");
		expect(optionOf("on", { options: [{ kind: "fixed", word: "on" }] })).toBe(
			"on",
		);
	});

	test("answers a free or glyph option by its name", () => {
		expect(optionOf("g1", choice)).toBe("group");
		expect(optionOf("+helpers", choice)).toBe("toolset");
		// Total: the bare glyph classifies as its glyph option — the line
		// refuses that event upstream, so no committed value answers this way
		// in a routed run, but the classifier stays total.
		expect(optionOf("+", choice)).toBe("toolset");
		// A committed empty word — a quoted "" the tokenizer keeps — fills the
		// free option like any other value; only `undefined` is an absence.
		expect(optionOf("", choice)).toBe("group");
	});

	test("undefined passes through, and a value no option fills answers undefined", () => {
		expect(optionOf(undefined, choice)).toBeUndefined();
		expect(
			optionOf("junk", { options: [fixed("on"), fixed("off")] }),
		).toBeUndefined();
	});
});

// The structured classifier the route shares: the option object itself plus
// the value after the option's claim, and the glyph test alone for partial
// tokens the full order must not classify.

describe("route: the bare-input help setting", () => {
	test("truly bare input renders the rule's own help block", () => {
		const r = asHelp(route(soloCmd, "solo"));
		expect(renderRoute(soloCmd, r)).toBe(
			[
				"run a single unit",
				"Everything off, one unit on.",
				"",
				"  /solo solo <all | +<toolset>>",
				"  Flags:",
				"    --quiet — suppress output",
				"",
				DEFAULT_FOOTER,
			].join("\n"),
		);
	});

	test("flags-only input renders the block where the bare line's answer is missing", () => {
		const r = asHelp(route(soloCmd, "solo --quiet"));
		expect(renderRoute(soloCmd, r)).toContain("  /solo solo");
	});

	test("a rejected flag outranks the block", () => {
		const r = asError(route(soloCmd, "solo --bogus"));
		expect(r.reason).toBe("unknown-flag");
	});

	test("a committed separator is never truly bare — the missing refusal answers", () => {
		for (const line of ["solo --", "solo -- a note"]) {
			const r = asError(route(soloCmd, line));
			expect(r.reason, line).toBe("missing");
		}
	});

	test("a dead positional refusal outranks the block", () => {
		const r = asError(route(soloCmd, "solo junk"));
		expect(r.reason).toBe("enum");
		const bare = asError(route(soloCmd, "solo +"));
		expect(bare.reason).toBe("incomplete-glyph");
	});

	test("a filled line runs", () => {
		const r = asRun(route(soloCmd, "solo +tools"));
		expect(r.args).toEqual(["+tools"]);
	});
});

describe("route: the required prefix and the static choice index", () => {
	test("a line short of the required prefix is the missing refusal", () => {
		const r = asError(route(tailish, "set junk"));
		expect(r.reason).toBe("missing");
		expect(renderRoute(tailish, r)).toBe(
			"Expected /tailish set <key> <on | off>. See: /tailish set --help.",
		);
	});

	test("the line runs once the required prefix is filled", () => {
		const r = asRun(route(tailish, "set junk on"));
		expect(r.args).toEqual(["junk", "on"]);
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
		expect(renderRoute(valish, r)).toBe(
			"Flag --code is missing its value; use --code=<value>. See: /valish grab --help.",
		);
	});

	test("an empty = value is an empty-value error", () => {
		const r = asError(route(valish, "grab x --code="));
		expect(r.reason).toBe("empty-value");
		expect(renderRoute(valish, r)).toBe(
			"Flag --code has an empty value; use --code=<value>. See: /valish grab --help.",
		);
	});

	test("--name=value on a bool flag is unknown", () => {
		const r = asError(route(valish, "grab x --confirm=true"));
		expect(r.reason).toBe("unknown-flag");
		expect(renderRoute(valish, r)).toBe(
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

describe("route: exclusive flag sets", () => {
	const excl = defineCommand({
		name: "excl",
		rules: [
			{
				id: "list",
				match: { kind: "words", word: "list" },
				summary: "list with exclusive filters",
				flags: [
					{
						kind: "bool",
						name: "flat",
						description: "render one line per tool",
					},
					{
						kind: "set",
						label: "Filters",
						flags: [
							{
								kind: "bool",
								name: "active",
								description: "list active tools only",
							},
							{
								kind: "bool",
								name: "inactive",
								description: "list inactive tools only",
							},
						],
					},
				],
			},
			{
				id: "all",
				match: { kind: "words", word: "all" },
				summary: "all members",
				flags: [
					{
						kind: "set",
						label: "Members",
						flags: [
							{ kind: "bool", name: "one", description: "the first member" },
							{ kind: "bool", name: "two", description: "the second member" },
							{ kind: "bool", name: "three", description: "the third member" },
						],
					},
				],
			},
			{
				id: "grab",
				match: { kind: "words", word: "grab" },
				slots: [{ kind: "word", name: "a" }],
				summary: "grab with switches",
				flags: [
					{
						kind: "set",
						label: "Switches",
						flags: [
							{
								kind: "bool",
								name: "force",
								description: "skip the confirmation prompt",
							},
							{
								kind: "value",
								name: "code",
								description: "the authorization code",
							},
						],
					},
				],
			},
		],
	});

	test("the same flag twice is not a conflict", () => {
		const r = asRun(route(excl, "list --active --active"));
		expect(r.flags).toEqual(new Map([["active", true]]));
	});

	test("a help request on the line renders the rule's block instead of the refusal", () => {
		const r = asHelp(route(excl, "list --active --inactive --help"));
		expect(r.path).toBe("list");
		expect(renderRoute(excl, r)).toContain("  /excl list");
	});

	test("the sentence names the first two members in declared order, however they were typed", () => {
		const r = asError(route(excl, "all --three --one --two"));
		expect(r.reason).toBe("exclusive");
		expect(renderRoute(excl, r)).toBe(
			"Flags --one and --two are mutually exclusive. See: /excl all --help.",
		);
	});

	test("exclusivity reads names, not value shape", () => {
		const r = asError(route(excl, "grab x --force --code=y"));
		expect(r.reason).toBe("exclusive");
		expect(renderRoute(excl, r)).toBe(
			"Flags --force and --code are mutually exclusive. See: /excl grab --help.",
		);
	});

	test("the flag refusal answers before a missing positional, and a dead positional refusal before it", () => {
		// A committed set member on a line short its required word: the flag
		// refusal answers first, as for any committed flag.
		expect(asError(route(excl, "grab --force --code=y")).reason).toBe(
			"exclusive",
		);
		// A refusal no continuation repairs (over-supply) answers before flags.
		expect(asError(route(excl, "grab x y --force --code=y")).reason).toBe(
			"arity",
		);
	});

	test("the popup never offers a flag another committed member of its set would make refused", async () => {
		const complete = argumentCompletions(excl);
		await expectRow(complete, "list --", [
			"list --flat ",
			"list --active ",
			"list --inactive ",
			"list --help ",
		]);
		await expectRow(complete, "list --active --", [
			"list --active --flat ",
			"list --active --active ",
			"list --active --help ",
		]);
		// Mid-word: the suppressed member leaves nothing starting with "--i".
		await expectRow(complete, "list --active --i", null);
	});

	test("at a contested position the suppression judges per candidate against the rule that candidate would run", async () => {
		const rooted = defineCommand({
			name: "rooted",
			rules: [
				{
					id: "home",
					match: { kind: "bare" },
					summary: "rooted home",
					flags: [
						{
							kind: "set",
							label: "Members",
							flags: [
								{ kind: "bool", name: "one", description: "the first member" },
								{ kind: "bool", name: "two", description: "the second member" },
							],
						},
					],
				},
				{
					id: "a",
					match: { kind: "words", word: "a" },
					summary: "a command",
					flags: [
						{
							kind: "set",
							label: "Members",
							flags: [
								{ kind: "bool", name: "one", description: "the first member" },
								{ kind: "bool", name: "two", description: "the second member" },
							],
						},
					],
				},
			],
		});
		const complete = argumentCompletions(rooted);
		await expectRow(complete, "--", ["--one ", "--two ", "--help "]);
		await expectRow(complete, "--one --", ["--one --one ", "--one --help "]);
		// The set declared only on the leaf suppresses nothing at the contested
		// position — but a word candidate is offered only where its claiming
		// rule accepts the committed flags, and "a"'s set is fully committed.
		await expectRow(complete, "--one --two ", ["--one --two --help "]);
	});
});

describe("route: the flag invariant", () => {
	test("a flag-shaped payload is unaddressable and fails loud", () => {
		const r = asError(route(web, "cookies import --help.txt"));
		expect(r.reason).toBe("unknown-flag");
		expect(renderRoute(web, r)).toBe(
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

describe("route: unknown-flag sibling enumeration", () => {
	test("more than three accepting siblings cap the list at the family block", () => {
		const r = asError(route(manyish, "e --f"));
		expect(r.reason).toBe("unknown-flag");
		expect(r.path).toBe("e");
		expect(renderRoute(manyish, r)).toBe(
			"Unknown flag --f for /manyish e. See: /manyish --help.",
		);
	});

	test("a bare sibling that accepts the token is enumerated — its address is the level itself", () => {
		const r = asError(route(mixedish, "a --v"));
		expect(renderRoute(mixedish, r)).toBe(
			"Unknown flag --v for /mixedish a. Known on: /mixedish.",
		);
		// The listed address typed with the token runs; the word-prefix sibling
		// also declares --v but stays unlisted — its address is the bare prefix,
		// and prefix plus token is an incomplete-glyph error, not a run.
		expect(route(mixedish, "--v")).toMatchObject({ kind: "run" });
		expect(asError(route(mixedish, "+t --v")).reason).toBe("incomplete-glyph");
	});

	test("flags carried to a level with no bare rule enumerate at the epilogue", () => {
		const r = asError(route(tboxish, "--flat"));
		expect(renderRoute(tboxish, r)).toBe(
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
		expect(renderRoute(sendish, r)).toBe(
			"Unknown flag --. See: /sendish send --help.",
		);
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
		expect(renderRoute(notish, bad)).toBe(
			"Unknown flag --bogus. See: /notish add --help.",
		);
	});

	test("--help in the head wins at every tier even with a separator present", () => {
		expect(route(notish, "add --help -- x")).toMatchObject({ kind: "help" });
		expect(route(web, "--help -- x")).toMatchObject({ kind: "help" });
	});

	test("--help in the tail is text on a freeform rule", () => {
		const run = asRun(route(notish, "add -- --help"));
		expect(run.text).toBe("--help");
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
			expect(renderRoute(web, r)).toBe(message);
		}
		// The multi-level descent refuses at the sub level instead of its menu.
		const sub = asError(route(web, "cookies -- show edit"));
		expect(sub.path).toBe("cookies/home");
		expect(sub.form).toBe("web cookies");
		const bare = asError(route(bareless, "-- x"));
		expect(bare.reason).toBe("unclaimed-tail");
		expect(renderRoute(bareless, bare)).toBe(
			"Unknown flag --. See: /bareless --help.",
		);
		// The epilogue site: the level's path and form, not a rule's.
		expect(bare.path).toBe("");
		expect(bare.form).toBe("bareless on | off");
	});

	test("the tail's word does not count toward the payload", () => {
		// The tail's word is not payload: three head words fill the slot room,
		// so the line refuses at the rule's site.
		const r = asError(route(wideish, "a b c -- d"));
		expect(r.reason).toBe("unclaimed-tail");
		expect(renderRoute(wideish, r)).toBe(
			"Unknown flag --. See: /wideish --help.",
		);
		// A head that still dies on its own keeps its judgment: arity outranks.
		const over = asError(route(wideish, "a b c d -- e"));
		expect(over.reason).toBe("arity");
	});

	test("head judgment errors outrank the refusal", () => {
		// The enum mismatch dies at the claimed rule before the tail decision.
		const enumDead = asError(route(kbish, "all bogus -- y"));
		expect(enumDead.reason).toBe("enum");
		expect(renderRoute(kbish, enumDead)).toBe(
			'Expected /kbish all <on | off>; got "bogus". See: /kbish all --help.',
		);
	});

	test("the error route carries the detail its rendering names", () => {
		// The input-derived facts ride the route — a caller rendering its own
		// wording never re-derives them from the spec.
		const flagged = asError(route(bareless, "--bogus"));
		if (flagged.reason !== "unknown-flag") throw new Error("reason");
		expect(flagged.token).toBe("--bogus");
		expect(flagged.knownOn).toEqual([]);
		expect(flagged.levelAddress).toBe("bareless");

		const enumDead = asError(route(kbish, "all bogus"));
		if (enumDead.reason !== "enum") throw new Error("reason");
		expect(enumDead.slot).toBe("bogus");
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

describe("route: display round-trip", () => {
	// Display text derives from the typed match, not the rule id, so every
	// invocation the engine renders must be typeable: an error pointer typed
	// back with `--help` routes to the same rule's help block — or to the
	// rule's level for bare and fallback, whose selector is the absence of
	// input and whose help is the level menu.
	/** Rounds one error pointer back to its help block and asserts the
	 * destination. */
	function roundTrips<C extends Command>(
		spec: C,
		input: string,
		expectedPath: string,
		help: string,
	): void {
		const r = asError(route(spec, input));
		expect(r.path).toBe(expectedPath);
		expect(renderRoute(spec, r)).toContain(pointer(spec, r.path));
		const typed = r.address.slice(spec.name.length).trimStart();
		const back = asHelp(route(spec, `${typed} --help`));
		expect(renderRoute(spec, back)).toBe(help);
	}

	test("a words leaf's pointer routes back to its own block", () => {
		roundTrips(web, "on junk", "on", helpText(web, "on"));
	});

	test("a word-prefix leaf's pointer routes back to its own block", () => {
		roundTrips(tboxish, "+", "toolset", helpText(tboxish, "toolset"));
	});

	test("a bare rule's pointer routes back to its level's help", () => {
		// No sibling declares --nope, so this sentence keeps the pointer the
		// enumerated one drops.
		roundTrips(web, "cookies --nope", "cookies/home", helpText(web, "cookies"));
	});

	test("a fallback's pointer routes back to its level's help", () => {
		roundTrips(kbish, "mykb on extra", "toggle", helpText(kbish));
	});

	test("a handler re-rendering its own path gets the typed form", () => {
		const r = asRun(route(tboxish, "+paint on"));
		expect(r.path).toBe("toolset");
		expect(helpText(tboxish, r.path)).toContain(
			"  /tboxish +<toolset> [on | off]",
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
		expect(renderRoute(tboxish, r)).toBe(
			"Unknown input for /tboxish. See: /tboxish --help.",
		);
	});

	test("a cross-level word captured as a sub-level subject is refused", () => {
		const r = asError(route(web, "profile import"));
		expect(r.reason).toBe("reserved");
		expect(r.path).toBe("profile");
		expect(renderRoute(web, r)).toBe(
			"Unknown input for /web profile. See: /web profile --help.",
		);
	});

	test("an own-enum value typed into the subject slot is refused — no value-based exemption", () => {
		const r = asError(route(tboxish, "group edit"));
		expect(r.reason).toBe("reserved");
	});
});
