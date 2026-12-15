import {
	defineCommand,
	defineGroup,
	type CommandInput,
	type GroupInput,
	type MatchInput,
	type RuleInput,
} from "../src/command/index.ts";
import { describe, expect, test } from "vitest";

/** Declares a spec named "bad" carrying these rules and asserts the
 * declaration throws with the given message fragment. */

function badSpec(rules: RuleInput[], pattern: RegExp): void {
	expect(() => defineCommand({ name: "bad", rules })).toThrow(pattern);
}

describe("defineCommand spec validation", () => {
	// Rule builders: a canonical rule with `extra` merged in, so each case
	// states only the fields it varies.
	const words = (extra: Partial<RuleInput> = {}): RuleInput => ({
		id: "go",
		match: { kind: "words", word: "go" },
		...extra,
	});
	const bare = (extra: Partial<RuleInput> = {}): RuleInput => ({
		id: "home",
		match: { kind: "bare" },
		...extra,
	});
	const prefixed = (
		prefix: string,
		extra: Partial<RuleInput> = {},
	): RuleInput => ({
		id: "pre",
		match: { kind: "word-prefix", prefix },
		...extra,
	});
	const fallback = (extra: Partial<RuleInput> = {}): RuleInput => ({
		id: "fb",
		match: { kind: "fallback" },
		slots: [{ kind: "word", name: "rest" }],
		...extra,
	});

	test("a duplicate sibling rule id throws", () => {
		badSpec(
			[
				{ id: "dup", match: { kind: "words", word: "a" } },
				{ id: "dup", match: { kind: "words", word: "b" } },
			],
			/duplicated/,
		);
	});

	test("a duplicate selector word throws", () => {
		badSpec(
			[words({ id: "first" }), words({ id: "second" })],
			/already declares/,
		);
	});

	test("a selector word starting with a sibling prefix throws", () => {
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
						rules: [fallback({ id: "dup" }), fallback({ id: "dup" })],
					},
				}),
			],
			/duplicated/,
		);
	});

	test("an always-matching rule throws", () => {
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
		expect(() => defineCommand({ name: "", rules: [] })).toThrow(
			/command name "" must be non-empty/,
		);
		expect(() => defineCommand({ name: "a b", rules: [] })).toThrow(
			/free of "\/" and whitespace/,
		);
		expect(() => defineCommand({ name: "a/b", rules: [] })).toThrow(
			/free of "\/" and whitespace/,
		);
	});

	test("a group-level field no group reads throws", () => {
		const typo = { name: "bad", rules: [], note: ["n"] };
		expect(() => defineCommand(typo as CommandInput)).toThrow(
			/declares "note", which no group field reads/,
		);
		const typoGroup = { rules: [], note: ["n"] };
		expect(() => defineGroup(typoGroup as GroupInput)).toThrow(
			/declares "note", which no group field reads/,
		);
		// The usage line derives from the rules, so the field is undeclarable.
		expect(() =>
			defineCommand({ name: "bad", usage: "x", rules: [] } as CommandInput),
		).toThrow(/declares "usage", which no group field reads/);
		const typoSub = {
			name: "bad",
			rules: [
				{
					id: "go",
					match: { kind: "words", word: "go" },
					sub: { rules: [], descriptions: ["n"] },
				},
			],
		};
		expect(() => defineCommand(typoSub as CommandInput)).toThrow(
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
					slots: [{ kind: "choice", options: ["a", "b"], barehel: true }],
				},
			],
		};
		expect(() => defineCommand(typoChoice as CommandInput)).toThrow(
			/declares the choice slot field "barehel", which no slot field reads/,
		);
		// The key check reads the normalized shape, which a spread-based copy
		// passes through verbatim — a typo'd `requires` is refused, not lost.
		const typoWord = {
			name: "bad",
			rules: [
				{
					id: "pick",
					match: { kind: "words", word: "pick" },
					slots: [{ kind: "word", name: "n", requres: 1 }],
				},
			],
		};
		expect(() => defineCommand(typoWord as CommandInput)).toThrow(
			/declares the word slot field "requres", which no slot field reads/,
		);
	});

	test("a `--`-prefixed selector throws", () => {
		badSpec(
			[{ id: "flaggy", match: { kind: "words", word: "--mode" } }],
			/could never match/,
		);
		badSpec(
			[{ id: "flaggy", match: { kind: "word-prefix", prefix: "--" } }],
			/could never match/,
		);
	});
	test("a selector carrying whitespace or a grammar metacharacter throws", () => {
		badSpec(
			[{ id: "spaced", match: { kind: "words", word: "my verb" } }],
			/must be free of whitespace/,
		);
		badSpec(
			[{ id: "bracketed", match: { kind: "word-prefix", prefix: "[x" } }],
			/must be free of whitespace/,
		);
	});

	test("a rule id must be non-empty and free of / and whitespace", () => {
		badSpec(
			[{ id: "", match: { kind: "words", word: "a" } }],
			/must be non-empty/,
		);
		badSpec([{ id: "a/b", match: { kind: "words", word: "a" } }], /free of/);
		badSpec([{ id: "a b", match: { kind: "words", word: "a" } }], /free of/);
	});

	test("sub on a non-words match throws", () => {
		badSpec(
			[
				{
					id: "fb",
					match: { kind: "fallback" },
					sub: { rules: [] },
				},
			],
			/unreachable/,
		);
		badSpec([prefixed("+", { sub: { rules: [] } })], /unreachable/);
	});

	test("a second fallback throws", () => {
		badSpec([fallback(), fallback({ id: "fb2" })], /second fallback/);
	});

	test("a non-bare rule declared after a fallback throws, while a bare rule after a fallback stays reachable", () => {
		badSpec([fallback(), words({ id: "late" })], /can never match/);
		expect(() =>
			defineCommand({
				name: "ok",
				rules: [fallback(), bare()],
			}),
		).not.toThrow();
	});

	test("a second bare rule throws", () => {
		badSpec([bare(), bare({ id: "home2" })], /second bare/);
	});

	// The match form's choice: the level's first token has one open-ended
	// tenant, and a shared first-token token leaves one option that could
	// never fill — refused as a second fallback or a contested selector is.
	const matchChoice = (
		options: Extract<MatchInput, { kind: "choice" }>["options"],
		extra: Partial<RuleInput> = {},
	): RuleInput => ({
		id: "pick",
		match: { kind: "choice", label: "pick", options },
		...extra,
	});

	test("a second free-carrying match choice throws", () => {
		badSpec(
			[
				matchChoice(["on", { kind: "free", name: "name" }]),
				matchChoice(["off", { kind: "free", name: "name" }], { id: "pick2" }),
			],
			/second tenant of the level's first token/,
		);
	});

	test("a fallback and a free-carrying match choice refuse each other in either declaration order", () => {
		badSpec(
			[fallback(), matchChoice(["on", { kind: "free", name: "name" }])],
			/already owns all remaining input/,
		);
		badSpec(
			[matchChoice(["on", { kind: "free", name: "name" }]), fallback()],
			/second tenant of the level's first token/,
		);
	});

	test("a non-bare rule after a free-carrying match choice throws, while a bare rule stays reachable", () => {
		badSpec(
			[
				matchChoice(["on", { kind: "free", name: "name" }]),
				words({ id: "late" }),
			],
			/free-carrying match choice/,
		);
		expect(() =>
			defineCommand({
				name: "ok",
				rules: [matchChoice(["on", { kind: "free", name: "name" }]), bare()],
			}),
		).not.toThrow();
	});

	test("a match-choice fixed word equal to a sibling selector word throws", () => {
		badSpec(
			[words({ id: "sel" }), matchChoice(["go", "off"], { id: "pick" })],
			/already declares as its selector word/,
		);
	});

	test("a match-choice fixed word beginning with a sibling prefix throws", () => {
		badSpec(
			[
				prefixed("+", { slots: [{ kind: "word", name: "subject" }] }),
				matchChoice(["+on", "off"], { id: "pick" }),
			],
			/begins with the prefix "\+"/,
		);
	});

	test("a match-choice glyph and a sibling prefix refuse each other", () => {
		badSpec(
			[
				prefixed("++", { slots: [{ kind: "word", name: "subject" }] }),
				matchChoice(["on", { kind: "glyph", glyph: "+", name: "t" }], {
					id: "pick",
				}),
			],
			/one begins with the other/,
		);
	});

	test("a sibling selector word beginning with a match-choice glyph throws", () => {
		badSpec(
			[
				{ id: "sel", match: { kind: "words", word: "status" } },
				matchChoice(["on", { kind: "glyph", glyph: "s", name: "t" }], {
					id: "pick",
				}),
			],
			/the selector word "status" of rule "sel" begins with/,
		);
	});

	test("two match choices with one equal fixed word throw, while a prefix pair of fixed words stays reachable", () => {
		badSpec(
			[
				matchChoice(["on", "off"], { id: "pick" }),
				matchChoice(["on", "learn"], { id: "pick2" }),
			],
			/both declare the fixed word "on"/,
		);
		expect(() =>
			defineCommand({
				name: "ok",
				rules: [
					matchChoice(["clear", "delete"], { id: "mutate" }),
					matchChoice(["clear-all", "prune"], { id: "bulk" }),
				],
			}),
		).not.toThrow();
	});

	test("a fixed word and a glyph prefix-related across two match choices throw", () => {
		badSpec(
			[
				matchChoice(["clear", "delete"], { id: "pick" }),
				matchChoice(["on", { kind: "glyph", glyph: "cl", name: "t" }], {
					id: "pick2",
				}),
			],
			/one beginning with the other/,
		);
	});

	test("a match choice beside one declared choice slot is accepted, a second declared choice slot throws", () => {
		expect(() =>
			defineCommand({
				name: "ok",
				rules: [
					matchChoice(["all", { kind: "free", name: "group" }], {
						slots: [{ kind: "choice", options: ["on", "off"], optional: true }],
					}),
				],
			}),
		).not.toThrow();
		badSpec(
			[
				matchChoice(["all", "on"], {
					slots: [
						{ kind: "choice", options: ["on", "off"], optional: true },
						{ kind: "choice", options: ["up", "down"], optional: true },
					],
				}),
			],
			/second choice slot/,
		);
	});

	test("an identity shared across the match choice and the declared choice slot throws", () => {
		const declaredSlot = (
			options: Extract<MatchInput, { kind: "choice" }>["options"],
		): Partial<RuleInput> => ({
			slots: [{ kind: "choice", options }],
		});
		badSpec(
			[matchChoice(["all", "off"], declaredSlot(["on", "off"]))],
			/declares "off" in both its match choice and its choice slot/,
		);
		badSpec(
			[
				matchChoice(
					["all", { kind: "free", name: "group" }],
					declaredSlot(["on", { kind: "glyph", glyph: "+", name: "group" }]),
				),
			],
			/declares "group" in both its match choice and its choice slot/,
		);
		badSpec(
			[
				matchChoice(
					["all", "clear"],
					declaredSlot(["on", { kind: "free", name: "clear" }]),
				),
			],
			/declares "clear" in both its match choice and its choice slot/,
		);
		badSpec(
			[
				matchChoice(
					["all", { kind: "glyph", glyph: "+", name: "toolset" }],
					declaredSlot(["on", { kind: "glyph", glyph: "+t", name: "tool" }]),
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

	test("requires on a required slot throws", () => {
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

	test("requires on a slot whose predecessor is not an optional throws", () => {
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

	test("a requires chain must increase by one per slot", () => {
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

	test("a nested chain runs to the end of the slot list", () => {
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
					slots: [{ kind: "choice", options: ["on", "off"] }],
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
						{ kind: "choice", options: ["on", "off"] },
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

	test("a fallback whose first slot is a choice throws", () => {
		badSpec(
			[fallback({ slots: [{ kind: "choice", options: ["on", "off"] }] })],
			/first slot is a choice/,
		);
	});

	test("a sub-carrying rule declaring slots throws", () => {
		badSpec(
			[
				words({
					id: "fam",
					slots: [{ kind: "word", name: "x" }],
					sub: { rules: [fallback({ id: "leaf" })] },
				}),
			],
			/never does/,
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
					slots: [
						{
							kind: "choice",
							options: ["on", "off"],
							bareHelp: true,
						},
					],
					sub: { rules: [fallback({ id: "leaf" })] },
				}),
			],
			/bareHelp would never answer/,
		);
		badSpec(
			[
				fallback({
					slots: [
						{
							kind: "choice",
							options: ["on", "off"],
							bareHelp: true,
						},
					],
				}),
			],
			/truly bare input never reaches this rule/,
		);
		badSpec(
			[
				prefixed("+", {
					slots: [
						{ kind: "word", name: "subject" },
						{
							kind: "choice",
							options: ["on", "off"],
							bareHelp: true,
						},
					],
				}),
			],
			/truly bare input never reaches this rule/,
		);
	});

	test("bareHelp on a rule with no required prefix throws", () => {
		badSpec(
			[
				words({
					slots: [
						{
							kind: "choice",
							options: ["on", "off"],
							optional: true,
							bareHelp: true,
						},
					],
				}),
			],
			/no required prefix/,
		);
	});

	test("a bare rule declaring payload fields throws", () => {
		badSpec(
			[bare({ slots: [{ kind: "word", name: "x" }] })],
			/only on empty input/,
		);
	});

	test("a field name the spec types do not know is dead too", () => {
		const rule = {
			id: "typo",
			match: { kind: "words", word: "a" } as const,
			maxPositional: 1,
		};
		badSpec([rule], /maxPositional.*its words rule never reads/);
	});

	test('a choice slot with fewer than two options, a "--"-prefixed option, or an option that cannot render as one grammar token throws', () => {
		// One alternative is not a choice: a lone free word stays the plain word
		// slot it already is, and a lone fixed word is a constant the slot shape
		// does not carry.
		badSpec(
			[words({ id: "mode", slots: [{ kind: "choice", options: [] }] })],
			/one alternative is not a choice/,
		);
		badSpec(
			[words({ id: "mode", slots: [{ kind: "choice", options: ["on"] }] })],
			/one alternative is not a choice/,
		);
		badSpec(
			[
				words({
					id: "mode",
					slots: [{ kind: "choice", options: ["--on", "off"] }],
				}),
			],
			/no payload word can fill/,
		);
		badSpec(
			[
				words({
					id: "mode",
					slots: [{ kind: "choice", options: ["on off", "off"] }],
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
					slots: [{ kind: "choice", options: ["on", "on"] }],
				}),
			],
			/fixed word "on" twice/,
		);
		badSpec(
			[
				words({
					id: "mode",
					slots: [
						{
							kind: "choice",
							options: [
								"on",
								{ kind: "free", name: "group" },
								{ kind: "glyph", glyph: "+", name: "group" },
							],
						},
					],
				}),
			],
			/option name "group" twice/,
		);
		badSpec(
			[
				words({
					id: "mode",
					slots: [
						{
							kind: "choice",
							options: ["on", { kind: "free", name: "on" }],
						},
					],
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
					slots: [
						{
							kind: "choice",
							options: [
								"on",
								{ kind: "free", name: "group" },
								{ kind: "free", name: "toolset" },
							],
						},
					],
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
						{
							kind: "choice",
							options: [
								"on",
								{ kind: "glyph", glyph: "+", name: "group" },
								{ kind: "glyph", glyph: "++", name: "all" },
							],
						},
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
						{
							kind: "choice",
							options: [
								"on",
								{ kind: "glyph", glyph: "+", name: "group" },
								{ kind: "glyph", glyph: "+", name: "all" },
							],
						},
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
					slots: [
						{
							kind: "choice",
							options: ["+all", { kind: "glyph", glyph: "+", name: "group" }],
						},
					],
				}),
			],
			/begins with the choice's glyph "\+"/,
		);
	});

	test("a dead field inside a sub names its route path", () => {
		// The const launders object freshness, so the unknown field passes the
		// type's excess-property check and the runtime dead-key check throws.
		const leaf = {
			id: "leaf",
			match: { kind: "fallback" } as const,
			slots: [{ kind: "word", name: "rest" }] as const,
			subject: true,
		};
		badSpec(
			[
				words({
					id: "fam",
					sub: { rules: [leaf] },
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
				rules: [bare({ id: "add", freeform: { label: "<message>" } })],
			}),
		).not.toThrow();
		// A sub-carrying rule never runs; its nested rules do.
		badSpec(
			[
				words({
					id: "fam",
					freeform: { label: "<message>" },
					sub: { rules: [fallback({ id: "leaf" })] },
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
					slots: [
						{
							kind: "choice",
							options: ["on", { kind: "free", name: "subcommand" }],
						},
					],
				}),
			],
			/free option name "subcommand" — the spelling is reserved/,
		);
		// A fixed word renders as itself and a glyph option's name renders
		// under its glyph ("+<subcommand>"), so neither carries the
		// placeholder's spelling — both stay legal, as do the spec's example
		// names.
		expect(() =>
			defineCommand({
				name: "ok",
				rules: [
					words({
						id: "x",
						slots: [
							{
								kind: "choice",
								options: ["subcommand", { kind: "free", name: "mode" }],
							},
							{ kind: "word", name: "commands" },
						],
					}),
				],
			}),
		).not.toThrow();
		expect(() =>
			defineCommand({
				name: "ok",
				rules: [
					words({
						id: "x",
						slots: [
							{
								kind: "choice",
								options: [
									"on",
									{ kind: "glyph", glyph: "+", name: "subcommand" },
								],
							},
						],
					}),
				],
			}),
		).not.toThrow();
	});

	test("a fallback without slots throws", () => {
		badSpec([fallback({ slots: [] })], /fallback with no slots/);
		badSpec(
			[fallback({ slots: [], freeform: { label: "<message>" } })],
			/fallback with no slots/,
		);
	});

	test("a word-prefix rule declaring freeform renders its head word", () => {
		expect(() =>
			defineCommand({
				name: "ok",
				rules: [
					prefixed("+x", {
						slots: [{ kind: "word", name: "toolset" }],
						freeform: { label: "<message>" },
					}),
				],
			}),
		).not.toThrow();
	});

	test("an empty flag name throws", () => {
		badSpec(
			[words({ flags: [{ kind: "bool", name: "", description: "the flag" }] })],
			/empty flag name/,
		);
		badSpec(
			[
				words({
					flags: [{ kind: "value", name: "", description: "the flag" }],
				}),
			],
			/empty flag name/,
		);
	});

	test("a bool flag named help throws", () => {
		badSpec(
			[
				words({
					flags: [
						{
							kind: "bool",
							name: "help",
							description: "print help for a topic",
						},
					],
				}),
			],
			/unreachable/,
		);
		// A value flag named help is reachable: --help=x is not the help token.
		expect(() =>
			defineCommand({
				name: "ok",
				rules: [
					words({
						flags: [
							{
								kind: "value",
								name: "help",
								description: "print help for a topic",
							},
						],
					}),
				],
			}),
		).not.toThrow();
		// Declared twice, the bool entry's unreachability fires first (entry
		// order): the bare token is a help request either way.
		badSpec(
			[
				words({
					flags: [
						{
							kind: "bool",
							name: "help",
							description: "print help for a topic",
						},
						{
							kind: "value",
							name: "help",
							description: "print help for a topic",
						},
					],
				}),
			],
			/unreachable/,
		);
	});

	test("an exclusive set with fewer than two flags throws", () => {
		badSpec(
			[
				words({
					flags: [
						{
							kind: "set",
							label: "Only",
							flags: [
								{ kind: "bool", name: "solo", description: "the lone member" },
							],
						},
					],
				}),
			],
			/fewer than two flags/,
		);
	});

	test("a flag repeated within one set, or declared by another entry of the same rule, throws", () => {
		badSpec(
			[
				words({
					flags: [
						{
							kind: "set",
							label: "Set",
							flags: [
								{ kind: "bool", name: "a", description: "the flag" },
								{ kind: "bool", name: "a", description: "the flag" },
							],
						},
					],
				}),
			],
			/twice/,
		);
		badSpec(
			[
				words({
					flags: [
						{ kind: "bool", name: "a", description: "the flag" },
						{
							kind: "set",
							label: "Set",
							flags: [
								{ kind: "bool", name: "a", description: "the flag" },
								{ kind: "bool", name: "b", description: "the flag" },
							],
						},
					],
				}),
			],
			/twice/,
		);
	});

	// The render fields' gates: every one renders on a help page, so each must
	// be one line of visible text.

	test("a summary that is empty, whitespace-only, or multi-line throws", () => {
		badSpec([words({ summary: "" })], /one line of visible text/);
		badSpec([words({ summary: "   " })], /one line of visible text/);
		badSpec([words({ summary: "a\nb" })], /one line of visible text/);
	});

	test("a choice match declared without a label throws", () => {
		const missing = {
			kind: "choice",
			options: ["a", "b"],
		} as unknown as MatchInput;
		badSpec([{ id: "pick", match: missing }], /without a label/);
	});

	test("a match label that is empty, whitespace-only, or multi-line throws", () => {
		const choice = (label: string): RuleInput => ({
			id: "pick",
			match: { kind: "choice", label, options: ["on", "off"] },
		});
		badSpec([choice("")], /one line of visible text/);
		badSpec([choice("  ")], /one line of visible text/);
		badSpec([choice("a\nb")], /one line of visible text/);
	});

	test("a flag description that is empty, whitespace-only, or multi-line throws", () => {
		badSpec(
			[words({ flags: [{ kind: "bool", name: "x", description: "" }] })],
			/one line of visible text/,
		);
		badSpec(
			[words({ flags: [{ kind: "value", name: "x", description: " \t" }] })],
			/one line of visible text/,
		);
		badSpec(
			[words({ flags: [{ kind: "bool", name: "x", description: "a\nb" }] })],
			/one line of visible text/,
		);
	});

	test("an exclusive set label that is empty, whitespace-only, or multi-line throws", () => {
		const set = (label: string): NonNullable<RuleInput["flags"]> => [
			{
				kind: "set",
				label,
				flags: [
					{ kind: "bool", name: "a", description: "the flag" },
					{ kind: "bool", name: "b", description: "the flag" },
				],
			},
		];
		badSpec([words({ flags: set("") })], /one line of visible text/);
		badSpec([words({ flags: set("  ") })], /one line of visible text/);
		badSpec([words({ flags: set("a\nb") })], /one line of visible text/);
	});

	test("two exclusive sets sharing one label throw", () => {
		badSpec(
			[
				words({
					flags: [
						{
							kind: "set",
							label: "Same",
							flags: [
								{ kind: "bool", name: "a", description: "the flag" },
								{ kind: "bool", name: "b", description: "the flag" },
							],
						},
						{
							kind: "set",
							label: "Same",
							flags: [
								{ kind: "bool", name: "c", description: "the flag" },
								{ kind: "bool", name: "d", description: "the flag" },
							],
						},
					],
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
		expect(() =>
			defineCommand({
				name: "ok",
				rules: [
					{
						id: "pick",
						match: { kind: "choice", label: "pick", options: ["on", "off"] },
						summary: "pick one",
						flags: [
							{ kind: "bool", name: "force", description: "skip the prompt" },
							{
								kind: "set",
								label: "Mode",
								flags: [
									{ kind: "bool", name: "a", description: "the flag" },
									{ kind: "bool", name: "b", description: "the flag" },
								],
							},
						],
					},
				],
			}),
		).not.toThrow();
	});
});
