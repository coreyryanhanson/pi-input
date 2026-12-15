/**
 * No-lock-in fixtures: the four real consumer grammars, encoded as specs and
 * asserted against the actual routes and help output. Sources:
 *
 * - `/api` from pi-lean-host `core/api-toggle.ts`, `core/secrets-command.ts`,
 *   `core/verify-command.ts`, `core/delete-command.ts` and
 *   `core/oauth-command.ts`. The `--code`/`--redirect-uri` names the plain
 *   arm and `init` share are the stress case for per-rule flag resolution.
 * - `/tbox` from pi-tbox (`src/defaults.ts`: `DEFAULTS_HELP`,
 *   `KNOWN_DEFAULTS_FLAGS`, the save/clear-only `--global` scope rule; plus
 *   the `list`, `solo`, `focus` and root surfaces).
 * - `/web` from pi-lean-portal (the toggle ladder, `profile`).
 * - `/kb` from gnubrain (the merged toggle arms).
 *
 * The `optfree` and `leadfree` specs are purpose-written engine fixtures, not
 * consumer grammars — they exist to pin choice-slot geometry the consumers do
 * not exercise.
 *
 * Wording the specs force: value flags are `--flag=value` everywhere, `help`
 * is payload rather than an alias, and unknown-subcommand/misuse input
 * produces the router's structural errors.
 */
import {
	argumentCompletions,
	type CompletionSlot,
	type CompletionSuppliers,
	DEFAULT_FOOTER,
	defineCommand,
	defineGroup,
	helpText,
	pointer,
	reservedLiterals,
	type Route,
	route,
	usageLine,
} from "../src/command/index.ts";
import type { AutocompleteItem } from "@earendil-works/pi-tui";
import { describe, expect, expectTypeOf, test } from "vitest";
import {
	asError,
	asRun,
	expectRow,
	sweepLiveness,
	valuesOf,
} from "./helpers.ts";

type RunRoute = Partial<Extract<Route, { kind: "run" }>>;
type ErrRoute = Partial<Extract<Route, { kind: "error" }>>;

// ---------------------------------------------------------------------------
// /api — from pi-lean-host
// ---------------------------------------------------------------------------

// oauth-command.ts: bare /api oauth lists the token store; init carries the
// ten INIT_FLAG_NAMES value flags; the plain arm's fallback takes
// <domain> [grant] (the grant qualifier is a second positional) with
// --status/--refresh/--revoke bools and --code/--redirect-uri values.
const oauth = defineGroup({
	rules: [
		{ id: "home", match: { kind: "bare" } },
		{
			id: "init",
			match: { kind: "words", word: "init" },
			slots: [{ kind: "word", name: "domain" }],
			flags: [
				{ kind: "value", name: "grant", description: "the grant type" },
				{
					kind: "value",
					name: "token-url",
					description: "the OAuth token endpoint",
				},
				{
					kind: "value",
					name: "authorize-url",
					description: "the OAuth authorize endpoint",
				},
				{
					kind: "value",
					name: "client-id",
					description: "the OAuth client id",
				},
				{
					kind: "value",
					name: "client-secret",
					description: "the OAuth client secret",
				},
				{ kind: "value", name: "scopes", description: "the requested scopes" },
				{
					kind: "value",
					name: "token-endpoint-auth-method",
					description: "the token endpoint auth method",
				},
				{
					kind: "value",
					name: "redirect-uri",
					description: "the OAuth redirect URI",
				},
				{
					kind: "value",
					name: "authorize-params",
					description: "extra authorize parameters",
				},
				{ kind: "value", name: "code", description: "the authorization code" },
			],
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
			slots: [
				{ kind: "word", name: "domain" },
				{ kind: "word", name: "grant", optional: true },
			],
			flags: [
				{ kind: "bool", name: "status", description: "include status lines" },
				{ kind: "bool", name: "refresh", description: "refresh the tokens" },
				{ kind: "bool", name: "revoke", description: "revoke the tokens" },
				{ kind: "value", name: "code", description: "the authorization code" },
				{
					kind: "value",
					name: "redirect-uri",
					description: "the OAuth redirect URI",
				},
			],
			summary: "mint a token and stamp the token store",
		},
	],
});

// api-toggle.ts: bare /api bootstrap shows the info-level usage block; the
// unknown mode is the fallback echo arm; the oauth rule carries two required
// word slots (<domain>, <spec>), so a spec containing spaces must be quoted.
const bootstrap = defineGroup({
	rules: [
		{ id: "home", match: { kind: "bare" } },
		{
			id: "oauth",
			match: { kind: "words", word: "oauth" },
			slots: [
				{ kind: "word", name: "domain" },
				{ kind: "word", name: "spec" },
			],
		},
		{
			id: "unknown-mode",
			match: { kind: "fallback" },
			slots: [{ kind: "word", name: "mode" }],
		},
	],
});

