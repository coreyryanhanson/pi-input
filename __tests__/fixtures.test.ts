// oxlint-disable no-thenable -- `then` is the spec's closed-verb-slot field, not a promise
/**
 * No-lock-in fixtures: the two grammars the sketches leave as prose, encoded
 * as specs and asserted against the real routes and help output. Sources:
 *
 * - `/api` from pi-lean-host `core/api-toggle.ts`, `core/secrets-command.ts`,
 *   `core/verify-command.ts`, `core/delete-command.ts` and
 *   `core/oauth-command.ts`. The `--code`/`--redirect-uri` names the plain
 *   arm and `init` share are the stress case for per-rule flag resolution.
 * - `/tbox defaults` from pi-tbox `src/defaults.ts` (`DEFAULTS_HELP`,
 *   `KNOWN_DEFAULTS_FLAGS`, the save/clear-only `--global` scope rule).
 *
 * Wording the specs force: value flags are `--flag=value` everywhere, `help`
 * is payload rather than an alias, and unknown-subcommand/misuse input
 * produces the router's structural errors.
 */
import {
	defineCommand,
	Group,
	helpText,
	menuLines,
	reservedLiterals,
	type Route,
	route,
	usageLine,
} from "../src/command.ts";
import { describe, expect, test } from "vitest";

type RunRoute = Partial<Extract<Route, { kind: "run" }>>;
type ErrRoute = Partial<Extract<Route, { kind: "error" }>>;

// ---------------------------------------------------------------------------
// /api — from pi-lean-host
// ---------------------------------------------------------------------------

// oauth-command.ts: bare /api oauth lists the token store; init carries the
// ten INIT_FLAG_NAMES value flags (oauth-command.ts:497-507); the plain arm's
// fallback takes <domain> [grant] (the grant qualifier is a second positional,
// oauth-command.ts:286-293) with --status/--refresh/--revoke bools and
// --code/--redirect-uri values.
const oauth = {
	usage:
		"[<domain> [grant] [--status|--refresh|--revoke|--code=<code>]] | init <domain> [flags]",
	rules: [
		{
			id: "home",
			match: { kind: "bare" },
			summary: "list token-store domains (guide-independent)",
		},
		{
			id: "init",
			match: { kind: "words", words: ["init"] },
			args: "<domain> [flags]",
			maxPositional: 1,
			flags: {
				values: [
					"grant",
					"token-url",
					"authorize-url",
					"client-id",
					"client-secret",
					"scopes",
					"token-endpoint-auth-method",
					"redirect-uri",
					"authorize-params",
					"code",
				],
			},
			summary: "guide-less bootstrap (no oauth2 guide needed)",
			details: [
				"Interactive (TUI) users get a wizard; headless callers pass flags.",
				"auth-code completion (headless two-call): re-run with the same",
				"flags plus --code=<redirect-url-or-code>.",
			],
		},
		{
			id: "plain",
			match: { kind: "fallback" },
			args: "<domain> [grant]",
			maxPositional: 2,
			flags: {
				known: ["status", "refresh", "revoke"],
				values: ["code", "redirect-uri"],
			},
			summary: "mint a token and stamp the token store",
		},
	],
} as const satisfies Group;

// api-toggle.ts: bare /api bootstrap shows the info-level usage block
// (:339-345); the unknown mode is the fallback echo arm (:346-352); the
// oauth rule carries maxPositional: 2 — the free-form spec tail is a second
// positional (api-toggle.ts:354), so a spec containing spaces must be quoted.
const bootstrap = {
	usage: "oauth <domain> <spec>",
	rules: [
		{ id: "home", match: { kind: "bare" } },
		{
			id: "oauth",
			match: { kind: "words", words: ["oauth"] },
			args: "<domain> <spec>",
			maxPositional: 2,
		},
		{
			id: "unknown-mode",
			match: { kind: "fallback" },
			args: "<mode>",
			maxPositional: 1,
		},
	],
} as const satisfies Group;

