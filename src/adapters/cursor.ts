/**
 * Cursor and Grok Build hook adapter.
 *
 * Cursor is now the Grok Build desktop app. One `.cursor/hooks.json` can reach
 * two hook contracts, and the adapter answers each in its own form:
 *
 * - Agents Window (desktop app): `preToolUse` input carries `tool_name` and
 *   `tool_input`. A deny is `permission: "deny"` JSON with exit 0.
 * - Terminal UI (`grok`): `PreToolUse` input carries camelCase fields such as
 *   `hookEventName`, `toolName`, and `toolInput`. It does not read
 *   `permission`, so a deny is `decision: "deny"` JSON with exit 2, which that
 *   host documents as an explicit deny.
 *
 * A core allow returns the neutral object `{}` on both surfaces, so the host
 * continues to its native permission checks. The Agents Window does not enforce
 * "ask" for preToolUse and the Terminal UI documents only deny, so approvals
 * and blocks both deny with the full redacted reason.
 *
 * Unreadable input does not show which surface sent it. Strict mode then
 * denies with exit 2, which both surfaces document as a block, and writes both
 * reply forms so either host can show the reason.
 *
 * References:
 *   https://docs.grok.com/build/agents-window/hooks
 *   https://docs.grok.com/build/features/hooks
 */

import { reasonText } from '../format/output.js';
import {
  inspectTool,
  parseHookInput,
  toToolAction,
  type AdapterOptions,
  type HookResult,
} from './shared.js';

type Surface = 'agents-window' | 'terminal-ui' | 'unknown';

const ALLOW: HookResult = { stdout: '{}', exitCode: 0 };

/** Terminal UI events use these camelCase keys; Agents Window events never do. */
const TERMINAL_UI_KEYS = ['hookEventName', 'toolName', 'toolInput'];

const PARSE_FAILED = 'agent-cost-guard: could not parse preToolUse input in strict mode.';
const INTERNAL_ERROR = 'agent-cost-guard: internal inspection failed; the tool call was denied.';
const INPUT_TRUNCATED =
  'agent-cost-guard: Grok Build cut this tool input (toolInputTruncated), so it could not be completely inspected in strict mode.';

function surfaceOf(input: Record<string, unknown> | null): Surface {
  if (!input) return 'unknown';
  return TERMINAL_UI_KEYS.some((key) => key in input) ? 'terminal-ui' : 'agents-window';
}

function deny(surface: Surface, reason: string): HookResult {
  const agentsWindow = { permission: 'deny', user_message: reason, agent_message: reason };
  const terminalUi = { decision: 'deny', reason };
  switch (surface) {
    case 'agents-window':
      return { stdout: JSON.stringify(agentsWindow), exitCode: 0 };
    case 'terminal-ui':
      return { stdout: JSON.stringify(terminalUi), exitCode: 2 };
    case 'unknown':
      return { stdout: JSON.stringify({ ...agentsWindow, ...terminalUi }), exitCode: 2 };
  }
}

export function runCursorHook(raw: string, options: AdapterOptions = {}): HookResult {
  const input = parseHookInput(raw);
  const surface = surfaceOf(input);
  const action =
    input === null
      ? null
      : surface === 'terminal-ui'
        ? toToolAction(input.toolName, input.toolInput)
        : toToolAction(input.tool_name, input.tool_input);

  if (!action) return options.strict ? deny(surface, PARSE_FAILED) : ALLOW;

  try {
    const decision = inspectTool('cursor', 'interactive', action, options);
    if (decision.decision !== 'allow') return deny(surface, reasonText(decision));
  } catch {
    return deny(surface, INTERNAL_ERROR);
  }

  // The Terminal UI cuts long strings in a large tool input and sets
  // toolInputTruncated. A cut string can hide a cost command after the cut.
  if (options.strict && surface === 'terminal-ui' && input?.toolInputTruncated === true) {
    return deny(surface, INPUT_TRUNCATED);
  }
  return ALLOW;
}
