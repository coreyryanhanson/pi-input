/** The dispatch site: `route` composed with the handler lookup. */

import type { CommandPaths, Handlers } from "./paths.ts";
import { route } from "./router.ts";
import type { Command, Route } from "./spec.ts";

/** Routes `raw` and, when the route runs a rule, awaits the handler bound to
 * the run's leaf path with the route's payload (`path`, `args`, `flags`, and
 * the freeform tail's `text`). The `Route` is always returned, so the caller
 * owns every notice: render help and error routes through `ctx.ui.notify` (or
 * override the wording with `helpText`) after the call. */
export async function dispatch<C extends Command, Ctx>(
	command: C,
	handlers: Handlers<C, Ctx>,
	ctx: Ctx,
	raw: string,
): Promise<Route<CommandPaths<C>>> {
	const r = route(command, raw);
	if (r.kind === "run") {
		// The run arm is the handler's input by construction; the kind tag is
		// the only field stripped, so a payload field cannot be dropped here.
		const { kind: _, ...input } = r;
		await handlers[r.path](ctx, input);
	}
	return r;
}
