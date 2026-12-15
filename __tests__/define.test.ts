import {
	defineCommand,
	defineGroup,
	type Group,
	route,
	type Rule,
	type Slot,
} from "../src/command/index.ts";
import { describe, expect, test } from "vitest";
import { asError, asRun } from "./helpers.ts";

// ---------------------------------------------------------------------------
// The boundary: defineCommand/defineGroup normalise the authored spec, so
// the value a handler holds matches the type it holds.
// ---------------------------------------------------------------------------

describe("defineCommand: the boundary normalisation", () => {
	const ruleOf = (group: Group, id: string): Rule => {
		const rule = group.rules.find((entry) => entry.id === id);
		if (rule === undefined) throw new Error(`no rule "${id}"`);
		return rule;
	};
	const firstSlot = (rule: Rule): Slot | undefined => rule.slots?.at(0);

	test("a bare string option normalises to the fixed option naming it; a declared option passes through", () => {
		const spec = defineCommand({
			name: "norm",
			rules: [
				{
					id: "go",
					match: { kind: "words", word: "go" },
					slots: [
						{
							kind: "choice",
							options: ["on", { kind: "free", name: "value" }],
						},
					],
				},
			],
		});
		expect(firstSlot(ruleOf(spec, "go"))).toEqual({
			kind: "choice",
			options: [
				{ kind: "fixed", word: "on" },
				{ kind: "free", name: "value" },
			],
		});
	});

	test("normalisation recurses through sub; ids and matches pass through verbatim", () => {
		const inner = defineGroup({
			rules: [
				{
					id: "leaf",
					match: { kind: "words", word: "leaf" },
					slots: [{ kind: "choice", options: ["a", "b"] }],
				},
			],
		});
		const spec = defineCommand({
			name: "norm",
			rules: [
				{
					id: "outer",
					match: { kind: "words", word: "outer" },
					sub: inner,
				},
			],
		});
		expect(ruleOf(spec, "outer").match).toEqual({
			kind: "words",
			word: "outer",
		});
		const sub = ruleOf(spec, "outer").sub;
		if (sub === undefined) throw new Error("no sub");
		expect(firstSlot(ruleOf(sub, "leaf"))).toEqual({
			kind: "choice",
			options: [
				{ kind: "fixed", word: "a" },
				{ kind: "fixed", word: "b" },
			],
		});
	});

	test("routing reads the normalised options: the authored strings are the enum", () => {
		const spec = defineCommand({
			name: "norm",
			rules: [
				{
					id: "go",
					match: { kind: "words", word: "go" },
					slots: [{ kind: "choice", options: ["on", "off"] }],
				},
			],
		});
		expect(asRun(route(spec, "go on")).args).toEqual(["on"]);
		expect(asError(route(spec, "go sideways")).reason).toBe("enum");
	});
});
