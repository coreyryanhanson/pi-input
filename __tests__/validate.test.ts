import {
	defineCommand,
	fixed,
	free,
	glyph,
	type ChoiceSlot,
	type Command,
	type Group,
	type Match,
	type Rule,
} from "../src/command/index.ts";
import type { LeafRule } from "../src/command/spec.ts";
import { describe, expect, test } from "vitest";

/** The invalid-spec rule shape `badSpec` feeds `defineCommand`: no single
 * role admits it (that is the point), so the role-typed `Rule` cannot —
 * the cast at the declaration boundary feeds the run-time assertion. The
 * nested group is loose for the same reason. */
type BadGroup = { rules: readonly BadRule[]; notes?: readonly string[] };
type BadRule = Partial<Omit<LeafRule, "match" | "sub">> & {
	match?: Match;
	sub?: BadGroup;
};

/** Declares a spec named "bad" carrying these rules and asserts the
 * declaration throws with the given message fragment. */

function badSpec(rules: BadRule[], pattern: RegExp): void {
	// The role union refuses a role-mismatched rule at compile time, so an
	// invalid spec is fed past `Rule` with a cast; the run-time
	// assertion is what throws.
	const spec = { name: "bad", rules } as unknown as Command;
	expect(() => defineCommand(spec)).toThrow(pattern);
}

/** Declares a spec named "ok" from the builders' merged shapes and asserts
 * the declaration stands: the merged shape is role-loose, so the valid
 * combination crosses `Rule` by cast, and the run-time assertion is
 * the check. */
function goodSpec(rules: BadRule[]): void {
	const spec = { name: "ok", rules } as unknown as Command;
	expect(() => defineCommand(spec)).not.toThrow();
}

