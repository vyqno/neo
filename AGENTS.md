# neo

Entry for ETHGlobal Agentic Markets, Start from Scratch path. The agent is called neo. The idea is not decided yet.

- Prize rules and deadline: `docs/PRIZES.md`. Submissions are due 6 December 2026, 10:30 pm IST.
- GitHub account for this repo: `vyqno`.
- Commit small and often. Never squash the history.
- Record AI use in the README, and keep specs and prompts in the repo.
- Never commit keys or `.env` files.

## pstack

Skills live in `.agents/skills`, their docs in `.agents/docs`, and subagents in `.agents/agents`.
`.claude/skills` and `.claude/agents` are links to these. Installed as project skills, so type
`/poteto-mode`, not `/pstack:poteto-mode`. In Claude Code, read `.agents/docs/harness/claude-code.md` first.

## Web research

Use Aside for web search and page reading, in the main agent and every subagent: the `mcp__aside__*` tools, or the `aside` CLI (`aside guide`) without them. Copy this into subagent briefs. Read-only unless Hitesh approves. Never solve a captcha or bot check.

## Sponsor tools

Use these before writing sponsor code. Do not rely on memory. Copy the relevant lines into subagent briefs.

| Sponsor | Skills (plugins) | MCP | Context7 library |
|---|---|---|---|
| Hedera | `hedera-skills`: x402, HTS, HCS, Agent Kit, oracles, cross-chain, system contracts, CLI | `hedera-docs` | `/hashgraph/hedera-docs` |
| Uniswap | `uniswap-ai`: Trading API, v4 hooks, viem, planners, CCA | none (the CCA server does not start) | `/uniswap/docs`, `/uniswap/v4-core` |
| ENS | none published | `ens-cli` (preview; returns unsigned calldata) | `/websites/ens_domains` |

- Library and API questions: Context7 first, then the sponsor skill.
- `ens-cli` defaults to mainnet. Pass `--chain sepolia` while testing.
- Ask Hitesh before: the `ens-cli` `feedback` tool, anything that signs or sends a transaction, any use of a private key, and the `uniswap-trading-tools` bots (DCA, copy trade, index).
- Never put a private key or API key in the repo, a prompt or a log.
