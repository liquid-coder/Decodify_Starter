/**
 * The story of Decodify, told one chapter per level.
 *
 * ECHO is the last archivist process still awake and guides the player.
 * NULL is the corruption that split the Archive's reality into 0 and 1.
 * Each level opens with its chapter; clearing the last level plays the
 * epilogue. Every chapter plays once per browser and can be skipped.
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
      echo('This meadow is the surface of the Archive. Every memory of this world is stored beneath it.'),
      echo('Something down there is eating the data. First, show me you can run and jump. Reach the flag.'),
    ],
  },
  '1-2': {
    label: 'CHAPTER 2',
    title: 'The Toolkit',
    lines: [
      echo('Nice moves. The old tools still work up here: springs, moving platforms, friendly locals.'),
      echo('The entrance to the Archive is past this field. Use everything you find.'),
      nul('...who is writing to my disk?'),
      echo('Did you hear that? Keep moving.'),
    ],
  },
  '2-1': {
    label: 'CHAPTER 3',
    title: 'Boot Sector',
    lines: [
      echo("We're inside. Look at the blocks: the corruption split reality in two. 0 and 1."),
      nul('ONLY ONE BIT CAN BE REAL. AND I DECIDE WHICH.'),
      echo('Not anymore. Press X and YOU decide. Blue 0-blocks and pink 1-blocks swap places.'),
      echo('Collect the data packets in order. They spell B-I-T, the first key to the kernel.'),
    ],
  },
  '2-2': {
    label: 'CHAPTER 4',
    title: 'Firewall Corridor',
    lines: [
      echo('BIT recovered! But NULL has turned the firewall against us.'),
      nul('THE FIREWALL PROTECTS ME NOW. AND MY BUGS ARE HUNGRY.'),
      echo('The beams flicker before they fire. Watch the rhythm. Stomp the Bugs before they blink at you.'),
      echo('Recover B-Y-T-E. With two keys, the kernel door opens.'),
    ],
  },
  '2-3': {
    label: 'CHAPTER 5',
    title: 'Kernel Climb',
    lines: [
      echo('This is the kernel stack. NULL is waiting at the very top.'),
      nul('YOU CANNOT DECODE ME. I AM THE CORRUPTION.'),
      echo('Then we decode everything else. D-E-C-O-D-E, in order, all the way up.'),
      echo("Flip in mid-air. Trust the spring. I'm right here with you."),
    ],
  },
};

/** Epilogue played after clearing the final level. */
export const ENDING: StoryChapter = {
  label: 'EPILOGUE',
  title: 'Archive Restored',
  lines: [
    nul('NO... THE WORD... IT IS BEING READ...'),
    echo('DECODE. The last key. The Archive is rewriting itself, block by block.'),
    nul('I WAS ONLY... ONE FLIPPED BIT...'),
    echo('And now you are restored too. Every memory in this world is safe again.'),
    echo('Thank you, runner. Your name is in the logs now. The Archive will remember you.'),
  ],
};

/** The level whose clear plays the epilogue. */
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
