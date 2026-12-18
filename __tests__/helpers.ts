/**
 * Shared test helpers: completion matrix rows, route narrowing, and the
 * offer sweep.
 */
import type { AutocompleteItem } from "@earendil-works/pi-tui";
import {
	argumentCompletions,
	route,
	type Command,
	type CompletionSuppliers,
	type Group,
	type Route,
} from "../src/command/index.ts";
import { flagNameOf } from "../src/command/flags.ts";
import { scan } from "../src/internal/parse.ts";
import { choicesOf, flagsOf } from "../src/command/spec.ts";
import { expect } from "vitest";

/** The completed lines one callback call yields; null flattens to []. */
export async function valuesOf(
	complete: (prefix: string) => Promise<AutocompleteItem[] | null>,
	prefix: string,
): Promise<string[]> {
	const items = await complete(prefix);
	return items === null ? [] : items.map((item) => item.value);
}

/** Asserts one matrix row: exact values, or a shut popup (null). An empty
 *  `expected` asserts a non-null empty array — the emit layer never returns
 *  one, so "no offers" is spelled null. */
export async function expectRow(
	complete: (prefix: string) => Promise<AutocompleteItem[] | null>,
	prefix: string,
	expected: readonly string[] | null,
): Promise<void> {
	const items = await complete(prefix);
	if (expected === null) {
		expect(items, JSON.stringify(prefix)).toBeNull();
		return;
	}
	expect(
		items === null ? [] : items.map((item) => item.value),
		JSON.stringify(prefix),
	).toEqual([...expected]);
}

/** Asserts a matrix of rows with expectRow. */
export async function expectRows(
	complete: (prefix: string) => Promise<AutocompleteItem[] | null>,
	rows: readonly (readonly [string, readonly string[] | null])[],
): Promise<void> {
	for (const [prefix, expected] of rows) {
		await expectRow(complete, prefix, expected);
	}
}

/** Narrow a route to one arm, throwing with the whole route on any other
 * kind, so the test body reads the arm's fields without a guard line per
 * assertion. The kind assertion is the failure; the cast carries only the
 * narrowing TS cannot express on a generic union — the guard has already
 * thrown on every other arm. */
export function asRun<R extends Route>(r: R): Extract<R, { kind: "run" }> {
	if (r.kind !== "run") throw new Error(JSON.stringify(r));
	return r as Extract<R, { kind: "run" }>;
}

export function asHelp<R extends Route>(r: R): Extract<R, { kind: "help" }> {
	if (r.kind !== "help") throw new Error(JSON.stringify(r));
	return r as Extract<R, { kind: "help" }>;
}

export function asError<R extends Route>(r: R): Extract<R, { kind: "error" }> {
	if (r.kind !== "error") throw new Error(JSON.stringify(r));
	return r as Extract<R, { kind: "error" }>;
}

/** The word-prefix glyphs and a match choice's glyphs, every typed prefix of
 *  each: states a whole-word walk from the empty prefix cannot reach, because
 *  a glyph candidate never ends in a space — yet a real user types into
 *  them. */
function glyphSeeds(group: Group): string[] {
	const seeds = new Set<string>();
	const walk = (level: Group): void => {
		for (const rule of level.rules) {
			if (rule.match.kind === "word-prefix") {
				const glyph = rule.match.prefix;
				for (let i = 1; i <= glyph.length; i++) seeds.add(glyph.slice(0, i));
			}
			for (const { slot } of choicesOf(rule)) {
				for (const option of slot.options) {
					if (option.kind !== "glyph") continue;
					for (let i = 1; i <= option.glyph.length; i++) {
						seeds.add(option.glyph.slice(0, i));
					}
				}
			}
			if (rule.sub) walk(rule.sub);
		}
	};
	walk(group);
	return [...seeds];
}

