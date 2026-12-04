# ETHGlobal Agentic Markets: our partner prizes (Hedera, Uniswap Foundation, ENS)

Compiled 2026-12-04. Path: **Start from Scratch**.

## Read this first: where this text comes from

ethglobal.com refused automated fetching (HTTP 403), so **nothing here was read from the official pages by us**.
It comes from public repos of other teams who copied or summarised those pages.

| Section | Fidelity | Source |
|---|---|---|
| Hedera | Verbatim copy, taken 2026-12-01 | [recourse](https://github.com/tusharshah21/recourse/blob/main/docs/research/PRIZES.md) |
| ENS | Verbatim copy, taken 2026-12-01 | [recourse](https://github.com/tusharshah21/recourse/blob/main/docs/research/PRIZES.md) |
| Uniswap "About" | Verbatim copy, taken 2026-12-01 | [recourse](https://github.com/tusharshah21/recourse/blob/main/docs/research/PRIZES.md) |
| Uniswap track | **Paraphrase**, page read 2026-12-02/03 | [marketspace](https://github.com/AgenticPlace/marketspace/blob/main/docs/PRIZES.md) |
| Event rules and dates | Paraphrase, read 2026-12-01 to 12-03 | [hackathon-kit](https://github.com/redwing-381/hackathon-kit/tree/main/research), [marketspace](https://github.com/AgenticPlace/marketspace/blob/main/docs/PRIZES.md) |

A re-read on 2026-12-03 ([marketspace](https://github.com/AgenticPlace/marketspace/blob/main/docs/PRIZES.md)) reports Hedera, Uniswap and ENS unchanged.

**Before submitting:** open the three official pages in a browser and compare.

- https://ethglobal.com/events/agenticmarkets/prizes/hedera
- https://ethglobal.com/events/agenticmarkets/prizes/uniswap-foundation
- https://ethglobal.com/events/agenticmarkets/prizes/ens

## Event rules

- **Submissions due: Sunday 6 December, 12:00 pm EST = 17:00 UTC = 10:30 pm IST.** Late submissions are not accepted.
- Hacking started Thursday 3 December, 10:30 pm IST.
- At most **3 partner prizes** per project. Several tracks from one partner count as one.
- Start from Scratch: empty repo. Public libraries and starter kits are fine; pre-existing project-specific code, designs or assets are not.
- Commit history matters. Large single commits or missing history may be disqualified.
- AI tools are allowed **with attribution** (which code, files or assets). Projects built entirely by AI without meaningful human contribution may lose eligibility.
- Spec-driven work must include all specs, prompts and planning files in the repo.
- Demo video: **2 to 4 minutes**, at least 720p. No sped-up video, phone recording, AI voiceover, or music with captions instead of talking.
- Judging: async screening first, then live finalist judging (4 min demo, 3 min Q&A). Partner judging is separate.
- Judging criteria: Technicality, Originality, Practicality, Usability (UI/UX/DX), WOW factor.

## At a glance

| Partner | Pool | Tracks open to us | Hard requirements |
|---|---|---|---|
| Hedera | $15,000 | Most Profitable Agent $7,000; Smartest DeFi Agent $7,000 | Public repo, README, video; per-track rules below |
| Uniswap Foundation | $5,000 | Build with Uniswap $3,000 | Public repo, `FEEDBACK.md`, feedback form |
| ENS | $5,000 | Best Integration of AI Agents with ENSv2 $5,000 | Names resolve on Sepolia or Mainnet, **live demo link** |

Continuity-only pools (Hedera $1,000, Uniswap $2,000) are **not** open to us.

## Hedera (verbatim)

```text
Hedera logo
Hedera
$15,000

hedera.com
hedera
Open page →
About
Hedera stands apart as a leading EVM blockchain through its distinctive developer experience, enabling developers of all backgrounds to leverage familiar tools like Solidity or its JavaScript SDK* to build breakthrough applications.

Linux Foundation Decentralized Trust manages Hedera’s open-source codebase (as Project Hiero) including the hashgraph consensus algorithm which enables 10,000+ TPS, 3s finality, low fees priced in USD, and the highest grade (aBFT) of security. Meanwhile, the Hedera public network is governed by a diverse council of the world’s leading institutions to ensure transparent and fair decision-making.

By empowering the development of applications that solve real-world challenges across DeFi, tokenization, AI, digital identity, and more, Hedera is the trust layer that underpins a decentralized future.

For more information, visit www.hedera.com, or follow us on X at @hedera, Telegram at t.me/hederahashgraph, or Discord at www.hedera.com/discord. The Hedera whitepaper can be found at www.hedera.com/papers.

*Hedera also has SDKs for Java, Python, Rust, Go, and Swift!

Prizes
♻️ Built on Hedera ⸺ $1,000
🆕  This prize is only available to Continuity Track participants →
Split evenly between all qualifying projects
Bringing back a project you have already built on Hedera? This track is for you. We want to see it move forward, not resubmitted.

Qualification Requirements
The project must have been built for a previous hackathon or already exist in some form on Hedera.
Demonstrate substantive new work completed during this event: new features, new Hedera services integrated, or a significant architectural change. Polish and bug fixes alone will not qualify.
Public GitHub repo with a README that clearly separates what existed before from what is new, ideally with commit history or a diff to back it up.
Demo video of five minutes or less focused on the new work.
Extra points

Evidence of real users, traction, or deployment beyond the demo
Newly integrated Hedera services that were not in the original build
A clear roadmap for what comes after the hackathon
Links and Resources
Hedera Discord
https://hedera.com/discord
↗
Hedera code snippets
https://github.com/hedera-dev/hedera-code-snippets
↗
Hedera developers code repository
https://docs.hedera.com/solutions/tools/code-repo
↗
Hedera developer tooling
https://hedera.com/developer-tooling/
↗
Hedera developer docs
https://docs.hedera.com/
↗
Start building on Hedera
https://hedera.com/start-building/
↗
💰 Most Profitable Agent ⸺ $7,000
🥇
1st place
$4,000
🥈
2nd place
$2,000
🥉
3rd place
$1,000
An agent that costs money to run is a tool. An agent that earns more than it costs is a business. Build an agent on Hedera that pays its own way. It should earn from real counterparties, pay for its own inference, data and compute, and keep running without you topping it up. The agent with the healthiest books wins.

Ideas to get you started:

Service agent. Sells inference, research or data behind x402 and pays its own model costs from the earnings.
Subcontracting agent. Takes on a job, hires other agents for parts of it, and keeps the margin.
Market agent. Makes markets in HTS tokens and funds itself from the spread.
Adaptive agent. Raises prices, cuts spending or shuts down gracefully as its balance changes.
Qualification Requirements
An agent with its own Hedera account that both earns and spends. It must receive at least one payment for work done and pay for at least one of its own inputs.
A revenue and cost ledger covering the demo period, with transactions viewable on HashScan.
Revenue must come from counterparties other than the builder. Payments from your own wallets do not count.
Public GitHub repo with a README covering setup, architecture and the economic model.
Demo video of five minutes or less showing the agent earning and spending.
Extra points

Running on mainnet with real revenue, however small
Earning from other teams' agents during the hackathon
Revenue and cost ledger published on HCS
Discoverable by other agents through UCP or a directory
On-chain agent identity using ERC-8004 or HCS-14
Links and Resources
Hedera Discord
https://hedera.com/discord
↗
Scaffold HBAR starter templates
https://docs.hedera.com/solutions/tools/scaffold-hbar
↗
Hedera Skills
https://github.com/hedera-dev/hedera-skills
↗
Hedera developer docs
https://docs.hedera.com/
↗
Hedera Agent Kit
https://github.com/hashgraph/hedera-agent-kit-js
↗
Blocky402 facilitator
https://blocky402.com/
↗
🧠 Smartest DeFi Agent ⸺ $7,000
🥇
1st place
$4,000
🥈
2nd place
$2,000
🥉
3rd place
$1,000
Most DeFi apps follow rules. We want ones that make decisions. Build an AI agent that thinks for itself on Hedera. It might trade a prediction market on breaking news, move limit orders as the market shifts, or step in before a leveraged position gets liquidated. Build your own protocol, plug into an existing one, or start from one of the templates below. We're judging how smart and useful your agent is, not how much it makes. That's what Most Profitable Agent is for. Ideas to get you started:

Ideas to get you started:

News trader. Reads the headlines and trades YES and NO positions on a prediction market.
Liquidation guardian. Watches leveraged positions and tops up collateral before liquidation hits.
Smart DCA. A recurring buy that sizes each purchase based on price and volatility. Order manager. Places, moves and cancels limit orders on SaucerSwap as conditions change.
Treasury agent. Proposes moves for a multisig to approve, then executes them once signed.
Qualification Requirements
An AI agent that decides on and executes at least one DeFi action on Hedera testnet or mainnet, such as a trade, order, deposit, repayment or vote.
Public GitHub repo with a README covering setup, architecture and how the agent makes its decisions.
Demo video of five minutes or less showing the agent making a decision and acting on it.
Extra points

Reacts to live data such as oracle prices, news or onchain events
Guardrails like spending limits or human approval for large moves
Useful decision audit trail on HCS
Multiple agents coordinating or competing
Pays for its own data via x402
On-chain agent identity using ERC-8004 or HCS-14
Links and Resources
Scaffold HBAR starter templates
https://docs.hedera.com/solutions/tools/scaffold-hbar
↗
Hedera Discord
https://hedera.com/discord
↗
Hedera developer docs
https://docs.hedera.com/
↗
```

### Note from the Hedera workshop (2 December, third-party notes)

- Testnet is the minimum; mainnet counts in your favour.
- Most Profitable wants real external revenue. Related-account transfers will be checked.
- The speaker said agents need not be DeFi, but the written Smartest DeFi Agent text requires a DeFi action. **Follow the written text**, or ask Hedera in writing.

## Uniswap Foundation

### About (verbatim; the page then said "Prize details coming soon")

```text
Uniswap Foundation logo
Uniswap Foundation
$5,000

uniswapfoundation.org
uniswapfnd
Open page →
About
The Uniswap Protocol is one of the largest decentralized exchange protocol for swapping value onchain across Ethereum and other supported blockchains. The Uniswap ecosystem has evolved into a full stack platform for onchain finance, including smart contracts such as v2, v3, and v4, developer tools, APIs, and emerging infrastructure like Unichain. This enables developers to build applications on top of shared, permissionless liquidity.

```

### Build with Uniswap: $3,000 (paraphrase)

Places: 1st $1,500, 2nd $1,000, 3rd $500. A separate $2,000 pool (1,000 / 1,000) has the same requirements but is Continuity-only.

Build on or integrate any part of the Uniswap stack: the Uniswap API, the v2/v3/v4 AMM, CCA or another Uniswap protocol, new v4 hooks, extensions to official repos, or ecosystem tooling.

Requirements:

- A public GitHub repo with open-source code.
- A `FEEDBACK.md` file in the repo.
- A completed Uniswap Developer Feedback Form that links to that `FEEDBACK.md`: https://developers.uniswap.org/hackathon-feedback
- The README should point to the exact contracts and lines of code, so the integration can be verified.

## ENS (verbatim)

```text
ENS logo
ENS
$5,000

ens.domains
ensdomains
Open page →
About
ENS is the universal pointer for anything on the internet. It turns wallet addresses into human-readable names like yourname.eth: a portable, onchain profile that works across every app, chain, and wallet.

Developers use ENS to replace raw addresses with real identities, build decentralized websites, and create scalable subname ecosystems. As AI agents become first-class onchain actors, ENS is how you give them a name, a reputation, and a place to be found.

Prizes
🤖 Best Integration of AI Agents with ENSv2 ⸺ $5,000
🥇
1st place
$2,000
🥈
2nd place
$1,500
🥉
3rd place
$1,000
🏅
4th place
$500
AI agents need persistent, human-readable identities too, especially agents that pay for themselves, trade onchain, and talk to each other. Build a functional project where ENSv2 gives your agents a name others can find, verify, and pay. Manage your agent fleet as a subtree of your namespace: spawn new agents under it, or let an evolutionary loop prune the weak ones and regrow the fleet. Use Enhanced Access Control to delegate the rights to edit specific records of your name to an agent, or let agents share them with each other. Publish what an agent does and how to reach it over MCP or A2A, link its name to its entry in an onchain agent registry, list the accounts it operates with each account’s signed consent, and declare which assets and chains it prefers to be paid in.

Qualification Requirements
It should be obvious how ENS improves your agent's identity or discoverability, not just a cosmetic add-on. Your agents' names must be registered on Sepolia or Mainnet and resolve, with bonus points for Mainnet. Demo must be functional (no hard-coded values). Submit with a link to a working live demo, as a video alone won't qualify.

Links and Resources
AI Agent Registry ENS Name Verification
https://docs.ens.domains/ensip/25
↗
Agent Text Records
https://docs.ens.domains/ensip/26
↗
ENS Name Owned Accounts
https://docs.ens.domains/ensip/28
↗
Payment Preferences
https://docs.ens.domains/ensip/31
↗
ENSv2 docs
https://docs.ens.domains/ensv2/overview
↗
Agent-native CLI
https://github.com/ensdomains/ens-cli
↗
Building with AI
https://docs.ens.domains/building-with-ai/
↗
```
