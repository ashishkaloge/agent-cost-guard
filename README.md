# Agent Cost Guard

[![CI](https://github.com/ashishkaloge/agent-cost-guard/actions/workflows/ci.yml/badge.svg)](https://github.com/ashishkaloge/agent-cost-guard/actions/workflows/ci.yml)
[![Node.js 20+](https://img.shields.io/badge/Node.js-20%2B-339933)](https://nodejs.org/)
[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**How do you stop a coding agent from running `terraform apply` without approval?**

Agent Cost Guard is a local hook for Claude Code, Codex, Cursor (now the
Grok Build desktop app) and GitHub Copilot. It checks proposed commands
before they run. For supported actions such as launching an EC2 instance
or deploying a Cloudflare Worker, it asks for approval or denies the action
when the host cannot ask.

The CLI also works on its own. It needs no account, API key, LLM, network
connection or runtime dependencies.

![Agent Cost Guard checks Terraform apply locally and returns approval required](docs/assets/agent-cost-guard-demo.svg)

## 60-second demo

```bash
npm install --save-dev @ashishkaloge/agent-cost-guard@0.1.1
./node_modules/.bin/agent-cost-guard doctor
./node_modules/.bin/agent-cost-guard inspect -- terraform apply
```

Only the guard runs. `inspect` reads the proposed command as text. It won't
run Terraform or contact a cloud provider.

### What gets stopped?

Try replacing the arguments after `inspect --` in the last command.

| Proposed command | Default inspection result | Exit code |
| --- | --- | --- |
| `terraform plan` | Allow | 0 |
| `terraform apply` | Approval required | 2 |
| `aws ec2 describe-instances` | Allow | 0 |
| `aws ec2 run-instances --instance-type t3.small` | Approval required | 2 |
| `wrangler deploy` | Approval required | 2 |

An allow result means no cost rule matched. It doesn't estimate your bill.

For `terraform apply`, the Claude Code hook returns `ask` and the Codex hook
returns `deny` with the same cost details. [Compare both replies locally](docs/INTEGRATIONS.md#terraform-apply-in-claude-code-and-codex)
before you [connect the hook to your agent](docs/INTEGRATIONS.md#host-behavior).
Installing the package alone leaves the agent's permissions unchanged.

Version 0.1.1 is a public preview. Check the supported hosts and limitations
below before connecting it to an agent.

## Support at a glance

| Surface | Protocol and package tests | Live host proof | Cost-match behavior |
| --- | --- | --- | --- |
| Claude Code and Claude Desktop Code | Passed | Passed in headless `claude -p`: cost command held before it ran; interactive prompt pending | Ask the user; policy blocks deny |
| Codex | Passed | Pending | Deny with approval details because hooks cannot ask interactively |
| Cursor | Passed | Passed: bypass command denied | Deny with approval details; current host race is documented |
| Grok Build Terminal UI (`grok`) | Passed in source builds only | Pending. The `grok` 1.0.62 guide says Cursor-style hook entries do not run yet | Deny with approval details and exit `2` |
| GitHub Copilot CLI | Passed | Pending | Ask the user |
| GitHub Copilot for VS Code | Passed | Pending; hooks are Preview | Ask the user |
| Generic CLI and CI | Passed | Passed: packed install smoke | Exit `0`, `2`, `3`, or `64` |

“Passed” in the protocol column means adapter fixtures, contracts, and packed
package tests pass. It does not claim that every tool path in that host can be
intercepted. See [Integrations](docs/INTEGRATIONS.md) for exact host limits and
safe live-test instructions.

Cursor was renamed Grok Build on 30 November 2026, and the Cursor live host
proof above predates the rename. On 10 December 2026, the hook documentation
for the Grok Build desktop app (the Agents Window) still described the
`preToolUse` contract this adapter has always used, and its replies there are
unchanged. The Grok Build Terminal UI (`grok`) reads the same
`.cursor/hooks.json` but blocks only on `"decision": "deny"` or exit code `2`,
so the adapter now recognises its input and denies there with both. Tests cover
that reply for shell commands, Terraform edits, MCP tools, and guard bypasses,
but a live Terminal UI proof is still pending, and `grok` 1.0.62 says it does
not yet run Cursor-style hook entries. Read the
[Terminal UI notes](docs/INTEGRATIONS.md#grok-build-terminal-ui) before relying
on the guard there.

## Current policy coverage

| Provider | Covered actions |
| --- | --- |
| AWS | EC2 instances, spot requests, volumes, snapshots, NAT gateways, reservations and resizing; EKS clusters; ECS tasks; ELBv2 load balancers; RDS databases, snapshots and capacity; ElastiCache; DynamoDB tables; Lightsail instances; OpenSearch domains; Redshift clusters; S3 buckets; autoscaling capacity; Lambda provisioned concurrency; Savings Plans |
| Cloudflare | Worker deploys, D1, R2, KV, Queues, Hyperdrive and Tunnels |
| Terraform | `apply` plus added resource blocks in HCL and Terraform JSON |
| Generic tools | Credit purchases, paid-plan upgrades, backups, snapshots, scale-ups, cost-bearing structured tool names and guard-bypass attempts |

The guard does not currently provide first-class GCP, Azure, Vercel or Fly.io
command rules. It also cannot know live account state or calculate an exact
bill. Unsupported actions are a coverage gap, not proof that an action is free.

`agent-cost-guard` checks a command, tool call, or Terraform file change before
it runs. It returns one of three decisions:

- `allow`: no cost rule matched;
- `approval-required`: the action may create or increase a bill; or
- `block`: the action tries to bypass the guard, or strict inspection could not
  safely understand it.

Inspection is local and deterministic. The package has no account, API key,
LLM, telemetry, network call, or runtime dependency. Every approval-required or
block decision is written to a local log that `report` summarizes; the log never
leaves your machine.

## Actual use cases

In simple terms, this tool stops a proposed paid action and returns the exact
details a person must review before deciding how to proceed.

- An agent tries to start an AWS server, database, volume, snapshot, or bucket.
  The guard asks for approval when the host supports it, or safely denies the
  action with the approval details.
- An agent tries to deploy a Cloudflare Worker or create D1, R2, KV, Queue,
  Hyperdrive, or Tunnel resources. The guard asks first.
- An agent runs `terraform apply` or adds a Terraform resource. The guard asks
  before the change reaches a provider.
- An agent tries to buy credits, upgrade a paid plan, create a backup, or raise
  replicas, storage, throughput, workers, or autoscaling limits. The guard asks
  first.
- An agent only lists or describes existing resources. The guard adds no extra
  prompt, while the agent's normal permission system still applies.
- A cloud coding agent has no person available to answer. The guard denies the
  cost action and returns the complete approval details for the job log.
- A CI job or another agent can send structured JSON and use the stable decision
  plus exit code as a policy gate.
- A maintainer can list and explain every rule to audit exactly what the guard
  checks.
- A person wants to know what the guard actually did. `report` counts the
  actions it held for approval or blocked, by provider, reason, and agent, and
  lists the latest commands from a local log.

The tool does not know the live state of a cloud account and does not calculate
an exact bill. It states when price is unknown instead of inventing one.

## How it fits

```text
coding agent proposes an action
  -> agent-cost-guard inspects the action as untrusted data
  -> deterministic rules return allow, approval-required, or block
  -> the host agent keeps its own permission checks
  -> only the host may run the action
```

A core `allow` is never automatic approval. Hook adapters emit no permission
override for an allow result, so Claude Code, Codex, Cursor, or GitHub Copilot
keeps control of its normal permission flow.

## Tech stack

- Node.js 20 or newer
- TypeScript
- npm, as one package rather than a monorepo
- Vitest for tests
- ESLint for static checks
- versioned JSON rules under `rules/`
- no production dependencies

See [Architecture](docs/ARCHITECTURE.md) for the data flow and folder
responsibilities.

## Install

Install the preview in the project that owns the agent configuration:

```bash
npm install --save-dev @ashishkaloge/agent-cost-guard@0.1.1
```

The package name is `@ashishkaloge/agent-cost-guard`; the executable is
`agent-cost-guard`. It has no runtime dependencies or install-time build step.

### Run from source

```bash
git clone https://github.com/ashishkaloge/agent-cost-guard.git
cd agent-cost-guard
npm ci
npm run build
node dist/bin.js --version
node dist/bin.js doctor
```

The examples below use the installed package. In a source checkout, use
`node dist/bin.js` in place of `./node_modules/.bin/agent-cost-guard`.

## Check the local guard

Run the built-in local check before connecting an agent:

```bash
./node_modules/.bin/agent-cost-guard doctor
```

```text
Agent Cost Guard doctor

Core inspection: checking... working
Claude Code adapter: checking... working
Codex adapter: checking... working
Cursor adapter: checking... working
GitHub Copilot CLI adapter: checking... working
GitHub Copilot for VS Code adapter: checking... working

Safe command decision: allow
Cost command decision: approval-required
Guard bypass decision: block

Local verification: passed
Host hook installation: not checked
```

`doctor` shows the output above for npm 0.1.1. The [source build](#run-from-source)
also checks the Grok Build Terminal UI adapter. These checks do not verify that
a host application has loaded the hook. Use the safe host checks in
[Integrations](docs/INTEGRATIONS.md) to prove that connection.

In a terminal, human `inspect` commands briefly show `Checking cost policy...`
before the decision. JSON and hook modes stay silent except for their strict
machine-readable output.

## Inspect a command

```bash
./node_modules/.bin/agent-cost-guard inspect -- aws ec2 run-instances \
  --image-id ami-00000000000000000 \
  --instance-type t3.small
```

```text
Agent Cost Guard
Decision: APPROVAL REQUIRED

Reason:
Cost confirmation required:
Provider: AWS
Resource: EC2 instance(s)
Billing: recurring and usage-based
Price: unknown because region, instance type, count, and runtime determine the cost

Reason code: aws.ec2.run-instances
Matched rules:
  - aws.ec2.run-instances (aws ec2 run-instances --image-id ami-00000000000000000 --instance-type t3.small)
```

Use `--json` for machine-readable output:

```bash
./node_modules/.bin/agent-cost-guard inspect --json -- terraform apply saved.plan
```

Use `--strict` when incomplete shell syntax must block instead of returning a
decision marked as incomplete:

```bash
./node_modules/.bin/agent-cost-guard inspect --json --strict -- 'terraform apply "unfinished'
```

Exit codes are stable:

| Code | Meaning |
| ---: | --- |
| `0` | No cost rule matched |
| `2` | Explicit cost approval is required |
| `3` | Blocked by policy or strict inspection |
| `64` | Invalid CLI usage or invalid request JSON |

## Inspect structured JSON

The generic JSON command reads one inspection request from stdin. It supports
shell actions, structured tool calls, and file changes without running them.
Use `source: "generic"` when integrating another agent through its before-tool
hook or a wrapper you control.

```bash
printf '%s' '{"source":"generic","mode":"non-interactive","action":{"kind":"tool","name":"create_database","arguments":{"name":"example"}}}' \
  | ./node_modules/.bin/agent-cost-guard inspect-json --strict
```

The TypeScript API exports the same validated request and decision contracts.

## Use it with coding agents

Ready-to-copy configurations are included for:

- [Claude Code](examples/claude-code/settings.json), including the Code tab in
  the Claude desktop app
- [Codex](examples/codex/hooks.json)
- [Cursor](examples/cursor/hooks.json)
- [GitHub Copilot CLI](examples/github-copilot/copilot-cli.json)
- [GitHub Copilot in VS Code](examples/github-copilot/copilot-vscode.json)
- [GitHub Copilot cloud agent](examples/github-copilot/copilot-cloud.json)

Hook commands read the host's pre-tool JSON from stdin and write only valid host
protocol JSON. Hooks are strict by default. `--no-strict` is an explicit
fail-open option for evaluation, not the recommended enforcement setting.

Setup, host decision behavior, limitations, and safe test commands are in
[Integrations](docs/INTEGRATIONS.md). First-class here means a maintained
adapter, copyable configuration, fixtures, and package-level tests. It does not
mean that every tool path in every host can be intercepted.

Found a missed cost action or a wrong decision? Use the
[wrong-decision report](https://github.com/ashishkaloge/agent-cost-guard/issues/new?template=wrong-decision.yml).
Tested a host or agent version? Share the result through the
[host-compatibility report](https://github.com/ashishkaloge/agent-cost-guard/issues/new?template=host-compatibility.yml).

## See what it stopped

Every `approval-required` or `block` decision from `inspect`, `inspect-json`,
and the host hooks is appended to a local log. `allow` decisions are not
recorded. Summarize the log with `report`:

```bash
./node_modules/.bin/agent-cost-guard report
./node_modules/.bin/agent-cost-guard report --since 7d
./node_modules/.bin/agent-cost-guard report --since 2026-10-01 --json
```

```text
Agent Cost Guard report
Log: ~/.local/state/agent-cost-guard/decisions.jsonl
Period: since 2026-10-15 07:09 UTC

Decisions: 7
  approval-required  6
  block              1

By provider:
  AWS                         3
  Terraform-managed provider  2
  Cloudflare                  1
  agent-cost-guard            1

By reason code:
  terraform.apply             2
  aws.ec2.run-instances       1
  aws.rds.create-db-instance  1
  aws.s3.mb                   1
  cloudflare.wrangler.deploy  1
  guard.bypass                1

By host:
  claude-code     2
  codex           2
  cli             1
  cursor          1
  github-copilot  1

Most recent (7):
  2026-10-22 07:09 UTC  cli             approval-required  terraform.apply
    terraform apply saved.plan
  2026-10-22 07:09 UTC  github-copilot  approval-required  aws.s3.mb
    aws s3 mb s3://fake-bucket
  2026-10-22 07:09 UTC  codex           block              guard.bypass
    AGENT_COST_GUARD_DISABLED=1 terraform apply
  2026-10-22 07:09 UTC  cursor          approval-required  aws.rds.create-db-instance
    aws rds create-db-instance --db-instance-identifier fake-db --master-user-password [REDACTED]
  2026-10-22 07:09 UTC  codex           approval-required  cloudflare.wrangler.deploy
    npx wrangler deploy
  2026-10-22 07:09 UTC  claude-code     approval-required  aws.ec2.run-instances
    aws ec2 run-instances --image-id ami-00000000000000000 --instance-type t3.small
  2026-10-22 07:09 UTC  claude-code     approval-required  terraform.apply
    terraform apply
```

`--since` takes an age (`30m`, `24h`, `7d`, `2w`) or an ISO date, read as UTC
when it has no offset. `--json` returns the same counts and the ten most recent
entries for scripts. `report` exits `0`, `64` for invalid flags, or `1` when
the log exists but cannot be read.

The log records what the guard saw, not what happened next. An approval a
person later granted and an action that was denied look the same in it.

Each line of the log is one JSON object:

```json
{"version":"1","time":"2026-10-22T07:09:11.853Z","host":"claude-code","decision":"approval-required","reasonCode":"terraform.apply","provider":"Terraform-managed provider","resource":"planned infrastructure changes","rules":["terraform.apply"],"command":"terraform apply"}
```

| Setting | Effect |
| --- | --- |
| Default location | `$XDG_STATE_HOME/agent-cost-guard/decisions.jsonl`, otherwise `~/.local/state/agent-cost-guard/decisions.jsonl` (`%LOCALAPPDATA%\agent-cost-guard\decisions.jsonl` on Windows) |
| `AGENT_COST_GUARD_LOG=off` | Record nothing. Decisions do not change. `0`, `false`, and `no` also work. |
| `AGENT_COST_GUARD_LOG_FILE=<path>` | Write to this file instead. A relative path resolves against the hook's working directory. |

Set these in the environment that starts the agent, such as your shell profile,
so the hook process inherits them. Delete the log file at any time to clear the
history.

## Inspect the policy

```bash
./node_modules/.bin/agent-cost-guard rules list
./node_modules/.bin/agent-cost-guard rules list --json
./node_modules/.bin/agent-cost-guard rules explain aws.ec2.run-instances
```

The current rules cover focused AWS, Terraform, Cloudflare, and generic cost
actions. Each of the 47 rules has positive, negative, near-match, and redaction
contract coverage. Rule IDs are stable and rules are validated when loaded.

## Safety properties

- Never execute, evaluate, source, or expand an inspected command.
- Treat hook payloads and proposed tool arguments as untrusted data.
- Redact possible credentials before output, diagnostics, snapshots, or logs.
- Limit CLI and hook input to 1 MiB; strict hooks deny oversized input.
- Make no network request during inspection or reporting.
- Keep the decision log on this machine. It holds only approval-required and
  block decisions, stores redacted command text capped at 500 characters, and is
  created readable by the current user only. File edits are logged as the tool
  name and matched resource, not the file body.
- Write the log only after the decision has been returned, and ignore any log
  write failure, so logging never changes or breaks a decision. Hook stdout
  stays valid host JSON either way.
- Never weaken the host agent's own permission system.
- Keep automatic approval impossible.
- Use fake cloud identifiers and credentials in fixtures.

## Limits

This is a focused cost-policy guard, not a general command-security scanner. It
does not replace IAM, sandboxes, cloud budgets, billing alerts, code review, or
the host agent's permission system. It does not query provider prices or parse
every possible shell alias and generated script. Strict mode blocks supported
actions that it cannot inspect safely.

Other agents can use `inspect-json` with `source: "generic"` only when they
expose a before-tool hook or can be launched through a wrapper. Without a place
to intercept a proposed action before execution, this package cannot enforce a
decision. See [Integrations](docs/INTEGRATIONS.md) for current Codex and Cursor
host limitations.

The decision log lives where the hook runs. Hooks on a remote runner, such as
the GitHub Copilot cloud agent, write it on that runner, and it is gone when the
runner is.

## Project layout

```text
src/
  adapters/       Claude Code, Codex, Cursor, and Copilot protocol mapping
  core/           contracts, normalization, tokenization, matching, rules
  format/         human and JSON decision and report output
  log/            local decision log
  redaction/      credential-safe output
  bin.ts          executable entry point
  cli.ts          importable CLI handling
  index.ts        public TypeScript API
rules/            versioned deterministic cost rules
fixtures/         fake contract inputs
tests/            unit, adapter, safety, and contract tests
examples/         ready-to-copy host configurations
docs/             architecture and integration guides
scripts/          built-package smoke checks
```

## Development

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run smoke
```

The smoke test packs the project, installs that tarball in a temporary consumer
directory, and runs the installed `agent-cost-guard` executable. A separate
safety test fails if inspection tries to start a child process or make a network
request.

Read [CONTRIBUTING.md](CONTRIBUTING.md) before changing rules or public
contracts. Security reports belong in GitHub private vulnerability reporting;
see [SECURITY.md](SECURITY.md).

## Related projects

[Trim Instructions](https://github.com/ashishkaloge/coding-agent-guidelines/blob/main/skills/trim-instructions/SKILL.md) helps simplify `AGENTS.md` and `CLAUDE.md` while preserving spending limits and approval rules.

Maintainers: see [npm releases](RELEASING.md) for the trusted publishing workflow.

## License

[MIT](LICENSE)
