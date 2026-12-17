/**
 * The renderers derived from the spec: usage, help text, pointers,
 * descriptions, and the route's default rendering. Every rendered string
 * derives from the spec or from the site the router rejected at, so nothing
 * the user reads can diverge from what routing accepts.
 *
 * `helpText` renders the block grammar — every chat-rendered help page is
 * blocks of one grammar derived from the spec (a leaf's page, a family's
 * page, an empty level's collapsed floor). The collapsed projections (`usageLine`,
 * `describeCommand`) are the constrained-context renderings of the same
 * forms, composed through the same derivation accessors so they cannot
 * drift.
 */

import { addressOf, formOf, levelFormOf } from "./derive.ts";
import {
	enumSlotMessage,
	exclusiveFlagMessage,
	expectedFormMessage,
	flagValueMessage,
	pointerFor,
	tooManyArgsMessage,
	unknownFlagMessage,
	unknownInputMessage,
	unclaimedTailMessage,
} from "./messages.ts";
import {
	slotsOf,
	type Command,
	type Flag,
	type Group,
	type Rule,
} from "./spec.ts";
import type { CommandNodePaths } from "./paths.ts";
import type { NoticeRoute } from "./route.ts";

/** The block grammar's indent: a block's form line and flag-section headers
 * sit one step beneath their heading, a section's members one step beneath
 * its header. */
const INDENT = "  ";
const MEMBER_INDENT = INDENT + INDENT;

/** The help page's wording record: the two library-owned default sentences a
 * caller may replace, an override winning and the pinned default the
 * fallback. Sentence-scoped — the structure tokens (`Usage:`, `Flags:`,
 * `—`, `(mutually exclusive)`, `Free text:`, `--help`) stay library-owned,
 * so an override never re-supplies structure. */
export interface HelpWording {
	/** The `Free text:` line's sentence, composed beneath the library-owned
	 * marker — the marker stays out of the record. */
	tail?: string;
	/** The footer line every help page closes with. */
	footer?: string;
}

/** The default tail sentence, teaching the contract in the reader's terms —
 * deliberately eliding the parser's edge cases, which stay documented in
 * the root README's tail section for the package's integrators. */
export const DEFAULT_TAIL = "everything after `--` is treated as plain text.";

/** The default footer line, closing every help page — the hint's `any`
 * covering the commands a page doesn't list, a leaf's parents included.
 * Deliberately not the `See: … --help.` pointer vocabulary, which serves
 * error recovery and points back at the site refused. */
export const DEFAULT_FOOTER = "Add --help to any command for its page.";

interface ResolvedPath {
	/** Deepest level the path reaches. */
	level: Group;
	/** The leaf rule, when the path ends at one. */
	rule?: Rule;
	/** Typed address of the path ("web cookies remove") — what a user types
	 * to select it. */
	address: string;
	/** The level's typed address — the bare rule's whole claim, and the
	 * source of the level name the heading chain derives from. */
	levelAddr: string;
	/** The grammar form: the leaf rule's derived form (`formOf`), or the
	 * level's derived usage line (`levelFormOf`) for a group path. */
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
	let levelAddr = command.name;
	for (let i = 0; i < ids.length; i++) {
		const id = ids[i] as string;
		const rule = level.rules.find((r) => r.id === id);
		if (rule === undefined) {
			throw new Error(
				`pi-input/command (${command.name}): help path "${path}" has no rule "${id}" under /${levelAddr}`,
			);
		}
		if (rule.sub) {
			levelAddr = addressOf(rule, levelAddr);
			level = rule.sub;
		} else {
			if (i < ids.length - 1) {
				throw new Error(
					`pi-input/command (${command.name}): help path "${path}" continues past leaf rule "${id}"`,
				);
			}
			const address = addressOf(rule, levelAddr);
			return { level, rule, address, levelAddr, form: formOf(rule, levelAddr) };
		}
	}
	return {
		level,
		address: levelAddr,
		levelAddr,
		form: levelFormOf(level, levelAddr),
	};
}

/** `"Usage: /web cookies remove <name>"` — the resolved path's grammar form.
 * The path is the route form (`cookies/remove`), type-checked against the
 * spec's rule paths (`CommandNodePaths`); omit it for the root. */
