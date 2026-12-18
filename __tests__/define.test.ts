import {
	defineCommand,
	defineGroup,
	route,
	type Command,
} from "../src/command/index.ts";
import { describe, expect, test } from "vitest";
import { asError, asRun } from "./helpers.ts";

// ---------------------------------------------------------------------------
// The boundary: defineCommand asserts the spec and returns it as declared —
// the object a handler holds is the object that was declared. defineGroup is
// the const-generic identity that keeps a nested group's ids and match kinds
// literal; the attaching defineCommand asserts the whole tree.
// ---------------------------------------------------------------------------

describe("defineCommand: the boundary returns the spec as declared", () => {
	test("the declared spec passes through unchanged, sub groups included", () => {
		const inner = defineGroup({
			rules: [
				{
					id: "leaf",
					match: { kind: "words", word: "leaf" },
					summary: "a leaf",
					slots: [
						{
							kind: "choice",
							options: [
								{ kind: "fixed", word: "a" },
								{ kind: "fixed", word: "b" },
							],
						},
					],
				},
			],
		});
		const spec = defineCommand({
			name: "norm",
			rules: [
				{
					id: "outer",
					match: { kind: "words", word: "outer" },
					summary: "an outer family",
					sub: inner,
				},
			],
		});
		expect(spec.rules[0]?.sub).toBe(inner);
	});

	test("routing reads the declared options: the declared words are the enum", () => {
		const spec = defineCommand({
			name: "norm",
			rules: [
				{
					id: "go",
					match: { kind: "words", word: "go" },
					summary: "go",
					slots: [
						{
							kind: "choice",
							options: [
								{ kind: "fixed", word: "on" },
								{ kind: "fixed", word: "off" },
							],
						},
					],
				},
			],
		});
		expect(asRun(route(spec, "go on")).args).toEqual(["on"]);
		expect(asError(route(spec, "go sideways")).reason).toBe("enum");
	});
});

describe("defineCommand: the declared spec is frozen", () => {
	test("every object and array of the declared tree is frozen", () => {
		const spec: Command = defineCommand({
			name: "frozen",
			rules: [
				{
					id: "go",
					match: { kind: "words", word: "go" },
					summary: "go",
					slots: [
						{
							kind: "choice",
							options: [
								{ kind: "fixed", word: "on" },
								{ kind: "fixed", word: "off" },
							],
						},
					],
				},
				{
					id: "family",
					match: { kind: "words", word: "family" },
					summary: "a family",
					sub: defineGroup({
						rules: [
							{
								id: "leaf",
								match: { kind: "bare" },
								summary: "a leaf",
							},
						],
					}),
				},
			],
		});
		expect(Object.isFrozen(spec)).toBe(true);
		expect(Object.isFrozen(spec.rules)).toBe(true);
		for (const rule of spec.rules) {
			expect(Object.isFrozen(rule)).toBe(true);
			const slots = rule.slots;
			if (slots !== undefined) {
				expect(Object.isFrozen(slots)).toBe(true);
				for (const slot of slots) {
					expect(Object.isFrozen(slot)).toBe(true);
					if (slot.kind === "choice") {
						expect(Object.isFrozen(slot.options)).toBe(true);
					}
				}
			}
			if (rule.sub) {
				expect(Object.isFrozen(rule.sub)).toBe(true);
				expect(Object.isFrozen(rule.sub.rules)).toBe(true);
				for (const nested of rule.sub.rules) {
					expect(Object.isFrozen(nested)).toBe(true);
				}
			}
		}
	});

	test("an in-place edit of the declared spec throws", () => {
		const spec: Command = defineCommand({
			name: "frozen",
			rules: [
				{
					id: "go",
					match: { kind: "words", word: "go" },
					summary: "go",
				},
			],
		});
		expect(() => {
			spec.name = "renamed";
		}).toThrow(TypeError);
		for (const rule of spec.rules) {
			expect(() => {
				rule.id = "changed";
			}).toThrow(TypeError);
		}
	});
});