// api-toggle.ts: measured arities — on/off/learn/status zero-arity
// (NO_ARG_SUBS), helpers [<domain>] (helpers-command.ts), secrets
// [domain [name]] with --delete (secrets-command.ts), verify <domain>
// [<guide>] with --force (verify-command.ts), delete <domain> [<guide>]
// (delete-command.ts); the default arm is a declared terminal fallback
// (api-toggle.ts).
const api = defineCommand({
	name: "api",
	rules: [
		{ id: "home", match: { kind: "bare" } },
		{
			id: "on",
			match: { kind: "words", word: "on" },
			summary: "enable api-guide + api-fetch",
		},
		{
			id: "off",
			match: { kind: "words", word: "off" },
			summary: "disable all API tools",
		},
		{
			id: "learn",
			match: { kind: "words", word: "learn" },
			summary: "enable all seven tools",
		},
		{
			id: "status",
			match: { kind: "words", word: "status" },
			summary: "detailed status (guides, helpers)",
		},
		{
			id: "helpers",
			match: { kind: "words", word: "helpers" },
			slots: [{ kind: "word", name: "domain", optional: true }],
			summary: "list local helpers",
		},
		{
			id: "secrets",
			match: { kind: "words", word: "secrets" },
			slots: [
				{ kind: "word", name: "domain", optional: true },
				{ kind: "word", name: "name", optional: true, requires: 1 },
			],
			flags: [
				{
					kind: "bool",
					name: "delete",
					description: "delete the profile afterwards",
				},
			],
			summary: "list/provision stored secrets (names only)",
		},
		{
			id: "verify",
			match: { kind: "words", word: "verify" },
			slots: [
				{ kind: "word", name: "domain" },
				{ kind: "word", name: "guide", optional: true },
			],
			flags: [
				{
					kind: "bool",
					name: "force",
					description: "skip the confirmation prompt",
				},
			],
			summary: "verify a guide's ops against its live API (stamps verified)",
		},
		{
			id: "delete",
			match: { kind: "words", word: "delete" },
			slots: [
				{ kind: "word", name: "domain" },
				{ kind: "word", name: "guide", optional: true },
			],
			summary: "delete a guide directory (human-typed recovery gesture)",
		},
		{
			id: "oauth",
			match: { kind: "words", word: "oauth" },
			sub: oauth,
			summary: "provision/inspect/revoke OAuth2 tokens",
		},
		{
			id: "bootstrap",
			match: { kind: "words", word: "bootstrap" },
			sub: bootstrap,
			summary: "agent-driven OAuth2 bootstrap (enables learn)",
		},
		{
			id: "unknown",
			match: { kind: "fallback" },
			slots: [{ kind: "word", name: "verb" }],
		},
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

	test("secrets: nested optional with --delete", () => {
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
			// error (secrets-command.ts).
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

	test("a domain named like a sibling command word is refused", () => {
		// "secrets" is a tree-reserved word (the secrets words rule); captured in
		// the verify rule's unprefixed <domain> slot, the router refuses it, and
		// the default wording is `unknown-input`'s at the root level.
		const r = route(api, "verify secrets") as Extract<Route, { kind: "error" }>;
		expect(r.reason).toBe("reserved");
		expect(r.path).toBe("");
		expect(r.message).toBe("Unknown input for /api. See: /api --help.");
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
		// ...and --grant belongs to init only.
		expect(route(api, "oauth d --grant=x")).toMatchObject({
			kind: "error",
			reason: "unknown-flag",
		});
	});

	test("the unknown-flag enumeration is token-shaped and typeable", () => {
		const eq = asError(route(api, "oauth --code=x"));
		expect(eq.message).toBe(
			"Unknown flag --code=x for /api oauth. Known on: /api oauth init.",
		);
		// The enumerated address typed back with the token runs (the domain
		// rides along: init's slot is required).
		expect(route(api, "oauth init d --code=x")).toMatchObject({
			kind: "run",
			path: "oauth/init",
			flags: new Map([["code", "x"]]),
		});
		// A bare --code does not satisfy a values declarer — resolveFlags
		// answers missing-value, not acceptance — so the sentence stays generic.
		expect(asError(route(api, "oauth --code")).message).toBe(
			"Unknown flag --code. See: /api oauth --help.",
		);
		// init --status stays generic too: the only other declarer of status is
		// the plain fallback, which is never enumerated.
		expect(asError(route(api, "oauth init d --status")).message).toBe(
			"Unknown flag --status. See: /api oauth init --help.",
		);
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
	test("family pages and rule pages", () => {
		expect(helpText(api, "oauth")).toBe(
			[
				"oauth",
				"  /api oauth",
				"",
				"init — guide-less bootstrap (no oauth2 guide needed)",
				"  /api oauth init <domain>",
				"  Flags:",
				"    --grant=<value> — the grant type",
				"    --token-url=<value> — the OAuth token endpoint",
				"    --authorize-url=<value> — the OAuth authorize endpoint",
				"    --client-id=<value> — the OAuth client id",
				"    --client-secret=<value> — the OAuth client secret",
				"    --scopes=<value> — the requested scopes",
				"    --token-endpoint-auth-method=<value> — the token endpoint auth method",
				"    --redirect-uri=<value> — the OAuth redirect URI",
				"    --authorize-params=<value> — extra authorize parameters",
				"    --code=<value> — the authorization code",
				"",
				"domain — mint a token and stamp the token store",
				"  /api oauth <domain> [<grant>]",
				"  Flags:",
				"    --status — include status lines",
				"    --refresh — refresh the tokens",
				"    --revoke — revoke the tokens",
				"    --code=<value> — the authorization code",
				"    --redirect-uri=<value> — the OAuth redirect URI",
				"",
				DEFAULT_FOOTER,
			].join("\n"),
		);
		// The fallback block heads by its first word slot's name.
		expect(helpText(api, "bootstrap")).toBe(
			[
				"bootstrap",
				"  /api bootstrap",
				"",
				"oauth",
				"  /api bootstrap oauth <domain> <spec>",
				"",
				"mode",
				"  /api bootstrap <mode>",
				"",
				DEFAULT_FOOTER,
			].join("\n"),
		);
		expect(helpText(api, "verify")).toBe(
			[
				"verify — verify a guide's ops against its live API (stamps verified)",
				"  /api verify <domain> [<guide>]",
				"  Flags:",
				"    --force — skip the confirmation prompt",
				"",
				DEFAULT_FOOTER,
			].join("\n"),
		);
		expect(helpText(api, "oauth/init")).toBe(
			[
				"init — guide-less bootstrap (no oauth2 guide needed)",
				"Interactive (TUI) users get a wizard; headless callers pass flags.",
				"auth-code completion (headless two-call): re-run with the same",
				"flags plus --code=<redirect-url-or-code>.",
				"",
				"  /api oauth init <domain>",
				"  Flags:",
				"    --grant=<value> — the grant type",
				"    --token-url=<value> — the OAuth token endpoint",
				"    --authorize-url=<value> — the OAuth authorize endpoint",
				"    --client-id=<value> — the OAuth client id",
				"    --client-secret=<value> — the OAuth client secret",
				"    --scopes=<value> — the requested scopes",
				"    --token-endpoint-auth-method=<value> — the token endpoint auth method",
				"    --redirect-uri=<value> — the OAuth redirect URI",
				"    --authorize-params=<value> — extra authorize parameters",
				"    --code=<value> — the authorization code",
				"",
				DEFAULT_FOOTER,
			].join("\n"),
		);
		// --delete renders in the flag sections, not the usage line.
		expect(usageLine(api, "secrets")).toBe(
			"Usage: /api secrets [<domain> [<name>]]",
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
	rules: [
		{ id: "home", match: { kind: "bare" } },
		{
			id: "show",
			match: { kind: "words", word: "show" },
			summary: "list settings-defaults pins, annotated by scope",
		},
		{
			id: "save",
			match: { kind: "words", word: "save" },
			flags: [
				{ kind: "bool", name: "global", description: "apply to every group" },
			],
			summary: "snapshot live on/off state into settings",
		},
		{
			id: "clear",
			match: { kind: "words", word: "clear" },
			flags: [
				{ kind: "bool", name: "global", description: "apply to every group" },
			],
			summary: "remove the toolsetDefaults block from a scope",
		},
		{
			id: "restore",
			match: { kind: "words", word: "restore" },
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
		// The --global misuse error enumerates the accepting siblings.
		for (const verb of ["show", "restore"]) {
			const r = asError(route(defaults, `${verb} --global`));
			expect(r.path).toBe(verb);
			expect(r.message).toBe(
				`Unknown flag --global for /defaults ${verb}. Known on: /defaults save, /defaults clear.`,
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
	test("the family page and the save rule page", () => {
		expect(helpText(defaults)).toBe(
			[
				"defaults",
				"  /defaults",
				"",
				"show — list settings-defaults pins, annotated by scope",
				"  /defaults show",
				"",
				"save — snapshot live on/off state into settings",
				"  /defaults save",
				"  Flags:",
				"    --global — apply to every group",
				"",
				"clear — remove the toolsetDefaults block from a scope",
				"  /defaults clear",
				"  Flags:",
				"    --global — apply to every group",
				"",
				"restore — apply settings defaults to live state now (lifts focus)",
				"  /defaults restore",
				"",
				DEFAULT_FOOTER,
			].join("\n"),
		);
		expect(helpText(defaults, "save")).toBe(
			[
				"save — snapshot live on/off state into settings",
				"  /defaults save",
				"  Flags:",
				"    --global — apply to every group",
				"",
				DEFAULT_FOOTER,
			].join("\n"),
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

// ---------------------------------------------------------------------------
// /tbox list — from pi-tbox src/list.ts
// ---------------------------------------------------------------------------

// list.ts: /tbox list carries --flat and the --active|--inactive filter pair,
// which the consumer enforces as a refusal. Here the pair is a declared
// exclusive set: the router refuses two committed members and the help page
// renders the set as its own named section, while the Views prose (the
// default view beside --flat, which no flag section states) keeps its home
// in details.
const tboxList = defineCommand({
	name: "tbox",
	rules: [
		{ id: "home", match: { kind: "bare" } },
		{
			id: "list",
			match: { kind: "words", word: "list" },
			flags: [
				{ kind: "bool", name: "flat", description: "render one line per tool" },
				{
					kind: "set",
					label: "Filters",
					flags: [
						{
							kind: "bool",
							name: "active",
							description: "list active tools only",
						},
						{
							kind: "bool",
							name: "inactive",
							description: "list inactive tools only",
						},
					],
				},
			],
			summary: "list tools",
			details: [
				"Views (mutually exclusive):",
				"  (default)   grouped by toolset",
				"  --flat      one row per tool",
			],
		},
	],
});

describe("fixture /tbox list: routes", () => {
	test("one member of the set runs; both refuse on one line", () => {
		const run = asRun(route(tboxList, "list --flat --active"));
		expect(run.path).toBe("list");
		expect(run.flags).toEqual(
			new Map([
				["flat", true],
				["active", true],
			]),
		);

		const refused = asError(route(tboxList, "list --inactive --active"));
		expect(refused.reason).toBe("exclusive");
		expect(refused.path).toBe("list");
		expect(refused.form).toBe("tbox list");
	});
});

describe("fixture /tbox list: help", () => {
	test("the rule page renders the named set section; the views prose stays in details", () => {
		expect(helpText(tboxList, "list")).toBe(
			[
				"list — list tools",
				"Views (mutually exclusive):",
				"  (default)   grouped by toolset",
				"  --flat      one row per tool",
				"",
				"  /tbox list",
				"  Flags:",
				"    --flat — render one line per tool",
				"  Filters (mutually exclusive):",
				"    --active — list active tools only",
				"    --inactive — list inactive tools only",
				"",
				DEFAULT_FOOTER,
			].join("\n"),
		);
	});
});

describe("fixture /tbox list: argument completions", () => {
	test("the liveness sweep over the mirrored surface", async () => {
		await sweepLiveness(tboxList);
	});
});

// ---------------------------------------------------------------------------
// /tbox solo — from pi-tbox index.ts (the solo arm, SOLO_USAGE)
// ---------------------------------------------------------------------------

// index.ts: /tbox solo takes exactly one target — a group name or a
// `+<toolset>` glyph value — with nothing after the choice, and bare
// /tbox solo renders the arm's usage (SOLO_USAGE) instead of a refusal.
// The group option is free (its values are the live group names, supplied
// by the caller): a value the fixed words and glyphs leave fills it as
// typed, and a reserved word only it would fill is refused as data — the
// rule's own selector word makes "solo" reserved. Its supplied values and
// the toolset supplier join the per-option supplier protocol. The handler
// strips the glyph itself: the choice's value reaches it as typed
// (`+helpers`), and which option filled is the classifier's answer, not a
// route field.
const tboxSolo = defineCommand({
	name: "tbox",
	rules: [
		{
			id: "solo",
			match: { kind: "words", word: "solo" },
			slots: [
				{
					kind: "choice",
					options: [
						{ kind: "free", name: "group" },
						{ kind: "glyph", glyph: "+", name: "toolset" },
					],
					bareHelp: true,
				},
			],
			summary: "everything off, one unit on (like focus, but no lock)",
		},
	],
});

describe("fixture /tbox solo: routes and help", () => {
	test("the glyph arm routes with the value as typed", () => {
		const r = asRun(route(tboxSolo, "solo +helpers"));
		expect(r.args).toEqual(["+helpers"]);
		expect(r.path).toBe("solo");
	});

	test("the free arm routes with the value as typed", () => {
		const r = asRun(route(tboxSolo, "solo helpers"));
		expect(r.args).toEqual(["helpers"]);
	});

	test("a glyph-prefixed reserved word stays grammar at the free choice", () => {
		// The value-aware exemption's glyph half: the value begins with the
		// choice's glyph, so it is declared grammar even though it spells the
		// reserved selector word.
		const r = asRun(route(tboxSolo, "solo +solo"));
		expect(r.args).toEqual(["+solo"]);
	});

	test("a bare glyph is the incomplete-glyph refusal", () => {
		const r = asError(route(tboxSolo, "solo +"));
		expect(r.reason).toBe("incomplete-glyph");
		expect(r.message).toBe(
			"Expected /tbox solo <<group> | +<toolset>>. See: /tbox solo --help.",
		);
	});

	test("the completer offers the bare glyph mid-token, then --help", async () => {
		const complete = argumentCompletions(tboxSolo);
		// No fixed words and no supplier wired: the free and glyph options'
		// values complete nothing here, and the bare glyph stays offerable as
		// the candidate that leaves the caret inside the word.
		await expectRow(complete, "solo ", ["solo +", "solo --help "]);
		await expectRow(complete, "solo +", ["solo +"]);
	});

	test("the liveness sweep over the mirrored surface", async () => {
		await sweepLiveness(tboxSolo);
	});
});

// Purpose-written, from the in-tree `+<toolset> [on | off]` word-prefix
// shape: an optional choice carrying a free option beside fixed words. The
// fixed words stay offered in the popup and rendered beside the free
// placeholder, and a word only the free option would fill is data — the
// sibling `list` word makes "list" tree-reserved, so the data side is
// testable. The subject slot and the choice's free option share the rule's
// supplier through the per-option calls.
const optfree = defineCommand({
	name: "optfree",
	rules: [
		{
			id: "tool",
			match: { kind: "word-prefix", prefix: "+" },
			slots: [
				{ kind: "word", name: "toolset" },
				{
					kind: "choice",
					options: ["on", "off", { kind: "free", name: "value" }],
					optional: true,
				},
			],
			summary: "flip or set one toolset",
		},
		{ id: "list", match: { kind: "words", word: "list" } },
	],
});

describe("fixture optfree: the optional choice with a free option", () => {
	test("the line runs with the choice absent", () => {
		const r = asRun(route(optfree, "+tools"));
		expect(r.args).toEqual(["tools"]);
	});

	test("the completer offers the fixed words and the free option's supplied values", async () => {
		const complete = argumentCompletions(optfree, {
			tool: (partial) =>
				["tools", "list", "open"].filter((w) => w.startsWith(partial)),
		});
		// The subject slot keeps the existing supplier protocol.
		await expectRow(complete, "+", ["+tools ", "+list ", "+open "]);
		// At the choice position the free option's supplied values join the
		// fixed words, the call naming the option it answers.
		await expectRow(complete, "+tools ", [
			"+tools on ",
			"+tools off ",
			"+tools tools ",
			"+tools open ",
			"+tools --help ",
		]);
		await expectRow(complete, "+tools o", [
			"+tools on ",
			"+tools off ",
			"+tools open ",
		]);
		// A reserved word only the free option would fill is never offered —
		// the offer test and the refusal read one value-aware predicate.
		await expectRow(complete, "+tools list", null);
	});

	test("the liveness sweep over the surface", async () => {
		await sweepLiveness(optfree, {
			tool: (partial) =>
				["tools", "list", "open"].filter((w) => w.startsWith(partial)),
		});
	});
});

// Purpose-written, from the in-tree `+<toolset> [on | off]` word-prefix
// shape's leading generalization: a required choice leading a word slot that
// follows it — the verb fills before any slot after it, as any required slot
// does, and the free and glyph options share the slot with the word after
// them.
const leadfree = defineCommand({
	name: "leadfree",
	rules: [
		{
			id: "go",
			match: { kind: "words", word: "go" },
			slots: [
				{
					kind: "choice",
					options: [
						{ kind: "free", name: "group" },
						{ kind: "glyph", glyph: "+", name: "toolset" },
					],
				},
				{ kind: "word", name: "name" },
			],
		},
	],
});

describe("fixture leadfree: the leading choice before a word slot", () => {
	test("the leading choice fills before the slot after it", () => {
		expect(asRun(route(leadfree, "go web1 target")).args).toEqual([
			"web1",
			"target",
		]);
		expect(asRun(route(leadfree, "go +paint target")).args).toEqual([
			"+paint",
			"target",
		]);
	});

	test("a line short of the choice or of the slot after it is missing", () => {
		for (const line of ["go", "go web1"]) {
			const r = asError(route(leadfree, line));
			expect(r.reason, line).toBe("missing");
		}
		expect(asError(route(leadfree, "go web1")).message).toBe(
			"Expected /leadfree go <<group> | +<toolset>> <name>. See: /leadfree go --help.",
		);
	});

	test("a bare glyph at the leading choice outranks the missing slot", () => {
		const r = asError(route(leadfree, "go +"));
		expect(r.reason).toBe("incomplete-glyph");
		expect(asError(route(leadfree, "go + extra")).reason).toBe(
			"incomplete-glyph",
		);
	});

	test("the completer keeps the choice position live and the slot after it supplied", async () => {
		const complete = argumentCompletions(leadfree, {
			go: (partial) => ["target"].filter((w) => w.startsWith(partial)),
		});
		// Empty partial: the free option's values, then the glyph option's with
		// the glyph re-added; the bare glyph stays the mid-token candidate.
		await expectRow(complete, "go ", [
			"go +",
			"go target ",
			"go +target ",
			"go --help ",
		]);
		// A non-glyph partial consults the free option alone — a glyph option's
		// values carry the glyph in front, so none can match.
		await expectRow(complete, "go t", ["go target "]);
		// The glyph partial consults the glyph option alone, stripped of it.
		await expectRow(complete, "go +", ["go +", "go +target "]);
		// The slot after the choice is a plain word slot: the committed choice
		// value in `words`, no `option` named.
		await expectRow(complete, "go web1 ", [
			"go web1 target ",
			"go web1 --help ",
		]);
	});

	test("the liveness sweep over the surface", async () => {
		await sweepLiveness(leadfree, { go: () => ["target"] });
	});
});

// A two-character glyph, for the mid-glyph states the one-character `+`
// glyph of tboxish cannot reach: `x` is a strict prefix of `xx`, and an
// x-prefixed selector stands beside the completing glyph.
const twoglyph = defineCommand({
	name: "twoglyph",
	rules: [
		{
			id: "xx",
			match: { kind: "word-prefix", prefix: "xx" },
			slots: [{ kind: "word", name: "toolset" }],
		},
		{
			id: "xray",
			match: { kind: "words", word: "xray" },
			summary: "x-ray vision",
		},
	],
});

// ---------------------------------------------------------------------------
// Argument completions, no suppliers: every candidate is spec vocabulary or
// the router's own --help; a free-form payload position completes nothing.
// Each value is the completed line so far — the string pi splices over the
// whole prefix — asserted as exact strings, null where the popup stays shut.
// ---------------------------------------------------------------------------

// The /api root's selectors in declaration order, as the completer offers
// them at a contested first position; --help closes the list.
const apiSelectors = [
	"on ",
	"off ",
	"learn ",
	"status ",
	"helpers ",
	"secrets ",
	"verify ",
	"delete ",
	"oauth ",
	"bootstrap ",
];
// No suppliers: selectors plus --help. With the fallback's supplier joined
// (below), its "tune" slots in beside the selectors, before --help.
const apiRootUnion = [...apiSelectors, "--help "];
const apiContestedUnion = [...apiSelectors, "tune ", "--help "];

describe("fixture /api: argument completions", () => {
	const complete = argumentCompletions(api);

	test("contested first positions offer every selector, --help last", async () => {
		const rows: Array<[string, string[]]> = [
			["", apiRootUnion],
			["o", ["on ", "off ", "oauth "]],
			["boot", ["bootstrap "]],
			["oauth ", ["oauth init ", "oauth --help "]],
			["oauth i", ["oauth init "]],
		];
		for (const [prefix, expected] of rows) {
			await expectRow(complete, prefix, expected);
		}
		// The fallback arm completes nothing unsupplied; a partial matching
		// nothing keeps the popup shut.
		await expectRow(complete, "j", null);
	});

	test("labels carry the bare candidate word", async () => {
		const items = await complete("o");
		expect(items?.map((item) => item.label)).toEqual(["on", "off", "oauth"]);
		const help = await complete("");
		expect(help?.at(-1)).toEqual({ value: "--help ", label: "--help" });
	});

	test("value flags complete to the = with no trailing space", async () => {
		const bareFlags = [
			"oauth init --grant=",
			"oauth init --token-url=",
			"oauth init --authorize-url=",
			"oauth init --client-id=",
			"oauth init --client-secret=",
			"oauth init --scopes=",
			"oauth init --token-endpoint-auth-method=",
			"oauth init --redirect-uri=",
			"oauth init --authorize-params=",
			"oauth init --code=",
			"oauth init --help ",
		];
		const withDomain = [
			"oauth init d --grant=",
			"oauth init d --token-url=",
			"oauth init d --authorize-url=",
			"oauth init d --client-id=",
			"oauth init d --client-secret=",
			"oauth init d --scopes=",
			"oauth init d --token-endpoint-auth-method=",
			"oauth init d --redirect-uri=",
			"oauth init d --authorize-params=",
			"oauth init d --code=",
			"oauth init d --help ",
		];
		const rows: Array<[string, string[]]> = [
			["oauth init ", bareFlags],
			["oauth init d ", withDomain],
			["oauth init d --g", ["oauth init d --grant="]],
			// A bare `--` partial filters nothing away: every candidate starts
			// with `--`, value flags included.
			["oauth init --", bareFlags],
			[
				"oauth init d --c",
				[
					"oauth init d --client-id=",
					"oauth init d --client-secret=",
					"oauth init d --code=",
				],
			],
		];
		for (const [prefix, expected] of rows) {
			await expectRow(complete, prefix, expected);
		}
	});

	test("owned leaves offer their own flags, never an ancestor's", async () => {
		const rows: Array<[string, string[]]> = [
			[
				"oauth d ",
				[
					"oauth d --status ",
					"oauth d --refresh ",
					"oauth d --revoke ",
					"oauth d --code=",
					"oauth d --redirect-uri=",
					"oauth d --help ",
				],
			],
			["verify d ", ["verify d --force ", "verify d --help "]],
			// Payload room full: no next word, flags stay offered.
			["verify d g ", ["verify d g --force ", "verify d g --help "]],
			// Consumed flags are re-offered: resolution has no duplicate check.
			[
				"verify d g --force ",
				["verify d g --force --force ", "verify d g --force --help "],
			],
			["secrets --", ["secrets --delete ", "secrets --help "]],
			["secrets d --", ["secrets d --delete ", "secrets d --help "]],
			["on ", ["on --help "]],
			["bogus ", ["bogus --help "]],
		];
		for (const [prefix, expected] of rows) {
			await expectRow(complete, prefix, expected);
		}
	});

	test("a committed flag token the leaf rejects is a dead prefix", async () => {
		const rows: Array<[string, string[] | null]> = [
			["oauth init d --grant ", ["oauth init d --grant --help "]],
			["oauth init d --grant= ", ["oauth init d --grant= --help "]],
			["oauth init d --status ", ["oauth init d --status --help "]],
			// The bare rule runs the committed flags at the contested position.
			["--status ", ["--status --help "]],
			// A committed `--` is the freeform separator: past the boundary the
			// region is silent.
			["secrets -- ", null],
			["secrets d -- ", null],
		];
		for (const [prefix, expected] of rows) {
			await expectRow(complete, prefix, expected);
		}
	});

	test("committed flags at a contested position gate each claimer", async () => {
		const rows: Array<[string, string[]]> = [
			// --status belongs to the plain fallback: the init selector's
			// claimer rejects it, the unsupplied fallback slot offers nothing,
			// and the bare home rule rejects it too — --help alone stays.
			["oauth --status ", ["oauth --status --help "]],
			// --grant belongs to init: its own selector stays live (the router
			// runs init with the flag), while the fallback and the bare home
			// rule reject it.
			[
				"oauth --grant=x ",
				["oauth --grant=x init ", "oauth --grant=x --help "],
			],
		];
		for (const [prefix, expected] of rows) {
			await expectRow(complete, prefix, expected);
		}
	});

	test("dead prefixes offer --help alone; a filtered one shuts the popup", async () => {
		const rows: Array<[string, string[] | null]> = [
			["verify d g x ", ["verify d g x --help "]],
			["bogus x ", ["bogus x --help "]],
			["on j", null],
			// A committed --help token ends every route.
			["--help ", null],
			// Uncommitted, it is an ordinary partial token.
			["--help", ["--help "]],
		];
		for (const [prefix, expected] of rows) {
			await expectRow(complete, prefix, expected);
		}
	});

	test("quote boundaries feed the value assembly", async () => {
		const rows: Array<[string, string[]]> = [
			['verify "a b" ', ['verify "a b" --force ', 'verify "a b" --help ']],
			// A just-closed quote takes a separator space, landing on the same
			// line the whitespace boundary produces.
			['verify "a b"', ['verify "a b" --force ', 'verify "a b" --help ']],
			// An unterminated quote is one partial token: the candidate closes
			// it before the trailing space.
			['secrets "--d', ['secrets "--delete" ']],
		];
		for (const [prefix, expected] of rows) {
			await expectRow(complete, prefix, expected);
		}
		const items = await complete('secrets "--d');
		expect(items?.map((item) => item.label)).toEqual(["--delete"]);
	});
});

describe("fixture /tbox defaults: argument completions", () => {
	const complete = argumentCompletions(defaults);

	test("the no-supplier matrix", async () => {
		const rows: Array<[string, string[] | null]> = [
			["", ["show ", "save ", "clear ", "restore ", "--help "]],
			["s", ["show ", "save "]],
			["save ", ["save --global ", "save --help "]],
			["save --g", ["save --global "]],
			["save --global ", ["save --global --global ", "save --global --help "]],
			["show --global ", ["show --global --help "]],
			["save x ", ["save x --help "]],
		];
		for (const [prefix, expected] of rows) {
			await expectRow(complete, prefix, expected);
		}
	});
});

describe("argument completions: word-prefix glyph states", () => {
	const complete = argumentCompletions(twoglyph);

	test("at the complete glyph the subject slot owns and completes nothing unsupplied", async () => {
		const rows: Array<[string, string[] | null]> = [
			["xx", null],
			// A committed bare glyph is an incomplete glyph: a dead prefix.
			["xx ", ["xx --help "]],
			["xray ", ["xray --help "]],
		];
		for (const [prefix, expected] of rows) {
			await expectRow(complete, prefix, expected);
		}
	});
});

// ---------------------------------------------------------------------------
// Argument completions with suppliers: the caller-owned vocabulary joins the
// spec's own at free-form payload slots. Each value is the completed line so
// far; supplier candidates pass through unfiltered — filtering is the
// vocabulary owner's job — except for a `--` prefix, unreachable as a
// positional, and a reserved word, which the router refuses in an unprefixed
// supplier slot, so offering it would commit to a guaranteed refusal.
// ---------------------------------------------------------------------------

/** Domains and the guides each carries, for the verify slot's dependency:
 * the second positional's candidates read the committed first one. */
const DOMAINS: Record<string, string[]> = {
	cookies: ["auth", "policies"],
	telemetry: ["tokens"],
};

describe("fixture /api: argument completions with suppliers", () => {
	// The map is annotated, not satisfies'd, so a typo'd key is the compile
	// error the inline-literal guarantee promises.
	function apiSuppliers(
		verifySlots: CompletionSlot[],
		plainSlots: CompletionSlot[],
	): CompletionSuppliers<typeof api> {
		return {
			verify: (partial, slot) => {
				verifySlots.push(slot);
				const pool =
					slot.position === 0
						? Object.keys(DOMAINS)
						: (DOMAINS[slot.words[0] ?? ""] ?? []);
				return pool.filter((guide) => guide.startsWith(partial));
			},
			"oauth/plain": (partial, slot) => {
				plainSlots.push(slot);
				return ["read", "write"].filter((grant) => grant.startsWith(partial));
			},
			// The unknown arm's candidates pass through unfiltered: "tune"
			// joins beside the selectors. A reserved word ("on", the spec's
			// own) would be filtered here — see the reserved-refusal tests.
			unknown: () => ["tune"],
		};
	}

	test("a fallback's position-0 candidates join the contested union", async () => {
		const complete = argumentCompletions(api, apiSuppliers([], []));
		const rows: Array<[string, string[]]> = [
			["", apiContestedUnion],
			// Supplier candidates pass through unfiltered — "tune" matches no
			// selector, and the popup offers it; a reserved supplier word would
			// be filtered instead of offered.
			["t", ["tune "]],
		];
		for (const [prefix, expected] of rows) {
			await expectRow(complete, prefix, expected);
		}
	});

	test("a `--`-prefixed supplier candidate is dropped — it could never route", async () => {
		const complete = argumentCompletions(api, {
			unknown: () => ["--tune", "--help", "tune"],
		});
		// "--tune" never reaches the popup: committing it would hand the router
		// a flag token it rejects. The supplier's "--help" drops the same way;
		// the walker's own --help closes the list. Same union as above — the
		// spec's "on" and the supplier's "tune" — with the `--` words gone.
		await expectRow(complete, "", apiContestedUnion);
	});

	test("a supplier's duplicate words dedupe first-occurrence-wins", async () => {
		const complete = argumentCompletions(api, {
			unknown: () => ["tune", "tune"],
		});
		await expectRow(complete, "t", ["tune "]);
	});

	test("the slot carries the position, the committed words, and the raw flags", async () => {
		const verifySlots: CompletionSlot[] = [];
		const plainSlots: CompletionSlot[] = [];
		const complete = argumentCompletions(
			api,
			apiSuppliers(verifySlots, plainSlots),
		);
		await expectRow(complete, "verify ", [
			"verify cookies ",
			"verify telemetry ",
			"verify --force ",
			"verify --help ",
		]);
		await expectRow(complete, "verify c", ["verify cookies "]);
		await expectRow(complete, "verify cookies ", [
			"verify cookies auth ",
			"verify cookies policies ",
			"verify cookies --force ",
			"verify cookies --help ",
		]);
		// An unknown domain leaves the supplier empty; the spec vocabulary
		// for the position is all that remains.
		await expectRow(complete, "verify bogus ", [
			"verify bogus --force ",
			"verify bogus --help ",
		]);
		expect(verifySlots).toEqual([
			{ position: 0, words: [], flags: [], name: "domain" },
			{ position: 0, words: [], flags: [], name: "domain" },
			{ position: 1, words: ["cookies"], flags: [], name: "guide" },
			{ position: 1, words: ["bogus"], flags: [], name: "guide" },
		]);
		// The oauth sub's fallback owns the plain arm: contested at its own
		// level, then payload beyond word 0 with the flag tokens verbatim.
		await expectRow(complete, "oauth ", [
			"oauth init ",
			"oauth read ",
			"oauth write ",
			"oauth --help ",
		]);
		await expectRow(complete, "oauth d ", [
			"oauth d read ",
			"oauth d write ",
			"oauth d --status ",
			"oauth d --refresh ",
			"oauth d --revoke ",
			"oauth d --code=",
			"oauth d --redirect-uri=",
			"oauth d --help ",
		]);
		// The committed value flag stays in the prefix; the offered set is the
		// one "owned leaves offer their own flags" pins, so membership suffices.
		const afterFlag = await valuesOf(complete, "oauth d --code=x ");
		expect(afterFlag).toContain("oauth d --code=x read ");
		expect(afterFlag).toContain("oauth d --code=x --code=");
		expect(plainSlots).toEqual([
			// The contested position-0 call carries no slot identity; the leaf
			// call at the second slot carries the declared word slot's name.
			{ position: 0, words: [], flags: [] },
			{ position: 1, words: ["d"], flags: [], name: "grant" },
			{ position: 1, words: ["d"], flags: ["--code=x"], name: "grant" },
		]);
	});

	test("a Promise-returning supplier awaits to its sync twin", async () => {
		const sync = argumentCompletions(api, apiSuppliers([], []));
		const asyncApiSuppliers: CompletionSuppliers<typeof api> = {
			...apiSuppliers([], []),
			verify: async (partial, slot) => {
				const pool =
					slot.position === 0
						? Object.keys(DOMAINS)
						: (DOMAINS[slot.words[0] ?? ""] ?? []);
				return pool.filter((guide) => guide.startsWith(partial));
			},
		};
		const awaited = argumentCompletions(api, asyncApiSuppliers);
		expect(await valuesOf(awaited, "verify cookies ")).toEqual(
			await valuesOf(sync, "verify cookies "),
		);
	});

	test("a throwing supplier counts as no candidates; an empty candidate counts as no candidate", async () => {
		const throwing: CompletionSuppliers<typeof api> = {
			verify: () => {
				throw new Error("curation blew up");
			},
		};
		const complete = argumentCompletions(api, throwing);
		await expectRow(complete, "verify cookies ", [
			"verify cookies --force ",
			"verify cookies --help ",
		]);
		const empties: CompletionSuppliers<typeof api> = {
			verify: () => ["", "auth"],
		};
		await expectRow(argumentCompletions(api, empties), "verify cookies ", [
			"verify cookies auth ",
			"verify cookies --force ",
			"verify cookies --help ",
		]);
	});

	test("an @-shaped committed argument reaches the callback's suppliers", async () => {
		const complete = argumentCompletions(api, apiSuppliers([], []));
		// pi's applyCompletion classifies the @-prefixed prefix as a file
		// attachment and appends its own separator space after item.value,
		// doubling the helper's trailing space; that append is pi's runtime
		// behavior, so the helper's own values carry the normal single space.
		await expectRow(complete, "oauth @d ", [
			"oauth @d read ",
			"oauth @d write ",
			"oauth @d --status ",
			"oauth @d --refresh ",
			"oauth @d --revoke ",
			"oauth @d --code=",
			"oauth @d --redirect-uri=",
			"oauth @d --help ",
		]);
		// The token under the cursor starting with @ routes to pi's file
		// completion before the command-argument branch; the helper itself
		// keeps completing, handing the raw @-prefixed partial to the supplier.
		await expectRow(complete, "oauth @r", null);
	});

	test("a dead prefix or a supplier-less path yields no supplier candidates", async () => {
		// A committed flag token the bare rule rejects is dead: the unknown
		// arm is never consulted and the position keeps its spec vocabulary.
		const calls: string[] = [];
		const complete = argumentCompletions(api, {
			unknown: (partial: string) => {
				calls.push(partial);
				return ["tune"];
			},
		});
		await expectRow(complete, "--status ", ["--status --help "]);
		// No key for the helpers path: the slot completes nothing, and the
		// position keeps its spec vocabulary.
		await expectRow(complete, "helpers ", ["helpers --help "]);
		expect(calls).toEqual([]);
	});

	test("committed flags stay live at the contested position the fallback owns", async () => {
		const plainSlots: CompletionSlot[] = [];
		const complete = argumentCompletions(api, apiSuppliers([], plainSlots));
		// The plain fallback accepts the committed flags, so the position is
		// live and its supplier answers the domain slot with the flags
		// verbatim — the line routes (`oauth --status d` runs).
		await expectRow(complete, "oauth --status ", [
			"oauth --status read ",
			"oauth --status write ",
			"oauth --status --help ",
		]);
		// The committed word keeps the line live to the leaf, flags carried.
		await expectRow(complete, "oauth --status d ", [
			"oauth --status d read ",
			"oauth --status d write ",
			"oauth --status d --status ",
			"oauth --status d --refresh ",
			"oauth --status d --revoke ",
			"oauth --status d --code=",
			"oauth --status d --redirect-uri=",
			"oauth --status d --help ",
		]);
		// Position 0 is contested (no slot identity); position 1 is the grant
		// slot, named.
		expect(plainSlots).toEqual([
			{ position: 0, words: [], flags: ["--status"] },
			{ position: 1, words: ["d"], flags: ["--status"], name: "grant" },
		]);
		// A selector whose claimer rejects the committed flags is not offered:
		// committing it would hand the router a dead line.
		await expectRow(complete, "oauth --status i", null);
	});
});

describe("argumentCompletions: twoglyph with a supplier", () => {
	const complete = argumentCompletions(twoglyph, {
		xx: () => ["brush"],
	});

	test("mid-glyph the supplier is never consulted; the complete glyph goes live", async () => {
		const rows: Array<[string, string[] | null]> = [
			["", ["xx", "xray ", "--help "]],
			// Mid-glyph: the glyph completes beside any other x-prefixed
			// candidate, and the subject list never appears.
			["x", ["xx", "xray "]],
			// At the complete glyph the supplier sees the stripped partial.
			["xx", ["xxbrush "]],
			// A space after the bare glyph is an incomplete glyph: dead, supplier
			// or not.
			["xx ", ["xx --help "]],
			// A dead committed flag keeps the glyph slot shut too.
			["--x x", null],
		];
		for (const [prefix, expected] of rows) {
			await expectRow(complete, prefix, expected);
		}
	});

	test("a supplier `--` word under the glyph stays addressable", async () => {
		// The glyph re-adds before the `--` drop: "+--quartz" classifies as a
		// word, so the subject value survives.
		const complete = argumentCompletions(twoglyph, {
			xx: () => ["brush", "--quartz"],
		});
		await expectRow(complete, "xx", ["xxbrush ", "xx--quartz "]);
	});
});

// The liveness property lives on `sweepLiveness`; run over the /api grammar
// with suppliers so it cannot pass vacuously.
describe("argument completions: liveness property", () => {
	test("/api with suppliers: every offered whole-word line routes or awaits a word, quoted ones included", async () => {
		const suppliers: CompletionSuppliers<typeof api> = {
			verify: (partial, slot) =>
				slot.position === 0
					? ["cookies", "my dom", "telemetry"].filter((d) =>
							d.startsWith(partial),
						)
					: (DOMAINS[slot.words[0] ?? ""] ?? []).filter((g) =>
							g.startsWith(partial),
						),
			"oauth/plain": (partial) =>
				["read", "write"].filter((g) => g.startsWith(partial)),
			// Passes through unfiltered: "tune" matches nothing yet routes.
			unknown: () => ["tune"],
		};
		const reachable = await sweepLiveness(api, suppliers);
		expect(reachable.has("verify cookies auth")).toBe(true);
		// A whitespace candidate commits as its quoted form and routes.
		expect(reachable.has('verify "my dom"')).toBe(true);
		// The plain arm's domain slot is free-form, so the supplier's own
		// words are what commits — filling both positionals.
		expect(reachable.has("oauth read write")).toBe(true);
		expect(reachable.has("tune")).toBe(true);
		// The spec's own candidates stay live too — suppliers only add, so
		// this walk covers the no-supplier one as well.
		expect(reachable.has("on")).toBe(true);
		expect(reachable.has("secrets --delete")).toBe(true);
	});
});

describe("argumentCompletions: the pi contract, type-pinned", () => {
	test("the callback is exactly the promise-returning shape pi splices", () => {
		const complete = argumentCompletions(api);
		expectTypeOf(complete).toEqualTypeOf<
			(prefix: string) => Promise<AutocompleteItem[] | null>
		>();
		// Supplied or not, the return type is the same promise-returning one —
		// a sync return would strand async suppliers.
		const supplied = argumentCompletions(api, {});
		expectTypeOf(supplied).toEqualTypeOf<
			(prefix: string) => Promise<AutocompleteItem[] | null>
		>();
	});
});

// ---------------------------------------------------------------------------
// Consumer grammar mirrors: the choice declared as the match. Sources:
//
// - `/web` from pi-lean-portal `browser-toggle.ts` — the
//   `<on | off | learn>` toggle ladder, every option a fixed word, the choice
//   declared as the match. pi-lean-host `api-toggle.ts`'s ladder is the same
//   shape (command name and summary prose aside), so one fixture covers both.
// - `/web profile` from pi-lean-portal `browser-profile.ts` — the
//   `<create | clear | delete> <name>` mutators and the
//   `<clear-all | prune> [--confirm]` bulk pair, fixed options sharing the
//   grammar after the choice ("clear" and "clear-all" the reachable prefix
//   pair the fixed-word equality claiming leaves alone).
// - `/tbox focus` from pi-tbox `index.ts` (FOCUS_USAGE) — fixed words beside
//   a free option and a glyph option in one choice slot.
// - the `/tbox` root merge from pi-tbox `index.ts` —
//   `<<all | <group> | +<toolset>> [on | off]>`, the free option taking the
//   fallback's seat.
// - `/kb` from gnubrain `kbCommand.ts` — the `<name> on|off` / `all on|off`
//   merge into `<<all | <name>> on | off>`.
// ---------------------------------------------------------------------------

const webLadder = defineCommand({
	name: "web",
	rules: [
		{
			id: "toggle",
			match: {
				kind: "choice",
				label: "toggle",
				options: ["on", "off", "learn"],
			},
			summary: "toggle the web toolset (learn adds web-learn)",
		},
		{
			id: "status",
			match: { kind: "words", word: "status" },
			summary: "print the web toolset state",
		},
		{
			id: "home",
			match: { kind: "bare" },
			summary: "print the web toolset state",
		},
	],
});

describe("fixture /web toggle ladder: routes and help", () => {
	test("each fixed option claims the first token and runs with it at args 0", () => {
		for (const verb of ["on", "off", "learn"]) {
			const r = asRun(route(webLadder, verb));
			expect(r.path).toBe("toggle");
			expect(r.args).toEqual([verb]);
		}
	});

	test("a value no option claims leaves the rule unclaimed and the level answers", () => {
		const r = asError(route(webLadder, "browse"));
		expect(r.reason).toBe("unknown-input");
		expect(r.path).toBe("");
	});

	test("over-supply is the arity refusal at the rule", () => {
		expect(asError(route(webLadder, "on extra")).reason).toBe("arity");
	});

	test("the sibling selector and the bare rule still route", () => {
		expect(asRun(route(webLadder, "status")).path).toBe("status");
		expect(asRun(route(webLadder, "")).path).toBe("home");
	});

	test("help renders the merged forms", () => {
		expect(usageLine(webLadder)).toBe(
			"Usage: /web <on | off | learn> | status",
		);
		expect(usageLine(webLadder, "toggle")).toBe(
			"Usage: /web <on | off | learn>",
		);
		expect(pointer(webLadder, "toggle")).toBe("See: /web --help.");
		// The match choice's `label` heads the block; the token selects.
		expect(helpText(webLadder, "toggle")).toBe(
			[
				"toggle — toggle the web toolset (learn adds web-learn)",
				"  /web <on | off | learn>",
				"",
				DEFAULT_FOOTER,
			].join("\n"),
		);
	});

	test("the contested position offers the fixed words beside the sibling selector", async () => {
		const complete = argumentCompletions(webLadder);
		await expectRow(complete, "", [
			"on ",
			"off ",
			"learn ",
			"status ",
			"--help ",
		]);
		await expectRow(complete, "l", ["learn "]);
		await sweepLiveness(webLadder);
	});
});

const profileGroup = defineGroup({
	rules: [
		{
			id: "list",
			match: { kind: "words", word: "list" },
			summary: "list saved profiles",
		},
		{
			id: "mutate",
			match: {
				kind: "choice",
				label: "mutate",
				options: ["create", "clear", "delete"],
			},
			slots: [{ kind: "word", name: "name" }],
			summary: "create, clear or delete a profile by name",
		},
		{
			id: "bulk",
			match: { kind: "choice", label: "bulk", options: ["clear-all", "prune"] },
			flags: [
				{
					kind: "bool",
					name: "confirm",
					description: "confirm without prompting",
				},
			],
			summary: "bulk removal (--confirm confirms)",
		},
		{
			id: "home",
			match: { kind: "bare" },
			summary: "print the conversation default profile",
		},
	],
});

const webProfile = defineCommand({
	name: "web",
	rules: [
		{
			id: "toggle",
			match: {
				kind: "choice",
				label: "toggle",
				options: ["on", "off", "learn"],
			},
		},
		{
			id: "profile",
			match: { kind: "words", word: "profile" },
			sub: profileGroup,
		},
	],
});

describe("fixture /web profile: the mutator and bulk match choices", () => {
	test("the mutator choice shares the grammar after the choice", () => {
		const r = asRun(route(webProfile, "profile create p1"));
		expect(r.path).toBe("profile/mutate");
		expect(r.args).toEqual(["create", "p1"]);
		expect(asRun(route(webProfile, "profile clear p1")).args).toEqual([
			"clear",
			"p1",
		]);
	});

	test("the bulk pair carries its own flag surface", () => {
		const r = asRun(route(webProfile, "profile clear-all --confirm"));
		expect(r.path).toBe("profile/bulk");
		expect(r.args).toEqual(["clear-all"]);
		expect(r.flags.get("confirm")).toBe(true);
		// The flag belongs to the bulk rule alone: the mutator refuses it.
		expect(
			asError(route(webProfile, "profile clear p1 --confirm")).reason,
		).toBe("unknown-flag");
	});

	test("the unfilled name and the over-supply refuse at the mutator", () => {
		expect(asError(route(webProfile, "profile create")).reason).toBe("missing");
		expect(asError(route(webProfile, "profile clear-all extra")).reason).toBe(
			"arity",
		);
	});

	test("clear and clear-all stay reachable as the prefix pair fixed-word equality leaves alone", () => {
		expect(asRun(route(webProfile, "profile clear p1")).path).toBe(
			"profile/mutate",
		);
		expect(asRun(route(webProfile, "profile clear-all")).path).toBe(
			"profile/bulk",
		);
	});

	test("the contested position offers both choices' fixed words in declaration order", async () => {
		const complete = argumentCompletions(webProfile);
		await expectRow(complete, "profile ", [
			"profile list ",
			"profile create ",
			"profile clear ",
			"profile delete ",
			"profile clear-all ",
			"profile prune ",
			"profile --help ",
		]);
	});

	test("help renders the merged forms", () => {
		expect(usageLine(webProfile, "profile/mutate")).toBe(
			"Usage: /web profile <create | clear | delete> <name>",
		);
		expect(usageLine(webProfile, "profile/bulk")).toBe(
			"Usage: /web profile <clear-all | prune>",
		);
		// The choice matches head their blocks by the declared `label`; the
		// form line states the words the reader types.
		expect(helpText(webProfile, "profile")).toContain(
			"mutate — create, clear or delete a profile by name\n  /web profile <create | clear | delete> <name>",
		);
		expect(helpText(webProfile, "profile")).toContain(
			"bulk — bulk removal (--confirm confirms)\n  /web profile <clear-all | prune>\n  Flags:\n    --confirm — confirm without prompting",
		);
	});

	test("every offered whole-word line routes or awaits a word", async () => {
		await sweepLiveness(webProfile);
	});
});

const tboxFocus = defineCommand({
	name: "tbox",
	rules: [
		{
			id: "focus",
			match: { kind: "words", word: "focus" },
			slots: [
				{
					kind: "choice",
					options: [
						{ kind: "free", name: "group" },
						{ kind: "glyph", glyph: "+", name: "toolset" },
						"off",
						"release",
					],
				},
			],
			summary: "focus on a group or toolset, or exit focus",
		},
	],
});

describe("fixture /tbox focus: fixed words beside the free and glyph options", () => {
	test("each option fills as typed, the fixed words included", () => {
		expect(asRun(route(tboxFocus, "focus web")).args).toEqual(["web"]);
		expect(asRun(route(tboxFocus, "focus +paint")).args).toEqual(["+paint"]);
		expect(asRun(route(tboxFocus, "focus off")).args).toEqual(["off"]);
		expect(asRun(route(tboxFocus, "focus release")).args).toEqual(["release"]);
	});

	test("the unfilled choice is the missing refusal", () => {
		expect(asError(route(tboxFocus, "focus")).reason).toBe("missing");
	});

	test("the fixed words are reserved tree-wide, the free value still data", () => {
		// A group literally named like the rule's selector word is refused as
		// data — the free option is the only one that could fill it.
		expect(asError(route(tboxFocus, "focus focus")).reason).toBe("reserved");
	});

	test("the popup offers the fixed words and the bare glyph beside the supplier's values", async () => {
		const complete = argumentCompletions(tboxFocus, {
			focus: (partial, slot) =>
				(slot.option === "toolset"
					? ["paint", "shell"]
					: ["web", "api"]
				).filter((w) => w.startsWith(partial)),
		});
		await expectRow(complete, "focus ", [
			"focus +",
			"focus off ",
			"focus release ",
			"focus web ",
			"focus api ",
			"focus +paint ",
			"focus +shell ",
			"focus --help ",
		]);
		await expectRow(complete, "focus +p", ["focus +paint "]);
		await sweepLiveness(tboxFocus, {
			focus: (partial, slot) =>
				(slot.option === "toolset"
					? ["paint", "shell"]
					: ["web", "api"]
				).filter((w) => w.startsWith(partial)),
		});
	});

	test("help renders the merged form", () => {
		expect(usageLine(tboxFocus, "focus")).toBe(
			"Usage: /tbox focus <<group> | +<toolset> | off | release>",
		);
	});
});

const tboxRoot = defineCommand({
	name: "tbox",
	rules: [
		{
			id: "sync",
			match: { kind: "words", word: "sync" },
			summary: "align the live tool set with declared toolset state",
		},
		{
			id: "unit",
			match: {
				kind: "choice",
				label: "unit",
				options: [
					"all",
					{ kind: "free", name: "group" },
					{ kind: "glyph", glyph: "+", name: "toolset" },
				],
			},
			slots: [{ kind: "choice", options: ["on", "off"], optional: true }],
			summary: "enable or disable all toolsets, a group, or one toolset",
		},
		{ id: "home", match: { kind: "bare" }, summary: "print toolset state" },
	],
});

describe("fixture /tbox root merge: the three arms as one choice", () => {
	test("the free option takes the fallback's seat, the fixed and glyph options claim theirs", () => {
		expect(asRun(route(tboxRoot, "all")).args).toEqual(["all"]);
		expect(asRun(route(tboxRoot, "all on")).args).toEqual(["all", "on"]);
		expect(asRun(route(tboxRoot, "+paint off")).args).toEqual([
			"+paint",
			"off",
		]);
		expect(asRun(route(tboxRoot, "g1")).args).toEqual(["g1"]);
		// Bare entry is a run, not a refusal: the verb choice is optional and
		// the handler's classifier answers no verb at the absent args[1].
		expect(asRun(route(tboxRoot, "")).path).toBe("home");
	});

	test("the reserved fixed words refuse as free-fill data", () => {
		// "on" is the verb choice's fixed word — tree-reserved — so a group
		// named "on" is data the free option cannot take.
		expect(asError(route(tboxRoot, "on")).reason).toBe("reserved");
		expect(asError(route(tboxRoot, "on off")).reason).toBe("reserved");
	});

	test("a wrong verb at the declared choice slot is the enum refusal", () => {
		const r = asError(route(tboxRoot, "all bogus"));
		expect(r.reason).toBe("enum");
		expect(r.path).toBe("unit");
	});

	test("the rule declared before the free-carrying choice stays reachable", () => {
		expect(asRun(route(tboxRoot, "sync")).path).toBe("sync");
	});

	test("over-supply past the optional verb is the arity refusal", () => {
		expect(asError(route(tboxRoot, "all on extra")).reason).toBe("arity");
	});

	test("help renders the merged form", () => {
		expect(usageLine(tboxRoot, "unit")).toBe(
			"Usage: /tbox <all | <group> | +<toolset>> [on | off]",
		);
		// The choice match's `label` heads the rule's block.
		expect(helpText(tboxRoot, "unit").split("\n")[0]).toBe(
			"unit — enable or disable all toolsets, a group, or one toolset",
		);
	});

	test("the contested position offers the merged arms beside the sibling selector", async () => {
		const complete = argumentCompletions(tboxRoot, {
			unit: (partial, slot) =>
				(slot.option === "toolset" ? ["paint", "shell"] : ["g1", "g2"]).filter(
					(w) => w.startsWith(partial),
				),
		});
		await expectRow(complete, "", [
			"sync ",
			"all ",
			"+",
			"g1 ",
			"g2 ",
			"+paint ",
			"+shell ",
			"--help ",
		]);
		// The verb choice's fixed words offer at the choice's own position.
		await expectRow(complete, "all ", ["all on ", "all off ", "all --help "]);
		// The mid-glyph partial is the toolset option alone.
		await expectRow(complete, "+p", ["+paint "]);
	});

	test("every offered whole-word line routes or awaits a word", async () => {
		await sweepLiveness(tboxRoot, {
			unit: (partial, slot) =>
				(slot.option === "toolset" ? ["paint", "shell"] : ["g1", "g2"]).filter(
					(w) => w.startsWith(partial),
				),
		});
	});
});

const kbMerge = defineCommand({
	name: "kb",
	rules: [
		{
			id: "tools",
			match: { kind: "words", word: "tools" },
			slots: [
				{ kind: "choice", options: ["read", "write", "off"], optional: true },
			],
			summary: "print or set the tool state",
		},
		{
			id: "toggle",
			match: {
				kind: "choice",
				label: "toggle",
				options: ["all", { kind: "free", name: "name" }],
			},
			slots: [{ kind: "choice", options: ["on", "off"] }],
			summary: "toggle a KB or the whole valid set",
		},
		{ id: "home", match: { kind: "bare" }, summary: "print the KB scope" },
	],
});

describe("fixture /kb: the <name> on|off and all on|off merge", () => {
	test("the merged toggle routes all three arms", () => {
		expect(asRun(route(kbMerge, "all on")).args).toEqual(["all", "on"]);
		expect(asRun(route(kbMerge, "mykb off")).args).toEqual(["mykb", "off"]);
		// The verb is required: the bare first token alone stops short.
		expect(asError(route(kbMerge, "mykb")).reason).toBe("missing");
		expect(asRun(route(kbMerge, "")).path).toBe("home");
	});

	test("a configured KB named like a reserved word is refused as data", () => {
		// "read" is the tools choice's fixed word — tree-reserved — so the
		// free name option cannot take it. The documented breaking limit: a
		// name the consumer's data was never gated on now draws the refusal.
		const r = asError(route(kbMerge, "read on"));
		expect(r.reason).toBe("reserved");
		expect(asError(route(kbMerge, "on")).reason).toBe("reserved");
	});

	test("the tools arm keeps its own choice slot", () => {
		expect(asRun(route(kbMerge, "tools")).args).toEqual([]);
		expect(asRun(route(kbMerge, "tools read")).args).toEqual(["read"]);
		expect(asError(route(kbMerge, "tools bogus")).reason).toBe("enum");
	});

	test("the contested position offers the selector and the merged toggle's arms", async () => {
		const complete = argumentCompletions(kbMerge, {
			toggle: (partial) =>
				["alpha", "tools", "all"].filter((w) => w.startsWith(partial)),
		});
		// The supplier's "tools" and "all" drop — claimed by the earlier
		// selector's word and the toggle choice's own fixed word.
		await expectRow(complete, "", ["tools ", "all ", "alpha ", "--help "]);
		await expectRow(complete, "all ", ["all on ", "all off ", "all --help "]);
	});

	test("help renders the merged form", () => {
		expect(usageLine(kbMerge, "toggle")).toBe(
			"Usage: /kb <all | <name>> <on | off>",
		);
		// The choice match's `label` heads the rule's block.
		expect(helpText(kbMerge, "toggle").split("\n")[0]).toBe(
			"toggle — toggle a KB or the whole valid set",
		);
	});

	test("every offered whole-word line routes or awaits a word", async () => {
		await sweepLiveness(kbMerge, {
			toggle: (partial) =>
				["alpha", "beta"].filter((w) => w.startsWith(partial)),
		});
	});
});