/** The committed-flag states a whole-word walk from the empty prefix cannot
 *  reach: a rule's flags are offered as candidates only where that rule is
 *  already claimed — its own leaf position, or its level's bare rule — so a
 *  non-bare rule's flag committed ahead of its selector exists only as a
 *  seed. Each seed commits one flag token (trailing space) at the rule's
 *  level: the contested state whose verdict is the claimer's resolution. */
function flagSeeds(command: Command): string[] {
	const seeds = new Set<string>();
	const walk = (group: Group, address: string): void => {
		for (const rule of group.rules) {
			if (rule.flags !== undefined) {
				const tokens = rule.flags.flatMap((entry) =>
					flagsOf(entry).map((flag) =>
						flag.kind === "bool" ? `--${flag.name}` : `--${flag.name}=`,
					),
				);
				for (const token of tokens) {
					seeds.add(address === "" ? `${token} ` : `${address} ${token} `);
				}
			}
			if (rule.sub) {
				// A `sub` recurses only under a words match (validated), so the
				// selector head is the match's word.
				const word = rule.match.kind === "words" ? rule.match.word : "";
				walk(rule.sub, [address, word].filter((part) => part !== "").join(" "));
			}
		}
	};
	walk(command, "");
	return [...seeds];
}

/** The error reasons a continuation may route to: the popup offers a line
 *  the user is still typing, so the repairable `missing` refusal is an
 *  offered state, and an open-ended candidate legitimately routes to its
 *  token's own incompleteness — the bare glyph's `incomplete-glyph` and the
 *  value flag's typed-but-empty `empty-value` (a bare value-flag token would
 *  refuse as `missing-value`, and no candidate offers one). Every other
 *  error reason is the popup advertising a line the router refuses. */
function tolerated(r: Route, openEnded: boolean): boolean {
	if (r.kind === "run" || r.kind === "help") return true;
	return (
		r.reason === "missing" ||
		(openEnded &&
			(r.reason === "incomplete-glyph" || r.reason === "empty-value"))
	);
}

/** The offer sweep: from the bare prefix plus the hand-typed seed states (the
 *  typed glyph prefixes and the committed flags ahead of their selectors),
 *  complete every popup state and assert for each offered value that route
 *  over the assembled line is actionable — a run, a help page, or one of the
 *  tolerated continuation refusals — so no popup can offer a line the router
 *  can never accept. Offered values are enqueued as the next prefix, so the
 *  walk reaches the open-ended states (the bare glyph, `--name=`) too.
 *  Returns the number of asserted values so a caller can guard against a
 *  vacuous sweep. */
export async function sweepOffers<C extends Command>(
	command: C,
	suppliers?: CompletionSuppliers<C>,
	stateCap = 4000,
): Promise<number> {
	const complete = argumentCompletions(command, suppliers);
	const seen = new Set<string>([
		"",
		...glyphSeeds(command),
		...flagSeeds(command),
	]);
	const queue = [...seen];
	let checked = 0;
	while (queue.length > 0 && checked < stateCap) {
		const prefix = queue.shift() as string;
		const items = await complete(prefix);
		// A candidate whose label is a flag already committed in the prefix
		// resolves to the same map, so it asserts but does not enqueue — the
		// walk would otherwise fill with flag-repetition chains instead of
		// grammar states.
		const committedFlags = new Set(
			scan(prefix)
				.committed.map((token) => token.text)
				.filter((token) => token.startsWith("--"))
				.map(flagNameOf),
		);
		for (const item of items ?? []) {
			const openEnded = !item.value.endsWith(" ");
			const r = route(command, item.value);
			expect(
				tolerated(r, openEnded),
				`the popup offers ${JSON.stringify(item.value)} (from prefix ${JSON.stringify(prefix)}) but route answers ${JSON.stringify(r)}`,
			).toBe(true);
			checked += 1;
			if (
				!seen.has(item.value) &&
				!(
					item.label.startsWith("--") &&
					committedFlags.has(flagNameOf(item.label))
				)
			) {
				seen.add(item.value);
				queue.push(item.value);
			}
		}
	}
	return checked;
}
