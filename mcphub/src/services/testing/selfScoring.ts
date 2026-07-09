import spawn from 'cross-spawn';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ExpectedOutputCriterion, SelfScoreCriterionResult, ToolCallRecord } from '../../types/index.js';

const CLAUDE_BIN = process.env.CLAUDE_BIN ?? 'claude';
const SELF_SCORE_TIMEOUT_MS = parseInt(process.env.SELF_SCORE_TIMEOUT_MS ?? '120000', 10);

export interface SelfScoreInput {
  skillInstructions: string;
  expectedOutput: ExpectedOutputCriterion[];
  finalText: string;
  toolCalls: ToolCallRecord[];
  signal?: AbortSignal;
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function buildGradingPrompt(input: SelfScoreInput): string {
  const toolSummary = input.toolCalls.length
    ? input.toolCalls
        .map(
          (c, i) =>
            `${i + 1}. ${c.tool}${c.isError ? ' [ERROR]' : ''}\n   input: ${truncate(JSON.stringify(c.input), 300)}\n   output: ${truncate(c.output, 300)}`,
        )
        .join('\n')
    : '(the agent made no tool calls)';

  const criteriaList = input.expectedOutput
    .map(
      (c, i) =>
        `${i + 1}. "${c.name}" [${c.required ? 'REQUIRED' : 'OPTIONAL'}]\n   description: ${c.description || '(none)'}\n   expected value: ${c.expectedValue}`,
    )
    .join('\n');

  return [
    'You are an independent grader reviewing a completed AI agent run. You did not perform the run yourself — grade it strictly against the criteria below.',
    '',
    '### Skill instructions given to the agent',
    input.skillInstructions,
    '',
    '### Acceptance criteria to grade against',
    criteriaList,
    '',
    '### Tool calls made by the agent during the run (the process)',
    toolSummary,
    '',
    "### Agent's final answer",
    input.finalText || '(the agent produced no final answer)',
    '',
    'Grade EVERY criterion listed above independently against the process and final answer. Reply with ONLY a single JSON array — no markdown fences, no extra commentary — with exactly one entry per criterion, in this exact shape:',
    '[{"name": "<criterion name, copied exactly>", "passed": true | false, "reasoning": "one sentence explanation"}]',
  ].join('\n');
}

function extractJsonArray(raw: string): unknown {
  const stripped = raw
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/, '')
    .trim();
  const start = stripped.indexOf('[');
  const end = stripped.lastIndexOf(']');
  if (start === -1 || end === -1 || end < start) {
    throw new Error(`Grader response did not contain a JSON array: ${truncate(stripped, 200)}`);
  }
  return JSON.parse(stripped.slice(start, end + 1));
}

// Grades a completed test run against the skill's expectedOutput criteria by
// making one plain text-in/text-out call to the Claude CLI — deliberately
// independent of AgentProvider/session.modelId. Once a run has produced
// {finalText, toolCalls}, comparing that against a rubric is the same job no
// matter which agent CLI (claude/goose/opencode) produced it, so this is not
// part of the AgentProvider interface and does not vary per provider.
export async function scoreAgainstExpectedOutput(
  input: SelfScoreInput,
): Promise<SelfScoreCriterionResult[]> {
  const projectDir = mkdtempSync(join(tmpdir(), 'mcphub-selfscore-'));
  const prompt = buildGradingPrompt(input);

  try {
    const stdout = await new Promise<string>((resolve, reject) => {
      // --dangerously-skip-permissions: same as ClaudeAgentProvider — each grading
      // call gets a brand-new temp cwd Claude Code hasn't seen before, which can
      // otherwise block on a workspace-trust prompt that never arrives in headless
      // mode, hanging the run indefinitely even though no tools are used here.
      const proc = spawn(
        CLAUDE_BIN,
        ['--print', prompt, '--output-format', 'json', '--dangerously-skip-permissions'],
        {
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
          cwd: projectDir,
        },
      );

      let out = '';
      let err = '';
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        proc.kill();
      }, SELF_SCORE_TIMEOUT_MS);

      proc.stdout!.on('data', (chunk: Buffer) => (out += chunk.toString()));
      proc.stderr!.on('data', (chunk: Buffer) => (err += chunk.toString()));
      proc.on('error', (e) => {
        clearTimeout(timer);
        reject(new Error(`Failed to start grader: ${e.message}`));
      });
      proc.on('close', (code) => {
        clearTimeout(timer);
        if (input.signal?.aborted) {
          reject(new Error('self-scoring cancelled'));
        } else if (timedOut) {
          reject(new Error(`grader timed out after ${SELF_SCORE_TIMEOUT_MS}ms`));
        } else if (code === 0) {
          resolve(out);
        } else {
          reject(new Error(`grader exited with code ${code}: ${truncate(err, 300)}`));
        }
      });

      input.signal?.addEventListener('abort', () => proc.kill());
    });

    const wrapper = JSON.parse(stdout) as { result?: string };
    if (!wrapper.result) {
      throw new Error('Grader CLI returned no result field');
    }

    const parsed = extractJsonArray(wrapper.result);
    if (!Array.isArray(parsed)) {
      throw new Error('Grader response JSON was not an array');
    }

    const byName = new Map<string, { passed: boolean; reasoning?: string }>();
    for (const item of parsed) {
      if (typeof item !== 'object' || item === null) continue;
      const rec = item as Record<string, unknown>;
      if (typeof rec.name !== 'string' || typeof rec.passed !== 'boolean') continue;
      byName.set(rec.name, {
        passed: rec.passed,
        reasoning: typeof rec.reasoning === 'string' ? rec.reasoning : undefined,
      });
    }

    return input.expectedOutput.map((criterion) => {
      const graded = byName.get(criterion.name);
      return {
        name: criterion.name,
        required: criterion.required,
        passed: graded?.passed ?? false,
        reasoning: graded?.reasoning ?? 'Grader did not return a result for this criterion',
      };
    });
  } finally {
    rmSync(projectDir, { recursive: true, force: true });
  }
}
