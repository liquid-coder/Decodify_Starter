import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildOraclePrompt, fallbackLines, oracle, sanitizeLines } from '@/ai/oracle';
import { findHotspot, type LevelStats } from '@/ai/runStats';

function stats(overrides: Partial<LevelStats> = {}): LevelStats {
  return {
    levelId: '2-1',
    levelName: 'Boot Sector',
    deaths: 0,
    hurts: 0,
    falls: 0,
    hazardDeaths: 0,
    flips: 0,
    blockedFlips: 0,
    packets: 0,
    hotspotColumn: null,
    hotspotDeaths: 0,
    seconds: 12,
    ...overrides,
  };
}

describe('Oracle offline fallback', () => {
  it('greets a fresh player and teaches the flip key', () => {
    const lines = fallbackLines(stats(), 'greeting');
    expect(lines).toHaveLength(3);
    expect(lines.join(' ')).toContain('Boot Sector');
    expect(lines.join(' ')).toContain('X');
  });

  it('gives the most specific tip for the player’s actual problem', () => {
    expect(fallbackLines(stats({ deaths: 3, blockedFlips: 3 }), 'hint')[1]).toMatch(/step clear/i);
    expect(fallbackLines(stats({ deaths: 3, falls: 3 }), 'hint')[1]).toMatch(/mid-jump/i);
    expect(fallbackLines(stats({ deaths: 3, hazardDeaths: 3 }), 'hint')[1]).toMatch(/rhythm/i);
    expect(fallbackLines(stats({ hurts: 2 }), 'hint')[1]).toMatch(/bugs/i);
  });

  it('is deterministic for the same stats', () => {
    const s = stats({ deaths: 4, falls: 2, flips: 9 });
    expect(fallbackLines(s, 'hint')).toEqual(fallbackLines(s, 'hint'));
  });
});

describe('Oracle model output handling', () => {
  it('cleans quotes, speaker labels, and over-long lines', () => {
    const long = 'x'.repeat(200);
    const lines = sanitizeLines(['"Oracle: Flip early."', '', 'As an AI, I cannot', long, 'extra']);
    expect(lines?.[0]).toBe('Flip early.');
    expect(lines?.[1].length).toBeLessThanOrEqual(90);
    expect(lines).toHaveLength(3);
  });

  it('returns null for empty or missing replies', () => {
    expect(sanitizeLines(null)).toBeNull();
    expect(sanitizeLines(['', '  '])).toBeNull();
  });

  it('puts live stats into the prompt', () => {
    const prompt = buildOraclePrompt(stats({ deaths: 5, hotspotColumn: 24, hotspotDeaths: 4 }), 'hint');
    expect(prompt).toContain('Deaths: 5');
    expect(prompt).toContain('column 24');
  });
});

describe('Oracle service when the gateway is down', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('falls back instead of throwing, then stops calling the network for a while', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);

    const first = await oracle.consult(stats({ deaths: 3, falls: 3 }), 'hint');
    expect(first.source).toBe('offline');
    expect(first.lines.length).toBeGreaterThan(0);

    const second = await oracle.consult(stats({ deaths: 6, falls: 6 }), 'hint');
    expect(second.source).toBe('offline');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('death hotspot', () => {
  it('finds the column with the most nearby deaths', () => {
    expect(findHotspot([]).column).toBeNull();
    const { column, count } = findHotspot([10, 40, 41, 42, 70]);
    expect(column).toBeGreaterThanOrEqual(40);
    expect(column).toBeLessThanOrEqual(42);
    expect(count).toBe(3);
  });
});
