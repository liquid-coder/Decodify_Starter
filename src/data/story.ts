/**
 * The story of Decodify, told one chapter per level.
 *
 * ECHO is the last archivist process still awake and guides the player.
 * NULL is the corruption that split the Archive's reality into 0 and 1.
 * NULL has sealed the Archive's core in the Vault, which needs the five
 * Cipher Cards hidden one per level. Each level opens with its chapter.
 * Clearing 2-3 with every card plays the true ending; with cards missing,
 * a sealed ending lists what is left. Chapters play once and can be skipped.
 */

export type Speaker = 'echo' | 'null';

export interface StoryLine {
  speaker: Speaker;
  text: string;
}

export interface StoryChapter {
  /** Small heading, e.g. "CHAPTER 3". */
  label: string;
  title: string;
  lines: StoryLine[];
}

export const SPEAKERS: Record<Speaker, { name: string; color: number; css: string }> = {
  echo: { name: 'ECHO', color: 0x34d1ff, css: '#34d1ff' },
  null: { name: 'NULL', color: 0xff4fd8, css: '#ff4fd8' },
};

const echo = (text: string): StoryLine => ({ speaker: 'echo', text });
const nul = (text: string): StoryLine => ({ speaker: 'null', text });

/** Chapter shown when a level starts, keyed by level id. */
export const CHAPTERS: Record<string, StoryChapter> = {
  '1-1': {
    label: 'CHAPTER 1',
    title: 'Surface Layer',
    lines: [
      echo("Oh! A runner. Finally. I'm ECHO, the last archivist process still awake."),
      echo('Below this meadow lies the Archive: every memory of this world. NULL has locked its core inside the Vault.'),
      echo('The Vault opens only with five Cipher Cards, and NULL hid one in every sector.'),
      echo('Card 1 is somewhere up high in this field. Springs can take you higher than your legs can.'),
    ],
  },
  '1-2': {
    label: 'CHAPTER 2',
    title: 'The Toolkit',
    lines: [
      echo('Every card also reveals a strip of the Vault blueprint. Check it on the level screen.'),
      echo('Card 2 is above the floating platforms. Climb higher than you think you need to.'),
      nul('...who is stealing my keys?'),
      echo('Did you hear that? Keep moving. The Archive entrance is past this field.'),
    ],
  },
  '2-1': {
    label: 'CHAPTER 3',
    title: 'Boot Sector',
    lines: [
      echo("We're inside. Look at the blocks: NULL split reality in two. 0 and 1."),
      nul('ONLY ONE BIT CAN BE REAL. AND I DECIDE WHICH.'),
      echo('Not anymore. Press X and YOU decide. Blue 0-blocks and pink 1-blocks swap places.'),
      echo('Take the packets in order, B-I-T. Card 3 floats over the flip pit: grab it mid-jump, then flip to land.'),
    ],
  },
  '2-2': {
    label: 'CHAPTER 4',
    title: 'Firewall Corridor',
    lines: [
      echo('NULL turned the firewall against us. The beams flicker before they fire, so watch the rhythm.'),
      nul('MY BUGS GUARD THE FOURTH CARD. COME AND TAKE IT.'),
      echo('Card 4 sits on a blue ledge past the pink crusher shelf. Jump off the pink, flip to blue in mid-air.'),
      echo('And recover B-Y-T-E on the way. Two keys down, one to go.'),
    ],
  },
  '2-3': {
    label: 'CHAPTER 5',
    title: 'Kernel Climb',
    lines: [
      echo('The kernel stack. The Vault is at the very top, and so is NULL.'),
      nul('WITHOUT ALL FIVE CARDS, MY VAULT STAYS SHUT. FOREVER.'),
      echo('Card 5 waits above the Bug ledge, over the pink blocks. Then D-E-C-O-D-E, in order, all the way up.'),
      echo("Flip in mid-air. Trust the spring. I'm right here with you."),
    ],
  },
};

/** True ending: 2-3 cleared with all five Cipher Cards. */
export const ENDING: StoryChapter = {
  label: 'EPILOGUE',
  title: 'Archive Restored',
  lines: [
    echo('Five cards. Five slots. Inserting... the Vault is opening!'),
    nul('NO... THE WORD... IT IS BEING READ...'),
    echo('DECODE. The last key. The Archive is rewriting itself, block by block.'),
    nul('I WAS ONLY... ONE FLIPPED BIT...'),
    echo('And now you are restored too. Every memory in this world is safe again.'),
    echo('Thank you, runner. Your name is in the logs now. The Archive will remember you.'),
  ],
};

/** A card the player still has to find, for the sealed ending. */
export interface MissingCard {
  number: number;
  levelId: string;
  levelName: string;
}

/** Sealed ending: 2-3 cleared, but some Cipher Cards are still missing. */
export function sealedEnding(owned: number, total: number, missing: MissingCard[]): StoryChapter {
  const list = missing.map((m) => `Card ${m.number} (${m.levelId} ${m.levelName})`).join(', ');
  return {
    label: 'ENDING',
    title: 'The Vault Stays Sealed',
    lines: [
      echo(`We reached the top... but the Vault needs all ${total} Cipher Cards. We only have ${owned}.`),
      nul('HA. INCOMPLETE DATA. I WILL BE WAITING IN HERE.'),
      echo(`Still missing: ${list}.`),
      echo('Go back for them. Bring all five, and the Vault will open. I will be here.'),
    ],
  };
}

/** The level whose clear plays an ending. */
export const ENDING_AFTER = '2-3';

const SEEN_KEY = 'decodify.story.v1';

function readSeen(): string[] {
  try {
    const raw = globalThis.localStorage?.getItem(SEEN_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

/** Has this chapter ('1-1', ..., or 'ending') already been shown? */
export function storySeen(id: string): boolean {
  return readSeen().includes(id);
}

export function markStorySeen(id: string): void {
  const seen = readSeen();
  if (seen.includes(id)) return;
  seen.push(id);
  try {
    globalThis.localStorage?.setItem(SEEN_KEY, JSON.stringify(seen));
  } catch {
    // storage unavailable: the chapter just plays again next time
  }
}

/** Forget every seen chapter, so the story plays from the start again. */
export function resetStory(): void {
  try {
    globalThis.localStorage?.removeItem(SEEN_KEY);
  } catch {
    // nothing to reset
  }
}
