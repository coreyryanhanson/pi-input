/**
 * The command router for `pi-input/command`: a declarative spec becomes
 * dispatch, help, usage, menus and error pointers. One grammar for every
 * command; no hand-written `--help` blocks.
 *
 * The router takes the string pi hands a `registerCommand` handler (the text
 * after the command name — pi strips `/name` and the following space before
 * calling) and returns a `Route`. Every level receives structured
 * `args`/`flags` only; raw text never re-enters the API.
 *
 * The flag invariant: any token starting with `--` is a flag, never a
 * positional or payload, with no exceptions. Value flags carry their value
 * inline (`--code=abc`), so no token after a flag can be mistaken for a
 * positional or a rule word. Flags are carried through recursion and resolve
 * exactly once, against the rule that runs — the deepest match.
 *
 * The implementation lives in six internal modules, wired here:
 * `spec.ts` (types, validation, spec-derived text), `parse.ts` (the tokenizer
 * and scan), `matching.ts` (the claim and positional semantics dispatch and
 * completion share), `router.ts` (routing), `completions.ts` (the argument
 * completer and completion value assembly), and `help.ts` (renderers). The
 * public API is exactly the re-exports below.
 */

export { defineCommand, defineGroup, reservedLiterals } from "./spec.ts";
export type {
	Command,
	CommandPaths,
	ErrorReason,
	Flags,
	Group,
	Handler,
	Handlers,
	Match,
	Route,
	Rule,
	RuleFlags,
	RuleThen,
} from "./spec.ts";
export { route } from "./router.ts";
export { argumentCompletions } from "./completions.ts";
export type { CompletionSlot, CompletionSuppliers } from "./completions.ts";
export { describe, helpText, menuLines, pointer, usageLine } from "./help.ts";
