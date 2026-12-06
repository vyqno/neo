# Neo: product requirements

Draft 1, 4 December 2026. Deadline: 6 December 2026, 10:30 pm IST. Prize rules: [PRIZES.md](PRIZES.md).

**Status words:** *Decided* = agreed by the owner. *Proposed* = suggested, not yet agreed. *Untested* = not proven to work.

## 1. One line

Neo is an agent that lives on its ENS name, earns its own keep, can never spend alone, and loses its powers
if it stops paying its way.

## 2. Problem

An agent with a wallet is hard to trust. Nobody can easily see who it is, what it may do, whether it is
still solvent, or stop it. Giving it a private key gives it everything.

## 3. Users

| User | Needs |
|---|---|
| Owner (`vyqno`) | Set limits, approve large actions, freeze, see a plain report |
| Outside agents | Find Neo by name, ask a question, pay, get an answer |
| Judges | Check every claim on a public explorer and a live demo |

## 4. The story the demo tells

Born, answers, earns, acts, runs out, dies, is revived.

## 5. Parts

| Part | What it is | Status |
|---|---|---|
| Name | `neo.vyqno.eth` on Sepolia ENSv2 | Decided |
| Body | Hermes profile `neo` with `SOUL.md` (calm operator) | Created, not yet run |
| Wallet | 2 of 3: Neo, Guard (rule-checking co-signer), Owner | Proposed, untested |
| Pulse | `alive.neo.vyqno.eth`; powers stop when it expires | Decided |
| Paid service | Safety check before an agent risks money | Proposed |
| Hedera tools | x402, Agent Kit, Network MCP, Agent Lab | Decided to use all four |
| Trading | One rule-based DeFi action on Hedera testnet | Proposed |
| Uniswap | Treasury swap on a supported test chain | Proposed |

## 6. Requirements

### P0: must work for the submission

