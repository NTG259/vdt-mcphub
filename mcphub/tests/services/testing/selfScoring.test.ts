import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';

const mockSpawn = jest.fn();

jest.mock('cross-spawn', () => ({
  __esModule: true,
  default: (...args: unknown[]) => mockSpawn(...args),
}));

jest.mock('node:fs', () => ({
  __esModule: true,
  mkdtempSync: jest.fn(() => '/tmp/mcphub-selfscore-test'),
  rmSync: jest.fn(),
}));

import { scoreAgainstExpectedOutput } from '../../../src/services/testing/selfScoring.js';

class FakeChildProcess extends EventEmitter {
  stdout = new PassThrough();
  stderr = new PassThrough();
  kill = jest.fn();
}

function queueRun(result: { stdout?: string; exitCode?: number; wrapResult?: string }) {
  const proc = new FakeChildProcess();
  mockSpawn.mockReturnValueOnce(proc);

  const stdoutPayload =
    result.stdout !== undefined
      ? result.stdout
      : JSON.stringify({ result: result.wrapResult ?? '' });

  process.nextTick(() => {
    proc.stdout.emit('data', Buffer.from(stdoutPayload));
    proc.emit('close', result.exitCode ?? 0);
  });

  return proc;
}

const baseInput = {
  skillInstructions: 'Do the thing',
  expectedOutput: [
    { name: 'Mentions disk usage', expectedValue: 'Report should mention disk usage', required: true },
    { name: 'Mentions uptime', description: 'Nice to have', expectedValue: 'Report mentions uptime', required: false },
  ],
  finalText: 'Disk usage is 42%',
  toolCalls: [
    { tool: 'system-stats', input: {}, output: 'disk=42%', isError: false, startedAt: 'a', finishedAt: 'b' },
  ],
};

beforeEach(() => {
  mockSpawn.mockReset();
});

describe('scoreAgainstExpectedOutput', () => {
  it('maps a valid grader response onto each criterion', async () => {
    queueRun({
      wrapResult: JSON.stringify([
        { name: 'Mentions disk usage', passed: true, reasoning: 'Reports 42%.' },
        { name: 'Mentions uptime', passed: false, reasoning: 'No uptime mentioned.' },
      ]),
    });

    const result = await scoreAgainstExpectedOutput(baseInput);

    expect(result).toEqual([
      { name: 'Mentions disk usage', required: true, passed: true, reasoning: 'Reports 42%.' },
      { name: 'Mentions uptime', required: false, passed: false, reasoning: 'No uptime mentioned.' },
    ]);
  });

  it('strips markdown fences around the grader JSON array', async () => {
    queueRun({
      wrapResult:
        '```json\n[{"name": "Mentions disk usage", "passed": true, "reasoning": "ok"}, {"name": "Mentions uptime", "passed": true, "reasoning": "ok"}]\n```',
    });

    const result = await scoreAgainstExpectedOutput(baseInput);

    expect(result.every((r) => r.passed)).toBe(true);
  });

  it('defaults a criterion to failed when the grader omits it', async () => {
    queueRun({
      wrapResult: JSON.stringify([{ name: 'Mentions disk usage', passed: true, reasoning: 'ok' }]),
    });

    const result = await scoreAgainstExpectedOutput(baseInput);

    const uptime = result.find((r) => r.name === 'Mentions uptime');
    expect(uptime).toEqual({
      name: 'Mentions uptime',
      required: false,
      passed: false,
      reasoning: 'Grader did not return a result for this criterion',
    });
  });

  it('rejects unparseable grader output', async () => {
    queueRun({ wrapResult: 'the run looks fine to me' });

    await expect(scoreAgainstExpectedOutput(baseInput)).rejects.toThrow(/did not contain a JSON array/i);
  });

  it('rejects a non-zero grader exit code', async () => {
    queueRun({ stdout: '', exitCode: 1 });

    await expect(scoreAgainstExpectedOutput(baseInput)).rejects.toThrow(/grader exited with code 1/i);
  });

  it('kills the process and rejects if the grader hangs past the timeout', async () => {
    jest.useFakeTimers();
    try {
      const proc = new FakeChildProcess();
      proc.kill = jest.fn(() => proc.emit('close', null));
      mockSpawn.mockReturnValueOnce(proc);

      const promise = scoreAgainstExpectedOutput(baseInput);
      const assertion = expect(promise).rejects.toThrow(/timed out/i);

      jest.advanceTimersByTime(120_000);
      await assertion;

      expect(proc.kill).toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });
});
