import { askLines } from '@/ai/client';
import type { LevelStats } from '@/ai/runStats';

/**
 * The Oracle: a terminal NPC that comments on how your run is going.
 *
 * Online, it asks the model for fresh lines built from live run stats.
 * Offline (no gateway, timeout, bad reply), it uses deterministic lines built
 * from the same stats, so the advice is still specific and the game never
 * waits on the network.
 */

export type OracleSource = 'ai' | 'offline';

export interface OracleReply {
  lines: string[];
  source: OracleSource;
}

const MAX_LINES = 3;
const MAX_CHARS = 90;

export const ORACLE_SYSTEM = `You are the Oracle, a glitchy but kind archive terminal in a 2D pixel platformer called Decodify.
The world is a corrupted digital archive. The hero presses X to "Bit Flip": blue 0-blocks and pink 1-blocks swap between solid and ghost. Only one set is solid at a time. Flipping works in mid-air, but is refused if blocks would appear inside the hero.
Speak in short, playful terminal-style lines. Give one concrete, useful tip based on the stats. Never mention being an AI.`;

/** Build the user prompt from run stats. Pure, for tests. */
export function buildOraclePrompt(stats: LevelStats, mood: 'greeting' | 'hint'): string {
  const facts = [
    `Level: "${stats.levelName}" (${stats.levelId}).`,
    `Time in level: ${stats.seconds}s.`,
    `Deaths: ${stats.deaths} (falls into pits: ${stats.falls}, hazards: ${stats.hazardDeaths}).`,
    `Enemy hits: ${stats.hurts}.`,
    `Bit flips: ${stats.flips}, refused flips: ${stats.blockedFlips}.`,
    `Decode packets found: ${stats.packets}.`,
  ];
  if (stats.hotspotColumn !== null && stats.hotspotDeaths >= 2) {
    facts.push(`They keep dying near tile column ${stats.hotspotColumn} (${stats.hotspotDeaths} times).`);
  }
  const ask =
    mood === 'greeting'
      ? 'Write 3 lines the Oracle says when the hero walks up.'
      : 'The hero is struggling. Write 2 lines: a sympathetic remark, then one specific tip.';
  return `${facts.join('\n')}\n${ask}\nEach line under 12 words. No quotes, no numbering, no emojis.`;
}

/** Clamp model output to something that fits a speech bubble. Pure, for tests. */
export function sanitizeLines(lines: string[] | null | undefined): string[] | null {
  if (!lines) return null;
  const cleaned = lines
    .map((line) =>
      line
        .replace(/^["'“”‘’`]+|["'“”‘’`]+$/g, '')
        .replace(/^(oracle|the oracle)\s*:\s*/i, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter((line) => line.length > 0 && !/^as an ai\b/i.test(line))
    .map((line) => (line.length > MAX_CHARS ? `${line.slice(0, MAX_CHARS - 1).trimEnd()}…` : line))
    .slice(0, MAX_LINES);
  return cleaned.length > 0 ? cleaned : null;
}

/**
 * Deterministic lines from the same stats the model sees. Pure, for tests.
 * The most specific problem wins, so offline advice is still useful.
 */
export function fallbackLines(stats: LevelStats, mood: 'greeting' | 'hint'): string[] {
  const tip = fallbackTip(stats);

  if (mood === 'hint') {
    const remark =
      stats.deaths >= 6
        ? `${stats.deaths} crashes logged. Persistence detected.`
        : 'Signal unstable. Recalibrating advice...';
    return [remark, tip];
  }

  if (stats.deaths === 0 && stats.hurts === 0) {
    return [
      `> ORACLE ONLINE. Welcome to ${stats.levelName}.`,
      stats.flips === 0 ? 'Press X to flip reality: 0 or 1.' : 'Clean run so far. Impressive bits.',
      tip,
    ];
  }
  return [`> ${stats.deaths} crash reports in ${stats.levelName}.`, tip, 'Reboot. Retry. Decode.'];
}

function fallbackTip(stats: LevelStats): string {
  if (stats.blockedFlips >= 2) return 'Flips fail if blocks would land on you. Step clear first.';
  if (stats.falls >= 2 && stats.flips <= stats.falls) {
    return 'Falling? Flip mid-jump so the next blocks catch you.';
  }
  if (stats.falls >= 2) return 'Check which color is solid before you leap.';
  if (stats.hazardDeaths >= 2) return 'Hazards keep a rhythm. Watch one cycle, then go.';
  if (stats.hurts >= 2) return 'Land on bugs from above, or flip blocks onto them.';
  if (stats.hotspotColumn !== null && stats.hotspotDeaths >= 2) {
    return 'Same spot again? Slow down there and plan the flip.';
  }
  return 'Ghost blocks become solid when you flip. Use both.';
}

/**
 * Talks to the model with two safety nets: a cooldown after any failure (so an
 * offline game does not fire a request on every death) and in-flight dedupe.
 */
class OracleService {
  private offlineUntil = 0;
  private inFlight: Promise<OracleReply> | null = null;
  /** The last source we actually got, for the "AI / OFFLINE" status tag. */
  lastSource: OracleSource = 'offline';

  /** Fallback lines immediately, never a promise: use for first paint. */
  instant(stats: LevelStats, mood: 'greeting' | 'hint'): OracleReply {
    return { lines: fallbackLines(stats, mood), source: 'offline' };
  }

  /** Resolve to AI lines when possible, fallback lines otherwise. Never rejects. */
  async consult(stats: LevelStats, mood: 'greeting' | 'hint'): Promise<OracleReply> {
    if (Date.now() < this.offlineUntil) return this.instant(stats, mood);
    if (this.inFlight) return this.inFlight;

    this.inFlight = (async () => {
      try {
        const raw = await askLines(buildOraclePrompt(stats, mood), {
          system: ORACLE_SYSTEM,
          temperature: 0.8,
        });
        const lines = sanitizeLines(raw);
        if (lines) {
          this.lastSource = 'ai';
          return { lines, source: 'ai' as const };
        }
      } catch {
        // askLines already swallows errors; this is belt and braces.
      }
      this.lastSource = 'offline';
      this.offlineUntil = Date.now() + 45_000;
      return this.instant(stats, mood);
    })();

    try {
      return await this.inFlight;
    } finally {
      this.inFlight = null;
    }
  }
}

export const oracle = new OracleService();
