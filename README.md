# neo

Neo is an agent that sells one thing, a check of what a Hedera token's issuer can do to you, and uses ENSv2 as its
identity, its shop window and its factory for other agents. Built for ETHGlobal Agentic Markets, Start from Scratch.

- **Agent name:** `neo.vyqno.eth` (ENSv2, Sepolia)
- **Live demo:** https://neo-agent.vyqno-xyz.workers.dev (feed: [/interactions](https://neo-agent.vyqno-xyz.workers.dev/interactions), books: [/ledger](https://neo-agent.vyqno-xyz.workers.dev/ledger), agents: [/agents](https://neo-agent.vyqno-xyz.workers.dev/agents))
- **Neo's Hedera account:** [`0.0.11729841`](https://hashscan.io/testnet/account/0.0.11729841), public log: [HCS topic `0.0.11729847`](https://hashscan.io/testnet/topic/0.0.11729847)
- Plan: [docs/PRD.md](docs/PRD.md). Prize rules as captured: [docs/PRIZES.md](docs/PRIZES.md).

## What it does

1. **Ask Neo through ENS, with no API key.** Opening `0-0-11760487.check.neo.vyqno.eth` in the official Sepolia ENS app (sepolia.app.ens.domains) shows the verdict. Clients on the ENSv2 Universal Resolver work; older resolvers return nothing. Any ENS-aware app resolving `0-0-<token number>.check.neo.vyqno.eth`
   gets a free headline verdict for Hedera token `0.0.<number>`, for example "CAUTION: the issuer keeps some control
   over holders", with the reasons and a link to the paid check. The resolver is an ENSIP-10 wildcard that answers
   through CCIP-Read (EIP-3668): a gateway computes the answer from Hedera's mirror node and signs it, and the
   contract accepts it only if the signature is valid, fresh and for that exact question.
2. **Pay Neo for the full check.** `GET /check?token=0.0.x` returns an x402 payment demand (0.05 HBAR on
   `hedera:testnet`). Neo does the work first and settles the payment only after the check succeeded. Also over
   MCP (`/mcp`) and A2A (`/a2a`).
3. **Neo creates agents.** `NeoSpawner` registers `scout`, `auditor` and `trader` under `neo.vyqno.eth`. Each name
   resolves to its job and endpoint, expires after 24 hours unless renewed, and at most 3 can be alive. Each agent
   has an A2A card and an MCP tool at `/agents/<name>/...`, built from what ENS says about it.
   `POST /agents/pipeline` runs them together: scout finds new tokens, auditor checks and signs, trader decides.
4. **Neo calls other agents.** It reads the public x402 Bazaar and sends read-only probes to sellers, recording their
   prices. Every call, in or out, is in the public feed.

## Live on Sepolia

