import { scan, type ScanTail } from "../src/internal/parse.ts";
import {
	argumentCompletions,
	type CompletionSlot,
	type CompletionSuppliers,
	defineCommand,
	fixed,
	free,
	glyph,
	route,
} from "../src/command/index.ts";
import { describe, expect, test } from "vitest";
import { asError, asRun, expectRow, expectRows, valuesOf } from "./helpers.ts";
import {
	web,
	tboxish,
	kbish,
	glyphish,
	freeish,
	tailish,
	notish,
	notebare,
	choicy,
	actuatish,
	dashprefix,
	dashchoice,
	excl,
	optfree,
	twoglyph,
	plusplus,
} from "./specs.ts";

// ---------------------------------------------------------------------------
// Tail state — the completion-position view of one prefix, read from the same
// scan pass. One row per tail kind plus the recovery edges; the
// tokenizer's full fixture table lives in `parse.test.ts`.
// ---------------------------------------------------------------------------

interface TailCase {
	name: string;
	prefix: string;
	committed: string[];
	tail: ScanTail;
}

const tailCases: TailCase[] = [
	// Boundary: whitespace — every token committed, none in progress.
	{
		name: "empty prefix",
		prefix: "",
		committed: [],
		tail: { kind: "whitespace" },
	},
	// Boundary: just-closed quote — the quoted token is committed.
	{
		name: "closed double quote at end",
		prefix: 'verify "a b"',
		committed: ["verify", "a b"],
		tail: { kind: "closed-quote" },
	},
	// Partial, unquoted — the token under the cursor is in progress.
	{
		name: "mid-word prefix",
		prefix: "verify coo",
		committed: ["verify"],
		tail: { kind: "partial", start: 7, quote: null, text: "coo" },
	},
	// Partial, quote open — an unterminated tail is one partial token
	// beginning at its opening quote, whatever the recovered view pushes.
	{
		name: "unterminated double quote at start",
		prefix: '"a b',
		committed: [],
		tail: { kind: "partial", start: 0, quote: '"' },
	},
	{
		name: "unterminated single quote",
		prefix: "import 'coo",
		committed: ["import"],
		tail: { kind: "partial", start: 7, quote: "'" },
	},
	{
		name: "a quote the recovery re-read closes does not move the tail",
		prefix: "a \"x 'y'",
		committed: ["a"],
		tail: { kind: "partial", start: 2, quote: '"' },
	},
];

describe("scan tail", () => {
	test.each(tailCases)("$name", ({ prefix, committed, tail }) => {
		const result = scan(prefix);
		expect(
			result.committed.map((token) => token.text),
			"committed",
		).toEqual(committed);
		expect(result.tail, "tail").toEqual(tail);
	});

	// Spans are raw offsets: the completer splices candidates in at the
	// partial's start, and scan's recovery splits the committed view at the
	// tail quote, so the offsets must be the prefix's own indexes.
	test("token spans end at raw offsets into the prefix", () => {
		const result = scan('verify "a b" coo');
		expect(result.tokens).toEqual([
			{ text: "verify", end: 6 },
			{ text: "a b", end: 12 },
			{ text: "coo", end: 16 },
		]);
	});
});

// ---------------------------------------------------------------------------
// Value assembly — the completed line for one candidate, asserted exactly and
// round-tripped through `scan`, so a value that never tokenizes to the
// intended arguments cannot pass. The assembly branches themselves (trailing
// space, each boundary's separator rule, both incomplete-token shapes) are
// asserted end-to-end by the matrix rows and the offer sweep; the one branch
// nothing else reaches is quoting a candidate containing quote characters.
// ---------------------------------------------------------------------------