// api-toggle.ts: measured arities — on/off/learn/status zero-arity
// (NO_ARG_SUBS:163), helpers [domain] (helpers-command.ts), secrets
// [domain [name]] with --delete (secrets-command.ts:52,84), verify <domain>
// [guide] with --force (verify-command.ts:81,117), delete <domain> [guide]
// (delete-command.ts:42); the default arm is a declared terminal fallback
// (api-toggle.ts:548-568).
const api = defineCommand({
	name: "api",
	usage:
		"on | off | learn | status | helpers [domain] | secrets [domain [name]] [--delete] | verify <domain> [guide] [--force] | delete <domain> [guide] | oauth … | bootstrap oauth <domain> <spec>",
	rules: [
		{
			id: "home",
			match: { kind: "bare" },
			summary: "show short status + menu",
		},
		{
			id: "on",
			match: { kind: "words", words: ["on"] },
			summary: "enable api-guide + api-fetch",
		},
		{
			id: "off",
			match: { kind: "words", words: ["off"] },
			summary: "disable all API tools",
		},
		{
			id: "learn",
			match: { kind: "words", words: ["learn"] },
			summary: "enable all seven tools",
		},
		{
			id: "status",
			match: { kind: "words", words: ["status"] },
			summary: "detailed status (guides, helpers)",
		},
		{
			id: "helpers",
			match: { kind: "words", words: ["helpers"] },
			args: "[domain]",
			maxPositional: 1,
			summary: "list local helpers",
		},
		{
			id: "secrets",
			match: { kind: "words", words: ["secrets"] },
			args: "[domain [name]] [--delete]",
			maxPositional: 2,
			flags: { known: ["delete"] },
			summary: "list/provision stored secrets (names only)",
		},
		{
			id: "verify",
			match: { kind: "words", words: ["verify"] },
			args: "<domain> [guide] [--force]",
			maxPositional: 2,
			flags: { known: ["force"] },
			summary: "verify a guide's ops against its live API (stamps verified)",
		},
		{
			id: "delete",
			match: { kind: "words", words: ["delete"] },
			args: "<domain> [guide]",
			maxPositional: 2,
			summary: "delete a guide directory (human-typed recovery gesture)",
		},
		{
			id: "oauth",
			match: { kind: "words", words: ["oauth"] },
			sub: oauth,
			summary: "provision/inspect/revoke OAuth2 tokens",
		},
		{
			id: "bootstrap",
			match: { kind: "words", words: ["bootstrap"] },
			sub: bootstrap,
			summary: "agent-driven OAuth2 bootstrap (enables learn)",
		},
		{ id: "unknown", match: { kind: "fallback" }, maxPositional: 1 },
	],
});