describe("defineCommand spec validation", () => {
	// Rule builders: a canonical rule with `extra` merged in, so each case
	// states only the fields it varies.
	const words = (extra: BadRule = {}): BadRule => ({
		id: "go",
		match: { kind: "words", word: "go" },
		summary: "go",
		...extra,
	});
	const bare = (extra: BadRule = {}): BadRule => ({
		id: "home",
		match: { kind: "bare" },
		summary: "home",
		...extra,
	});
	const prefixed = (prefix: string, extra: BadRule = {}): BadRule => ({
		id: "pre",
		match: { kind: "word-prefix", prefix },
		summary: "prefix rule",
		...extra,
	});
	const fallback = (extra: BadRule = {}): BadRule => ({
		id: "fb",
		match: { kind: "fallback" },
		slots: [{ kind: "word", name: "rest" }],
		summary: "fallback rule",
		...extra,
	});
	const choiceSlot = (
		options: Extract<Match, { kind: "choice" }>["options"],
		extra: { optional?: boolean } = {},
	): ChoiceSlot => ({
		kind: "choice",
		options,
		...extra,
	});
	const boolFlag = (name: string, description = "the flag") => ({
		kind: "bool" as const,
		name,
		description,
	});
	const valueFlag = (name: string, description = "the flag") => ({
		kind: "value" as const,
		name,
		description,
	});
	const setFlag = (
		label: string,
		names: readonly string[],
		description = "the flag",
	) => ({
		kind: "set" as const,
		label,
		flags: names.map((name) => boolFlag(name, description)),
	});

	test("a duplicate sibling rule id throws", () => {
		badSpec(
			[
				{ id: "dup", match: { kind: "words", word: "a" }, summary: "a" },
				{ id: "dup", match: { kind: "words", word: "b" }, summary: "b" },
			],
			/duplicated/,
		);
	});

	test("a duplicate selector word throws", () => {
		badSpec(
			[words({ id: "first" }), words({ id: "second" })],
			/same first token and tie at declaration/,
		);
	});

	test("a selector word starting with a sibling prefix throws", () => {
		badSpec(
			[
				prefixed("+", {
					id: "glyph",
					slots: [{ kind: "word", name: "subject" }],
				}),
				{
					id: "plus",
					match: { kind: "words", word: "+custom" },
					summary: "plus",
				},
			],
			/unaddressable/,
		);
		// The reversed declaration throws too — both rules own-claim the token
		// and tie at declaration.
		badSpec(
			[
				{
					id: "plus",
					match: { kind: "words", word: "+custom" },
					summary: "plus",
				},
				prefixed("+", {
					id: "glyph",
					slots: [{ kind: "word", name: "subject" }],
				}),
			],
			/unaddressable/,
		);
	});

	test("overlapping sibling prefixes throw", () => {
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
			/ties at declaration/,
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
			/ties at declaration/,
		);
	});

	test("a duplicate id inside a sub throws", () => {
		badSpec(
			[
				words({
					id: "sub",
					sub: {
						rules: [fallback({ id: "dup" }), fallback({ id: "dup" })],
					},
				}),
			],
			/duplicated/,
		);
	});

	test("an always-matching rule throws", () => {
		badSpec(
			[
				{
					id: "empty",
					match: { kind: "words", word: "" },
					summary: "empty",
				},
			],
			/empty selector/,
		);
		badSpec(
			[
				{
					id: "empty",
					match: { kind: "word-prefix", prefix: "" },
					summary: "empty",
				},
			],
			/empty selector/,
		);
	});

	test("a command name that cannot prefix a rendered line throws", () => {
		expect(() => defineCommand({ name: "", rules: [] })).toThrow(
			/command name "" must be non-empty/,
		);
		expect(() => defineCommand({ name: "a b", rules: [] })).toThrow(
			/free of "\/" and whitespace/,
		);
		expect(() => defineCommand({ name: "a/b", rules: [] })).toThrow(
			/free of "\/" and whitespace/,
		);
		expect(() =>
			defineCommand({ name: 1, rules: [] } as unknown as Command),
		).toThrow(/command name must be a string/);
	});

	test("a group-level field no group reads throws", () => {
		const typo = { name: "bad", rules: [], note: ["n"] };
		expect(() => defineCommand(typo as Command)).toThrow(
			/declares "note", which no group field reads/,
		);
		const typoGroup = { rules: [], note: ["n"] };
		// defineGroup is a pure identity: the attaching defineCommand validates
		// the tree once, with the group's route path.
		expect(() =>
			defineCommand({
				name: "bad",
				rules: [
					{
						id: "go",
						match: { kind: "words", word: "go" },
						sub: typoGroup as Group,
						summary: "go",
					},
				],
			} as Command),
		).toThrow(/declares "note", which no group field reads/);
		// The usage line derives from the rules, so the field is undeclarable.
		expect(() =>
			defineCommand({ name: "bad", usage: "x", rules: [] } as Command),
		).toThrow(/declares "usage", which no group field reads/);
		const typoSub = {
			name: "bad",
			rules: [
				{
					id: "go",
					match: { kind: "words", word: "go" },
					sub: { rules: [], descriptions: ["n"] },
					summary: "go",
				},
			],
		};
		expect(() => defineCommand(typoSub as Command)).toThrow(
			/declares "descriptions", which no group field reads/,
		);
	});

	test("a slot-level field no slot reads throws", () => {
		const typoChoice = {
			name: "bad",
			rules: [
				{
					id: "pick",
					match: { kind: "words", word: "pick" },
					slots: [
						{
							kind: "choice",
							options: [fixed("a"), fixed("b")],
							barehel: true,
						},
					],
					summary: "pick",
				},
			],
		};
		expect(() => defineCommand(typoChoice as Command)).toThrow(
			/declares the choice slot field "barehel", which no slot field reads/,
		);
	});

	test("option-, flag- and set-level fields no reader reads throw", () => {
		const typoOption = {
			name: "bad",
			rules: [
				{
					id: "pick",
					match: { kind: "words", word: "pick" },
					slots: [
						{
							kind: "choice",
							options: [{ kind: "fixed", word: "a", typo: true }, fixed("b")],
						},
					],
					summary: "pick",
				},
			],
		};
		expect(() => defineCommand(typoOption as unknown as Command)).toThrow(
			/declares the fixed option field "typo", which no option field reads/,
		);
		const typoFlag = {
			name: "bad",
			rules: [
				{
					id: "go",
					match: { kind: "words", word: "go" },
					flags: [{ kind: "bool", name: "x", description: "d", typo: true }],
					summary: "go",
				},
			],
		};
		expect(() => defineCommand(typoFlag as unknown as Command)).toThrow(
			/declares the bool flag field "typo", which no flag field reads/,
		);
		const typoSet = {
			name: "bad",
			rules: [
				{
					id: "go",
					match: { kind: "words", word: "go" },
					flags: [
						{
							kind: "set",
							label: "Mode",
							typo: true,
							flags: [boolFlag("a", "d"), boolFlag("b", "d")],
						},
					],
					summary: "go",
				},
			],
		};
		expect(() => defineCommand(typoSet as unknown as Command)).toThrow(
			/declares the set field "typo", which no set field reads/,
		);
	});

	test("a rule-level or match-level field no rule reads throws", () => {
		const typoFreeform = {
			name: "bad",
			rules: [
				{
					id: "pick",
					match: { kind: "words", word: "pick" },
					freeForm: { label: "x" },
					summary: "pick",
				},
			],
		};
		expect(() => defineCommand(typoFreeform as Command)).toThrow(
			/declares the rule field "freeForm", which no leaf rule field reads/,
		);
		const typoMatchField = {
			name: "bad",
			rules: [
				{
					id: "pick",
					match: {
						kind: "choice",
						options: [fixed("a"), fixed("b")],
						bareHelp: true,
					},
					summary: "pick",
				},
			],
		};
		expect(() => defineCommand(typoMatchField as Command)).toThrow(
			/declares the choice match field "bareHelp", which no match field reads/,
		);
	});

	test("an unknown match, slot, option, or flag kind refuses by name", () => {
		badSpec(
			[
				{
					id: "go",
					match: { kind: "bogus" },
					summary: "go",
				} as unknown as BadRule,
			],
			/unknown match kind "bogus"/,
		);
		badSpec(
			[
				words({
					slots: [{ kind: "bogus" }],
				} as unknown as BadRule),
			],
			/unknown slot kind "bogus"/,
		);
		badSpec(
			[
				words({
					slots: [
						{
							kind: "choice",
							options: [{ kind: "bogus" }, fixed("b")],
						},
					],
				} as unknown as BadRule),
			],
			/unknown option kind "bogus"/,
		);
		badSpec(
			[
				words({
					flags: [{ kind: "bogus", name: "q", description: "q" }],
				} as unknown as BadRule),
			],
			/unknown flag kind "bogus"/,
		);
	});

	test("a role-forbidden field on a cast-built rule throws", () => {
		badSpec(
			[bare({ slots: [{ kind: "word", name: "x" }] })],
			/declares the rule field "slots", which no bare rule field reads/,
		);
		badSpec(
			[words({ sub: { rules: [] }, slots: [] })],
			/declares the rule field "slots", which no sub rule field reads/,
		);
		badSpec(
			[words({ sub: { rules: [] }, freeform: {} })],
			/declares the rule field "freeform", which no sub rule field reads/,
		);
	});

	test("a role-forbidden field left explicitly undefined declares cleanly", () => {
		const subWithUndefined = {
			id: "fam",
			match: { kind: "words", word: "fam" },
			sub: { rules: [] },
			slots: undefined,
			summary: "fam",
		};
		goodSpec([subWithUndefined as unknown as BadRule]);
	});

	test("a `--`-prefixed selector throws", () => {
		badSpec(
			[
				{
					id: "flaggy",
					match: { kind: "words", word: "--mode" },
					summary: "flaggy",
				},
			],
			/could never match/,
		);
		badSpec(
			[
				{
					id: "flaggy",
					match: { kind: "word-prefix", prefix: "--" },
					summary: "flaggy",
				},
			],
			/could never match/,
		);
	});
	test("a selector carrying whitespace throws", () => {
		badSpec(
			[
				{
					id: "spaced",
					match: { kind: "words", word: "my verb" },
					summary: "spaced",
				},
			],
			/must be free of whitespace/,
		);
	});

	test("a rule id must be non-empty and free of / and whitespace", () => {
		badSpec(
			[
				{
					id: "",
					match: { kind: "words", word: "a" },
					summary: "empty id",
				},
			],
			/must be non-empty/,
		);
		badSpec(
			[
				{
					id: "a/b",
					match: { kind: "words", word: "a" },
					summary: "slash id",
				},
			],
			/free of/,
		);
		badSpec(
			[
				{
					id: "a b",
					match: { kind: "words", word: "a" },
					summary: "space id",
				},
			],
			/free of/,
		);
	});

	test("sub on a non-words match throws", () => {
		// The role union refuses the declaration at compile time; the const
		// launders freshness so the cast-built spec still meets the run-time
		// refusal.
		const onFallback = {
			id: "fb",
			match: { kind: "fallback" } as const,
			sub: { rules: [] },
			summary: "fallback",
		};
		badSpec([onFallback], /unreachable/);
		badSpec([prefixed("+", { sub: { rules: [] } })], /unreachable/);
	});

	test("a second fallback throws", () => {
		badSpec(
			[fallback(), fallback({ id: "fb2" })],
			/two fallbacks tie over the level's first token/,
		);
	});

	test("a second bare rule throws", () => {
		badSpec([bare(), bare({ id: "home2" })], /second bare/);
	});

	// The match form's choice: the level's first token has one open-ended
	// absorber, and a shared first-token token leaves one option that could
	// never fill — refused as a second fallback or a contested selector is.
	const matchChoice = (
		options: Extract<Match, { kind: "choice" }>["options"],
		extra: BadRule = {},
	): BadRule => ({
		id: "pick",
		match: { kind: "choice", options },
		summary: "pick one",
		...extra,
	});

	test("a second free-carrying match choice throws", () => {
		badSpec(
			[
				matchChoice([fixed("on"), free("name")]),
				matchChoice([fixed("off"), free("name")], { id: "pick2" }),
			],
			/two free-carrying choices tie over the level's first token/,
		);
	});

	test("a fallback and a free-carrying match choice refuse each other in either declaration order", () => {
		badSpec(
			[fallback(), matchChoice([fixed("on"), free("name")])],
			/a fallback and a free-carrying choice tie over the level's first token/,
		);
		badSpec(
			[matchChoice([fixed("on"), free("name")]), fallback()],
			/a fallback and a free-carrying choice tie over the level's first token/,
		);
	});

	test.each<[string, BadRule]>([
		["fallback", fallback()],
		["free-carrying match choice", matchChoice([fixed("on"), free("name")])],
	])(
		"a non-bare rule declared after a %s declares cleanly, as does a bare rule after it",
		(_, absorber) => {
			goodSpec([absorber, words({ id: "late" })]);
			goodSpec([absorber, bare()]);
		},
	);

	test("a match-choice fixed word equal to a sibling selector word throws", () => {
		badSpec(
			[
				words({ id: "sel" }),
				matchChoice([fixed("go"), fixed("off")], { id: "pick" }),
			],
			/already declares as its selector word/,
		);
	});

	test("a match-choice fixed word beginning with a sibling prefix throws", () => {
		badSpec(
			[
				prefixed("+", { slots: [{ kind: "word", name: "subject" }] }),
				matchChoice([fixed("+on"), fixed("off")], { id: "pick" }),
			],
			/begins with the prefix "\+"/,
		);
	});

	test("a match-choice glyph and a sibling prefix refuse each other", () => {
		badSpec(
			[
				prefixed("++", { slots: [{ kind: "word", name: "subject" }] }),
				matchChoice([fixed("on"), glyph("+", "t")], {
					id: "pick",
				}),
			],
			/one begins with the other/,
		);
	});

	test("a sibling selector word beginning with a match-choice glyph throws", () => {
		badSpec(
			[
				{
					id: "sel",
					match: { kind: "words", word: "status" },
					summary: "status",
				},
				matchChoice([fixed("on"), glyph("s", "t")], {
					id: "pick",
				}),
			],
			/the selector word "status" of rule "sel" begins with.*tie at declaration/,
		);
	});

	test("two match choices with one equal fixed word throw, while a prefix pair of fixed words stays reachable", () => {
		badSpec(
			[
				matchChoice([fixed("on"), fixed("off")], { id: "pick" }),
				matchChoice([fixed("on"), fixed("learn")], { id: "pick2" }),
			],
			/both declare the fixed word "on"/,
		);
		goodSpec([
			matchChoice([fixed("clear"), fixed("delete")], { id: "mutate" }),
			matchChoice([fixed("clear-all"), fixed("prune")], { id: "bulk" }),
		]);
	});

	test("a fixed word and a glyph prefix-related across two match choices throw", () => {
		badSpec(
			[
				matchChoice([fixed("clear"), fixed("delete")], { id: "pick" }),
				matchChoice([fixed("on"), glyph("cl", "t")], {
					id: "pick2",
				}),
			],
			/one beginning with the other/,
		);
		badSpec(
			[
				matchChoice([fixed("ab"), fixed("delete")], { id: "pick" }),
				matchChoice([fixed("on"), glyph("a", "t")], { id: "pick2" }),
			],
			/one beginning with the other/,
		);
		// A fixed word that does not begin with the sibling glyph never
		// collides: fixed claims by equality, glyph by prefix.
		goodSpec([
			matchChoice([fixed("a"), fixed("b")], { id: "pick" }),
			matchChoice([fixed("on"), glyph("ab", "t")], { id: "pick2" }),
		]);
		goodSpec([
			matchChoice([fixed("on"), glyph("ab", "t")], { id: "pick2" }),
			matchChoice([fixed("a"), fixed("b")], { id: "pick" }),
		]);
	});

	test("a match choice beside one declared choice slot is accepted, a second declared choice slot throws", () => {
		goodSpec([
			matchChoice([fixed("all"), free("group")], {
				slots: [choiceSlot([fixed("on"), fixed("off")], { optional: true })],
			}),
		]);
		badSpec(
			[
				matchChoice([fixed("all"), fixed("on")], {
					slots: [
						choiceSlot([fixed("on"), fixed("off")], { optional: true }),
						choiceSlot([fixed("up"), fixed("down")], { optional: true }),
					],
				}),
			],
			/second choice slot/,
		);
	});

	test("an identity shared across the match choice and the declared choice slot throws", () => {
		const declaredSlot = (
			options: Extract<Match, { kind: "choice" }>["options"],
		): BadRule => ({
			slots: [choiceSlot(options)],
		});
		badSpec(
			[
				matchChoice(
					[fixed("all"), fixed("off")],
					declaredSlot([fixed("on"), fixed("off")]),
				),
			],
			/declares "off" in both its match choice and its choice slot/,
		);
		badSpec(
			[
				matchChoice(
					[fixed("all"), free("group")],
					declaredSlot([fixed("on"), glyph("+", "group")]),
				),
			],
			/declares "group" in both its match choice and its choice slot/,
		);
		badSpec(
			[
				matchChoice(
					[fixed("all"), fixed("clear")],
					declaredSlot([fixed("on"), free("clear")]),
				),
			],
			/declares "clear" in both its match choice and its choice slot/,
		);
		badSpec(
			[
				matchChoice(
					[fixed("all"), glyph("+", "toolset")],
					declaredSlot([fixed("on"), glyph("+t", "tool")]),
				),
			],
			/across its match choice and its choice slot/,
		);
	});

	test("a word-prefix rule without slots throws", () => {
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

	test("a required slot behind an optional one throws", () => {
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

	test("a word-prefix rule whose head slot is optional or a choice throws", () => {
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
					slots: [choiceSlot([fixed("on"), fixed("off")])],
				}),
			],
			/first slot is a choice/,
		);
	});

	test("a choice slot throws unless it leads the rule's slots or closes them", () => {
		// A required choice may lead the rule's slots — it fills before any slot
		// after it, as any required slot does — but a choice between other slots
		// has no coherent binding.
		badSpec(
			[
				words({
					id: "x",
					slots: [
						{ kind: "word", name: "a" },
						choiceSlot([fixed("on"), fixed("off")]),
						{ kind: "word", name: "b" },
					],
				}),
			],
			/between other slots/,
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
						choiceSlot([fixed("on"), fixed("off")], { optional: true }),
						{ kind: "word", name: "b", optional: true },
					],
				}),
			],
			/not last/,
		);
	});

	test("a fallback whose first slot is a choice throws", () => {
		badSpec(
			[
				fallback({
					slots: [choiceSlot([fixed("on"), fixed("off")])],
				}),
			],
			/first slot is a choice/,
		);
	});

	test("bareHelp on a rule that never sees truly bare input throws", () => {
		// A sub rule never runs — its nested rules do; a fallback claims no
		// empty input; a word-prefix rule's claimed payload always carries the
		// glyph token.
		badSpec(
			[
				words({
					id: "fam",
					slots: [choiceSlot([fixed("on"), fixed("off")])],
					sub: { rules: [fallback({ id: "leaf" })] },
					bareHelp: true,
				}),
			],
			/bareHelp would never answer/,
		);
		badSpec(
			[
				fallback({
					slots: [choiceSlot([fixed("on"), fixed("off")])],
					bareHelp: true,
				}),
			],
			/truly bare input never reaches this rule/,
		);
		badSpec(
			[
				prefixed("+", {
					slots: [
						{ kind: "word", name: "subject" },
						choiceSlot([fixed("on"), fixed("off")]),
					],
					bareHelp: true,
				}),
			],
			/truly bare input never reaches this rule/,
		);
	});

	test("bareHelp on a rule with no required prefix throws", () => {
		badSpec(
			[
				words({
					slots: [choiceSlot([fixed("on"), fixed("off")], { optional: true })],
					bareHelp: true,
				}),
			],
			/no required prefix/,
		);
	});

	test("a role-mismatched rule is refused at compile time", () => {
		// tsc-only: each declaration pairs a field with a role whose arm
		// forbids it. The marker rows are structural — they survive the
		// freshness laundering a `const` performs, pinned at the bottom; the
		// unknown-field row is a fresh literal's excess-property check.
		// @ts-expect-error — a bare rule runs on empty input: slots have no position
		const bareWithSlots: Rule = {
			id: "home",
			match: { kind: "bare" },
			summary: "home",
			slots: [],
		};
		void bareWithSlots;
		// @ts-expect-error — a bare rule nests no family
		const bareWithSub: Rule = {
			id: "home",
			match: { kind: "bare" },
			summary: "home",
			sub: { rules: [] },
		};
		void bareWithSub;
		// @ts-expect-error — a family rule never runs: it carries no tail
		const subWithFreeform: Rule = {
			id: "fam",
			match: { kind: "words", word: "fam" },
			summary: "fam",
			sub: { rules: [] },
			freeform: {},
		};
		void subWithFreeform;
		// @ts-expect-error — a family rule never runs: it binds no payload
		const subWithSlots: Rule = {
			id: "fam",
			match: { kind: "words", word: "fam" },
			summary: "fam",
			slots: [],
			sub: { rules: [] },
		};
		void subWithSlots;
		// @ts-expect-error — only a words match recurses into subcommands
		const subOnFallback: Rule = {
			id: "fb",
			match: { kind: "fallback" },
			summary: "fb",
			sub: { rules: [] },
		};
		void subOnFallback;
		const typoField: Rule = {
			id: "typo",
			match: { kind: "words", word: "a" },
			summary: "typo",
			// @ts-expect-error — a field no arm declares is refused outright
			maxPositional: 1,
		};
		void typoField;
		const laundered = {
			id: "home",
			match: { kind: "bare" } as const,
			slots: [{ kind: "word", name: "x" }] as const,
			summary: "home",
		};
		// @ts-expect-error — the mismatch survives freshness laundering
		const launderedBad: Rule = laundered;
		void launderedBad;
	});

	test('a choice slot with fewer than two options, a "--"-prefixed option, or an option that cannot render as one grammar token throws', () => {
		// One alternative is not a choice: a lone free word stays the plain word
		// slot it already is, and a lone fixed word is a constant the slot shape
		// does not carry.
		badSpec(
			[words({ id: "mode", slots: [choiceSlot([])] })],
			/one alternative is not a choice/,
		);
		badSpec(
			[
				words({
					id: "mode",
					slots: [choiceSlot([fixed("on")])],
				}),
			],
			/one alternative is not a choice/,
		);
		badSpec(
			[
				words({
					id: "mode",
					slots: [choiceSlot([fixed("--on"), fixed("off")])],
				}),
			],
			/no payload word can fill/,
		);
		badSpec(
			[
				words({
					id: "mode",
					slots: [choiceSlot([fixed("on off"), fixed("off")])],
				}),
			],
			/choice option word "on off"/,
		);
	});

	test("a choice whose options share a fixed word, a name, or a fixed word doubling as a name throws", () => {
		badSpec(
			[
				words({
					id: "mode",
					slots: [choiceSlot([fixed("on"), fixed("on")])],
				}),
			],
			/fixed word "on" twice/,
		);
		badSpec(
			[
				words({
					id: "mode",
					slots: [
						choiceSlot([fixed("on"), free("group"), glyph("+", "group")]),
					],
				}),
			],
			/option name "group" twice/,
		);
		badSpec(
			[
				words({
					id: "mode",
					slots: [choiceSlot([fixed("on"), free("on")])],
				}),
			],
			/fixed word "on", which is also an option's name/,
		);
	});

	test("a choice with two free options throws", () => {
		badSpec(
			[
				words({
					id: "mode",
					slots: [choiceSlot([fixed("on"), free("group"), free("toolset")])],
				}),
			],
			/2 free options/,
		);
	});

	test("a choice whose glyphs nest throws", () => {
		badSpec(
			[
				words({
					id: "mode",
					slots: [
						choiceSlot([fixed("on"), glyph("+", "group"), glyph("++", "all")]),
					],
				}),
			],
			/glyphs "\+" and "\+\+"/,
		);
		// Equal glyphs are the nested case at its limit: one value, two options.
		badSpec(
			[
				words({
					id: "mode",
					slots: [
						choiceSlot([fixed("on"), glyph("+", "group"), glyph("+", "all")]),
					],
				}),
			],
			/glyphs "\+" and "\+"/,
		);
	});

	test("a fixed word beginning with one of the choice's glyphs throws", () => {
		badSpec(
			[
				words({
					id: "mode",
					slots: [choiceSlot([fixed("+all"), glyph("+", "group")])],
				}),
			],
			/begins with the choice's glyph "\+"/,
		);
	});

	test("a bare rule declaring freeform declares cleanly", () => {
		// The sole-word shape's rule: a bare rule plus the tail field.
		goodSpec([bare({ id: "add", freeform: { label: "<message>" } })]);
	});

	test("an empty freeform label throws", () => {
		badSpec([words({ id: "add", freeform: { label: "" } })], /empty label/);
	});

	test("a declared name spelling the reserved <subcommand> token throws at each surface, while every other name stays legal", () => {
		// The token is the spec's, not the author's: a family renders
		// "<subcommand>" in its parent's usage line, so no declared name may
		// render with that spelling.
		badSpec(
			[words({ id: "x", slots: [{ kind: "word", name: "subcommand" }] })],
			/word slot name "subcommand" — the spelling is reserved/,
		);
		badSpec(
			[
				words({
					id: "x",
					slots: [choiceSlot([fixed("on"), free("subcommand")])],
				}),
			],
			/free option name "subcommand" — the spelling is reserved/,
		);
		// A fixed word renders as itself and a glyph option's name renders
		// under its glyph ("+<subcommand>"), so neither carries the
		// placeholder's spelling — both stay legal, as do the spec's example
		// names.
		goodSpec([
			words({
				id: "x",
				slots: [
					choiceSlot([fixed("subcommand"), free("mode")]),
					{ kind: "word", name: "commands" },
				],
			}),
		]);
		goodSpec([
			words({
				id: "x",
				slots: [choiceSlot([fixed("on"), glyph("+", "subcommand")])],
			}),
		]);
	});

	test("a fallback without slots throws", () => {
		badSpec([fallback({ slots: [] })], /fallback with no slots/);
		badSpec(
			[fallback({ slots: [], freeform: { label: "<message>" } })],
			/fallback with no slots/,
		);
	});

	test("a word-prefix rule declaring freeform renders its head word", () => {
		goodSpec([
			prefixed("+x", {
				slots: [{ kind: "word", name: "toolset" }],
				freeform: { label: "<message>" },
			}),
		]);
	});

	test("an empty flag name throws", () => {
		badSpec([words({ flags: [boolFlag("")] })], /empty flag name/);
		// The empty-name check precedes the kind branches, so one kind pins it.
	});

	test("a flag name containing = throws", () => {
		badSpec([words({ flags: [boolFlag("a=b")] })], /never resolves/);
	});

	test("a bool flag named help throws", () => {
		badSpec(
			[words({ flags: [boolFlag("help", "print help for a topic")] })],
			/unreachable/,
		);
		// A value flag named help is reachable: --help=x is not the help token.
		goodSpec([words({ flags: [valueFlag("help", "print help for a topic")] })]);
		// Declared twice, the bool entry's unreachability fires first (entry
		// order): the bare token is a help request either way.
		badSpec(
			[
				words({
					flags: [
						boolFlag("help", "print help for a topic"),
						valueFlag("help", "print help for a topic"),
					],
				}),
			],
			/unreachable/,
		);
	});

	test("an exclusive set with fewer than two flags throws", () => {
		badSpec(
			[words({ flags: [setFlag("Only", ["solo"], "the lone member")] })],
			/fewer than two flags/,
		);
	});

	test("a flag repeated within one set, or declared by another entry of the same rule, throws", () => {
		badSpec([words({ flags: [setFlag("Set", ["a", "a"])] })], /twice/);
		badSpec(
			[words({ flags: [boolFlag("a"), setFlag("Set", ["a", "b"])] })],
			/twice/,
		);
	});

	// The render fields' gates: every one renders on a help page, so each must
	// be one line of visible text.

	test.each<[string, (value: string) => BadRule]>([
		["a summary", (value) => words({ summary: value })],
		["a flag description", (value) => words({ flags: [boolFlag("x", value)] })],
		[
			"an exclusive set label",
			(value) => words({ flags: [setFlag(value, ["a", "b"])] }),
		],
	])("%s that is empty or multi-line throws", (_field, rule) => {
		badSpec([rule("")], /one line of visible text/);
		badSpec([rule("a\nb")], /one line of visible text/);
	});

	test("a rule declaring no summary throws", () => {
		badSpec([{ id: "home", match: { kind: "bare" } }], /declares no summary/);
	});

	test("missing or non-string render fields refuse by name", () => {
		badSpec(
			[
				{
					id: "home",
					match: { kind: "bare" },
					summary: 1,
				} as unknown as BadRule,
			],
			/non-string summary/,
		);
		badSpec(
			[
				words({
					flags: [{ kind: "bool", name: "x" }],
				} as unknown as BadRule),
			],
			/without a description/,
		);
		badSpec(
			[
				words({
					flags: [{ kind: "bool", name: "x", description: 1 }],
				} as unknown as BadRule),
			],
			/non-string description/,
		);
		const set = (label?: unknown) => ({
			kind: "set" as const,
			...(label === undefined ? {} : { label }),
			flags: [boolFlag("a"), boolFlag("b")],
		});
		badSpec(
			[words({ flags: [set()] } as unknown as BadRule)],
			/without a label/,
		);
		badSpec(
			[words({ flags: [set(1)] } as unknown as BadRule)],
			/non-string label/,
		);
		badSpec(
			[words({ freeform: { label: 1 } } as unknown as BadRule)],
			/non-string label/,
		);
	});

	test("a group without a rules array refuses by name", () => {
		expect(() => defineCommand({ name: "bad" } as unknown as Command)).toThrow(
			/does not declare a rules array/,
		);
		expect(() =>
			defineCommand({
				name: "bad",
				rules: [
					{
						id: "sub",
						match: { kind: "words", word: "sub" },
						summary: "sub",
						sub: {},
					},
				],
			} as unknown as Command),
		).toThrow(/does not declare a rules array/);
	});

	test("cast-built malformed rules and nested shapes refuse by name", () => {
		badSpec(
			[
				{
					match: { kind: "words", word: "a" },
					summary: "a",
				} as unknown as BadRule,
			],
			/rule id must be a string/,
		);
		badSpec(
			[
				{
					id: 1,
					match: { kind: "words", word: "a" },
					summary: "a",
				} as unknown as BadRule,
			],
			/rule id must be a string/,
		);
		badSpec(
			[{ id: "go", summary: "go" } as unknown as BadRule],
			/declares no match object/,
		);
		badSpec([null as unknown as BadRule], /rule that is not an object/);
		badSpec(
			[words({ match: { kind: "words", word: 1 } as unknown as Match })],
			/selector that is not a string/,
		);
		badSpec(
			[words({ match: { kind: "words" } as unknown as Match })],
			/selector that is not a string/,
		);
		badSpec(
			[words({ slots: {} } as unknown as BadRule)],
			/slots that are not a list/,
		);
		badSpec(
			[words({ flags: {} } as unknown as BadRule)],
			/flags that are not a list/,
		);
		badSpec(
			[
				words({
					flags: [{ kind: "set", label: "X", flags: {} }],
				} as unknown as BadRule),
			],
			/set whose flags are not a list/,
		);
		badSpec(
			[words({ slots: [null as unknown as ChoiceSlot] })],
			/slot that is not an object/,
		);
		badSpec(
			[
				words({
					slots: [{ kind: "choice", options: {} }],
				} as unknown as BadRule),
			],
			/choice slot without an options array/,
		);
		badSpec(
			[
				words({
					match: { kind: "choice", options: {} } as unknown as Match,
				}),
			],
			/choice match without an options array/,
		);
		badSpec(
			[
				words({
					match: { kind: "choice", options: [null] } as unknown as Match,
				}),
			],
			/choice option that is not an object/,
		);
		badSpec(
			[
				words({
					slots: [{ kind: "word", name: 1 }],
				} as unknown as BadRule),
			],
			/word slot name that is not a string/,
		);
		badSpec(
			[
				words({
					slots: [
						{
							kind: "choice",
							options: [{ kind: "fixed", word: 1 }, fixed("b")],
						},
					],
				} as unknown as BadRule),
			],
			/non-string word/,
		);
		badSpec(
			[
				words({
					flags: [{ kind: "bool", name: 1, description: "d" }],
				} as unknown as BadRule),
			],
			/non-string name/,
		);
		badSpec(
			[
				words({
					flags: [{ kind: "bool", description: "d" }],
				} as unknown as BadRule),
			],
			/without a name/,
		);
		badSpec(
			[words({ flags: [null] } as unknown as BadRule)],
			/flag entry that is not an object/,
		);
		badSpec(
			[
				words({
					flags: [
						{
							kind: "set",
							label: "X",
							flags: [null, { kind: "bool", name: "b", description: "d" }],
						},
					],
				} as unknown as BadRule),
			],
			/flag that is not an object/,
		);
		badSpec(
			[
				words({
					freeform: { label: "x", typo: true },
				} as unknown as BadRule),
			],
			/declares the freeform field "typo"/,
		);
		badSpec(
			[words({ freeform: 1 } as unknown as BadRule)],
			/freeform that is not an object/,
		);
		badSpec(
			[words({ sub: 1 } as unknown as BadRule)],
			/sub that is not a group object/,
		);
	});

	test("two exclusive sets sharing one label throw", () => {
		badSpec(
			[
				words({
					flags: [setFlag("Same", ["a", "b"]), setFlag("Same", ["c", "d"])],
				}),
			],
			/two exclusive sets labelled "Same"/,
		);
	});

	test("a whitespace-only or multi-line freeform label throws", () => {
		badSpec([words({ freeform: { label: "  " } })], /one line of visible text/);
		badSpec(
			[words({ freeform: { label: "a\nb" } })],
			/one line of visible text/,
		);
	});

	test("one-line heading texts declare cleanly", () => {
		goodSpec([
			matchChoice([fixed("on"), fixed("off")], {
				flags: [
					boolFlag("force", "skip the prompt"),
					setFlag("Mode", ["a", "b"]),
				],
			}),
		]);
	});
});
