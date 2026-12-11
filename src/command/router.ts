/**
 * The router: scans raw input, amputates the freeform tail at the first
 * `--` separator in the structured region — structure consumed at the entry,
 * not a flag matching skips — matches the head's words level by level, and
 * resolves the carried flags exactly once against the rule that runs.
 * The matching dispatch and completion share — classification, claiming,
 * the select-and-descend step, the positional verdict, flag resolution —
 * lives in `matching.ts`.
 */

import {
	flagAcceptors,
	rootLevel,
	settle,
	verdict,
	type Level,
} from "./matching.ts";
import { splitHead } from "./line.ts";
import { scan } from "./parse.ts";
import {
	addressOf,
	formOf,
	joinAddr,
	joinRoute,
	reservedLiterals,
} from "./derive.ts";
import {
	enumSlotMessage,
	expectedFormMessage,
	flagValueMessage,
	helpText,
	type Site,
	tooManyArgsMessage,
	unknownFlagMessage,
	unknownInputMessage,
	unclaimedTailMessage,
} from "./help.ts";
import type { Command, ErrorReason, Route, Rule } from "./spec.ts";
import type { CommandPaths } from "./validate.ts";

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
export function route<C extends Command>(
	command: C,
	raw: string,
): Route<CommandPaths<C>> {
	const reserved = reservedLiterals(command);
	const scanned = scan(raw);
	const { words, flagTokens, help, sepAt } = splitHead(
		scanned.tokens,
		scanned.tail,
	);
	const sep = scanned.tokens[sepAt];
	const text =
		sep === undefined ? undefined : raw.slice(sep.end).replace(/^\s+/, "");

	// The traversal runs on widened `Rule` values, so the path union is
	// unprovable here; the cast holds because `routeLevel` only ever emits
	// paths built by the same `joinRoute`/`SubPaths` rule ids the path
	// derivation computes. Keep the two in sync when `SubPaths` changes.
	return routeLevel(rootLevel(command), words, {
		flagTokens,
		help,
		reserved,
		text,
	}) as Route<CommandPaths<C>>;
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

type Outcome = Route<string>;

/** The sibling addresses whose line re-routes with the flag typed back —
 * the unknown-flag sentence's enumeration, rendered by `help.ts`. */
function knownOnFor(level: Level, token: string): string[] {
	return flagAcceptors(level.command, token).map((rule) =>
		addressOf(rule, level.addr),
	);
}

/** The rejecting rule's site. */
function ruleSite(level: Level, rule: Rule): Site {
	return {
		address: addressOf(rule, level.addr),
		path: joinRoute(level.path, rule.id),
		form: formOf(rule, level.addr),
	};
}

/** The rejecting level's own site. */
function levelSite(level: Level): Site {
	return {
		address: level.addr,
		path: level.path,
		form: joinAddr(level.addr, level.command.usage),
	};
}

/** The level-rejection epilogue shared by `unknown-input` and `reserved` —
 * `reason` carries the distinction. */
function unknownInput(
	level: Level,
	reason: "unknown-input" | "reserved",
): Outcome {
	const site = levelSite(level);
	return errRoute(reason, unknownInputMessage(site), site);
}

function routeLevel(level: Level, words: string[], carried: Carried): Outcome {
	const settled = settle(level, words, carried.help);
	if (settled === undefined) {
		// Shared epilogue for unmatched input and for empty input with no bare
		// rule: help wins, then flags — diagnosed before unknown input, so the
		// reason does not depend on unmatched words — then the committed
		// separator's refusal, then the menu or unknown-input. The refusal
		// precedes the empty-words menu and the unknown-input answer so an
		// amputated tail can never vanish into either.
		if (carried.help) {
			return helpRoute(level.root, level.path);
		}
		const site = levelSite(level);
		const [firstFlag] = carried.flagTokens;
		if (firstFlag !== undefined) {
			return errRoute(
				"unknown-flag",
				unknownFlagMessage(
					site,
					firstFlag,
					knownOnFor(level, firstFlag),
					level.addr,
				),
				site,
			);
		}
		if (carried.text !== undefined) {
			return errRoute("unclaimed-tail", unclaimedTailMessage(site), site);
		}
		if (words.length === 0) {
			return helpRoute(level.root, level.path);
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
): Outcome {
	const site = ruleSite(level, rule);
	const { path } = site;

	// A remembered help request wins over payload words and arity errors: it
	// renders the matched rule's block and stops, before flag resolution.
	if (carried.help) {
		return helpRoute(level.root, path);
	}

	const enumErr = (slot: string | undefined) =>
		errRoute("enum", enumSlotMessage(site, slot), site);
	const judged = verdict(rule, rest, carried.flagTokens, carried.reserved);
	if (judged.kind === "dead") {
		// A dead state no continuation repairs; the reason picks the error.
		if (judged.reason === "flags") {
			const res = judged.resolution;
			return res.reason === "unknown-flag"
				? errRoute(
						"unknown-flag",
						unknownFlagMessage(
							site,
							res.token,
							knownOnFor(level, res.token),
							level.addr,
						),
						site,
					)
				: errRoute(res.reason, flagValueMessage(site, res), site);
		}
		if (judged.reason === "reserved") {
			return unknownInput(level, "reserved");
		}
		if (judged.reason === "empty-subject") {
			return errRoute("empty-subject", expectedFormMessage(site), site);
		}
		if (judged.reason === "arity") {
			return errRoute("arity", tooManyArgsMessage(site), site);
		}
		return enumErr(judged.slot);
	}
	if (judged.kind === "pending") {
		// A pending state is an error once the line stops here: the missing
		// slot is an arity complaint, a wrong trailing word an enum one.
		return judged.reason === "arity"
			? errRoute("arity", expectedFormMessage(site), site)
			: enumErr(judged.slot);
	}

	// The separator's decisions ride the success return: on the freeform
	// rule the amputated tail is the `text` value (`""` when empty); on any
	// other rule the tail would vanish into the run, so the line refuses
	// at the site where the head terminated.
	if (carried.text !== undefined && rule.freeform === undefined) {
		return errRoute("unclaimed-tail", unclaimedTailMessage(site), site);
	}
	return {
		kind: "run",
		path,
		args: judged.args,
		flags: judged.flags,
		text: carried.text,
	};
}

/** The help outcome for a resolved path: the path passes through so a
 * caller overriding the wording can re-render the right block. */
function helpRoute(root: Command, path: string): Outcome {
	return {
		kind: "help",
		path,
		message: helpText(root, path),
		level: "info",
	};
}

/** An error route: the rejecting site's route path and grammar form pass
 * through, and the message is the rejection's full default sentence from
 * `help.ts` — pointer suffix included where the sentence shape calls for it. */
function errRoute(reason: ErrorReason, message: string, site: Site): Outcome {
	return {
		kind: "error",
		reason,
		path: site.path,
		form: site.form,
		message,
		level: "error",
	};
}