describe("completion value assembly", () => {
	test("quote characters in the candidate are escaped", async () => {
		const complete = argumentCompletions(tailish, {
			set: () => ['say "hi"'],
		});
		const assembled = (await valuesOf(complete, "set "))[0] ?? "";
		expect(assembled, "value").toEqual('set "say \\"hi\\"" ');
		// The committed line must tokenize to the intended arguments.
		expect(
			scan(assembled).tokens.map((t) => t.text),
			"tokenized",
		).toEqual(["set", 'say "hi"']);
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

	test("a fallback supplier word a sibling's prefix owns is not offered", async () => {
		// "+tools" is not reserved — prefixes are not vocabulary — but the
		// +<toolset> rule own-claims it, so offering it for the absorbed
		// fallback would advertise a line the fallback never runs.
		const complete = argumentCompletions(tboxish, {
			toggle: () => ["+tools", "mine"],
		});
		await expectRow(complete, "", ["list ", "group ", "+", "mine ", "--help "]);
		expect(asRun(route(tboxish, "+tools")).path).toBe("toolset");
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

// ---------------------------------------------------------------------------
// Argument completions over the word-prefix/subject/choice-slot specs: the
// constructs the hardest matrix rows need. No suppliers — free-form payload
// positions complete nothing, and the closed verb slot offers the enum words.
// ---------------------------------------------------------------------------

describe("argumentCompletions: tboxish", () => {
	const complete = argumentCompletions(tboxish);

	test("contested root with a glyph candidate", async () => {
		const rows: Array<[string, string[] | null]> = [
			// Closed vocabulary in declaration order, then the + glyph (no
			// trailing space).
			["", ["list ", "group ", "+", "--help "]],
			["l", ["list "]],
		];
		await expectRows(complete, rows);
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
		await expectRows(complete, rows);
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
		await expectRows(complete, rows);
	});
});

// ---------------------------------------------------------------------------
// Argument completions with suppliers over the word-prefix/subject/
// choice-slot specs: the slots own their words and the supplier waits. The
// glyph timing cases live below; the /api contested-fallback union lives in
// fixtures.test.ts.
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
		await expectRows(complete, rows);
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

// The per-option supplier protocol at a choice position: each call names the
// option it answers in `option`, the fixed words never reach a supplier, and
// the consultation follows the partial token's state — the free option's
// supplier at every partial that does not begin with a glyph, the empty one
// included; from a choice glyph's complete glyph, that glyph option alone,
// answered the stripped partial.

describe("argumentCompletions: the per-option calls at a choice position", () => {
	type Call = { partial: string; slot: CompletionSlot };
	const recording = (calls: Call[]): CompletionSuppliers<typeof choicy> => ({
		pick: (partial, slot) => {
			calls.push({ partial, slot });
			// The slot after the choice is a plain word slot — no option named.
			if (slot.option === undefined) return ["n1"];
			return slot.option === "value"
				? ["v1", "on", "+x", "list"].filter((w) => w.startsWith(partial))
				: ["t1", "list"].filter((w) => w.startsWith(partial));
		},
	});

	test("an empty partial consults the free option alone, named", async () => {
		const calls: Call[] = [];
		const complete = argumentCompletions(choicy, recording(calls));
		// Order: the fixed word from the spec, the bare glyph (the empty
		// partial is a strict prefix of it — the on-ramp row), the free
		// option's values. A value another option would claim ("on" the fixed
		// word, "+x" the glyph) and a reserved word ("list", the sibling
		// selector) drop from the free offers; the glyph option's supplier is
		// not consulted until its glyph is completely typed, so no values
		// accompany the bare row.
		await expectRow(complete, "pick ", [
			"pick on ",
			"pick +",
			"pick v1 ",
			"pick --help ",
		]);
		expect(calls).toEqual([
			{
				partial: "",
				slot: { position: 0, words: [], flags: [], option: "value" },
			},
		]);
	});

	test("a glyph partial consults that glyph option alone, stripped", async () => {
		const calls: Call[] = [];
		const complete = argumentCompletions(choicy, recording(calls));
		// The bare row yielded: the glyph is complete, its values advertise
		// the form.
		await expectRow(complete, "pick +", ["pick +t1 ", "pick +list "]);
		expect(calls).toEqual([
			{
				partial: "",
				slot: { position: 0, words: [], flags: [], option: "toolset" },
			},
		]);
	});

	test("any other partial consults the free option alone", async () => {
		const calls: Call[] = [];
		const complete = argumentCompletions(choicy, recording(calls));
		await expectRow(complete, "pick v", ["pick v1 "]);
		expect(calls).toEqual([
			{
				partial: "v",
				slot: { position: 0, words: [], flags: [], option: "value" },
			},
		]);
		// A value another option would claim is not offered for the free one:
		// the supplied "on" would fill the fixed word, so only it is offered.
		await expectRow(complete, "pick o", ["pick on "]);
	});

	test("the slot after the choice is a plain word-slot call, no option named", async () => {
		const calls: Call[] = [];
		const complete = argumentCompletions(choicy, recording(calls));
		await expectRow(complete, "pick on ", ["pick on n1 ", "pick on --help "]);
		expect(calls).toEqual([
			{
				partial: "",
				slot: { position: 1, words: ["on"], flags: [], name: "name" },
			},
		]);
	});

	test("a -- partial at a leaf skips the positional supplier and keeps the engine tail", async () => {
		const calls: Call[] = [];
		const complete = argumentCompletions(choicy, recording(calls));
		await expectRow(complete, "pick --", ["pick --help "]);
		expect(calls).toEqual([]);
	});
});

// The match choice's offers stand at the contested position beside the
// sibling selectors' words and glyphs, and a supplied value a sibling's
// match would claim is not offered — the popup offers exactly what the
// router accepts.

describe("argumentCompletions: the match choice at the contested position", () => {
	const mergy = defineCommand({
		name: "web",
		rules: [
			{
				id: "status",
				match: { kind: "words", word: "status" },
				summary: "print status",
			},
			{
				id: "toggle",
				match: {
					kind: "choice",
					options: [fixed("on"), fixed("off"), glyph("+", "toolset")],
				},
				summary: "toggle the toolset",
			},
			{
				id: "named",
				match: {
					kind: "choice",
					options: [fixed("all"), free("name")],
				},
				summary: "select a name",
			},
			{
				id: "home",
				match: { kind: "bare" },
				summary: "print home state",
			},
		],
	});
	type Call = { partial: string; slot: CompletionSlot };
	const recording = (calls: Call[]): CompletionSuppliers<typeof mergy> => ({
		toggle: (partial, slot) => {
			calls.push({ partial, slot });
			return ["paint", "shell"].filter((w) => w.startsWith(partial));
		},
		named: (partial, slot) => {
			calls.push({ partial, slot });
			return ["kb1", "status", "on"].filter((w) => w.startsWith(partial));
		},
	});

	test("the fixed words and the glyph stand beside the sibling selectors' offers", async () => {
		const complete = argumentCompletions(mergy, recording([]));
		// The bare glyph at the empty partial is the on-ramp row; the glyph
		// option's values join only from the glyph onward, so none stand here.
		await expectRow(complete, "", [
			"status ",
			"on ",
			"off ",
			"all ",
			"+",
			"kb1 ",
			"--help ",
		]);
		// The fixed words filter by the partial; the glyph does not offer for
		// a partial it does not prefix.
		await expectRow(complete, "o", ["on ", "off "]);
		await expectRow(complete, "s", ["status "]);
	});

	test("a supplied value a sibling's match would claim is not offered", async () => {
		const complete = argumentCompletions(mergy, recording([]));
		// The name supplier answers "status" and "on" — a sibling selector's
		// word and the toggle choice's fixed word, both own-claimed at the
		// level — so only "kb1" offers for the free option. The empty-prefix
		// row above already pins that union; here the partial "k" isolates the
		// supplier's own contribution.
		await expectRow(complete, "k", ["kb1 "]);
	});

	test("the complete glyph consults the match choice's glyph option alone", async () => {
		const calls: Call[] = [];
		const complete = argumentCompletions(mergy, recording(calls));
		await expectRow(complete, "+", ["+paint ", "+shell "]);
		// The early return answers the glyph option with the stripped partial
		// (empty at the bare glyph) and no committed words.
		expect(calls).toEqual([
			{
				partial: "",
				slot: { position: 0, words: [], flags: [], option: "toolset" },
			},
		]);
	});

	test("the free option's call at the empty partial names its option", async () => {
		const calls: Call[] = [];
		const complete = argumentCompletions(mergy, recording(calls));
		// The glyph option's supplier waits for its glyph: only the free
		// option's call fires at the empty partial.
		await valuesOf(complete, "");
		expect(calls).toEqual([
			{
				partial: "",
				slot: { position: 0, words: [], flags: [], option: "name" },
			},
		]);
	});

	test("the match choice routes by its own option claims", () => {
		expect(asRun(route(mergy, "on")).args).toEqual(["on"]);
		expect(asRun(route(mergy, "status")).path).toBe("status");
		// The free option is the level's absorber: any first token no own claim
		// takes fills it, as typed.
		expect(asRun(route(mergy, "kb1")).args).toEqual(["kb1"]);
		expect(asError(route(mergy, "on extra")).reason).toBe("arity");
	});
});

describe("argumentCompletions: absorber-first levels", () => {
	const fallbackPrefixFirst = defineCommand({
		name: "fallbackfirst",
		rules: [
			{
				id: "catch",
				match: { kind: "fallback" },
				slots: [{ kind: "word", name: "rest" }],
				summary: "catch all",
			},
			{
				id: "toolset",
				match: { kind: "word-prefix", prefix: "+" },
				slots: [{ kind: "word", name: "toolset" }],
				summary: "toggle a toolset",
			},
		],
	});

	test("a value a later prefix sibling owns is not offered for an earlier absorber's free option", async () => {
		const complete = argumentCompletions(actuatish, {
			actuate: () => ["@tools", "kb1"],
		});
		await expectRow(complete, "", [
			"all ",
			"list ",
			"+",
			"@",
			"kb1 ",
			"--help ",
		]);
		expect(asRun(route(actuatish, "@tools")).path).toBe("toolset");
	});

	test("a fallback supplier value a later prefix sibling owns is not offered", async () => {
		const complete = argumentCompletions(fallbackPrefixFirst, {
			catch: () => ["+tools", "mine"],
		});
		await expectRow(complete, "", ["+", "mine ", "--help "]);
		expect(asRun(route(fallbackPrefixFirst, "+tools")).path).toBe("toolset");
	});
});

// A single-dash prefix or glyph shares its partial `-` with every flag and
// `--help`, while a `--` partial is engine-only and never consults suppliers.

describe("argumentCompletions: single-dash vocabulary and the flag namespace", () => {
	test("a single-dash word-prefix offers its supplier and the engine tail at `-`", async () => {
		const calls: Array<{ partial: string; slot: CompletionSlot }> = [];
		const complete = argumentCompletions(dashprefix, {
			subject: (partial, slot) => {
				calls.push({ partial, slot });
				return ["alpha", "--zap"].filter((word) => word.startsWith(partial));
			},
		});
		await expectRow(complete, "-", ["-alpha ", "--verbose ", "--help "]);
		await expectRow(complete, "-a", ["-alpha "]);
		await expectRow(complete, "--", ["--verbose ", "--help "]);
		await expectRow(complete, "--v", ["--verbose "]);
		await expectRow(complete, "--verbose -", [
			"--verbose --verbose ",
			"--verbose --help ",
		]);
		expect(calls).toEqual([
			{
				partial: "",
				slot: { position: 0, words: [], flags: [], name: "subject" },
			},
			{
				partial: "a",
				slot: { position: 0, words: [], flags: [], name: "subject" },
			},
		]);
	});

	test("a single-dash choice glyph offers its supplier and the engine tail at `-`", async () => {
		const calls: Array<{ partial: string; slot: CompletionSlot }> = [];
		const complete = argumentCompletions(dashchoice, {
			pick: (partial, slot) => {
				calls.push({ partial, slot });
				return ["alpha", "--zap"].filter((word) => word.startsWith(partial));
			},
		});
		await expectRow(complete, "", ["on ", "-", "--verbose ", "--help "]);
		await expectRow(complete, "-", ["-alpha ", "--verbose ", "--help "]);
		await expectRow(complete, "-a", ["-alpha "]);
		await expectRow(complete, "--", ["--verbose ", "--help "]);
		await expectRow(complete, "--v", ["--verbose "]);
		expect(calls).toEqual([
			{
				partial: "",
				slot: { position: 0, words: [], flags: [], option: "subject" },
			},
			{
				partial: "a",
				slot: { position: 0, words: [], flags: [], option: "subject" },
			},
		]);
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
		await expectRows(complete, rows);
		const bareRows: Array<[string, string[] | null]> = [
			["note -- ", null],
			["note -- body ", null],
		];
		await expectRows(bareComplete, bareRows);
	});

	test("a quoted -- starts the region exactly as the router's separator does", async () => {
		const rows: Array<[string, string[] | null]> = [
			// Closed-quote cursor: the token is committed, and the router
			// already reads it as the separator, so the region has begun.
			['add "--"', null],
			['add "--" ', null],
		];
		await expectRows(complete, rows);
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
		await expectRows(complete, rows);
	});
});

describe("argumentCompletions: choice and word offers without suppliers", () => {
	test("a glyph option declared before a fixed word is offered after it", async () => {
		const glyphFirst = defineCommand({
			name: "glyphfirst",
			rules: [
				{
					id: "pick",
					match: { kind: "words", word: "pick" },
					slots: [
						{
							kind: "choice",
							options: [glyph("+", "toolset"), fixed("on")],
						},
					],
					summary: "pick one",
				},
			],
		});
		const complete = argumentCompletions(glyphFirst);
		await expectRow(complete, "pick ", ["pick on ", "pick +", "pick --help "]);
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

	test("the completer offers the fixed words and never the reserved data", async () => {
		const complete = argumentCompletions(freeish);
		await expectRow(complete, "solo ", ["solo all ", "solo --help "]);
		// A reserved word only the free option would fill is not offered —
		// the offer test and the refusal read one value-aware predicate. No
		// supplier is wired, so the free option offers nothing at all here.
		await expectRow(complete, "solo list", null);
	});

	test("the completer offers --help alone for the reserved word slot", async () => {
		const complete = argumentCompletions(tailish);
		await expectRow(complete, "set on ", ["set on --help "]);
	});
});

describe("argumentCompletions: exclusive flag suppression", () => {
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

// ---------------------------------------------------------------------------
// Engine fixture completion states: optional choice and two-character glyphs.
// ---------------------------------------------------------------------------

// The subject slot and the choice's free option share the rule's supplier
// through the per-option calls.
describe("fixture optfree: the optional choice with a free option", () => {
	test("the line runs with the choice absent", () => {
		const r = asRun(route(optfree, "+tools"));
		expect(r.args).toEqual(["tools"]);
	});

	test("the completer offers the fixed words and the free option's supplied values", async () => {
		const complete = argumentCompletions(optfree, {
			tool: (partial) =>
				["tools", "list", "open"].filter((w) => w.startsWith(partial)),
		});
		// The subject slot keeps the existing supplier protocol.
		await expectRow(complete, "+", ["+tools ", "+list ", "+open "]);
		// A reserved word only the free option would fill is never offered —
		// the offer test and the refusal read one value-aware predicate.
		await expectRow(complete, "+tools list", null);
	});
});

describe("argument completions: word-prefix glyph states", () => {
	const complete = argumentCompletions(twoglyph);

	test("at the complete glyph the subject slot owns and completes nothing unsupplied", async () => {
		const rows: Array<[string, string[] | null]> = [
			["xx", null],
			// A committed bare glyph is an incomplete glyph: a dead prefix.
			["xx ", ["xx --help "]],
			["xray ", ["xray --help "]],
		];
		await expectRows(complete, rows);
	});
});

describe("argumentCompletions: twoglyph with a supplier", () => {
	const complete = argumentCompletions(twoglyph, {
		xx: () => ["brush"],
	});

	test("mid-glyph the supplier is never consulted; the complete glyph goes live", async () => {
		const rows: Array<[string, string[] | null]> = [
			["", ["xray ", "xx", "--help "]],
			// Mid-glyph: the glyph completes beside any other x-prefixed
			// candidate, and the subject list never appears.
			["x", ["xray ", "xx"]],
			// At the complete glyph the supplier sees the stripped partial.
			["xx", ["xxbrush "]],
			// A space after the bare glyph is an incomplete glyph: dead, supplier
			// or not.
			["xx ", ["xx --help "]],
			// A dead committed flag keeps the glyph slot shut too.
			["--x x", null],
		];
		await expectRows(complete, rows);
	});

	test("a supplier `--` word under the glyph stays addressable", async () => {
		// The glyph re-adds before the `--` drop: "+--quartz" classifies as a
		// word, so the subject value survives.
		const complete = argumentCompletions(twoglyph, {
			xx: () => ["brush", "--quartz"],
		});
		await expectRow(complete, "xx", ["xxbrush ", "xx--quartz "]);
	});
});

describe("argumentCompletions: the two-character choice glyph", () => {
	type Call = { partial: string; slot: CompletionSlot };
	const recording = (calls: Call[]): CompletionSuppliers<typeof plusplus> => ({
		pick: (partial, slot) => {
			calls.push({ partial, slot });
			return slot.option === "value"
				? ["+a", "plain"].filter((w) => w.startsWith(partial))
				: ["brush"].filter((w) => w.startsWith(partial));
		},
	});

	test("mid-glyph the bare row stands and the free option is still the one consulted", async () => {
		const calls: Call[] = [];
		const complete = argumentCompletions(plusplus, recording(calls));
		// The empty partial: the fixed word, the bare glyph (a strict prefix of
		// it), the free option's values — the glyph option's supplier waits.
		await expectRow(complete, "", ["on ", "++", "+a ", "plain ", "--help "]);
		// Mid-glyph: the bare `++` row and the free value that begins with the
		// strict prefix coexist — only the full glyph claims a value — and the
		// glyph option's supplier is still not consulted. A mid-word partial is
		// no flag or empty token, so --help is not offered here.
		await expectRow(complete, "+", ["++", "+a "]);
		expect(calls).toEqual([
			{
				partial: "",
				slot: { position: 0, words: [], flags: [], option: "value" },
			},
			{
				partial: "+",
				slot: { position: 0, words: [], flags: [], option: "value" },
			},
		]);
		// At the complete glyph the bare row has yielded and the glyph option's
		// supplier answers the stripped partial; the free one is not consulted.
		await expectRow(complete, "++", ["++brush "]);
		expect(calls).toHaveLength(3);
		expect(calls[2]).toEqual({
			partial: "",
			slot: { position: 0, words: [], flags: [], option: "toolset" },
		});
	});
});
