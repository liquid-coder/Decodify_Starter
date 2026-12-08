import { describe, expect, it } from 'vitest';
import {
  buildStoryPrompt,
  fallbackStoryLine,
  sanitizeStoryLine,
  voiceSpeaker,
  type StoryContext,
} from '@/ai/storyVoice';

const base: StoryContext = {
  mode: 'chapter',
  chapterTitle: 'Firewall Corridor',
  previous: { levelId: '2-1', name: 'Boot Sector', deaths: 7, ms: 83_450, packets: 2, packetTotal: 3 },
  totalDeaths: 9,
  cardsOwned: 2,
  cardTotal: 5,
  missedCards: [],
};

describe('story voice', () => {
  it('lets NULL taunt in chapters and the sealed ending, ECHO thank in the true one', () => {
    expect(voiceSpeaker('chapter')).toBe('null');
    expect(voiceSpeaker('sealed-ending')).toBe('null');
    expect(voiceSpeaker('true-ending')).toBe('echo');
  });

  it('puts the journey facts in the prompt', () => {
    const prompt = buildStoryPrompt({ ...base, missedCards: [2] });
    expect(prompt).toContain('Firewall Corridor');
    expect(prompt).toContain('"Boot Sector" with 7 deaths');
    expect(prompt).toContain('01:23.45');
    expect(prompt).toContain('2 of 3');
    expect(prompt).toContain('card 2');
  });

  it('cleans model replies into one short line, shouting for NULL', () => {
    expect(sanitizeStoryLine('NULL: "seven crashes, runner?"\nmore text', 'null')).toBe('SEVEN CRASHES, RUNNER?');
    expect(sanitizeStoryLine('Echo: Thank you, runner.', 'echo')).toBe('Thank you, runner.');
    expect(sanitizeStoryLine('As an AI, I cannot', 'echo')).toBeNull();
    expect(sanitizeStoryLine('   ', 'null')).toBeNull();
    expect(sanitizeStoryLine(null, 'null')).toBeNull();
    expect(sanitizeStoryLine('x'.repeat(300), 'echo')?.length).toBe(120);
  });

  it('builds fallback lines from the same facts', () => {
    expect(fallbackStoryLine(base)).toBe('7 CRASHES IN BOOT SECTOR. MY CORRUPTION IS WINNING.');
    expect(fallbackStoryLine({ ...base, previous: { ...base.previous!, deaths: 1 }, missedCards: [3] })).toContain('CARD 3');
    expect(fallbackStoryLine({ ...base, previous: { ...base.previous!, deaths: 0 } })).toContain('ZERO DEATHS');
    expect(fallbackStoryLine({ ...base, mode: 'sealed-ending', cardsOwned: 3 })).toContain('3 OF 5 CARDS');
    expect(fallbackStoryLine({ ...base, mode: 'true-ending' })).toContain('9 reboots');
  });
});
