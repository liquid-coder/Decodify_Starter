import { SAVE_KEY } from '@/config/game';

/** Minimal storage interface so the save system is testable in Node. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface BestEntry {
  coins: number;
  score: number;
}

export interface SaveData {
  version: 1;
  /** Level ids the player may enter. */
  unlocked: string[];
  /** Personal bests per level id. */
  best: Record<string, BestEntry>;
  /** Fastest clear per level id, in ms. Optional so version-1 saves stay valid. */
  times?: Record<string, number>;
  /** Level ids whose Cipher Card has been found. Optional for old saves. */
  cards?: string[];
}

const DEFAULT_UNLOCKED = ['1-1'];

function defaultSave(): SaveData {
  return { version: 1, unlocked: [...DEFAULT_UNLOCKED], best: {} };
}

function detectStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined') return null;
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

/**
 * Progress persistence. Deliberately boring: one JSON blob, one version field.
 *
 * If you add fields later, bump `version` and extend `migrate()` so old saves
 * keep working instead of silently resetting a participant's progress.
 */
export class SaveManager {
  private data: SaveData;

  constructor(private storage: StorageLike | null = detectStorage()) {
    this.data = this.load();
  }

  private load(): SaveData {
    if (!this.storage) return defaultSave();
    try {
      const raw = this.storage.getItem(SAVE_KEY);
      if (!raw) return defaultSave();
      return this.migrate(JSON.parse(raw) as Partial<SaveData>);
    } catch {
      return defaultSave();
    }
  }

  private migrate(raw: Partial<SaveData>): SaveData {
    if (raw.version !== 1) return defaultSave();
    return {
      version: 1,
      unlocked:
        Array.isArray(raw.unlocked) && raw.unlocked.length > 0
          ? [...new Set([...DEFAULT_UNLOCKED, ...raw.unlocked])]
          : [...DEFAULT_UNLOCKED],
      best: raw.best && typeof raw.best === 'object' ? raw.best : {},
      times: raw.times && typeof raw.times === 'object' ? raw.times : {},
      cards: Array.isArray(raw.cards) ? raw.cards.filter((c): c is string => typeof c === 'string') : [],
    };
  }

  private persist(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(SAVE_KEY, JSON.stringify(this.data));
    } catch {
      // Private mode / quota — progress simply will not persist.
    }
  }

  get snapshot(): SaveData {
    return {
      version: this.data.version,
      unlocked: [...this.data.unlocked],
      best: { ...this.data.best },
      times: { ...(this.data.times ?? {}) },
      cards: [...(this.data.cards ?? [])],
    };
  }

  isUnlocked(levelId: string): boolean {
    return this.data.unlocked.includes(levelId);
  }

  unlock(levelId: string): void {
    if (this.isUnlocked(levelId)) return;
    this.data.unlocked.push(levelId);
    this.persist();
  }

  /** Unlock every provided level id (used by the Level Select judge shortcut). */
  unlockAll(levelIds: string[]): void {
    let changed = false;
    for (const id of levelIds) {
      if (!this.isUnlocked(id)) {
        this.data.unlocked.push(id);
        changed = true;
      }
    }
    if (changed) this.persist();
  }

  bestFor(levelId: string): BestEntry | undefined {
    return this.data.best[levelId];
  }

  recordBest(levelId: string, entry: BestEntry): void {
    const previous = this.data.best[levelId];
    this.data.best[levelId] = {
      coins: Math.max(previous?.coins ?? 0, entry.coins),
      score: Math.max(previous?.score ?? 0, entry.score),
    };
    this.persist();
  }

  /** Fastest clear time for a level, in ms. */
  bestTime(levelId: string): number | undefined {
    return this.data.times?.[levelId];
  }

  /** Store a clear time. Returns true if it is a new personal best. */
  recordTime(levelId: string, ms: number): boolean {
    if (!Number.isFinite(ms) || ms <= 0) return false;
    const previous = this.data.times?.[levelId];
    if (previous !== undefined && previous <= ms) return false;
    this.data.times = { ...(this.data.times ?? {}), [levelId]: Math.round(ms) };
    this.persist();
    return true;
  }

  /** Has the Cipher Card of this level been found? */
  hasCard(levelId: string): boolean {
    return this.data.cards?.includes(levelId) ?? false;
  }

  /** Store a found Cipher Card. Returns false if it was already owned. */
  addCard(levelId: string): boolean {
    if (this.hasCard(levelId)) return false;
    this.data.cards = [...(this.data.cards ?? []), levelId];
    this.persist();
    return true;
  }

  /** How many of the given card levels are owned. */
  cardCount(levelIds: readonly string[]): number {
    return levelIds.filter((id) => this.hasCard(id)).length;
  }

  reset(): void {
    this.data = defaultSave();
    this.persist();
  }
}

export const save = new SaveManager();