export function usageLine<C extends Command>(
	command: C,
	path?: CommandNodePaths<C> | "",
): string {
	const { form } = resolve(command, path);
	return `Usage: /${form}`;
}

/** The block page for the resolved path: a leaf rule's page when the path
 * ends at one, the level's page otherwise. `wording` replaces the two
 * library-owned default sentences; the structure stays the library's. */
export function helpText<C extends Command>(
	command: C,
	path?: CommandNodePaths<C> | "",
	wording: HelpWording = {},
): string {
	const { level, levelAddr, rule } = resolve(command, path);
	if (rule !== undefined) return rulePage(rule, levelAddr, wording);
	return levelPage(level, levelAddr, wording);
}

/** The route's default rendering — the one prose owner for help and error
 * routes: `helpText` for a help route (`wording` forwarded), the reason's
 * default sentence for an error route. A caller owning its wording renders
 * from the route's structure instead — `address`, `form`, and the reason's
 * detail; the default renderer is the fallback. The switch covers every
 * reason `ErrorReason` carries; a new one fails to compile here until its
 * sentence is decided. */
export function renderRoute<C extends Command>(
	command: C,
	route: NoticeRoute<C>,
	wording: HelpWording = {},
): string {
	if (route.kind === "help") return helpText(command, route.path, wording);
	switch (route.reason) {
		case "unknown-flag":
			return unknownFlagMessage(
				route,
				route.token,
				route.knownOn,
				route.levelAddress,
			);
		case "exclusive":
			return exclusiveFlagMessage(route, route.names);
		case "missing-value":
		case "empty-value":
			return flagValueMessage(route, route);
		case "enum":
			return enumSlotMessage(route, route.slot);
		case "incomplete-glyph":
		case "missing":
			return expectedFormMessage(route);
		case "arity":
			return tooManyArgsMessage(route);
		case "unknown-input":
		case "reserved":
			return unknownInputMessage(route);
		case "unclaimed-tail":
			return unclaimedTailMessage(route);
	}
}

/** Closes a page's lines with the blank line and footer hint. */
function close(lines: string[], wording: HelpWording): void {
	lines.push("", wording.footer ?? DEFAULT_FOOTER);
}

/** A rule's own page: the heading `name — summary`, the declared `details`
 * beneath, a blank line only where prose precedes mechanics, then the full
 * grammar form at the indent, the flag area, the `Free text:` line, and the
 * footer — every page closing with the hint, the page's one command being
 * the rule itself included. */
function rulePage(rule: Rule, levelAddr: string, wording: HelpWording): string {
	const lines = blockLines(rule, levelAddr, wording, true);
	close(lines, wording);
	return lines.join("\n");
}

/** A level's page: one block per rule, the bare block leading, blocks
 * separated by one blank line, the level's
 * `notes` after the blocks, and the footer last. A level whose block list is
 * empty degrades to its collapsed form as the page body, `Usage:` marker
 * included — the only help page whose body is the collapsed projection. */
function levelPage(
	level: Group,
	levelAddr: string,
	wording: HelpWording,
): string {
	const ordered = [
		...level.rules.filter((rule) => rule.match.kind === "bare"),
		...level.rules.filter((rule) => rule.match.kind !== "bare"),
	];
	if (ordered.length === 0) {
		const lines = [`Usage: /${levelFormOf(level, levelAddr)}`];
		if (level.notes !== undefined && level.notes.length > 0)
			lines.push("", ...level.notes);
		close(lines, wording);
		return lines.join("\n");
	}
	const lines: string[] = [];
	for (const [index, rule] of ordered.entries()) {
		if (index > 0) lines.push("");
		lines.push(...blockLines(rule, levelAddr, wording, false));
	}
	if (level.notes !== undefined && level.notes.length > 0)
		lines.push("", ...level.notes);
	close(lines, wording);
	return lines.join("\n");
}

/** One block on a level's page: the heading, the bare rule's `details` (a
 * leaf's render on its own page only — the bare block the one block carrying
 * prose on a family page; `ownPage` is the rule's own page, where its
 * details render whatever the match is), the full grammar form, and the flag
 * area — a family declares no flags, so its block closes at the form line. */
