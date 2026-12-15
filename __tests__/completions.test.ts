import { completionValue } from "../src/command/emit.ts";
import { scan, type ScanTail } from "../src/command/parse.ts";
import {
	argumentCompletions,
	type CompletionSlot,
	type CompletionSuppliers,
	defineCommand,
	route,
} from "../src/command/index.ts";
import { describe, expect, test } from "vitest";
import {
	asError,
	asRun,
	expectRow,
	sweepLiveness,
	valuesOf,
} from "./helpers.ts";
import {
	web,
	tboxish,
	kbish,
	tailish,
	notish,
	notebare,
	choicy,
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
// intended arguments cannot pass. One row per assembly branch: the trailing
// space, quoting and escaping, both incomplete-token shapes (no trailing
// space), and each boundary's separator rule.
// ---------------------------------------------------------------------------

interface ValueCase {
	name: string;
	prefix: string;
	candidate: string;
	boundary: ScanTail;
	openEnded: boolean;
	value: string;
	tokens: string[];
}

const valueCases: ValueCase[] = [
	// Whitespace boundary: the candidate continues the line, then the
	// trailing space.
	{
		name: "plain candidate after whitespace",
		prefix: "verify ",
		candidate: "cookies",
		boundary: { kind: "whitespace" },
		openEnded: false,
		value: "verify cookies ",
		tokens: ["verify", "cookies"],
	},
	{
		name: "quote characters in the candidate are escaped",
		prefix: "import ",
		candidate: 'say "hi"',
		boundary: { kind: "whitespace" },
		openEnded: false,
		value: 'import "say \\"hi\\"" ',
		tokens: ["import", 'say "hi"'],
	},
	// Closed-quote boundary: a separator space goes between the quote and
	// the candidate.
	{
		name: "candidate after a just-closed quote",
		prefix: 'verify "a b"',
		candidate: "cookies",
		boundary: { kind: "closed-quote" },
		openEnded: false,
		value: 'verify "a b" cookies ',
		tokens: ["verify", "a b", "cookies"],
	},
	// Incomplete-token candidates end at the glyph and at the `=`.
	{
		name: "word-prefix glyph completes without a trailing space",
		prefix: "/tbox x",
		candidate: "xx",
		boundary: { kind: "partial", start: 6, quote: null, text: "x" },
		openEnded: true,
		value: "/tbox xx",
		tokens: ["/tbox", "xx"],
	},
	{
		name: "value flag completes at the equals sign",
		prefix: "grab --co",
		candidate: "--code=",
		boundary: { kind: "partial", start: 5, quote: null, text: "--co" },
		openEnded: true,
		value: "grab --code=",
		tokens: ["grab", "--code="],
	},
	// Partial, quote open: the open quote is the candidate's opener, closed
	// again before the trailing space.
	{
		name: "candidate closes the open quote",
		prefix: 'import "coo',
		candidate: "cookies",
		boundary: { kind: "partial", start: 7, quote: '"' },
		openEnded: false,
		value: 'import "cookies" ',
		tokens: ["import", "cookies"],
	},
];

describe("completionValue", () => {
	test.each(valueCases)(
		"$name",
		({ prefix, candidate, boundary, openEnded, value, tokens }) => {
			const assembled = completionValue(prefix, candidate, boundary, openEnded);
			expect(assembled, "value").toEqual(value);
			// The committed line must tokenize to the intended arguments.
			expect(
				scan(assembled).tokens.map((t) => t.text),
				"tokenized",
			).toEqual(tokens);
		},
	);
});

// ---------------------------------------------------------------------------
// The declared slot's identity: a supplier filling a word slot sees the
// slot's `name` — the identity a later slot's candidates can key on — while
// a contested position (no settled slot yet) carries none.
// ---------------------------------------------------------------------------

describe("CompletionSlot.name", () => {
	test("a supplier sees the declared word slot's name at its position", async () => {
		const spec = defineCommand({
			name: "named",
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
		const seen: CompletionSlot[] = [];
		const complete = argumentCompletions(spec, {
			set: (partial, slot) => {
				seen.push(slot);
				return [partial.toUpperCase() || "KEY"];
			},
		});
		await expectRow(complete, "set ", ["set KEY ", "set --help "]);
		// Position 0 is the word slot `key`; the choice slot owns position 1
		// and never consults the supplier.
		expect(seen).toEqual([{ position: 0, words: [], flags: [], name: "key" }]);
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

	test("a fallback supplier word an earlier sibling's prefix would claim is not offered", async () => {
		// "+tools" is not reserved — prefixes are not vocabulary — but the
		// +<toolset> rule claims it by first-claim routing, so offering it at
		// the fallback's seat would advertise a line the fallback never runs.
		const complete = argumentCompletions(tboxish, {
			toggle: () => ["+tools", "mine"],
		});
		await expectRow(complete, "", ["list ", "+", "group ", "mine ", "--help "]);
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

// The per-option supplier protocol at a choice position: each call names the
// option it answers in `option`, the fixed words never reach a supplier, and
// the consultation follows the partial token's state — empty, once per
// value-taking option in declared order; behind a choice glyph, that glyph
// option alone, stripped; any other partial, the free option alone.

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

	test("an empty partial consults each value-taking option once, named", async () => {
		const calls: Call[] = [];
		const complete = argumentCompletions(choicy, recording(calls));
		// Declared order: the fixed word from the spec, the bare glyph, the
		// free option's values, the glyph option's values with the glyph
		// re-added. A value another option would claim ("on" the fixed word,
		// "+x" the glyph) and a reserved word ("list", the sibling selector)
		// drop from the free offers; the glyph option's "+list" stays —
		// behind its glyph the value is grammar, not data.
		await expectRow(complete, "pick ", [
			"pick on ",
			"pick +",
			"pick v1 ",
			"pick +t1 ",
			"pick +list ",
			"pick --help ",
		]);
		expect(calls).toEqual([
			{
				partial: "",
				slot: { position: 0, words: [], flags: [], option: "value" },
			},
			{
				partial: "",
				slot: { position: 0, words: [], flags: [], option: "toolset" },
			},
		]);
	});

	test("a glyph partial consults that glyph option alone, stripped", async () => {
		const calls: Call[] = [];
		const complete = argumentCompletions(choicy, recording(calls));
		await expectRow(complete, "pick +", ["pick +", "pick +t1 ", "pick +list "]);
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

	test("the liveness sweep over the choice-carrying surface", async () => {
		await sweepLiveness(choicy, recording([]));
	});
});

// The match choice's offers stand at the contested position beside the
// sibling selectors' words and glyphs, and a supplied value an earlier
// sibling's match would claim first is not offered — the popup offers
// exactly what the router accepts.

describe("argumentCompletions: the match choice at the contested position", () => {
	const mergy = defineCommand({
		name: "web",
		rules: [
			{ id: "status", match: { kind: "words", word: "status" } },
			{
				id: "toggle",
				match: {
					kind: "choice",
					label: "toggle",
					options: [
						"on",
						"off",
						{ kind: "glyph", glyph: "+", name: "toolset" },
					],
				},
			},
			{
				id: "named",
				match: {
					kind: "choice",
					label: "named",
					options: ["all", { kind: "free", name: "name" }],
				},
			},
			{ id: "home", match: { kind: "bare" } },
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
		await expectRow(complete, "", [
			"status ",
			"on ",
			"off ",
			"+",
			"+paint ",
			"+shell ",
			"all ",
			"kb1 ",
			"--help ",
		]);
		// The fixed words filter by the partial; the glyph does not offer for
		// a partial it does not prefix.
		await expectRow(complete, "o", ["on ", "off "]);
		await expectRow(complete, "s", ["status "]);
	});

	test("a supplied value an earlier sibling's match would claim first is not offered", async () => {
		const complete = argumentCompletions(mergy, recording([]));
		// The name supplier answers "status" and "on" — the earlier selector's
		// word and the toggle choice's fixed word, both claimed before the
		// named rule is reached — so only "kb1" offers for the free option.
		// The empty-prefix row above already pins that union; here the partial
		// "k" isolates the supplier's own contribution.
		await expectRow(complete, "k", ["kb1 "]);
	});

	test("a mid-glyph partial is the match choice's glyph option alone", async () => {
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

	test("the free and glyph options' calls at the empty partial name their options", async () => {
		const calls: Call[] = [];
		const complete = argumentCompletions(mergy, recording(calls));
		await valuesOf(complete, "");
		expect(calls).toEqual([
			{
				partial: "",
				slot: { position: 0, words: [], flags: [], option: "toolset" },
			},
			{
				partial: "",
				slot: { position: 0, words: [], flags: [], option: "name" },
			},
		]);
	});

	test("every offered whole-word line routes or awaits a word", async () => {
		await sweepLiveness(mergy, recording([]));
	});

	test("the match choice routes by its own option claims", () => {
		expect(asRun(route(mergy, "on")).args).toEqual(["on"]);
		expect(asRun(route(mergy, "status")).path).toBe("status");
		// The free option takes the fallback's seat: any first token no earlier
		// rule claims fills it, as typed.
		expect(asRun(route(mergy, "kb1")).args).toEqual(["kb1"]);
		expect(asError(route(mergy, "on extra")).reason).toBe("arity");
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
