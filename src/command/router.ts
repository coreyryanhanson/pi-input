/**
 * The router: scans raw input, amputates the freeform tail at the first
 * `--` separator in the structured region — structure consumed at the entry,
 * not a flag matching skips — matches the head's words level by level, and
 * resolves the carried flags exactly once against the rule that runs.
 * The matching dispatch and completion share — claiming, the
 * select-and-descend step, the positional verdict —
 * lives in `matching.ts` (selection) and `judge.ts` (verdict, reserved
 * words); the flag grammar both consumers read is `flags.ts`'s; the head's
 * classification is `line.ts`'s.
 */

import { rootLevel, settle, type Level } from "./matching.ts";
import { knownOnFor } from "./flags.ts";
import { reservedLiterals, verdict } from "./judge.ts";
import { splitHead } from "./line.ts";
import { scan } from "../internal/parse.ts";
import { addressOf, formOf, levelFormOf } from "./derive.ts";
import type { Site } from "./route.ts";
import { joinRoute } from "./paths.ts";
import { type Command, type Rule } from "./spec.ts";
import type { ErrorDetail, Route } from "./route.ts";

/**
 * Route the string pi hands the command handler: scan, amputate the freeform
 * tail at the first `--` token in the structured region, note `--help`, match one selector word per
 * level over the head alone, resolve the carried flags exactly once against
 * the rule that runs, and return a `Route`.
 *
 * A spec word captured in an unprefixed supplier slot is refused as
 * `reserved` before any handler runs; the match is exact membership in
 * `reservedLiterals(command)`.
 */
export function route<C extends Command>(command: C, raw: string): Route<C> {
	const reserved = reservedLiterals(command);
	const scanned = scan(raw);
	const { words, flagTokens, help, sep } = splitHead(
		scanned.tokens,
		scanned.tail,
	);
	const text =
		sep === undefined ? undefined : raw.slice(sep.end).replace(/^\s+/, "");

	// The traversal runs on widened `Rule` values, so both path unions are
	// unprovable here; the cast holds because `routeLevel` only ever emits
	// paths built by the same `joinRoute`/`SubPaths` rule ids the path
	// derivations compute. Keep the two in sync when `SubPaths` changes.
	return routeLevel(rootLevel(command), words, {
		flagTokens,
		help,
		reserved,
		text,
	}) as Route<C>;
}

/** What the line carries past matching — the head's flag tokens, help
 * request, the command's reserved literals and the freeform `text`. The same
 * record rides every level of the traversal. */
interface Carried {
	flagTokens: string[];
	help: boolean;
	reserved: ReadonlySet<string>;
	text: string | undefined;
}

/** The rejecting rule's site. */
function ruleSite(level: Level, rule: Rule): Site {
	return {
		address: addressOf(rule, level.addr),
		path: joinRoute(level.path, rule.id),
		form: formOf(rule, level.addr),
	};
}

/** The rejecting level's own site: the grammar form is the level's derived
 * usage line, the same line its help block and the registration description
 * carry. */
function levelSite(level: Level): Site {
	return {
		address: level.addr,
		path: level.path,
		form: levelFormOf(level.command, level.addr),
	};
}

/** The level-rejection epilogue shared by `unknown-input` and `reserved` —
 * `reason` carries the distinction. */
function unknownInput(
	level: Level,
	reason: "unknown-input" | "reserved",
): Route {
	return errRoute({ reason }, levelSite(level));
}

