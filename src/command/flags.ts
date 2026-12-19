/**
 * The flag grammar and its two directions, the one home the judge, the
 * router and the completion walker read: how a flag token names itself
 * (`flagNameOf`), how a rule's collected tokens resolve or refuse
 * (`resolveFlags`, probed whole-line by `acceptsFlags`), which sibling
 * addresses re-route with a token typed back (`knownOnFor`), and what the
 * popup offers (`flagCandidates`) with the committed members it suppresses
 * by (`flagNamesOf`). The exclusive-set rule is one predicate (`setClash`)
 * both directions read, so an offer never advertises a line the router
 * refuses. It sees structure only — reasons are codes, and the sentences
 * live in `messages.ts`.
 */

import { addressOf } from "./derive.ts";
import type { CompletionCandidate } from "./emit.ts";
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

/** The names the raw flag tokens carry (`--a=b` names `a`) — the committed
 * names the offer suppression reads. */
export function flagNamesOf(flagTokens: readonly string[]): Set<string> {
	const names = new Set<string>();
	for (const token of flagTokens) {
		names.add(flagNameOf(token));
	}
	return names;
}

/** The committed members of a set entry, in declared order — the one
 * spelling of the exclusive-set rule both directions read: a resolution
 * refuses when two or more ride the line, and the offer suppresses a member
 * whose committed sibling would refuse the line. The same flag twice is no
 * conflict (the caller's committed names deduplicate). */
function setClash(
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

/** The rule's declared flags as candidates, entries in declared order: bools
 * as `--name`, value flags as `--name=` — pi's grammar has no space-separated
 * flag values, so the `=` is mandatory and the candidate ends at it,
 * mid-token. A flag that another committed member of its exclusive set would
 * make refused is not offered; the rule's other candidates are unaffected —
 * the same flag again is no conflict, so a committed member stays offered. */
export function flagCandidates(
	flags: readonly FlagEntry[] | undefined,
	committed: ReadonlySet<string>,
): CompletionCandidate[] {
	if (flags === undefined) return [];
	const candidates: CompletionCandidate[] = [];
	for (const entry of flags) {
		const members = flagsOf(entry);
		for (const flag of members) {
			if (
				entry.kind === "set" &&
				setClash(entry, committed).some((name) => name !== flag.name)
			) {
				continue;
			}
			candidates.push(
				flag.kind === "bool"
					? { word: `--${flag.name}` }
					: { word: `--${flag.name}=`, openEnded: true },
			);
		}
	}
	return candidates;
}
