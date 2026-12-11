/**
 * The renderers derived from the spec: usage, menus, help text, pointers,
 * descriptions, and the router's default rejection sentences. Every rendered
 * string derives from the spec or from the site the router rejected at, so
 * nothing the user reads can diverge from what routing accepts.
 */

import { addressOf, bareFormOf, formOf, joinAddr } from "./derive.ts";
import { flagAcceptors, type FlagResolution, type Level } from "./matching.ts";
import type { Command, Group, Rule, RuleFlags } from "./spec.ts";

interface ResolvedPath {
	/** Deepest level the path reaches. */
	level: Group;
	/** The leaf rule, when the path ends at one. */
	rule?: Rule;
	/** Typed address of the path ("web cookies remove") — what a user types
	 * to select it. */
	address: string;
	/** The grammar form: the address plus the leaf rule's `args` and declared
	 * freeform tail, or the level's `usage` for a group path. */
	form: string;
}

/** Resolve a renderer path — the route path: rule ids `/`-joined without the
 * command name (`cookies/remove`), `undefined` or `""` for the root — and
 * derive its typed address and grammar form. This is the same string a
 * `Route` or a handler `input` carries, so a handler can re-render help for
 * its own path directly. */
function resolve(command: Command, path: string | undefined): ResolvedPath {
	const ids = path ? path.split("/") : [];
	let level: Group = command;
	let address = command.name;
	for (let i = 0; i < ids.length; i++) {
		const id = ids[i] as string;
		const rule = level.rules.find((r) => r.id === id);
		if (rule === undefined) {
			throw new Error(
				`pi-input/command: help path "${path}" has no rule "${id}" under /${address}`,
			);
		}
		if (rule.sub) {
			address = addressOf(rule, address);
			level = rule.sub;
		} else {
			if (i < ids.length - 1) {
				throw new Error(
					`pi-input/command: help path "${path}" continues past leaf rule "${id}"`,
				);
			}
			return {
				level,
				rule,
				address: addressOf(rule, address),
				form: formOf(rule, address),
			};
		}
	}
	return {
		level,
		address,
		form: joinAddr(address, level.usage),
	};
}

/** `"Usage: /web cookies remove <name>"` — the resolved path's grammar form.
 * The path is the route form (`cookies/remove`); omit it for the root. */
export function usageLine(command: Command, path?: string): string {
	const { form } = resolve(command, path);
	return `Usage: /${form}`;
}

/** The bare-`/cmd` menu: one line per top-level rule that declares a
 * `summary`. The home `bare` rule and a summary-less echo `fallback` carry no
 * summary and stay out; menu membership is a visible spec decision. */
export function menuLines(command: Command): string[] {
	return menuLinesAt(command, command.name);
}

function menuLinesAt(group: Group, address: string): string[] {
	const lines: string[] = [];
	for (const rule of group.rules) {
		if (rule.summary === undefined) continue;
		lines.push(`  /${bareFormOf(rule, address)} --help — ${rule.summary}`);
	}
	return lines;
}

/** The per-family block (`/web cookies --help`): usage line, one menu line
 * per rule that declares a `summary`, and the level's `notes`. When `path`
 * (the route form, `cookies/remove`; omitted for the root) resolves to a leaf
 * rule, renders that rule's block instead: its `args` grammar, flags and
 * `details`. */
export function helpText(command: Command, path?: string): string {
	const { level, address, form, rule } = resolve(command, path);
	const lines: string[] = [`Usage: /${form}`];
	if (rule) {
		if (rule.details !== undefined && rule.details.length > 0) {
			lines.push("", ...rule.details);
		}
		if (rule.flags !== undefined) {
			const summary = flagSummary(rule.flags);
			// `flags: {}` is a legal declaration; an empty summary would render a
			// bare "Flags: " line.
			if (summary !== "") lines.push("", `Flags: ${summary}`);
		}
		return lines.join("\n");
	}
	const menu = menuLinesAt(level, address);
	if (menu.length > 0) lines.push("", ...menu);
	if (level.notes !== undefined && level.notes.length > 0)
		lines.push("", ...level.notes);
	return lines.join("\n");
}

