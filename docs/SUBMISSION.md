# Submission text (paste into the ETHGlobal form)

**Project name:** Neo  **Category:** Artificial Intelligence  **Emoji:** 🤖  **Track:** Building from Scratch

**Tagline (one line):** An agent that lives on its ENS name: ask it about a Hedera token through ENS, or pay it over x402.

**Description**
Neo tells you what a Hedera token's issuer can do to a holder (freeze, wipe, pause, mint more) before you risk money.
You can ask it two ways. Free: resolve `0-0-11760487.check.neo.vyqno.eth` in any ENSv2-aware app (the official
sepolia.app.ens.domains shows the verdict). Paid: `GET /check?token=0.0.x` returns an x402 demand for 0.05 HBAR on
Hedera testnet; Neo does the work first and settles only after it succeeded.

ENS (Sepolia, ENSv2):
- A wildcard resolver (NeoVerdictResolver, ENSIP-10 + CCIP-Read / EIP-3668) answers per question and verifies a signed answer on chain.
- NeoSpawner creates ENS-named agents under neo.vyqno.eth (scout, auditor, trader), each with ENSIP-26 records, an A2A card and MCP tool, expiring unless renewed.
- Neo has its own key with a scoped ENSv2 role (set text records only) and signs for itself: it registered itself and its agents in ERC-8004 (ids 12009 to 12012), wrote the ENSIP-25 record that links the two, and changes its own price in the `neo.price` record, which the paywall reads from chain.

Hedera (testnet): Neo's own account (0.0.11729841) with Guard limits, x402 payments, a public HCS log of payments, refusals, ledger and calls, and a ledger that reads real spending from the mirror node.

**Honest state:** no outside party has paid Neo yet, so earnings are 0 and Neo is not self-funding. The ledger says so.

**How it's made:** Foundry/Solidity (61 tests incl. fuzz and invariants), a Cloudflare Worker (D1) for the HTTP parts EIP-3668 and x402 require, viem, @x402/hedera, Hedera SDK. Built with Claude Code; specs and prompts are in the repo.

**Links**
- Live: https://neo.vyqno.xyz
- Repo: https://github.com/vyqno/neo
- Neo on HashScan: https://hashscan.io/testnet/account/0.0.11729841 and topic 0.0.11729847

**Prizes to select (max 3):** ENS "Best Integration of AI Agents with ENSv2"; Hedera "Most Profitable Agent".

**Video (2 to 4 min, your own voice, normal speed):**
1. 0:00 What Neo is, one sentence.
2. Open `0-0-11760487.check.neo.vyqno.eth` in sepolia.app.ens.domains: the verdict appears.
3. neo.vyqno.xyz: agents, ERC-8004 ids, ENSIP-25 tick, live feed.
4. Neo sets its own price (`node ens/neo-send.mjs ens/price.json`), then the 402 shows the change.
5. HashScan topic 0.0.11729847. Say plainly: no outside revenue yet.
