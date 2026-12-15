/**
 * Shared test helpers: completion matrix rows, route narrowing, and the
 * liveness sweep.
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
import { scan } from "../src/command/parse.ts";
import { joinParts } from "../src/command/derive.ts";
import { choicesOf, flagsOf, requiredPrefix } from "../src/command/spec.ts";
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

/** Narrow a route to one arm, throwing with the whole route on any other
 * kind, so the test body reads the arm's fields without a guard line per
 * assertion. The kind assertion is the failure; the cast carries only the
 * narrowing TS cannot express on a generic union — the guard has already
 * thrown on every other arm. */
export function asRun<R extends Route<string>>(
	r: R,
): Extract<R, { kind: "run" }> {
	if (r.kind !== "run") throw new Error(JSON.stringify(r));
	return r as Extract<R, { kind: "run" }>;
}

export function asHelp<R extends Route<string>>(
	r: R,
): Extract<R, { kind: "help" }> {
	if (r.kind !== "help") throw new Error(JSON.stringify(r));
	return r as Extract<R, { kind: "help" }>;
}

export function asError<R extends Route<string>>(
	r: R,
): Extract<R, { kind: "error" }> {
	if (r.kind !== "error") throw new Error(JSON.stringify(r));
	return r as Extract<R, { kind: "error" }>;
}

/** Route's verdict on a completed line, for the liveness sweep: null when the
 * line is live — it runs, answers help (the router's own vocabulary, accepted
 * before every check), or answers `missing`/`arity` while filler words can
 * still change the answer — and the dead outcome's reason otherwise. The
 * probe depth is the spec's longest required prefix among its leaf rules:
 * past that many filler words every rule's minimum is exhausted, so an
 * `arity` that persists through the probes is over-supply (adding a word
 * never changes which rule runs, since selection is prefix-based), while
 * anything else the probes produce — a run, a repairable refusal — is live. */
function requiredProbeDepth(command: Command): number {
	let depth = 0;
	const walk = (group: Group): void => {
		for (const rule of group.rules) {
			if (rule.sub === undefined) {
				depth = Math.max(depth, requiredPrefix(rule));
			} else {
				walk(rule.sub);
			}
		}
	};
	walk(command);
	return depth;
}

function livenessVerdict(command: Command, line: string): string | null {
	const outcome = route(command, line);
	if (outcome.kind === "run" || outcome.kind === "help") return null;
	if (outcome.reason !== "arity" && outcome.reason !== "missing") {
		return outcome.reason;
	}
	for (let i = 1; i <= requiredProbeDepth(command); i++) {
		const more = route(command, line + " x".repeat(i));
		if (!(
			more.kind === "error" &&
			(more.reason === "arity" || more.reason === "missing")
		)) {
			return null;
		}
	}
	return "over-arity";
}

/** The word-prefix glyphs and a match choice's glyphs, every typed prefix of
 * each: states a whole-word walk from the empty prefix cannot reach, because
 * a glyph candidate never ends in a space — yet a real user types into
 * them. */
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
 * reach: a rule's flags are offered as candidates only where that rule is
 * already claimed — its own leaf position, or its level's bare rule — so a
 * non-bare rule's flag committed ahead of its selector exists only as a
 * seed. Each seed commits one flag token (trailing space) at the rule's
 * level: the contested state whose verdict is the claimer's resolution. */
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
				walk(rule.sub, joinParts(address, word));
			}
		}
	};
	walk(command, "");
	return [...seeds];
}

/** The liveness sweep: from the empty prefix, every glyph state, and every
 * committed-flag state, walk the whole-word candidates the walker offers,
 * asserting for each that route over the completed line is live — run, help,
 * or under-arity arity — never a dead-prefix outcome, so no popup can offer
 * a line the router can never accept. Candidates ending mid-token (the glyph, `--name=`) commit nothing
 * and stay out of the walk. Mid-word states beyond the glyphs add no lines:
 * spec vocabulary filters monotonically by `startsWith`, and the suppliers
 * handed in filter the same way. Returns the visited lines so the caller can
 * assert the sweep reached deep enough to be meaningful. */
export async function sweepLiveness<C extends Command>(
	command: C,
	suppliers?: CompletionSuppliers<C>,
): Promise<ReadonlySet<string>> {
	const complete = argumentCompletions(command, suppliers);
	const failures: string[] = [];
	const visited = new Set<string>([
		"",
		...glyphSeeds(command),
		...flagSeeds(command),
	]);
	const queue = [...visited];
	while (queue.length > 0) {
		const prefix = queue.shift() as string;
		const items = await complete(prefix);
		if (items === null) continue;
		for (const item of items) {
			if (!item.value.endsWith(" ")) continue;
			const line = item.value.slice(0, -1);
			const dead = livenessVerdict(command, line);
			if (dead !== null) {
				failures.push(
					`${JSON.stringify(prefix)} offers ${JSON.stringify(item.value)}: route answers ${dead}`,
				);
				continue;
			}
			if (!visited.has(line)) {
				// Flags re-offer forever — resolution has no duplicate check —
				// so a line repeating a flag token is where the walk stops
				// exploring: the multiplicity is matrix-pinned, and the verdict
				// above already covered this line. Everything else terminates:
				// word positions are arity-bounded, and a committed --help ends
				// every route.
				const flagTokens = scan(line)
					.tokens.map((t) => t.text)
					.filter((t) => t.startsWith("--"));
				if (new Set(flagTokens).size === flagTokens.length) {
					visited.add(line);
					// The next prefix is the completed value — trailing space
					// included, as pi leaves it in the editor; the stripped line
					// is only the route oracle's input.
					queue.push(item.value);
				}
			}
		}
	}
	expect(failures, failures.join("\n")).toEqual([]);
	return visited;
}
