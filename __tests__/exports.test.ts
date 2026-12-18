import {
	argumentCompletions,
	defineCommand,
	helpText,
	reservedLiterals,
	route,
	usageLine,
} from "pi-input/command";
import { describe, expect, it } from "vitest";

// The package resolves its own exports map: every entry point imports by the
// name a consumer uses, so a typo in package.json's `exports`, a missing
// re-export or a `files` omission fails here instead of at a consumer.
describe("package self-reference", () => {
	it("resolves pi-input/command through the exports map", () => {
		const cmd = defineCommand({
			name: "t",
			rules: [
				{
					id: "go",
					match: { kind: "words", word: "go" },
					summary: "go",
				},
			],
		});
		expect(route(cmd, "go").kind).toBe("run");
		expect(helpText(cmd)).toContain("/t");
		expect(usageLine(cmd)).toContain("/t");
		expect(reservedLiterals(cmd)).toContain("go");
		expect(typeof argumentCompletions(cmd, {})).toBe("function");
	});
});