function routeLevel(level: Level, words: string[], carried: Carried): Route {
	const settled = settle(level, words, carried.help);
	if (settled === undefined) {
		// Shared epilogue for unmatched input and for empty input with no bare
		// rule: help wins, then flags — diagnosed before unknown input, so the
		// reason does not depend on unmatched words — then the committed
		// separator's refusal, then the menu or unknown-input. The refusal
		// precedes the empty-words menu and the unknown-input answer so an
		// amputated tail can never vanish into either.
		if (carried.help) {
			return helpRoute(level.path);
		}
		const site = () => levelSite(level);
		const [firstFlag] = carried.flagTokens;
		if (firstFlag !== undefined) {
			return errRoute(
				{
					reason: "unknown-flag",
					token: firstFlag,
					knownOn: knownOnFor(level, firstFlag),
					levelAddress: level.addr,
				},
				site(),
			);
		}
		if (carried.text !== undefined) {
			return errRoute({ reason: "unclaimed-tail" }, site());
		}
		if (words.length === 0) {
			return helpRoute(level.path);
		}
		return unknownInput(level, "unknown-input");
	}
	// A claimed rule owns the outcome — success or its own error — so nothing
	// falls through past it. The descent and the leaf hand-off are `settle`'s
	// shared shape.
	if (settled.kind === "sub") {
		return routeLevel(settled.level, settled.payload, carried);
	}
	return runRule(settled.level, settled.rule, settled.payload, carried);
}

function runRule(
	level: Level,
	rule: Rule,
	rest: string[],
	carried: Carried,
): Route {
	const path = joinRoute(level.path, rule.id);
	const site = () => ruleSite(level, rule);

	// A remembered help request wins over payload words and arity errors: it
	// renders the matched rule's block and stops, before flag resolution.
	if (carried.help) {
		return helpRoute(path);
	}

	const judged = verdict(rule, rest, carried.flagTokens, carried.reserved);
	if (judged.kind === "dead") {
		// A dead state no continuation repairs: the reason picks the site —
		// `reserved` routes at the level whose vocabulary the captured word
		// violates, `unknown-flag` gains the level's sibling knowledge, and
		// every other reason routes at the rejecting rule's site with its
		// `Rejection` payload riding whole. A new dead reason widens
		// `Rejection`/`ErrorDetail` in `route.ts`, gains its sentence builder
		// in `messages.ts`, and is wired in `renderRoute` (`help.ts`); this
		// default is its route.
		switch (judged.reason) {
			case "reserved":
				return unknownInput(level, judged.reason);
			case "unknown-flag":
				return errRoute(
					{
						...judged,
						knownOn: knownOnFor(level, judged.token),
						levelAddress: level.addr,
					},
					site(),
				);
			default:
				return errRoute(judged, site());
		}
	}
	if (judged.kind === "pending") {
		// The bare-input help setting replaces the missing refusal alone: only
		// on truly bare input — no payload word, no committed separator — does
		// the rule's own help block answer. Every dead refusal outranks it (a
		// rejected flag on an otherwise bare line is dead, never a block), a
		// separator marks a typed tail the block must never swallow, and where
		// the required prefix is empty the line judges as a run instead — which
		// declaration validation rules out for a setting-bearing rule.
		if (
			rest.length === 0 &&
			carried.text === undefined &&
			rule.bareHelp === true
		) {
			return helpRoute(path);
		}
		// A pending state is an error once the line stops here: the required
		// prefix is unfilled, and the default sentence is the form expectation.
		return errRoute({ reason: "missing" }, site());
	}

	// The separator's decisions ride the success return: on the freeform
	// rule the amputated tail is the `text` value (`""` when empty); on any
	// other rule the tail would vanish into the run, so the line refuses
	// at the site where the head terminated.
	if (carried.text !== undefined && rule.freeform === undefined) {
		return errRoute({ reason: "unclaimed-tail" }, site());
	}
	return {
		kind: "run",
		path,
		args: judged.args,
		flags: judged.flags,
		text: carried.text,
	};
}

/** The help outcome for a resolved path: the path passes through; the page
 * is `renderRoute`'s (or a caller's own) rendering. */
function helpRoute(path: string): Route {
	return { kind: "help", path, level: "info" };
}

/** An error route: the rejecting site's route path, grammar form and
 * address pass through with the reason's detail — the structure
 * `renderRoute` (or a caller's own rendering) derives the sentence from.
 * The detail spreads first and the route's own fields follow, so a judge
 * payload's `kind` marker riding with it cannot reach the route. */
function errRoute(detail: ErrorDetail, site: Site): Route {
	return { ...detail, ...site, kind: "error", level: "error" };
}
