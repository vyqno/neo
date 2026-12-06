# neo

Neo is a personal AI agent with its own name, `neo.vyqno.eth` (ENSv2 on Sepolia). Built for ETHGlobal
Agentic Markets (Start from Scratch). Plan: [docs/PRD.md](docs/PRD.md). Prize rules: [docs/PRIZES.md](docs/PRIZES.md).

## Status

| Part | State |
|---|---|
| `neo.vyqno.eth`, its records (including `hedera.account` and `hedera.ledger`) and its own subname registry | Live on Sepolia |
| `contracts/src/NeoSpawner.sol`: Neo creates short-lived worker names | Written, tested on a fork, not deployed |
| `contracts/src/PulseRenewer.sol`: only way to extend `alive.neo` | Written, tested on a fork, not deployed |
| `service/check.mjs`: what can a token's issuer do to a holder | Works against Hedera testnet |
| `service/paywall.mjs`: x402 payment per check | Returns a real payment demand; no payment has been settled yet |
| `service/guard.mjs`: Guard's spending rules | Decision logic only, it signs nothing |
| `web/`: Neo's page, read live from the chain | Runs locally |
| `service/cli.mjs`: Neo's account `0.0.11729841`, guarded payment, public log | Run on testnet: one payment and two refusals, logged on [topic 0.0.11729847](https://hashscan.io/testnet/topic/0.0.11729847). The pulse was off for the payment, and the log says so |
| 2-of-3 wallet, DeFi action, Uniswap, Telegram | Not built. Neo uses one testnet key with software limits for now |

## Run

```bash
cd service && npm install && npm test   # unit tests
cd service && PAY_TO=0.0.x node server.mjs   # GET http://127.0.0.1:8790/check?token=0.0.1234
cd web && python3 -m http.server 8791 --bind 127.0.0.1
cd contracts && forge test --fork-url <sepolia rpc>
```

`ens/` holds the page used to sign the ENS setup transactions with the owner's browser wallet.

## AI use and third-party material

- AI assistants (Claude Code) are used in this project. Each use that produces code or assets will be recorded here.
- So far: Claude Code set up the repo, compiled `docs/PRIZES.md` from the official prize and rules pages,
  and wrote `docs/PRD.md`, `contracts/`, `service/`, `web/` and `ens/` from the owner's direction.
- `.agents/` contains [pstack](https://github.com/cursor/plugins/tree/main/pstack) by Lauren Tan (poteto), MIT licensed, copied unmodified from `harness/pstack/claude-code` at commit `aa9d1df`. It is developer tooling, not part of the project.
- `.agents/skills/be-delusional` is not part of pstack: it is the draft from [cursor/plugins issue 1376](https://github.com/cursor/plugins/issues/1376) by Mateo Lafalce, an open proposal.
