/** The dispatch site: `route` composed with the handler lookup. */

import { route } from "./router.ts";
import type { Handler, Handlers, Route } from "./route.ts";
import type { Command } from "./spec.ts";

/** Routes `raw` and, when the route runs a rule, awaits the handler bound to
 * the run's leaf path with the route's payload (`path`, `args`, `flags`, and
 * the freeform tail's `text`). The `Route` is always returned, so the caller
 * owns every notice: render help and error routes through `renderRoute`
 * (or render its own wording from the route's structure) after the call. */
export async function dispatch<C extends Command, Ctx>(
	command: C,
	handlers: Handlers<C, Ctx>,
	ctx: Ctx,
	raw: string,
): Promise<Route<C>> {
	const r = route(command, raw);
	if (r.kind === "run") {
		// The run arm is the handler's input by construction; the kind tag is
		// the only field stripped, so a payload field cannot be dropped here.
		// The router emits the leaf path whose payload it judged, so the
		// looked-up handler accepts this path; the run arm widens the path to
		// the full union, and this boundary restores the correlation.
		const { kind: _, ...input } = r;
		await (handlers[r.path] as Handler<Ctx, string>)(ctx, input);
	}
	return r;
}
