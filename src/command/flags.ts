/**
 * Flag token classification and resolution shared by routing, completion and
 * the judge. The exclusive-set predicate (`setClash`) is read in both
 * directions, so an offer never advertises a line the router refuses. Reasons
 * are codes; the sentences live in `messages.ts`.
 */

import { addressOf } from "./derive.ts";
import { claimerOf, type Level } from "./matching.ts";
import type { Flags, Rejection } from "./route.ts";
import {
	flagsOf,
	type Flag,
	type FlagEntry,
	type Group,
	type Rule,
} from "./spec.ts";

/** The dead-refusal shape flag resolution returns — `kind: "dead"` plus the
 * shared `Rejection` payload whole, so `verdict` returns it unchanged and
 * the router renders from it (the completer reads only `ok`). */
type DeadRefusal = { kind: "dead" } & Rejection;

/** How a rule's carried flags resolve: the collected map, or a dead
 * refusal — the reason and the offending flag ride the judge's dead arm
 * whole. */
type FlagResolution =
	| { ok: true; flags: Flags }
	| { ok: false; refusal: DeadRefusal };

/** The name a flag token carries, without the `--` (`--a=b` names `a`). */
export function flagNameOf(token: string): string {
	const eq = token.indexOf("=");
	return eq === -1 ? token.slice(2) : token.slice(2, eq);
}

/** The committed members of a set entry, in declared order — the one
 * spelling of the exclusive-set rule both directions read: a resolution
 * refuses when two or more ride the line, and the offer suppresses a member
 * whose committed sibling would refuse the line. The same flag twice is no
 * conflict (the caller's committed names deduplicate). */
export function setClash(
	entry: Extract<FlagEntry, { kind: "set" }>,
	committed: ReadonlySet<string>,
): string[] {
	return flagsOf(entry)
		.filter((flag) => committed.has(flag.name))
		.map((flag) => flag.name);
}

export function resolveFlags(
	rule: Rule,
	flagTokens: readonly string[],
): FlagResolution {
	const map = new Map<string, string | true>();
	const refuse = (refusal: DeadRefusal): FlagResolution => ({
		ok: false,
		refusal,
	});

	for (const token of flagTokens) {
		const eq = token.indexOf("=");
		const name = flagNameOf(token);
		const declared = singleFlag(rule, name);
		if (eq === -1) {
			if (declared?.kind === "bool") {
				map.set(name, true);
				continue;
			}
			if (declared?.kind === "value") {
				return refuse({ kind: "dead", reason: "missing-value", name });
			}
		} else if (declared?.kind === "value") {
			const value = token.slice(eq + 1);
			if (value === "") {
				return refuse({ kind: "dead", reason: "empty-value", name });
			}
			map.set(name, value);
			continue;
		}
		// Anything else — an undeclared name, or `--name=value` on a bool flag —
		// is unknown.
		return refuse({ kind: "dead", reason: "unknown-flag", token });
	}
	// Two committed members of one exclusive set refuse the line; the same
	// flag twice is not a conflict (the map deduplicates), and the members
	// report in declared order, the sentence naming the first two.
	const committed = new Set(map.keys());
	for (const entry of rule.flags ?? []) {
		if (entry.kind !== "set") continue;
		const together = setClash(entry, committed);
		if (together.length >= 2) {
			// The guard proves the first two exist; the defaults only satisfy
			// the indexed-access type.
			const [first = "", second = "", ...rest] = together;
			return refuse({
				kind: "dead",
				reason: "exclusive",
				names: [first, second, ...rest],
			});
		}
	}
	return { ok: true, flags: map };
}

/** The rule's entry declaring `name`, whatever entry it sits in — a set
 * declares its members, so each member resolves by its own shape. */
function singleFlag(rule: Rule, name: string): Flag | undefined {
	for (const entry of rule.flags ?? []) {
		for (const flag of flagsOf(entry)) {
			if (flag.name === name) return flag;
		}
	}
	return undefined;
}

/** Whether a rule keeps flag tokens routable: with no flags committed there
 * is nothing to reject, and an absent claimer — a sub level with no bare
 * rule — leaves stop-here input `unknown-flag`, so nothing is routable.
 * The completion walker reads this directly; `knownOnFor`'s sibling
 * enumeration shares the same answer. */
export function acceptsFlags(
	rule: Rule | undefined,
	flagTokens: readonly string[],
): boolean {
	return (
		flagTokens.length === 0 ||
		(rule !== undefined && resolveFlags(rule, flagTokens).ok)
	);
}

/** The rules at `group`'s level whose address re-routes with `flag` typed
 * back: the `words` and `bare` rules whose claimer resolves the token — for
 * a `sub`, the nested bare rule its address routes to. A `fallback` and a
 * `word-prefix` rule never accept: the fallback's address plus the token
 * re-raises the unknown-flag refusal (flags-only input dies at the level
 * before fallback matching), and a prefix rule's address alone is an
 * incomplete-glyph refusal (the subject rides the glyph). A `choice` match
 * rule never appears either: its address is the level's own, so it has no
 * sibling address to enumerate. */
function flagAcceptors(group: Group, token: string): Rule[] {
	return group.rules.filter(
		(rule) =>
			(rule.match.kind === "words" || rule.match.kind === "bare") &&
			acceptsFlags(claimerOf(rule), [token]),
	);
}

/** The sibling addresses whose line re-routes with the flag typed back —
 * the unknown-flag sentence's enumeration. */
export function knownOnFor(level: Level, token: string): string[] {
	return flagAcceptors(level.command, token).map((rule) =>
		addressOf(rule, level.addr),
	);
}
