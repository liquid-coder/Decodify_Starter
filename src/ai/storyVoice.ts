import { ask } from '@/ai/client';
import { bus } from '@/core/EventBus';
import type { Speaker } from '@/data/story';
import { formatTime } from '@/systems/LevelClock';

/**
 * Story Voice: one personalised line per story scene, written by the model
 * from the player's journey (deaths, clear times, Cipher Cards).
 *
 * NULL taunts you before each chapter and in the sealed ending; ECHO thanks
 * you in the true ending. The request starts when the scene opens and the
 * line plays near the end. If the model has not answered by then, or is
 * offline, a deterministic line built from the same facts plays instead, so
 * the story never waits on the network and never breaks without AI.
 */

export type VoiceSource = 'ai' | 'offline';

export interface VoiceLine {
  speaker: Speaker;
  text: string;
  source: VoiceSource;
}

export interface StoryContext {
  mode: 'chapter' | 'true-ending' | 'sealed-ending';
  /** The chapter being opened, e.g. "Firewall Corridor". */
  chapterTitle: string;
  /** The level cleared just before this scene, if any. */
  previous?: {
    levelId: string;
    name: string;
    deaths: number;
    /** Clear time in ms, when known. */
    ms?: number;
    packets?: number;
    packetTotal?: number;
  };
  totalDeaths: number;
  cardsOwned: number;
  cardTotal: number;
  /** Card numbers the player has passed but not found, e.g. [2]. */
  missedCards: number[];
}

const MAX_CHARS = 120;
const OFFLINE_COOLDOWN_MS = 45_000;

const WORLD = `Decodify is a 2D pixel platformer set in a corrupted digital archive. The hero presses X to "Bit Flip" between blue 0-blocks and pink 1-blocks. NULL, a glitch, sealed the Archive's core in the Vault, which needs five hidden Cipher Cards. ECHO is the friendly archivist robot guiding the hero.`;

/** Which character speaks the personal line in each scene. */
export function voiceSpeaker(mode: StoryContext['mode']): Speaker {
  return mode === 'true-ending' ? 'echo' : 'null';
}

/** System prompt for the speaking character. Pure, for tests. */
export function voiceSystem(mode: StoryContext['mode']): string {
  return voiceSpeaker(mode) === 'null'
    ? `${WORLD}\nYou are NULL: smug, theatrical, glitchy, SHOUTS IN CAPITALS. Taunt the hero about the stats you are given. Never mention being an AI.`
    : `${WORLD}\nYou are ECHO: warm, grateful, a little nerdy. Thank the hero, mentioning the stats you are given. Never mention being an AI.`;
}

/** The user prompt: just the facts. Pure, for tests. */
export function buildStoryPrompt(ctx: StoryContext): string {
  const facts: string[] = [];
  if (ctx.mode === 'chapter') facts.push(`The hero is about to enter "${ctx.chapterTitle}".`);
  if (ctx.mode === 'true-ending') facts.push('The hero opened the Vault with all five cards and saved the Archive.');
  if (ctx.mode === 'sealed-ending') facts.push('The hero reached the Vault, but it stayed sealed because cards are missing.');
  if (ctx.previous) {
    const p = ctx.previous;
    facts.push(`They just cleared "${p.name}" with ${p.deaths} death${p.deaths === 1 ? '' : 's'}.`);
    if (p.ms !== undefined) facts.push(`Clear time: ${formatTime(p.ms)}.`);
    if (p.packetTotal) facts.push(`Data packets decoded there: ${p.packets ?? 0} of ${p.packetTotal}.`);
  }
  facts.push(`Total deaths so far: ${ctx.totalDeaths}.`);
  facts.push(`Cipher Cards found: ${ctx.cardsOwned} of ${ctx.cardTotal}.`);
  if (ctx.missedCards.length > 0) facts.push(`They walked past card ${ctx.missedCards.join(' and ')} without finding it.`);
  return `${facts.join('\n')}\nWrite ONE line of dialogue, under 18 words, about one of these facts. No quotes, no name prefix, no emojis.`;
}

