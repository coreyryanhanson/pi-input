/**
 * The command router for `pi-input/command`: a declarative spec becomes
 * dispatch, help, usage and error pointers. One grammar for every
 * command; no hand-written `--help` blocks.
 *
 * The router takes the string pi hands a `registerCommand` handler (the text
 * after the command name — pi strips `/name` and the following space before
 * calling) and returns a `Route`. Every level receives structured
 * `args`/`flags` only; the one raw-text field is a declared freeform tail's
 * `text`, amputated at the entry and never tokenized.
 *
 * The implementation lives in one internal module per job, each with its own
 * header contract, wired by the imports below. The public API is exactly the
 * re-exports below.
 */

export { defineCommand, defineGroup } from "./define.ts";
export { fixed, free, glyph, optionOf } from "./spec.ts";
export { reservedLiterals } from "./judge.ts";
export type {
	BareRule,
	ChoiceOption,
	ChoiceSlot,
	Command,
	Flag,
	FlagEntry,
	FlagSet,
	Group,
	LeafRule,
	Match,
	Rule,
	Slot,
	SubRule,
} from "./spec.ts";
export type { CommandNodePaths, CommandPaths } from "./paths.ts";
export type {
	ErrorDetail,
	ErrorReason,
	Flags,
	Handler,
	HandlerInput,
	Handlers,
	NoticeRoute,
	Route,
	Site,
} from "./route.ts";
export { route } from "./router.ts";
export { dispatch } from "./dispatch.ts";
export { argumentCompletions } from "./completions.ts";
export type {
	CompletionSlot,
	CompletionSupplier,
	CompletionSuppliers,
} from "./completions.ts";
export {
	DEFAULT_FOOTER,
	DEFAULT_TAIL,
	describeCommand,
	helpText,
	pointer,
	renderRoute,
	usageLine,
} from "./help.ts";
export type { HelpWording } from "./help.ts";
