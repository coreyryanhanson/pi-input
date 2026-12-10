/**
 * The router: tokenizes raw input, matches words level by level, and
 * resolves the carried flags exactly once against the rule that runs.
 * The matching dispatch and completion share — classification, claiming,
 * the select-and-descend step, the positional verdict, flag resolution —
 * lives in `matching.ts`.
 */

import {
	classifyTokens,
	rootLevel,
	settle,
	verdict,
	type FlagResolution,
	type Level,
} from "./matching.ts";
import { tokenize } from "./parse.ts";
import { addressOf, formOf, joinAddr, joinRoute } from "./spec.ts";
import { helpText, pointerFor } from "./help.ts";
import type {
	Command,
	CommandPaths,
	ErrorReason,
	Route,
	Rule,
} from "./spec.ts";

/**
 * Route the string pi hands the command handler: tokenize, note `--help`,
 * match one selector word per level (skipping `--` tokens), resolve the carried
 * flags exactly once against the rule that runs, and return a `Route`.
 */
export function route<C extends Command>(
	command: C,
	raw: string,
): Route<CommandPaths<C>> {
	const tokens = tokenize(raw);
	const { words, flagTokens, help } = classifyTokens(tokens);

	// The traversal runs on widened `Rule` values, so the path union is
	// unprovable here; the cast holds because `routeLevel` only ever emits
	// paths built by the same `joinRoute`/`SubPaths` rule ids the derivation
	// in spec.ts computes. Keep the two in sync when `SubPaths` changes.
	return routeLevel(rootLevel(command), words, flagTokens, help) as Route<
		CommandPaths<C>
	>;
}

type Outcome = Route<string>;

function routeLevel(
	level: Level,
	words: string[],
	flagTokens: string[],
	help: boolean,
): Outcome {
	const settled = settle(level, words, help);
	if (settled === undefined) {
		// Shared epilogue for unmatched input and for empty input with no bare
		// rule: help wins, then flags — diagnosed before unknown input, so the
		// reason does not depend on unmatched words — then the menu or
		// unknown-input.
		if (help) {
			return helpRoute(level.root, level.path);
		}
		if (flagTokens.length > 0) {
			return unknownFlagRoute(level, flagTokens);
		}
		if (words.length === 0) {
			return helpRoute(level.root, level.path);
		}
		return errRoute(
			"unknown-input",
			`Unknown input for /${level.addr}.`,
			level.addr,
			level.path,
			levelForm(level),
		);
	}
	// A claimed rule owns the outcome — success or its own error — so nothing
	// falls through past it. The descent and the leaf hand-off are `settle`'s
	// shared shape.
	if (settled.kind === "sub") {
		return routeLevel(settled.level, settled.payload, flagTokens, help);
	}
	return runRule(
		settled.level,
		settled.rule,
		settled.payload,
		flagTokens,
		help,
	);
}

function runRule(
	level: Level,
	rule: Rule,
	rest: string[],
	flagTokens: string[],
	help: boolean,
): Outcome {
	const path = joinRoute(level.path, rule.id);
	const address = addressOf(rule, level.addr);
	const form = formOf(rule, level.addr);

	// A remembered help request wins over payload words and arity errors: it
	// renders the matched rule's block and stops, before flag resolution.
	if (help) {
		return helpRoute(level.root, path);
	}

	// The enum refusal is one sentence whether the line stopped on a dead or
	// a pending wrong slot.
	const enumErr = (slot: string | undefined) =>
		errRoute(
			"enum",
			`Expected /${form}; got "${slot ?? ""}".`,
			address,
			path,
			form,
		);
	const judged = verdict(rule, rest, flagTokens);
	if (judged.kind === "dead") {
		// A dead state no continuation repairs; the reason picks the error.
		if (judged.reason === "flags") {
			return errRoute(
				judged.resolution.reason,
				flagMessage(judged.resolution),
				address,
				path,
				form,
			);
		}
		if (judged.reason === "empty-subject") {
			return errRoute(
				"empty-subject",
				`Expected /${form}.`,
				address,
				path,
				form,
			);
		}
		if (judged.reason === "arity") {
			return errRoute(
				"arity",
				`Too many arguments for /${address}.`,
				address,
				path,
				form,
			);
		}
		return enumErr(judged.slot);
	}
	if (judged.kind === "pending") {
		// A pending state is an error once the line stops here: the missing
		// slot is an arity complaint, a wrong trailing word an enum one.
		return judged.reason === "arity"
			? errRoute("arity", `Expected /${form}.`, address, path, form)
			: enumErr(judged.slot);
	}

	return {
		kind: "run",
		path,
		args: judged.args,
		flags: judged.flags,
	};
}

/** The default sentence for a rejected flag resolution — the rendering of
 * `resolveFlags`' structural failure, kept beside the other default prose. */
function flagMessage(resolved: Exclude<FlagResolution, { ok: true }>): string {
	if (resolved.reason === "unknown-flag") {
		return `Unknown flag ${resolved.token}.`;
	}
	return resolved.reason === "missing-value"
		? `Flag --${resolved.name} is missing its value; use --${resolved.name}=<value>.`
		: `Flag --${resolved.name} has an empty value; use --${resolved.name}=<value>.`;
}

/** The help outcome for a resolved path. */
function helpRoute(root: Command, path: string): Outcome {
	return { kind: "help", message: helpText(root, path), level: "info" };
}

/** An error route with the standard pointer suffix and the rejecting level's
 * route path. The message names the typed address of what ran (or would
 * have), the pointer names where its help lives, and the route carries the
 * rejecting rule's grammar form so an overridden sentence can rebuild the
 * usage — all typeable. */
function errRoute(
	reason: ErrorReason,
	message: string,
	address: string,
	path: string,
	form: string,
): Outcome {
	return {
		kind: "error",
		reason,
		path,
		form,
		message: `${message} ${pointerFor(address)}`,
		level: "error",
	};
}

/** The unknown-flag error for the level's first carried flag. */
function unknownFlagRoute(
	level: Level,
	flagTokens: readonly string[],
): Outcome {
	return errRoute(
		"unknown-flag",
		`Unknown flag ${flagTokens[0] as string}.`,
		level.addr,
		level.path,
		levelForm(level),
	);
}

/** The rejecting level's grammar form — the same string the level's usage
 * line renders. */
function levelForm(level: Level): string {
	return joinAddr(level.addr, level.command.usage);
}