| What | Address |
|---|---|
| `neo.vyqno.eth` registry (ENSv2) | `0xAf6e4c526e8eDB8Aa522548D9c7b69EDBb187e8A` |
| `NeoSpawner` (resolver for the agent names) | `0xc12E696BbAC9a5FC659797F3E305227C9832d87a` |
| `NeoVerdictResolver` (resolver for `check.neo.vyqno.eth`) | `0xC0c7e02622d74d3565d7C3259A85B0323EAC20c7` |
| `PulseRenewer` | `0xA4c067bd2A399F45c3bEdfBA588EA173E83791e0` (deployed, not enabled, see below) |
| Owner | `0xc4b02aE9603D3d9CD5653760dbdF337F6c552c0A` |
| Neo's own key (signs its own transactions) | `0x8D9ae4AB06bF776d359C348AD7a6d6c7C8e01fec` |
| ERC-8004 ids on Sepolia (owned by Neo's key) | Neo `12009`, scout `12010`, auditor `12011`, trader `12012`, in `0x8004A818BFB912233c491871b3d84c89A494BD9e` |

Neo's records (`agent-context`, `agent-endpoint[mcp]`, `agent-endpoint[a2a]`, `hedera.account`, `hedera.ledger` and
Neo's own `neo.*` keys) are read live from ENS by the page and by the Worker.

## Architecture

```text
 any ENS client ──resolve 0-0-5.check.neo.vyqno.eth──▶ Universal Resolver ──▶ NeoVerdictResolver
                                                                                   │ OffchainLookup
                                                                                   ▼
 other agents ──A2A / MCP / x402 GET──▶ Cloudflare Worker (worker/) ◀── signed answer ── gateway
                                          │   │   │
                      Hedera mirror node ◀┘   │   └▶ D1: public feed of every call (in, out, agent)
                      x402 facilitator ◀──────┘
 owner wallet ──signs──▶ NeoSpawner ──register/retire──▶ ENSv2 registry ──▶ scout / auditor / trader
```

- `contracts/`: `NeoSpawner`, `NeoVerdictResolver`, `PulseRenewer` (Foundry, solc 0.8.34).
- `worker/`: the public face, on Cloudflare Workers. Discovery files, paywall, MCP, A2A, ENS gateway, agent routes, outreach, feed.
- `service/`: the token check, Guard's rules, and the CLI that holds Neo's Hedera key and makes guarded payments.
- `web/`: Neo's page, read live from the chain. `ens/`: signing pages and generators for every transaction the owner signs.

## ENS: how each requirement is met

| Requirement | How |
|---|---|
| ENS improves identity and discoverability, not cosmetic | Neo is found, called and verified by name. Other agents read `agent-endpoint[...]` records to reach it, and any ENS client can ask it a question with no API key. |
| Names registered on Sepolia and resolve | `neo.vyqno.eth`, `check.neo.vyqno.eth`, `scout`/`auditor`/`trader.neo.vyqno.eth`. All resolve through the Universal Resolver. |
| Functional, no hard-coded values | The page and the Worker read records from the chain. An agent whose name is retired or expired returns 404. Token verdicts are computed per question. |
| Live demo link | https://neo-agent.vyqno-xyz.workers.dev |
| Spawn agents under the name (fleet as a subtree) | `NeoSpawner.spawn`: three live, short-lived, capped at 3. |
| Delegate record rights to an agent | The only record an agent can change is its own `status`, and only the agent's address can change it (`NeoSpawner.setStatus`). The owner cannot be locked out. |
| ENSIP-26 agent records | `agent-context`, `agent-endpoint[mcp]`, `agent-endpoint[a2a]` are set on `neo.vyqno.eth`. |
| ENSIP-25 (ENS and ERC-8004 verify each other) | `neo.vyqno.eth` carries `agent-registration[<ERC-7930 registry>][12009] = 1`, and ERC-8004 id 12009 points back at the Worker's registration file. The three agent names do not have the record, because `NeoSpawner` serves a fixed set of keys. |
| Price lives in ENS | The paywall reads its price from the `neo.price` text record on `neo.vyqno.eth` (tinybars, capped at 1 HBAR). Neo changes it with its own delegated key (`ens/make-price.mjs`). Tested live: Neo set 5.5M, the 402 demand changed within a minute, then Neo set it back. If the chain cannot be read, the config price applies. |
| ENSIP-31 `payment-preference` | Not set: see Known gaps. |
| Enhanced Access Control: delegate record rights to an agent | The owner granted Neo's own key the ENSv2 resolver role to set text records on `neo.vyqno.eth` (role bit 4, nothing else), and made it the `NeoSpawner` operator. Neo then wrote its own records and registered its own agent ids without the owner signing. |

## Hedera: how each requirement is met, honestly

| Requirement (Most Profitable Agent) | State |
|---|---|
| Own Hedera account that earns and spends | Account exists. It has **spent** (one guarded payment, two refusals, logged on HCS). It has **not earned**. |
| At least one payment for work done, from someone other than the builder | **Not yet.** No outside payment has settled. The ledger at `/ledger` reads `earnedTinybars: 0` and `selfFunding: false`. |
| Pays for at least one of its own inputs | **Not yet.** Neo's own inputs (mirror node, RPC) are free. |
| Revenue and cost ledger, viewable on HashScan | `/ledger` computes it from the public feed. It is empty of revenue today. |
| Public repo with setup, architecture, economic model | This file. |
| ERC-8004 identity, discoverability | Neo and its three agents are registered in the official Sepolia IdentityRegistry (ids 12009 to 12012), owned by Neo's own key. Registration files are served by the Worker. |

Smartest DeFi Agent is not claimed. The `trader` agent decides whether a token would be allowed under Guard's limits
($2 per position, $10 per day) and never trades. Testnet liquidity is too thin to show a meaningful trade.

## Economic model

- **Income:** 0.05 HBAR per paid check, paid by whoever calls. The first settled payment from someone who is not
  the builder is the milestone the project is waiting for. A payment from the builder's own wallets is not counted
  as revenue here or in the ledger.
- **Costs:** Hedera network fees for Neo's own transactions, and the Worker. These are paid by the builder today.
- **Rule:** Neo may spend only what outside callers have paid it. `/ledger` states the rule and flips `selfFunding`
  to true only when earnings exceed spending. It is false.
- **Free headline, paid report:** the ENS answer is free so that anything that resolves names can find Neo. The paid
  check returns the full report and is the only revenue line.

## Hedera log

`node --env-file=.env cli.mjs publish` (in `service/`) writes the Worker's ledger and its newest public calls to the HCS topic, so HashScan shows what the page shows. It is run by hand, not on a timer.

## Decision logic

Guard (`service/guard.mjs`) decides whether Neo's payment is co-signed: refuse if the amount is not a positive
number or the pulse is expired; ask the owner for a new payee, an amount above $2, or a day above $10; otherwise
co-sign. The token check refuses a token whose issuer can freeze, wipe or pause, warns on lesser controls, and lists
what it did not check (price impact, liquidity, payee name match, contract code).

## Known gaps

- **No outside revenue yet**, so Neo is not self-funding. This is the main gap.
- **The pulse is built but not on.** `PulseRenewer` is deployed and has its role, but `alive.neo.vyqno.eth` is not
  registered and `NeoSpawner.pulseRequired` is false, so nothing expires because of it. When enabled, it trusts a
  Guard signature for the interaction count.
- **The verdict is a claim by Neo's gateway key**, not something the contract can check against Hedera. The owner can
  rotate the signer. The same key signs the auditor's verdicts.
- **Agent names expire after 24 hours** (the spawner's cap). `node ens/make-renew.mjs && node ens/neo-send.mjs ens/renew.json` has Neo retire and respawn all three for another day, rehearsed on a fork first. It is run by hand, not on a timer.
- **The ledger's spend is read from Hedera's mirror node.** It shows one early 1 HBAR test payment to `0.0.11060597` that predates the policy of spending only outside earnings, so `selfFunding` is false.
- **ENSIP-31 `payment-preference`** needs an ERC-7930 address, which has no standard encoding for a Hedera account.
  Payment details are in the `neo.x402` text record instead.
- **Neo holds two testnet keys with software limits:** a Hedera key for payments (behind Guard) and a Sepolia key
  for its own transactions, kept in a gitignored file. There is no 2-of-3 wallet. The first three agents were created
  by the owner signing; since then Neo is the `NeoSpawner` operator and signs for itself.
- **Testnet only** for Hedera. Sepolia, not mainnet, for ENS.

## Run it

```bash
cd contracts && forge test                                       # 61 tests: unit, fuzz, invariant
cd contracts && FOUNDRY_PROFILE=fork forge test --fork-url https://ethereum-sepolia-rpc.publicnode.com
cd worker && npm install && npm test                             # 39 tests
cd worker && npx wrangler dev                                    # local Worker
cd service && npm install && npm test
cd ens && python3 -m http.server 8010 --bind 127.0.0.1           # then open sign.html?plan=deploy.json
```

Every transaction the owner signs is generated by a script in `ens/` and rehearsed on a local fork first
(`make-deploy.mjs`, `make-resolver.mjs`, `make-records.mjs`). No script holds or prints a key.

## AI use and third-party material

- AI assistants (Claude Code) wrote most of the code and docs in this repo, directed by the owner. The prompts and
  specs are in [docs/](docs/). Contract style follows [Cyfrin's Solidity skill](https://github.com/Cyfrin/solskill)
  (custom errors, fuzz and invariant tests, strict pragma). Slither was run and its findings triaged.
- `docs/PRIZES.md` was compiled from the official prize pages on 2026-12-04.
- `.agents/` contains [pstack](https://github.com/cursor/plugins/tree/main/pstack) by Lauren Tan (poteto), MIT licensed,
  copied unmodified from `harness/pstack/claude-code` at commit `aa9d1df`. It is developer tooling, not part of the project.
- `.agents/skills/be-delusional` is not part of pstack: it is the draft from [cursor/plugins issue 1376](https://github.com/cursor/plugins/issues/1376) by Mateo Lafalce.
- Libraries: `viem`, `@x402/core`, `@x402/hedera`, `@hiero-ledger/sdk`, `forge-std`, Cloudflare Wrangler.
