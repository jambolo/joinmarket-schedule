import fs from 'node:fs';
import { PassThrough } from 'node:stream';
import { text } from 'node:stream/consumers';
import { describe, expect, it } from 'vitest';
import { explain, explainStep, type ExplainedStep, type Step } from './schedule.js';

const FIXTURE = new URL('../test/TUMBLE.schedule', import.meta.url);

function makeStep(overrides: Partial<Step> = {}): Step {
  return { mixdepth: 0, portion: 0, counterparties: 9, address: 'INTERNAL', wait: 11, rounding: 16, ...overrides };
}

describe('explainStep', () => {
  it('explains a sweep to the next mixdepth', () => {
    expect(explainStep(1, makeStep(), 0, 5, false)).toBe(
      '1: Send mixdepth 0 to mixdepth 1 using 9 counterparties. Then wait 11 minutes after confirmation.\n',
    );
  });

  it('wraps INTERNAL around the last mixdepth', () => {
    expect(explainStep(1, makeStep({ mixdepth: 4, counterparties: 3, wait: 5 }), 0, 5, false)).toContain(
      'mixdepth 4 to mixdepth 0',
    );
  });

  it('explains a fractional portion as a percentage', () => {
    expect(
      explainStep(2, makeStep({ mixdepth: 1, portion: 0.5, counterparties: 4, address: 'addrask', wait: 10 }), 0, 5, false),
    ).toBe(
      '2: Send 50% of mixdepth 1 to a user-supplied address using 4 counterparties. Then wait 10 minutes after confirmation.\n',
    );
  });

  it('explains satoshi amounts, rounding, and an unconfirmed txid', () => {
    expect(
      explainStep(
        3,
        makeStep({ mixdepth: 2, portion: 100000, counterparties: 6, address: 'bc1qaddr', wait: 5, rounding: 8 }),
        'abc123',
        5,
        false,
      ),
    ).toBe(
      "3: Send 100000 satoshis from mixdepth 2 to 'bc1qaddr' using 6 counterparties, rounding the amount to 8 places." +
        ' Then wait 5 minutes after confirmation. (unconfirmed, txid: abc123)\n',
    );
  });

  it('marks a completed step', () => {
    expect(explainStep(4, makeStep(), 1, 5, false)).toContain('(completed)');
  });

  it('returns a JSON object reflecting completion state', () => {
    expect(
      explainStep(
        1,
        makeStep({ mixdepth: 2, portion: 0.5, counterparties: 4, address: 'addrask', wait: 10, rounding: 8 }),
        1,
        5,
        true,
      ),
    ).toEqual({
      mixdepth: 2,
      portion: 0.5,
      counterparties: 4,
      address: 'addrask',
      wait: 10,
      rounding: 8,
      completed: true,
    });
    expect(explainStep(1, makeStep({ mixdepth: 2, counterparties: 4, wait: 10 }), 'abc123', 5, true)).toEqual({
      mixdepth: 2,
      portion: 0,
      counterparties: 4,
      address: 'INTERNAL',
      wait: 10,
      rounding: 16,
      completed: false,
      txid: 'abc123',
    });
  });
});

describe('explain', () => {
  it('explains the TUMBLE schedule fixture as text', async () => {
    const output = new PassThrough();
    explain(fs.createReadStream(FIXTURE), output, 5, false);
    const result = await text(output);
    expect(result).toContain(
      '1: Send mixdepth 1 to mixdepth 2 using 5 counterparties. Then wait 99.65 minutes after confirmation. (completed)\n',
    );
    expect(result).toContain('(unconfirmed, txid: txid)');
    expect(result.endsWith('Total expected time is 6 hours, 24 minutes.\n')).toBe(true);
  });

  it('explains the TUMBLE schedule fixture as JSON', async () => {
    const output = new PassThrough();
    explain(fs.createReadStream(FIXTURE), output, 5, true);
    const result = JSON.parse(await text(output)) as ExplainedStep[];
    expect(result).toHaveLength(8);
    expect(result[0]).toEqual({
      mixdepth: 1,
      portion: 0,
      counterparties: 5,
      address: 'INTERNAL',
      wait: 99.65,
      rounding: 16,
      completed: true,
    });
    expect(result[1]?.txid).toBe('txid');
  });
});
