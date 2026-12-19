/**
 * The route the router returns and the handler contract it feeds: what a
 * dispatch site receives, matches on and renders. The spec's declarative
 * types live in `spec.ts`; the path derivations that type the route's paths
 * live in `paths.ts`.
 */

import type { CommandNodePaths, CommandPaths } from "./paths.ts";
import type { Command } from "./spec.ts";

/** Flag names are without the leading `--`. A bool flag maps to `true`; a
 * value flag maps to its value without the `=` (`--code=abc` maps to `abc`). */
export type Flags = ReadonlyMap<string, string | true>;

/** One spelling: the reasons an error route carries, derived from the
 * details that name them. */
export type ErrorReason = ErrorDetail["reason"];

/** The payload a run's handler receives: the leaf path it is bound to, the
 * positional `args`, the resolved `flags`, and the freeform tail. One
 * definition for the run arm of `Route` and `Handler`'s input, so the two
 * cannot drift and `dispatch` forwards the route's payload whole. */
export interface HandlerInput<Path = string> {
	path: Path;
	args: string[];
	flags: Flags;
	/** The freeform tail: `undefined` unless the line carried a `--`
	 * separator and the running rule declares `freeform` — the raw
	 * remainder, `""` when the tail is empty. Requiredness is the
	 * handler's, not the router's. */
	text: string | undefined;
}

/** The dead-refusal payloads, one spelling for the judge's internal refusal
 * and the public error detail: the judge produces these whole and the router
 * rides them onto the error route, so a payload change widens here alone. */
export type Rejection =
	| { reason: "incomplete-glyph" | "arity" | "reserved" }
	| { reason: "enum"; word: string }
	| { reason: "missing-value" | "empty-value"; name: string }
	| { reason: "unknown-flag"; token: string }
	| { reason: "exclusive"; names: readonly [string, string, ...string[]] };

/** The per-reason data an error route carries: the judge's dead-refusal
 * payloads (`Rejection`), the `unknown-flag` arm enriched with the sibling
 * list and level address the default sentence names, plus the route-level
 * reasons — `missing` (promoted from the judge's pending state),
 * `unknown-input`, `unclaimed-tail`. A caller rendering its own wording reads
 * these instead of re-deriving them from the spec; `renderRoute` is the
 * default rendering. */
export type ErrorDetail =
	| Exclude<Rejection, { reason: "unknown-flag" }>
	| (Extract<Rejection, { reason: "unknown-flag" }> & {
			/** Sibling addresses whose line re-routes with the token typed back. */
			knownOn: readonly string[];
			/** The rejecting level's address: the over-cap fallback pointer's target. */
			levelAddress: string;
	  })
	| { reason: "missing" | "unknown-input" | "unclaimed-tail" };

/** The rejecting site's identity triple every error route carries and every
 * default sentence names. Derived once per rejecting site, so the three
 * cannot disagree. */
export interface Site<C extends Command = Command> {
	/** The rejecting site's address: the rule's when a rule rejected the
	 * input, the level's when none claimed it. */
	address: string;
	/** The route path the route carries. */
	path: CommandNodePaths<C> | "";
	/** The grammar form of the rejecting site: the rejecting rule's own
	 * grammar form when a rule rejected the input; the level's derived
	 * usage line (address plus the contributing rules' forms, pipe-joined)
	 * when none claimed it (`unknown-input`, `reserved`, flags-only
	 * `unknown-flag`, an unclaimed tail at the epilogue). */
	form: string;
}

/** Run routes carry the leaf path; help and error routes carry the
 * structure their rendering derives from — no prose. `renderRoute` is the
 * default rendering; a caller owning its wording renders from these fields.
 *
 * `C` types both arms against the spec: the run arm against the leaf-path
 * union (`CommandPaths<C>`), the notice arms against the renderer path union
 * (`CommandNodePaths<C>` plus `""`, the command root) — the same strings the
 * renderers resolve, so a route re-renders its own page without a cast. The
 * default instantiation (`Command`) widens both to `string`, the shape the
 * router's traversal builds before the typed cast at the `route` boundary. */
export type Route<C extends Command = Command> =
	| ({ kind: "run" } & HandlerInput<CommandPaths<C>>)
	| {
			kind: "help";
			/** The matched level's route path (`""` at the command root), so a
			 * caller rendering its own wording re-renders the right block with
			 * `helpText` and branches per family. */
			path: CommandNodePaths<C> | "";
			level: "info";
	  }
	| ({
			kind: "error";
			level: "error";
	  } & Site<C> &
			ErrorDetail);

/** The notice arms of a route — the two whose rendering a caller composes;
 * a run route is handled, not rendered. `renderRoute` takes this shape, so
 * the compiler enforces the documented `if (r.kind !== "run")` narrowing at
 * the render site. */
export type NoticeRoute<C extends Command = Command> = Exclude<
	Route<C>,
	{ kind: "run" }
>;

export type Handler<Ctx, Path = string> = (
	ctx: Ctx,
	input: HandlerInput<Path>,
) => Promise<void>;

/** Handlers bound by path, so the dispatch site's `handlers[route.path]` stays
 * a total lookup with no `undefined` branch under `noUncheckedIndexedAccess`,
 * and each handler's input is typed with its own leaf path. */
export type Handlers<C extends Command, Ctx> = {
	[K in CommandPaths<C>]: Handler<Ctx, K>;
};
