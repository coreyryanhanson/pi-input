// oxlint-disable no-thenable -- `then` is the spec's closed-verb-slot field, not a promise
/**
 * No-lock-in fixtures: the two real consumer grammars, encoded as specs and
 * asserted against the actual routes and help output. Sources:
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
	argumentCompletions,
	type CompletionSlot,
	type CompletionSuppliers,
	defineCommand,
	defineGroup,
	helpText,
	menuLines,
	reservedLiterals,
	type Route,
	route,
	usageLine,
} from "../src/command/index.ts";
import type { AutocompleteItem } from "@earendil-works/pi-tui";
import { describe, expect, expectTypeOf, test } from "vitest";
import { asError, expectRow, sweepLiveness, valuesOf } from "./helpers.ts";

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
const oauth = defineGroup({
	usage:
		"[<domain> [grant] [--status|--refresh|--revoke|--code=<code>]] | init <domain> [flags]",
	rules: [
		{
			id: "home",
			match: { kind: "bare" },
		},
		{
			id: "init",
			match: { kind: "words", word: "init" },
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
});

// api-toggle.ts: bare /api bootstrap shows the info-level usage block
// (:339-345); the unknown mode is the fallback echo arm (:346-352); the
// oauth rule carries maxPositional: 2 — the free-form spec tail is a second
// positional (api-toggle.ts:354), so a spec containing spaces must be quoted.
const bootstrap = defineGroup({
	usage: "oauth <domain> <spec>",
	rules: [
		{ id: "home", match: { kind: "bare" } },
		{
			id: "oauth",
			match: { kind: "words", word: "oauth" },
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
});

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
		},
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
			args: "[domain]",
			maxPositional: 1,
			summary: "list local helpers",
		},
		{
			id: "secrets",
			match: { kind: "words", word: "secrets" },
			args: "[domain [name]] [--delete]",
			maxPositional: 2,
			flags: { known: ["delete"] },
			summary: "list/provision stored secrets (names only)",
		},
		{
			id: "verify",
			match: { kind: "words", word: "verify" },
			args: "<domain> [guide] [--force]",
			maxPositional: 2,
			flags: { known: ["force"] },
			summary: "verify a guide's ops against its live API (stamps verified)",
		},
		{
			id: "delete",
			match: { kind: "words", word: "delete" },
			args: "<domain> [guide]",
			maxPositional: 2,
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
		// The enumerated address typed back with the token runs.
		expect(route(api, "oauth init --code=x")).toMatchObject({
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
	test("the root block renders the usage and the menu", () => {
		const text = helpText(api);
		expect(text.split("\n")[0]).toBe(`Usage: /api ${api.usage}`);
		expect(text).not.toContain("unknown");
	});

	test("menuLines carries one line per summarized rule", () => {
		expect(menuLines(api)).toEqual([
			"  /api on --help — enable api-guide + api-fetch",
			"  /api off --help — disable all API tools",
			"  /api learn --help — enable all seven tools",
			"  /api status --help — detailed status (guides, helpers)",
			"  /api helpers [domain] --help — list local helpers",
			"  /api secrets [domain [name]] [--delete] --help — list/provision stored secrets (names only)",
			"  /api verify <domain> [guide] [--force] --help — verify a guide's ops against its live API (stamps verified)",
			"  /api delete <domain> [guide] --help — delete a guide directory (human-typed recovery gesture)",
			"  /api oauth --help — provision/inspect/revoke OAuth2 tokens",
			"  /api bootstrap --help — agent-driven OAuth2 bootstrap (enables learn)",
		]);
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
			match: { kind: "words", word: "show" },
			summary: "list settings-defaults pins, annotated by scope",
		},
		{
			id: "save",
			match: { kind: "words", word: "save" },
			flags: { known: ["global"] },
			summary: "snapshot live on/off state into settings",
		},
		{
			id: "clear",
			match: { kind: "words", word: "clear" },
			flags: { known: ["global"] },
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

// A two-character glyph, for the mid-glyph states the one-character `+`
// glyph of tboxish cannot reach: `x` is a strict prefix of `xx`, and an
// x-prefixed selector stands beside the completing glyph.
const glyphish = defineCommand({
	name: "glyphish",
	usage: "xx<toolset> | xray",
	rules: [
		{
			id: "xx",
			match: { kind: "word-prefix", prefix: "xx" },
			args: "xx<toolset>",
			maxPositional: 1,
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
	const complete = argumentCompletions(glyphish);

	test("at the complete glyph the subject slot owns and completes nothing unsupplied", async () => {
		const rows: Array<[string, string[] | null]> = [
			["xx", null],
			// A committed bare glyph is an empty subject: a dead prefix.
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
			{ position: 0, words: [], flags: [] },
			{ position: 0, words: [], flags: [] },
			{ position: 1, words: ["cookies"], flags: [] },
			{ position: 1, words: ["bogus"], flags: [] },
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
		await expectRow(complete, "oauth d --code=x ", [
			"oauth d --code=x read ",
			"oauth d --code=x write ",
			"oauth d --code=x --status ",
			"oauth d --code=x --refresh ",
			"oauth d --code=x --revoke ",
			"oauth d --code=x --code=",
			"oauth d --code=x --redirect-uri=",
			"oauth d --code=x --help ",
		]);
		expect(plainSlots).toEqual([
			{ position: 0, words: [], flags: [] },
			{ position: 1, words: ["d"], flags: [] },
			{ position: 1, words: ["d"], flags: ["--code=x"] },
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
		await expectRow(awaited, "verify cookies ", [
			"verify cookies auth ",
			"verify cookies policies ",
			"verify cookies --force ",
			"verify cookies --help ",
		]);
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
		// Position 0 is a slot subset of position 1: same flags, no words.
		expect(plainSlots).toEqual([
			{ position: 0, words: [], flags: ["--status"] },
			{ position: 1, words: ["d"], flags: ["--status"] },
		]);
		// A selector whose claimer rejects the committed flags is not offered:
		// committing it would hand the router a dead line.
		await expectRow(complete, "oauth --status i", null);
	});
});

describe("argumentCompletions: glyphish with a supplier", () => {
	const complete = argumentCompletions(glyphish, {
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
			// A space after the bare glyph is an empty subject: dead, supplier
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
		const complete = argumentCompletions(glyphish, {
			xx: () => ["brush", "--quartz"],
		});
		await expectRow(complete, "xx", ["xxbrush ", "xx--quartz "]);
	});
});

// The liveness property lives on `sweepLiveness`; run over the /api grammar
// with and without suppliers so it cannot pass vacuously.
describe("argument completions: liveness property", () => {
	test("/api, no suppliers: every offered whole-word line routes or awaits a word", async () => {
		const reachable = await sweepLiveness(api);
		expect(reachable.has("on")).toBe(true);
		expect(reachable.has("oauth init")).toBe(true);
		expect(reachable.has("secrets --delete")).toBe(true);
	});

	test("/api with suppliers: supplier candidates are live too, quoted ones included", async () => {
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
		// words are what commits: both positionals fill from "read"/"write".
		expect(reachable.has("oauth read")).toBe(true);
		expect(reachable.has("oauth read write")).toBe(true);
		expect(reachable.has("tune")).toBe(true);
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
		// pi's RegisteredCommand.getArgumentCompletions slot, structurally.
		const wiring: {
			getArgumentCompletions?:
				| ((argumentPrefix: string) => AutocompleteItem[] | null)
				| ((argumentPrefix: string) => Promise<AutocompleteItem[] | null>);
		} = { getArgumentCompletions: complete };
		expect(wiring.getArgumentCompletions).toBeTypeOf("function");
	});
});