describe("fixture /api: routes", () => {
	test("bare /api runs the home rule (short status + menu)", () => {
		expect(route(api, "")).toEqual({
			kind: "run",
			path: "home",
			args: [],
			flags: new Map(),
		});
	});

	test("the zero-arity verbs run and reject misfires", () => {
		for (const verb of ["on", "off", "learn", "status"]) {
			expect(route(api, verb)).toMatchObject({ kind: "run", args: [] });
		}
		// NO_ARG_SUBS: trailing tokens are arity errors.
		const junk = route(api, "on junk");
		expect(junk).toMatchObject({ kind: "error", reason: "arity" });
	});

	test("helpers takes one optional domain", () => {
		expect(route(api, "helpers")).toMatchObject({
			kind: "run",
			args: [],
		});
		expect(route(api, "helpers boe.es")).toMatchObject({
			kind: "run",
			args: ["boe.es"],
		});
	});

	test("secrets: [domain [name]] with --delete", () => {
		const cases: Array<[string, RunRoute]> = [
			["secrets", { kind: "run", args: [], flags: new Map() }],
			["secrets d", { kind: "run", args: ["d"] }],
			["secrets d n", { kind: "run", args: ["d", "n"] }],
			[
				"secrets d --delete",
				{ kind: "run", args: ["d"], flags: new Map([["delete", true]]) },
			],
			// `help` is payload, not an alias (a domain named help).
			["secrets help", { kind: "run", args: ["help"] }],
			// --delete without a domain still runs; the handler owns the usage
			// error (secrets-command.ts:91).
			[
				"secrets --delete",
				{ kind: "run", args: [], flags: new Map([["delete", true]]) },
			],
		];
		for (const [input, expected] of cases) {
			expect(route(api, input)).toMatchObject(expected);
		}
	});

	test("verify and delete take <domain> [guide]", () => {
		const cases: Array<[string, RunRoute | ErrRoute]> = [
			["verify d", { kind: "run", args: ["d"], flags: new Map() }],
			["verify d g", { kind: "run", args: ["d", "g"] }],
			[
				"verify d g --force",
				{ kind: "run", args: ["d", "g"], flags: new Map([["force", true]]) },
			],
			["verify d g extra", { kind: "error", reason: "arity" }],
			["delete d", { kind: "run", args: ["d"] }],
			["delete d g", { kind: "run", args: ["d", "g"] }],
		];
		for (const [input, expected] of cases) {
			expect(route(api, input)).toMatchObject(expected);
		}
	});

	test("oauth: bare lists, the plain fallback takes <domain> [grant]", () => {
		expect(route(api, "oauth")).toEqual({
			kind: "run",
			path: "oauth/home",
			args: [],
			flags: new Map(),
		});
		expect(route(api, "oauth d")).toMatchObject({
			kind: "run",
			path: "oauth/plain",
			args: ["d"],
		});
		// The grant qualifier is a second positional; handler-owned validation.
		expect(route(api, "oauth d client_credentials")).toMatchObject({
			kind: "run",
			args: ["d", "client_credentials"],
		});
	});

	test("oauth: the shared --code/--redirect-uri names resolve on both arms", () => {
		expect(route(api, "oauth d --code=x")).toMatchObject({
			kind: "run",
			path: "oauth/plain",
			flags: new Map([["code", "x"]]),
		});
		expect(
			route(api, "oauth d --redirect-uri=https://127.0.0.1/cb"),
		).toMatchObject({
			kind: "run",
			flags: new Map([["redirect-uri", "https://127.0.0.1/cb"]]),
		});
		expect(route(api, "oauth init d --code=x")).toMatchObject({
			kind: "run",
			path: "oauth/init",
			args: ["d"],
			flags: new Map([["code", "x"]]),
		});
	});

	test("oauth: init's ten value flags", () => {
		expect(
			route(
				api,
				"oauth init d --grant=authorization_code --token-url=https://t --client-id=N",
			),
		).toMatchObject({
			kind: "run",
			path: "oauth/init",
			args: ["d"],
			flags: new Map([
				["grant", "authorization_code"],
				["token-url", "https://t"],
				["client-id", "N"],
			]),
		});
		// Per-rule resolution: --status belongs to the plain arm only.
		expect(route(api, "oauth init d --status")).toMatchObject({
			kind: "error",
			reason: "unknown-flag",
			path: "oauth/init",
		});
		// ...and --grant belongs to init only.
		expect(route(api, "oauth d --grant=x")).toMatchObject({
			kind: "error",
			reason: "unknown-flag",
		});
		// Bare value flag / empty value forms.
		expect(route(api, "oauth init d --grant")).toMatchObject({
			kind: "error",
			reason: "missing-value",
		});
		expect(route(api, "oauth init d --grant=")).toMatchObject({
			kind: "error",
			reason: "empty-value",
		});
	});

	test("oauth: a value containing spaces quotes the whole flag token", () => {
		expect(
			route(api, 'oauth init d "--token-url=https://t/x y"'),
		).toMatchObject({
			kind: "run",
			flags: new Map([["token-url", "https://t/x y"]]),
		});
	});

	test("bootstrap: bare usage, oauth rule, unknown-mode fallback", () => {
		expect(route(api, "bootstrap")).toEqual({
			kind: "run",
			path: "bootstrap/home",
			args: [],
			flags: new Map(),
		});
		expect(route(api, "bootstrap oauth d https://specs")).toMatchObject({
			kind: "run",
			path: "bootstrap/oauth",
			args: ["d", "https://specs"],
		});
		// A multi-word spec survives only as one quoted token.
		expect(
			route(api, 'bootstrap oauth d "https://x wiki OAuth"'),
		).toMatchObject({
			kind: "run",
			args: ["d", "https://x wiki OAuth"],
		});
		expect(route(api, "bootstrap oauth d spec with spaces")).toMatchObject({
			kind: "error",
			reason: "arity",
		});
		expect(route(api, "bootstrap ldap")).toMatchObject({
			kind: "run",
			path: "bootstrap/unknown-mode",
			args: ["ldap"],
		});
		// Words beyond the echoed unknown mode are an arity error.
		expect(route(api, "bootstrap ldap x")).toMatchObject({
			kind: "error",
			reason: "arity",
		});
	});

	test("unknown subcommands reach the terminal fallback; extras are arity errors", () => {
		expect(route(api, "bogus")).toMatchObject({
			kind: "run",
			path: "unknown",
			args: ["bogus"],
		});
		expect(route(api, "bogus extra")).toMatchObject({
			kind: "error",
			reason: "arity",
		});
	});
});

describe("fixture /api: help", () => {
	test("the root block renders the usage and the menu", () => {
		const text = helpText(api);
		expect(text.split("\n")[0]).toBe(`Usage: /api ${api.usage}`);
		expect(text).toContain("  /api on --help — enable api-guide + api-fetch");
		expect(text).toContain(
			"  /api oauth --help — provision/inspect/revoke OAuth2 tokens",
		);
		expect(text).not.toContain("unknown");
	});

	test("menuLines carries one line per summarized rule", () => {
		const lines = menuLines(api);
		expect(lines).toHaveLength(11);
	});

	test("family and rule blocks", () => {
		expect(helpText(api, "oauth").split("\n")[0]).toBe(
			`Usage: /api oauth ${oauth.usage}`,
		);
		expect(helpText(api, "bootstrap").split("\n")[0]).toBe(
			`Usage: /api bootstrap ${bootstrap.usage}`,
		);
		expect(helpText(api, "verify")).toBe(
			[
				"Usage: /api verify <domain> [guide] [--force]",
				"",
				"Flags: --force",
			].join("\n"),
		);
		expect(helpText(api, "oauth/init")).toBe(
			[
				"Usage: /api oauth init <domain> [flags]",
				"",
				"Interactive (TUI) users get a wizard; headless callers pass flags.",
				"auth-code completion (headless two-call): re-run with the same",
				"flags plus --code=<redirect-url-or-code>.",
				"",
				"Flags: --grant=<value>, --token-url=<value>, --authorize-url=<value>, --client-id=<value>, --client-secret=<value>, --scopes=<value>, --token-endpoint-auth-method=<value>, --redirect-uri=<value>, --authorize-params=<value>, --code=<value>",
			].join("\n"),
		);
		expect(usageLine(api, "secrets")).toBe(
			"Usage: /api secrets [domain [name]] [--delete]",
		);
	});
});

