import {
	CommandPaths,
	dispatch,
	Handlers,
	route,
} from "../src/command/index.ts";
import { describe, expect, test } from "vitest";
import { asRun } from "./helpers.ts";
import { web, notish } from "./specs.ts";

describe("path-typed dispatch", () => {
	interface Ctx {
		notify: (message: string, level: string) => void;
	}

	// The handlers under test are typed, not executed: every leaf needs a key
	// so the record typechecks, and only `home` asserts behavior.
	const noop = async () => undefined;

	test("handlers[route.path] is a total lookup with no undefined branch", async () => {
		const handlers: Handlers<typeof web, Ctx> = {
			home: async (ctx, input) => {
				ctx.notify(`home ${String(input.path)}`, "info");
			},
			on: noop,
			off: noop,
			learn: noop,
			status: noop,
			install: noop,
			"profile/home": noop,
			"profile/list": noop,
			"profile/create": noop,
			"profile/none": noop,
			"profile/session": noop,
			"profile/clear": noop,
			"profile/clear-all": noop,
			"profile/delete": noop,
			"profile/prune": noop,
			"profile/switch": noop,
			"cookies/home": noop,
			"cookies/list": noop,
			"cookies/clear": noop,
			"cookies/import": noop,
			"cookies/export": noop,
			"cookies/remove": noop,
			"cookies/forget": noop,
			unknown: noop,
		};

		const r = asRun(route(web, "cookies remove x --confirm"));
		const handler = handlers[r.path];
		await handler(
			{ notify: () => undefined },
			{ path: r.path, args: r.args, flags: r.flags, text: r.text },
		);
	});

	test("a handler record missing a leaf path is a type error (compile-checked)", () => {
		// tsc-only: the record omits "cookies/export", so this must not typecheck.
		const incomplete = {
			home: noop,
		};
		// @ts-expect-error — missing leaf paths must not typecheck
		const broken: Handlers<typeof web, Ctx> = incomplete;
		void broken;
	});

	test("a split-const sub keeps the path guarantee (compile-checked)", () => {
		// The subs are declared as their own consts via defineGroup, not inline
		// in the spec — the derivation must still reach the nested paths, so a
		// key outside the union must not typecheck (tsc-only).
		const bogus = { "cookies/nope": noop };
		// @ts-expect-error — a key outside the derived path union must not typecheck
		const broken: Handlers<typeof web, Ctx> = bogus;
		void broken;
		// And the derived union contains the nested paths.
		const paths: CommandPaths<typeof web>[] = [
			"cookies/list",
			"profile/switch",
		];
		void paths;
	});
});

describe("dispatch", () => {
	interface Ctx {
		notify: (message: string, level: string) => void;
	}
	const noop = async () => undefined;
	const ctx: Ctx = { notify: () => undefined };
	const webNoop: Handlers<typeof web, Ctx> = {
		home: noop,
		on: noop,
		off: noop,
		learn: noop,
		status: noop,
		install: noop,
		"profile/home": noop,
		"profile/list": noop,
		"profile/create": noop,
		"profile/none": noop,
		"profile/session": noop,
		"profile/clear": noop,
		"profile/clear-all": noop,
		"profile/delete": noop,
		"profile/prune": noop,
		"profile/switch": noop,
		"cookies/home": noop,
		"cookies/list": noop,
		"cookies/clear": noop,
		"cookies/import": noop,
		"cookies/export": noop,
		"cookies/remove": noop,
		"cookies/forget": noop,
		unknown: noop,
	};

	test("a run route awaits the leaf path's handler with the payload and returns the route", async () => {
		const calls: {
			path: string;
			args: string[];
			flags: [string, string | true][];
			text: string | undefined;
		}[] = [];
		const handlers: Handlers<typeof web, Ctx> = {
			...webNoop,
			"cookies/remove": async (_ctx, input) => {
				calls.push({
					path: input.path,
					args: input.args,
					flags: [...input.flags],
					text: input.text,
				});
			},
		};
		const r = await dispatch(web, handlers, ctx, "cookies remove x --confirm");
		expect(calls).toEqual([
			{
				path: "cookies/remove",
				args: ["x"],
				flags: [["confirm", true]],
				text: undefined,
			},
		]);
		expect(r.kind).toBe("run");
	});

	test("help and error routes invoke no handler and return the route", async () => {
		const calls: string[] = [];
		const handlers: Handlers<typeof web, Ctx> = {
			...webNoop,
			"cookies/remove": async () => {
				calls.push("ran");
			},
		};
		const help = await dispatch(web, handlers, ctx, "--help");
		expect(help.kind).toBe("help");
		const error = await dispatch(web, handlers, ctx, "on --nope");
		expect(error.kind).toBe("error");
		expect(calls).toEqual([]);
	});

	test("a freeform run passes the tail as text", async () => {
		let text: string | undefined;
		const handlers: Handlers<typeof notish, Ctx> = {
			add: async (_ctx, input) => {
				text = input.text;
			},
		};
		const r = await dispatch(notish, handlers, ctx, "add -- hello world");
		expect(text).toBe("hello world");
		expect(r.kind).toBe("run");
	});
});