**Identity (ENS)**
- E1. `neo.vyqno.eth` resolves on Sepolia and is read live, with no hard-coded values.
- E2. Records: agent context and endpoint ([ENSIP-26](https://docs.ens.domains/ensip/26)), payment preference
  ([ENSIP-31](https://docs.ens.domains/ensip/31), draft), and a fingerprint of `SOUL.md`.
- E3. Neo spawns workers, each with its own name under `neo.vyqno.eth` (see "Neo's fleet" below). No worker can
  change Neo's payment address.
- E4. `alive.neo.vyqno.eth`. Only a renewer contract can extend it, by a fixed short step. Reason: `renew`
  can only lengthen a name, so an unrestricted key could fake the pulse for years.

**Neo's fleet** (decided: Neo spawns agents with their own names; the limits below are proposed)

| Name | Job |
|---|---|
| `scout.neo.vyqno.eth` | Gathers token and payee facts |
| `auditor.neo.vyqno.eth` | Checks the verdict before it is sold |
| `trader.neo.vyqno.eth` | Carries out the one DeFi action |

- F1. Neo spawns through a spawner contract on Sepolia. Only the spawner may register under `neo.vyqno.eth`.
  Reason: a plain registrar role would let Neo choose any lifetime and any number of workers.
- F2. The spawner allows at most 3 live workers, each for at most 24 hours, and refuses when the pulse has expired.
- F3. Each worker name records its job, endpoint, parent and expiry.
- F4. A worker that writes records gets its own resolver, because resolver permissions are not per name.
- F5. A worker holds no funds. Payments still go from Neo through Guard.
- F6. Neo can retire a worker early. Expired names need no clean-up.

**Money and safety**
- W1. Neo's key alone cannot move funds.
- W2. Guard enforces per-payment and daily caps and a payee allowlist. Test values: $2 and $10.
- W3. Guard refuses to sign when the pulse has expired.
- W4. Owner approval is a wallet signature, never a chat message or email.
- W5. The model never sees a private key. Testnet only.

**Earning and spending (Hedera)**
- H1. A paid endpoint using x402. Input: a token or payee and an amount. Output: a verdict with reasons.
- H2. Checks: token issuer powers (freeze, wipe, pause), price impact at that size, and whether the payee
  matches its ENS name.
- H3. Neo pays for at least one of its own inputs.
- H4. At least one payment from a counterparty who is not the owner.
- H5. Revenue, cost and every refusal written to a Consensus Service topic and visible on HashScan.
- H6. One DeFi action that Neo decides on and executes. News or data may only reduce or pause it.

**Reporting**
- R1. A Telegram report: earned, spent, refused, and what needs a decision.
- R2. A live public page showing name records, pulse, workers and the ledger.

### P1: the wow, after P0 works
- V1. Wildcard CCIP-Read resolver: looking up `<token>.check.neo.vyqno.eth` returns a live signed verdict.
- U1. Uniswap swap on a supported test chain, with `FEEDBACK.md` and the developer feedback form.
- E5. Registry proof ([ENSIP-25](https://docs.ens.domains/ensip/25)) and signed account list
  ([ENSIP-28](https://docs.ens.domains/ensip/28), draft).
- H7. Hedera Network MCP as the owner's approval path.

U1 is P1 in build order but required if the Uniswap prize is entered.

### P2: only if time remains
Skills as subnames, customer pass subnames, an heir record, an on-chain Safe guard that reads the pulse,
an agent forked by namespace aliasing.

### Not in this build
A token, real money, X auto-replies, crypto cards, buying inference with crypto, flash loans or liquidations.

## 7. Pulse rule (proposed)

The renewer adds one step when revenue from outside counterparties since the last renewal covers the cost of
that step. Demo uses a short step so expiry is visible on camera. The owner can revive Neo with a signature.
Where it is enforced: Guard on Hedera. Hedera cannot read a Sepolia name directly, so this trusts Guard.

The renewer contract on Sepolia cannot see Hedera revenue either. Proposed: Guard signs a revenue statement
that names the Hedera transactions, and the contract accepts only Guard's signature, once per statement.
Anyone can check those transactions, but the contract itself trusts Guard.

## 8. How the pieces connect

```
outside agent ──looks up──▶ neo.vyqno.eth (Sepolia)
outside agent ──pays x402──▶ Neo (Hermes on the Mac) ──verdict──▶ outside agent
Neo ──"sign this"──▶ Guard ──checks caps, payee, pulse──▶ Hedera
Neo ──writes──▶ HCS ledger ──▶ live page, Telegram
revenue ──▶ renewer ──▶ alive.neo.vyqno.eth
```

## 9. Acceptance checks

1. A script with only the name and a standard ENS library reads Neo's records.
2. A non-owner pays on testnet and receives a verdict.
3. Neo alone tries to send funds and fails.
4. A payment over the cap is refused and logged.
5. The worker tries to change the payment address and the chain rejects it.
6. Stop the earnings: the pulse expires and Guard refuses the next payment.
7. The owner revives it.
8. Every transaction shown in the video opens on an explorer.
9. Neo spawns a worker and its name resolves. A fourth live worker, and any spawn after death, are rejected.

## 10. Submission checklist

- [ ] Public repository, README with setup, architecture, decision logic and economic model
- [ ] AI use recorded, specs and prompts kept in the repo, history not squashed
- [ ] Reused tools declared (Hermes, pstack, SDKs)
- [ ] Demo video, 2 to 4 minutes, at least 720p, no AI voiceover
- [ ] Live demo link (ENS requires it)
- [ ] `FEEDBACK.md` and the Uniswap form
- [ ] At most three partner prizes

## 11. Risks

| Risk | Response |
|---|---|
| x402 payment from a 2-of-3 account may not work | Test first; fall back to a single key with allowance and caps |
| No outside buyer before the deadline | Ask other teams early; if none, make no profit claim |
| Thin or missing testnet liquidity | Test the DeFi action on day one; label any pool we create ourselves |
| Hermes setup eats time | After three hours, switch to a thin agent loop |
| CCIP-Read resolver runs late | It is P1; static records still qualify |
| Guard on the same Mac user as Neo | Run it on a separate server or user |
| Too much scope | Nothing from P2 starts before all P0 checks pass |

## 12. Build order

1. Test the 2-of-3 x402 payment and one testnet swap.
2. Register `vyqno.eth` on Sepolia, set records, make the worker.
3. Paid check, Guard, ledger.
4. Pulse and renewer.
5. Telegram and live page.
6. Voice resolver and Uniswap.
7. Video and submission by the afternoon of 6 December.

## 13. Open decisions

1. Guard: separate server or second Mac user?
2. Is the safety check the thing Neo sells?
3. Which DeFi action: a scheduled buy or limit orders on SaucerSwap?
4. Pulse step length and cost.