function flagSummary(flags: RuleFlags): string {
	const parts = [
		...(flags.known ?? []).map((name) => `--${name}`),
		...(flags.values ?? []).map((name) => `--${name}=<value>`),
	];
	return parts.join(", ");
}

/** The standard error pointer sentence for a typed address. */
function pointerFor(address: string): string {
	return `See: /${address} --help.`;
}

/** `See: /web cookies --help.` — the standard error pointer, built on the
 * typed address so the pointer routes back when typed. The path is the route
 * form (`cookies/remove`); omit it for the root. Like the other renderers it
 * resolves against the spec, so a malformed path throws. */
export function pointer(command: Command, path?: string): string {
	const { address } = resolve(command, path);
	return pointerFor(address);
}

/** The identity triple every default sentence names: the typed address the
 * message points at, the route path and grammar form the route carries.
 * Derived once per rejecting site, so the three cannot disagree. */
export interface Site {
	address: string;
	path: string;
	form: string;
}

/** A sentence with its pointer suffix — the standard error shape. */
function withPointer(sentence: string, address: string): string {
	return `${sentence} ${pointerFor(address)}`;
}

/** The unknown-input refusal. Also a reserved word's default: the router
 * cannot know the user's intent, so the wording is the plain refusal and
 * `reason` is the caller's signal. */
export function unknownInputMessage(site: Site): string {
	return withPointer(`Unknown input for /${site.address}.`, site.address);
}

/** The `Expected /<form>` refusal for a line that stopped short: the empty
 * subject and the missing positional slot share the sentence. */
export function expectedFormMessage(site: Site): string {
	return withPointer(`Expected /${site.form}.`, site.address);
}

/** The selector-slot refusal: the form, then the offending word. */
export function enumSlotMessage(site: Site, slot: string | undefined): string {
	return withPointer(
		`Expected /${site.form}; got "${slot ?? ""}".`,
		site.address,
	);
}

/** The arity refusal for a completed line that carries too much. */
export function tooManyArgsMessage(site: Site): string {
	return withPointer(`Too many arguments for /${site.address}.`, site.address);
}

/** The default sentences for the two value-shape flag failures. */
export function flagValueMessage(
	site: Site,
	resolved: Extract<
		FlagResolution,
		{ reason: "missing-value" | "empty-value" }
	>,
): string {
	const sentence =
		resolved.reason === "missing-value"
			? `Flag --${resolved.name} is missing its value; use --${resolved.name}=<value>.`
			: `Flag --${resolved.name} has an empty value; use --${resolved.name}=<value>.`;
	return withPointer(sentence, site.address);
}

/** Sibling addresses in the unknown-flag sentence before the list becomes noise. */
const KNOWN_ON_CAP = 3;

/** The unknown-flag sentence. `flagAcceptors` names every sibling rule whose
 * address re-routes with the offending token typed back — probed as the token
 * itself, so a `values` declarer is enumerated only for the `=value` form and
 * a bool declarer never for it — and each listed address routes back when
 * typed with the token, so the enumerated sentence carries no pointer of its
 * own. No sibling accepts the token: the generic sentence with the rejecting
 * site's pointer. Past the cap: the sentence points at the rejecting level. */
export function unknownFlagMessage(
	level: Level,
	token: string,
	site: Site,
): string {
	const knownOn = flagAcceptors(level.command, token).map((rule) =>
		addressOf(rule, level.addr),
	);
	if (knownOn.length === 0) {
		return withPointer(`Unknown flag ${token}.`, site.address);
	}
	const head = `Unknown flag ${token} for /${site.address}.`;
	if (knownOn.length > KNOWN_ON_CAP) {
		return withPointer(head, level.addr);
	}
	return `${head} Known on: ${knownOn.map((addr) => `/${addr}`).join(", ")}.`;
}

/** The refusal for a committed separator on a command with no rule to claim
 * the tail. The sentence matches the unknown-flag default because the
 * offending token is literally `--`; the distinct reason lets callers own
 * the wording. */
export function unclaimedTailMessage(site: Site): string {
	return withPointer("Unknown flag --.", site.address);
}

/** The `registerCommand` description. The grammar string lives in the spec,
 * so the description and the help output cannot diverge. Named to avoid the
 * test-runner `describe` global. */
export function describeCommand(command: Command): string {
	return `/${command.name} ${command.usage}`;
}