// ---------------------------------------------------------------------------
// /tbox defaults — from pi-tbox src/defaults.ts
// ---------------------------------------------------------------------------

// defaults.ts: bare /tbox defaults shows the pins (handleDefaults' sub default
// "show"); save and clear accept --global; show and restore do not (the
// scope rule is structural via per-rule flags); unknown-subcommand and
// misuse input produces the router's structural errors.
const defaults = defineCommand({
	name: "defaults",
	usage: "[show | save | clear | restore]",
	rules: [
		{ id: "home", match: { kind: "bare" } },
		{
			id: "show",
			match: { kind: "words", words: ["show"] },
			summary: "list settings-defaults pins, annotated by scope",
		},
		{
			id: "save",
			match: { kind: "words", words: ["save"] },
			flags: { known: ["global"] },
			summary: "snapshot live on/off state into settings",
		},
		{
			id: "clear",
			match: { kind: "words", words: ["clear"] },
			flags: { known: ["global"] },
			summary: "remove the toolsetDefaults block from a scope",
		},
		{
			id: "restore",
			match: { kind: "words", words: ["restore"] },
			summary: "apply settings defaults to live state now (lifts focus)",
		},
	],
});

describe("fixture /tbox defaults: routes", () => {
	test("bare /tbox defaults runs home (delegates to show)", () => {
		expect(route(defaults, "")).toEqual({
			kind: "run",
			path: "home",
			args: [],
			flags: new Map(),
		});
	});

	test("the four subcommands route", () => {
		for (const verb of ["show", "restore"]) {
			expect(route(defaults, verb)).toMatchObject({ kind: "run", args: [] });
		}
		for (const verb of ["save", "clear"]) {
			expect(route(defaults, verb)).toMatchObject({
				kind: "run",
				flags: new Map(),
			});
		}
	});

	test("--global is accepted on the write-scoped subcommands only", () => {
		expect(route(defaults, "save --global")).toMatchObject({
			kind: "run",
			flags: new Map([["global", true]]),
		});
		expect(route(defaults, "clear --global")).toMatchObject({
			kind: "run",
			flags: new Map([["global", true]]),
		});
		// The pointed --global misuse error is the generic unknown-flag error.
		for (const verb of ["show", "restore"]) {
			const r = route(defaults, `${verb} --global`);
			expect(r).toMatchObject({ kind: "error", reason: "unknown-flag" });
			if (r.kind !== "error") return;
			expect(r.path).toBe(verb);
			expect(r.message).toBe(
				`Unknown flag --global. See: /defaults ${verb} --help.`,
			);
		}
	});

	test("unknown subcommands and extra words are structural errors", () => {
		const junk = route(defaults, "junk");
		expect(junk).toMatchObject({ kind: "error", reason: "unknown-input" });
		if (junk.kind !== "error") return;
		expect(junk.message).toBe(
			"Unknown input for /defaults. See: /defaults --help.",
		);
		expect(route(defaults, "save extra")).toMatchObject({
			kind: "error",
			reason: "arity",
			path: "save",
		});
	});
});

describe("fixture /tbox defaults: help and reservation", () => {
	test("the family block and the save rule block", () => {
		expect(helpText(defaults)).toBe(
			[
				"Usage: /defaults [show | save | clear | restore]",
				"",
				"  /defaults show --help — list settings-defaults pins, annotated by scope",
				"  /defaults save --help — snapshot live on/off state into settings",
				"  /defaults clear --help — remove the toolsetDefaults block from a scope",
				"  /defaults restore --help — apply settings defaults to live state now (lifts focus)",
			].join("\n"),
		);
		expect(helpText(defaults, "save")).toBe(
			["Usage: /defaults save", "", "Flags: --global"].join("\n"),
		);
	});

	test("the defaults sub's literals are reserved", () => {
		expect([...reservedLiterals(defaults)].sort()).toEqual([
			"clear",
			"restore",
			"save",
			"show",
		]);
	});
});