/** Clean a model reply into one short line, or null. Pure, for tests. */
export function sanitizeStoryLine(raw: string | null | undefined, speaker: Speaker): string | null {
  if (!raw) return null;
  const first = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  if (!first) return null;
  let line = first
    .replace(/^(null|echo)\s*:\s*/i, '')
    .replace(/^["'“”‘’`*]+|["'“”‘’`*]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (line.length < 4 || /\bas an ai\b/i.test(line)) return null;
  if (line.length > MAX_CHARS) line = `${line.slice(0, MAX_CHARS - 1).trimEnd()}…`;
  return speaker === 'null' ? line.toUpperCase() : line;
}

/** Deterministic line from the same facts the model sees. Pure, for tests. */
export function fallbackStoryLine(ctx: StoryContext): string {
  const p = ctx.previous;
  if (ctx.mode === 'true-ending') {
    return ctx.totalDeaths === 0
      ? `Five cards and not a single reboot. Runner, you are a legend in these logs.`
      : `${ctx.totalDeaths} reboots, five cards, one stubborn runner. The logs will remember every one.`;
  }
  if (ctx.mode === 'sealed-ending') {
    return `${ctx.cardsOwned} OF ${ctx.cardTotal} CARDS. INCOMPLETE DATA. INCOMPLETE HERO.`;
  }
  const name = p?.name.toUpperCase();
  if (p && p.deaths >= 5) return `${p.deaths} CRASHES IN ${name}. MY CORRUPTION IS WINNING.`;
  if (ctx.missedCards.length > 0) return `YOU LEFT CARD ${ctx.missedCards[0]} BEHIND. I AM KEEPING IT WARM FOR YOU.`;
  if (p && p.deaths === 0) return `ZERO DEATHS IN ${name}? LUCKY BITS. IT WILL NOT LAST IN ${ctx.chapterTitle.toUpperCase()}.`;
  if (p?.ms !== undefined) return `${formatTime(p.ms)} TO CLEAR ${name}? I REWRITE SECTORS FASTER THAN THAT.`;
  return `${ctx.cardsOwned} CARDS WILL NOT SAVE YOU, RUNNER.`;
}

/* ---------------------------------------------------------------- journey */

/**
 * Session journey for the prompts: deaths per level and in total. Kept
 * separate from runStats, which resets itself the moment a level is cleared.
 */
class Journey {
  totalDeaths = 0;
  private deaths = new Map<string, number>();
  private started = false;

  start(): void {
    if (this.started) return;
    this.started = true;
    bus.on('player:died', ({ levelId }) => {
      this.totalDeaths += 1;
      this.deaths.set(levelId, (this.deaths.get(levelId) ?? 0) + 1);
    });
  }

  deathsIn(levelId: string): number {
    return this.deaths.get(levelId) ?? 0;
  }
}

export const journey = new Journey();

/* ---------------------------------------------------------------- service */

class StoryVoice {
  private offlineUntil = 0;

  /** The fallback line, instantly. */
  instant(ctx: StoryContext): VoiceLine {
    return { speaker: voiceSpeaker(ctx.mode), text: fallbackStoryLine(ctx), source: 'offline' };
  }

  /** Resolves to an AI line, or the fallback line. Never rejects. */
  async request(ctx: StoryContext): Promise<VoiceLine> {
    if (Date.now() < this.offlineUntil) return this.instant(ctx);
    const speaker = voiceSpeaker(ctx.mode);
    try {
      const raw = await ask(buildStoryPrompt(ctx), { system: voiceSystem(ctx.mode), temperature: 0.9 });
      const text = sanitizeStoryLine(raw, speaker);
      if (text) return { speaker, text, source: 'ai' };
    } catch {
      // ask() already returns null on failure; belt and braces.
    }
    this.offlineUntil = Date.now() + OFFLINE_COOLDOWN_MS;
    return this.instant(ctx);
  }
}

export const storyVoice = new StoryVoice();