function blockLines(
	rule: Rule,
	levelAddr: string,
	wording: HelpWording,
	ownPage: boolean,
): string[] {
	const lines = [headingOf(rule, levelNameOf(levelAddr))];
	if (
		(ownPage || rule.match.kind === "bare") &&
		rule.details !== undefined &&
		rule.details.length > 0
	)
		lines.push(...rule.details, "");
	lines.push(`${INDENT}/${formOf(rule, levelAddr)}`);
	appendFlagArea(rule, lines);
	if (rule.freeform !== undefined)
		lines.push(`${INDENT}Free text: ${wording.tail ?? DEFAULT_TAIL}`);
	return lines;
}

/** The heading identity a rendered rule's block heads by, in this order: a
 * words match's selector word, a choice match's declared `label`, the rule's
 * first word slot's `name`, and — for a bare rule — the level's own name
 * (`levelName`: `command.name` at the root, the parent rule's selector word
 * below it). The chain always yields for a rendered rule: validation refuses
 * a fallback whose first slot is a choice, requires a word-prefix rule's
 * slot 0, requires a choice match's `label`, and the bare rule's level always
 * names. A declared freeform label is no heading source —
 * its one role is the tail's grammar token. */
function blockNameOf(rule: Rule, levelName: string): string {
	if (rule.match.kind === "words") return rule.match.word;
	if (rule.match.kind === "choice") return rule.match.label;
	if (rule.match.kind === "bare") return levelName;
	const first = slotsOf(rule)[0];
	return first !== undefined && first.kind === "word" ? first.name : "";
}

/** The block heading `name — summary`, the name alone when no summary is
 * declared; validation refuses an empty or multi-line summary. */
function headingOf(rule: Rule, levelName: string): string {
	const name = blockNameOf(rule, levelName);
	return rule.summary !== undefined ? `${name} — ${rule.summary}` : name;
}

/** The level's own name: the address's last segment — `command.name` at the
 * root, the parent rule's selector word below it, the bare block's heading
 * source. */
function levelNameOf(levelAddr: string): string {
	return levelAddr.split(" ").at(-1) ?? levelAddr;
}

/** The rule's flag area: a `Flags:` section when the rule declares single
 * flags — the bare header at the form line's indent, its members one per
 * line one step beneath in declared order — then one named section per
 * exclusive set in declared order, the set's `label` heading it as
 * `<label> (mutually exclusive):`. Every member renders `token —
 * description`. A rule declaring no flags renders no area — `flags: []`
 * included, the empty declaration rendering exactly what an absent field
 * renders. */
function appendFlagArea(rule: Rule, lines: string[]): void {
	const entries = rule.flags ?? [];
	if (entries.length === 0) return;
	const singles = entries.filter((entry) => entry.kind !== "set");
	if (singles.length > 0) {
		lines.push(`${INDENT}Flags:`);
		for (const entry of singles) lines.push(memberLine(entry));
	}
	for (const entry of entries) {
		if (entry.kind !== "set") continue;
		lines.push(`${INDENT}${entry.label} (mutually exclusive):`);
		for (const flag of entry.flags) lines.push(memberLine(flag));
	}
}

/** One member's line: the flag's grammar token beside its declared
 * `description` — the gloss declared on the flag itself, beside its `name`. */
function memberLine(flag: Flag): string {
	const token =
		flag.kind === "bool" ? `--${flag.name}` : `--${flag.name}=<value>`;
	return `${MEMBER_INDENT}${token} — ${flag.description}`;
}

/** `See: /web cookies --help.` — the standard error pointer, built on the
 * typed address so the pointer routes back when typed. The path is the route
 * form (`cookies/remove`), type-checked like the other renderers'; omit it
 * for the root. Resolve still refuses a malformed path at runtime, guarding
 * dynamically built strings. */
export function pointer<C extends Command>(
	command: C,
	path?: CommandNodePaths<C> | "",
): string {
	const { address } = resolve(command, path);
	return pointerFor(address);
}

/** The `registerCommand` description — the collapsed projection: the level's
 * forms pipe-joined on one line, the grammar derived from the rules so the
 * description and the help output cannot diverge. Named to avoid the
 * test-runner `describe` global. */
export function describeCommand(command: Command): string {
	return `/${levelFormOf(command, command.name)}`;
}
