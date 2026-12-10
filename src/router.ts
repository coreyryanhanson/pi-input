/**
 * The router: tokenizes raw input, matches words level by level, and
 * resolves the carried flags exactly once against the rule that runs.
 * The grammar routing and the completer share — classification, claiming,
 * the positional verdict, flag resolution — lives in `grammar.ts`.
 */

import {
	claim,
	classifyTokens,
	judge,
	resolveFlags,
	type Level,
} from "./grammar.ts";
import { tokenize } from "./parse.ts";
import { addressOf, formOf, joinRoute } from "./spec.ts";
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

	return routeLevel(
		{ root: command, command, path: "", addr: command.name },
		words,
		flagTokens,
		help,
	) as Route<CommandPaths<C>>;
}

type Outcome = Route<string>;

function routeLevel(
	level: Level,
	words: string[],
	flagTokens: string[],
	help: boolean,
): Outcome {
	for (const rule of level.command.rules) {
		const payload = claim(rule, words, help);
		if (payload === undefined) continue;
		// A claimed rule owns the outcome — success or its own error — so
		// nothing falls through past it. `sub` appears only on a words match
		// (spec validation rejects it elsewhere), and a claimed words rule
		// descends with the words after its selector.
		if (rule.sub) {
			return routeLevel(
				{
					root: level.root,
					command: rule.sub,
					path: joinRoute(level.path, rule.id),
					addr: addressOf(rule, level.addr),
				},
				payload,
				flagTokens,
				help,
			);
		}
		return runRule(level, rule, payload, flagTokens, help);
	}

	// Shared epilogue for unmatched input and for empty input with no bare
	// rule: help wins, then flags, then the menu or unknown-input.
	if (help) {
		return helpRoute(level.root, level.path);
	}
	// Flags are diagnosed before unknown input, so the reason does not depend
	// on unmatched words; empty input with no bare rule is the menu.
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

	const judged = judge(rule, rest);
	if (judged.kind === "dead") {
		// A dead state no continuation repairs; the reason picks the error.
		if (judged.reason === "empty-subject") {
			return errRoute("empty-subject", `Expected /${form}.`, address, path);
		}
		if (judged.reason === "arity") {
			return errRoute(
				"arity",
				`Too many arguments for /${address}.`,
				address,
				path,
			);
		}
		return errRoute(
			"enum",
			`Expected /${form}; got "${judged.slot ?? ""}".`,
			address,
			path,
		);
	}
	if (judged.kind === "pending") {
		// A pending state is an error once the line stops here: the missing
		// slot is an arity complaint, a wrong trailing word an enum one.
		return judged.reason === "arity"
			? errRoute("arity", `Expected /${form}.`, address, path)
			: errRoute(
					"enum",
					`Expected /${form}; got "${judged.slot ?? ""}".`,
					address,
					path,
				);
	}

	const resolved = resolveFlags(rule, flagTokens);
	if (!resolved.ok) {
		return errRoute(resolved.reason, resolved.message, address, path);
	}

	return {
		kind: "run",
		path,
		args: judged.args,
		flags: resolved.flags,
	};
}

/** The help outcome for a resolved path. */
function helpRoute(root: Command, path: string): Outcome {
	return { kind: "help", message: helpText(root, path), level: "info" };
}

/** An error route with the standard pointer suffix and the rejecting level's
 * route path. The message names the typed address of what ran (or would
 * have), and the pointer names where its help lives — both typeable. */
function errRoute(
	reason: ErrorReason,
	message: string,
	address: string,
	path: string,
): Outcome {
	return {
		kind: "error",
		reason,
		path,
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
	);
}
