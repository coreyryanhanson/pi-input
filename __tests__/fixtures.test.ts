/**
 * Migration sketches and cross-family scenario fixtures: the consumer grammars
 * are sketched as specs and asserted against the actual routes and help output
 * so their structural and completion wiring stays pinned until each consumer
 * migrates. Sources:
 *
 * - `/api` sketch from pi-lean-host `core/api-toggle.ts`,
 *   `core/secrets-command.ts`, `core/verify-command.ts`,
 *   `core/delete-command.ts` and `core/oauth-command.ts`, plus the migration
 *   plan's family shapes. The `--code`/`--redirect-uri` names the plain arm
 *   and `init` share are the stress case for per-rule flag resolution.
 * - `/web` sketch from pi-lean-portal (the toggle ladder, `profile`).
 * - `/kb` sketch from gnubrain (the merged toggle arms).
 *
 * Engine fixtures live in `specs.ts` and are exercised by the completion
 * suites; the sketches and scenario fixtures below pin consumer-shaped
 * grammars.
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
	fixed,
	free,
	helpText,
	pointer,
	renderRoute,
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
	expectRows,
	sweepOffers,
	valuesOf,
} from "./helpers.ts";

type RunRoute = Partial<Extract<Route, { kind: "run" }>>;
type ErrRoute = Partial<Extract<Route, { kind: "error" }>>;

const INIT_FLAGS = [
	["grant", "the grant type"],
	["token-url", "the OAuth token endpoint"],
	["authorize-url", "the OAuth authorize endpoint"],
	["client-id", "the OAuth client id"],
	["client-secret", "the OAuth client secret"],
	["scopes", "the requested scopes"],
	["token-endpoint-auth-method", "the token endpoint auth method"],
	["redirect-uri", "the OAuth redirect URI"],
	["authorize-params", "extra authorize parameters"],
	["code", "the authorization code"],
] as const;
const INIT_FLAG_LINES = INIT_FLAGS.map(
	([name, description]) => `    --${name}=<value> — ${description}`,
);

// ---------------------------------------------------------------------------
// /api — host migration sketch
// ---------------------------------------------------------------------------

// oauth-command.ts: bare /api oauth lists the token store; init carries the
// ten INIT_FLAG_NAMES value flags; the plain arm's fallback takes
// <domain> [grant] (the grant qualifier is a second positional) with
// --status/--refresh/--revoke bools and --code/--redirect-uri values.
const oauth = defineGroup({
	rules: [
		{
			id: "home",
			match: { kind: "bare" },
			summary: "manage OAuth tokens",
		},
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
		{
			id: "home",
			match: { kind: "bare" },
			summary: "show bootstrap usage",
		},
		{
			id: "oauth",
			match: { kind: "words", word: "oauth" },
			slots: [
				{ kind: "word", name: "domain" },
				{ kind: "word", name: "spec" },
			],
			summary: "bootstrap oauth with a domain and spec",
		},
		{
			id: "unknown-mode",
			match: { kind: "fallback" },
			slots: [{ kind: "word", name: "mode" }],
			summary: "bootstrap another mode",
		},
	],
});

// api-toggle.ts: measured arities — on/off/learn/status zero-arity
// (NO_ARG_SUBS), helpers [<domain>] (helpers-command.ts), secrets
// [<domain>] [<name>] with --delete (secrets-command.ts), verify <domain>
// [<guide>] with --force (verify-command.ts), delete <domain> [<guide>]
// (delete-command.ts); the default arm is a declared terminal fallback
// (api-toggle.ts).
const api = defineCommand({
	name: "api",
	rules: [
		{
			id: "home",
			match: { kind: "bare" },
			summary: "manage API tools",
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
			slots: [{ kind: "word", name: "domain", optional: true }],
			summary: "list local helpers",
		},
		{
			id: "secrets",
			match: { kind: "words", word: "secrets" },
			slots: [
				{ kind: "word", name: "domain", optional: true },
				{ kind: "word", name: "name", optional: true },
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
			summary: "handle unknown API subcommands",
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

	test("secrets: optional slots with --delete", () => {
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
		const r = asError(route(api, "verify secrets"));
		expect(r.reason).toBe("reserved");
		expect(r.path).toBe("");
		expect(renderRoute(api, r)).toBe(
			"Unknown input for /api. See: /api --help.",
		);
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
		expect(renderRoute(api, eq)).toBe(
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
		expect(renderRoute(api, asError(route(api, "oauth --code")))).toBe(
			"Unknown flag --code. See: /api oauth --help.",
		);
		// init --status stays generic too: the only other declarer of status is
		// the plain fallback, which is never enumerated.
		expect(renderRoute(api, asError(route(api, "oauth init d --status")))).toBe(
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
				"manage OAuth tokens",
				"  /api oauth",
				"",
				"guide-less bootstrap (no oauth2 guide needed)",
				"  /api oauth init <domain>",
				"  Flags:",
				...INIT_FLAG_LINES,
				"",
				"mint a token and stamp the token store",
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
		// The fallback block heads by its summary.
		expect(helpText(api, "bootstrap")).toBe(
			[
				"show bootstrap usage",
				"  /api bootstrap",
				"",
				"bootstrap oauth with a domain and spec",
				"  /api bootstrap oauth <domain> <spec>",
				"",
				"bootstrap another mode",
				"  /api bootstrap <mode>",
				"",
				DEFAULT_FOOTER,
			].join("\n"),
		);
		expect(helpText(api, "verify")).toBe(
			[
				"verify a guide's ops against its live API (stamps verified)",
				"  /api verify <domain> [<guide>]",
				"  Flags:",
				"    --force — skip the confirmation prompt",
				"",
				DEFAULT_FOOTER,
			].join("\n"),
		);
		expect(helpText(api, "oauth/init")).toBe(
			[
				"guide-less bootstrap (no oauth2 guide needed)",
				"Interactive (TUI) users get a wizard; headless callers pass flags.",
				"auth-code completion (headless two-call): re-run with the same",
				"flags plus --code=<redirect-url-or-code>.",
				"",
				"  /api oauth init <domain>",
				"  Flags:",
				...INIT_FLAG_LINES,
				"",
				DEFAULT_FOOTER,
			].join("\n"),
		);
		// --delete renders in the flag sections, not the usage line.
		expect(usageLine(api, "secrets")).toBe(
			"Usage: /api secrets [<domain>] [<name>]",
		);
	});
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
		await expectRows(complete, rows);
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
			...INIT_FLAGS.map(([name]) => `oauth init --${name}=`),
			"oauth init --help ",
		];
		// The domain positional rides in front of every candidate unchanged;
		// no flag name contains "init ", so the substitution is exact.
		const withDomain = bareFlags.map((value) =>
			value.replace("oauth init ", "oauth init d "),
		);
		const rows: Array<[string, string[] | null]> = [
			["oauth init ", bareFlags],
			["oauth init d ", withDomain],
			["oauth init d --g", ["oauth init d --grant="]],
			// Once the `=` is typed the candidate equals the partial and leaves
			// the token open, so accepting it would be a no-op.
			["oauth init d --grant=", null],
			["oauth init d --grant=authorization_code", null],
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
		await expectRows(complete, rows);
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
		await expectRows(complete, rows);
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
		await expectRows(complete, rows);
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
		await expectRows(complete, rows);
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
		await expectRows(complete, rows);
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
		await expectRows(complete, rows);
		const items = await complete('secrets "--d');
		expect(items?.map((item) => item.label)).toEqual(["--delete"]);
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
	const verifyPool = (
		partial: string,
		slot: CompletionSlot,
	): readonly string[] => {
		const pool =
			slot.position === 0
				? Object.keys(DOMAINS)
				: (DOMAINS[slot.words[0] ?? ""] ?? []);
		return pool.filter((guide) => guide.startsWith(partial));
	};
	function apiSuppliers(
		verifySlots: CompletionSlot[],
		plainSlots: CompletionSlot[],
	): CompletionSuppliers<typeof api> {
		return {
			verify: (partial, slot) => {
				verifySlots.push(slot);
				return verifyPool(partial, slot);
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
		await expectRows(complete, rows);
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
			// Every call carries its declared word slot's name: the contested
			// fallback starts at slot 0 (domain), and the leaf calls sit at grant.
			{ position: 0, words: [], flags: [], name: "domain" },
			{ position: 1, words: ["d"], flags: [], name: "grant" },
			{ position: 1, words: ["d"], flags: ["--code=x"], name: "grant" },
		]);
	});

	test("a Promise-returning supplier awaits to its sync twin", async () => {
		const sync = argumentCompletions(api, apiSuppliers([], []));
		const asyncApiSuppliers: CompletionSuppliers<typeof api> = {
			...apiSuppliers([], []),
			verify: async (partial, slot) => verifyPool(partial, slot),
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
		// Position 0 names the fallback's domain slot; position 1 names grant.
		expect(plainSlots).toEqual([
			{ position: 0, words: [], flags: ["--status"], name: "domain" },
			{ position: 1, words: ["d"], flags: ["--status"], name: "grant" },
		]);
		// A selector whose claimer rejects the committed flags is not offered:
		// committing it would hand the router a dead line.
		await expectRow(complete, "oauth --status i", null);
	});
});

// The offer invariant over the /api grammar with its real suppliers, so it
// cannot pass vacuously: per-path vocabularies, a whitespace value committing
// as its quoted form, and a supplier passing values through unfiltered.
describe("argument completions: offer invariant", () => {
	test("/api with suppliers: every offered value routes or awaits a word", async () => {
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
		const checked = await sweepOffers(api, suppliers, 8000);
		expect(checked).toBeGreaterThan(2000);
	}, 30_000);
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
// Migration sketches: the choice declared as the match. Sources are the PLAN
// sketches plus the pre-migration consumers:
//
// - `/web` sketch from pi-lean-portal `browser-toggle.ts` — the
//   `<on | off | learn>` toggle ladder, every option a fixed word, the choice
//   declared as the match.
// - `/web profile` sketch from pi-lean-portal `browser-profile.ts` — the
//   `<create | clear | delete> <name>` mutators and the
//   `<clear-all | prune> [--confirm]` bulk pair, fixed options sharing the
//   grammar after the choice ("clear" and "clear-all" the reachable prefix
//   pair the fixed-word equality claiming leaves alone).
// - `/kb` sketch from gnubrain `kbCommand.ts` — the `<name> on|off` /
//   `all on|off` merge into `<<all | <name>> on | off>`.
// ---------------------------------------------------------------------------

const webLadder = defineCommand({
	name: "web",
	rules: [
		{
			id: "toggle",
			match: {
				kind: "choice",
				options: [fixed("on"), fixed("off"), fixed("learn")],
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
		// The rule's summary heads the block; the token selects.
		expect(helpText(webLadder, "toggle")).toBe(
			[
				"toggle the web toolset (learn adds web-learn)",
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
				options: [fixed("create"), fixed("clear"), fixed("delete")],
			},
			slots: [{ kind: "word", name: "name" }],
			summary: "create, clear or delete a profile by name",
		},
		{
			id: "bulk",
			match: {
				kind: "choice",
				options: [fixed("clear-all"), fixed("prune")],
			},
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
				options: [fixed("on"), fixed("off"), fixed("learn")],
			},
			summary: "toggle the web toolset",
		},
		{
			id: "profile",
			match: { kind: "words", word: "profile" },
			sub: profileGroup,
			summary: "manage browser profiles",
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
		// The rules' summaries head their blocks; the form line states the
		// words the reader types.
		expect(helpText(webProfile, "profile")).toContain(
			"create, clear or delete a profile by name\n  /web profile <create | clear | delete> <name>",
		);
		expect(helpText(webProfile, "profile")).toContain(
			"bulk removal (--confirm confirms)\n  /web profile <clear-all | prune>\n  Flags:\n    --confirm — confirm without prompting",
		);
	});
});

const kbMerge = defineCommand({
	name: "kb",
	rules: [
		{
			id: "tools",
			match: { kind: "words", word: "tools" },
			slots: [
				{
					kind: "choice",
					options: [fixed("read"), fixed("write"), fixed("off")],
					optional: true,
				},
			],
			summary: "print or set the tool state",
		},
		{
			id: "toggle",
			match: {
				kind: "choice",
				options: [fixed("all"), free("name")],
			},
			slots: [
				{
					kind: "choice",
					options: [fixed("on"), fixed("off")],
				},
			],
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
		// free name option cannot take it as data.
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
		// The supplier's "tools" and "all" drop — claimed by a sibling selector's
		// word and the toggle choice's own fixed word.
		await expectRow(complete, "", ["tools ", "all ", "alpha ", "--help "]);
		await expectRow(complete, "all ", ["all on ", "all off ", "all --help "]);
	});

	test("help renders the merged form", () => {
		expect(usageLine(kbMerge, "toggle")).toBe(
			"Usage: /kb <all | <name>> <on | off>",
		);
		// The rule's summary heads its block.
		expect(helpText(kbMerge, "toggle").split("\n")[0]).toBe(
			"toggle a KB or the whole valid set",
		);
	});
});
