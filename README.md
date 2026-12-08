# Decodify: Corrupted Archive

**Decodify** is a 2D platformer built with Phaser 3 and TypeScript for the **Decode December: Online Preliminary Hackathon**. We started from the Decodify starter kit and added a second world, **the Corrupted Archive**. It has a reality-flipping core mechanic, new enemies and hazards, collectible decode packets, checkpoints, sound, a level timer and an AI Oracle that still works when the AI is offline.

> The archive is corrupted. Only one bit can be real at a time. Flip it, climb it, decode it.

**Play it live:** https://decodify-starter-five.vercel.app/ (the live site has no AI gateway, so the Oracle runs in offline mode)

## Quickstart

Install **Node 22.12+**, then:

```bash
npm install
npm run dev
```

Open the printed URL. On Windows PowerShell, use `npm.cmd` if `npm` is blocked by the script execution policy.

**Judges:** on Level Select, press **`U`** to unlock every level.

## Controls

| Action | Keys |
| :--- | :--- |
| Move | `A` / `D` or Left / Right |
| Jump | `Space`, `W`, `Z` or Up (hold for a higher jump) |
| **Bit Flip** | **`X`** or `J` |
| Talk to an NPC | walk up to it |
| Story: next line / skip chapter | `Space`, `Enter` or click / `Esc` |
| Pause | `Esc` or `P` |
| Restart level | `R` |
| Mute / unmute sound | `M` (remembered between visits) |
| Music on / off | `N` (remembered between visits) |
| Menus | Arrow keys or `WASD` to choose, `Space` / `Enter` to confirm |
| Unlock all levels (Level Select) | `U` |
| Tuning panel | `~` (backtick) |
| Erase saved progress | `R` twice on the title screen |

On touch devices, on-screen buttons appear automatically. Levels that use bits also get a `0|1` flip button.

## Story: the Vault heist

NULL, the glitch that split the Archive's reality into 0 and 1, has locked the Archive's core inside **the Vault**. The Vault opens only with **five Cipher Cards**, and NULL hid one in every level. **ECHO**, a small pixel archivist robot and the last process still awake, briefs you before each level on where the next card is hidden. NULL cuts in to taunt you.

| Chapter | Level | Briefing |
| :--- | :--- | :--- |
| 1 · Surface Layer | 1-1 | ECHO finds you and explains the Vault and the five cards. Card 1 is up high; use the spring |
| 2 · The Toolkit | 1-2 | Each card reveals part of the Vault blueprint. Card 2 is above the floating platforms |
| 3 · Boot Sector | 2-1 | ECHO hands you the Bit Flip. Card 3 floats over the flip pit: grab it mid-jump, then flip to land |
| 4 · Firewall Corridor | 2-2 | NULL's Bugs guard card 4: jump off the pink shelf and flip onto the blue ledge |
| 5 · Kernel Climb | 2-3 | Card 5 is above the Bug ledge, then the climb to the Vault at the top |

**Two endings.** Finishing 2-3 with **all five cards** opens the Vault for the true ending, *Archive Restored*, where NULL is decoded and turns out to be one flipped bit. Finishing with cards missing gives *The Vault Stays Sealed*: NULL escapes, and ECHO lists exactly which cards are missing and in which levels. Nobody gets stuck: every level can still be finished, but the true ending needs every card.

**Collecting cards:**
- Found cards are saved right away, so a death afterwards doesn't lose them.
- A card you already own shows as a faint "OWNED" outline.
- In a level, the HUD shows `CARD ?` or `CARD n/5`.
- On Level Select, each level card shows a gold card icon once its Cipher Card is found. The **Vault blueprint** in the top right reveals one strip per card, so you watch the plan come together.

**Story controls:** chapters play the first time you reach a level. Lines type out letter by letter: `Space` / `Enter` / click shows the rest of the line or moves to the next one, and `Esc` skips. The level and its timer stay paused during the story. Pressing `R` twice on the title screen erases progress, cards and seen chapters. Portraits and cards are pixel art drawn in code (`src/core/storyTextures.ts`). The script is in `src/data/story.ts`.

## Levels

| Level | Name | What it teaches |
| :--- | :--- | :--- |
| 1-1 | First Steps | Original starter level: run, jump, coins, stomp |
| 1-2 | The Toolkit | Original starter level: springs, moving platforms, NPCs |
| **2-1** | **Boot Sector** | Bit Flip basics: flip to cross bridges, walk through walls and flip in mid-air over a pit. Has a hidden ledge. Packets **B-I-T** |
| **2-2** | **Firewall Corridor** | Timed firewall beams (one gate, alternating double gates, a ceiling laser), Bug enemies and a crusher shelf. Packets **B-Y-T-E** |
| **2-3** | **Kernel Climb** | A 42-tile vertical climb over spikes: chained mid-air flips, a spring launch through a laser and two checkpoints. Packets **D-E-C-O-D-E** |

World 2 unlocks after World 1, and each level unlocks the next one.

## New mechanics and entities

### Bit Flip (core mechanic)
Every World 2 level contains two sets of blocks: **blue 0-blocks** and **pink 1-blocks**. Only one set is solid at a time; the other is a faint ghost you pass through. Press **X** to swap them.
- You can flip in mid-air, so you can jump off one colour and land on the other.
- The game refuses a flip that would put solid blocks inside you. The HUD pill shakes and a low buzz plays.
- Enemies standing where blocks reappear are crushed. 2-2 uses this as a trap for Bugs.
- A short cooldown (180 ms) stops accidental double flips. The two flip directions have different sounds, so you can hear which set is solid.

### Entities

| Entity | Level JSON type | Behaviour |
| :--- | :--- | :--- |
| **Bug** | `enemy.bug` | Crawls a patrol range. When the player is close it flickers, then **blinks up to 3 tiles toward them**. It never blinks into a pit or a wall, and never lands right on top of the player. It can be stomped. |
| **Firewall** | `hazard.firewall` | A vertical or horizontal laser beam that cycles *off → warning flicker → on*. It burns the player and enemies while on. Timing (`onMs`, `offMs`, `offsetMs`) is set per beam in the JSON, so gates can alternate. |
| **Cipher Card** | `pickup.card` | One hidden in every level, off the main path. Saved as soon as you take it. All five open the Vault (see Story). |
| **Decode Packet** | `pickup.packet` | A lettered collectible that must be **decoded in order**: in 2-3 you take D, then E, then C, and so on. Only the next letter glows; later letters are dimmed, and touching one buzzes and tells you which letter to find first. Collect every letter to see "ARCHIVE DECODED" and get **+500** points. The HUD outlines the letter you need next. |
| **Checkpoint** | `checkpoint` | Touch it to save your position *and your current bit state*. Losing a life sends you back here instead of to the start. |
| **Oracle** | `npc.oracle` | An NPC that can be AI-powered. See the AI section below. |

### Polish
- **Sound:** every sound is synthesised at runtime with WebAudio (coins, packets, cards, flips, hurt, death, checkpoint, level clear, menus). There are no audio files. `M` mutes.
- **Music:** a small chiptune sequencer plays a different looping track for the menus, World 1, World 2, story scenes and the true ending (bass, arpeggio, melody, drums), crossfading between screens. It's all generated in code with no music files. `N` toggles music only.
- **HUD:** packet letter slots, a death counter, a level timer, the BIT state pill (only in levels that use bits) and a glitch flash on every flip.
- **Best times:** each level saves your best clear time. Level Select shows your best score and time, and the result screen shows time, packets, coins, deaths and a "NEW BEST TIME!" banner.
- **New look:** a glitch-style title screen and a dark "archive" theme for World 2. All art is drawn in code.

## AI integration (bonus) and offline behaviour

Three features use the optional AI client in `src/ai/client.ts`: the **Oracle** NPC, the **death hints**, and the **Story Voice** (one personal line in each story scene). The client talks to an OpenAI-compatible endpoint through Vite's `/llm` proxy.

**With AI online:**
- The game records where you die in each level (`src/ai/runStats.ts`). On your **2nd death in a level, and every 2nd death after that**, the Oracle sends the model a short summary: level name, death count, causes and the spot where you keep dying. It shows the model's tip in the HUD.
- When you talk to the Oracle after dying, its lines are written by the model and refer to your run. Its tag reads **"◆ AI LINK"**.
- **Story Voice** (`src/ai/storyVoice.ts`): when a story scene opens, the game sends the model your journey: deaths and clear time in the level you just beat, packets decoded, total deaths, Cipher Cards found and cards you walked past. The model writes **one line in character**, and it plays near the end of the scene. **NULL** taunts you before each chapter and in the sealed ending, for example "SEVEN CRASHES IN BOOT SECTOR? MY FIREWALL IS SHAKING WITH LAUGHTER." **ECHO** thanks you in the true ending. The tag next to the name reads **"◆ LIVE AI"**.
- Model output is cleaned before it is shown: short lines, no markup, a limited number of lines, and NULL always in capitals (`sanitizeLines` in `oracle.ts`, `sanitizeStoryLine` in `storyVoice.ts`).

**With AI offline (the default, and fully supported):**
- If a request fails or the 25 s timeout runs out, the Oracle falls back to **local hints generated from the same run data**, picked from how you died, for example "Falling? Flip mid-jump so the next blocks catch you." or "Hazards keep a rhythm. Watch one cycle, then go." Its tag reads **"◇ OFFLINE CACHE"**. The fallback appears within 3 seconds, so the player never waits on the network.
- After one failure, the Oracle stops sending requests for 45 seconds, so an offline game doesn't make a network call on every death.
- With zero deaths, the Oracle just says its written level lines.
- **Story Voice** never makes the story wait. The request starts when the scene opens. If the reply hasn't arrived when its line comes up, a **written line built from the same journey facts** plays instead, for example "YOU LEFT CARD 1 BEHIND. I AM KEEPING IT WARM FOR YOU." or "7 CRASHES IN BOOT SECTOR. MY CORRUPTION IS WINNING." Its tag reads **"◇ OFFLINE CACHE"**. A reply that arrives late is dropped, never shown in a later scene.
- Every level can be started and finished with the AI gateway turned off. No AI call blocks the game.

**Setup (optional).** The game never puts an AI key in the browser: a small server-side piece adds it.

*Local (`npm run dev`):* copy `.env.example` to `.env.local`. The Vite dev proxy forwards `/llm` to the gateway and adds the key. For OpenRouter:

```bash
FREELLMAPI_URL=https://openrouter.ai/api
VITE_AI_BASE_URL=/llm/v1
OPENROUTER_API_KEY=<your OpenRouter key>     # no VITE_ prefix: stays server-side
VITE_AI_MODEL=nvidia/nemotron-3.5-super-vl:free
```

*Deployed on Vercel:* the production build calls the Vercel Function `api/llm/v1/chat/completions.ts`. Set `OPENROUTER_API_KEY` and `AI_MODEL` in Vercel → Settings → Environment Variables. The function is locked down: the model is fixed server-side, replies are capped at 120 tokens, and only small chat requests are accepted, so it can't be used as a general free proxy for the key. If the variables are missing or the provider is rate-limited, it returns an error and the game plays its offline lines.

No keys are stored in the repository, and `.env.local` is git-ignored. With no gateway at all, every AI feature runs in offline mode.

## Starter bugs we fixed

| Bug | Fix |
| :--- | :--- |
| Springs launched you only a small hop: releasing jump cut the spring's upward speed as if it were a normal jump | `Player.springBounce()` now marks the jump cut as done, so springs launch at full height |
| Arrow keys and Space did nothing on the Title and Level Select screens: `InputManager` blocks those keys to stop page scrolling, and Phaser then ignores them | `src/ui/menuKeys.ts` listens for menu keys on the window directly |
| Level Select cards overlapped once a second world existed | Rows are now laid out to fit the screen, with Up/Down to move between worlds |

## Project map (new files)

```text
src/
  systems/BitSwitch.ts       flip rules: cooldown, crush check
  core/bitTextures.ts        0/1 block art
  core/archiveTextures.ts    Bug, Firewall, Packet, Checkpoint art
  utils/archiveRules.ts      firewall timing, Bug blink targeting (pure, unit tested)
  entities/                  Bug, Firewall, Packet, Checkpoint, OracleNpc
  ai/runStats.ts, oracle.ts  death tracking, AI prompt, sanitising, offline fallback
  audio/sfx.ts               WebAudio sound effects
  systems/LevelClock.ts      level timer + best times
  ui/menuKeys.ts             menu keyboard fix
  audio/music.ts             chiptune music sequencer and tracks
  data/story.ts, cards.ts    story script, endings, Cipher Card list
  scenes/StoryScene.ts       dialogue scene with pixel portraits
  entities/CipherCard.ts     hidden keycard pickup
  ui/VaultBlueprint.ts       Vault blueprint revealed by cards
  levels/world2/             2-1, 2-2, 2-3 level JSON
scripts/build-world2.py      generator used to lay out World 2 maps
tests/unit/                  bitSwitch, oracle, archiveRules tests
```

New tiles (`bit0`, `bit1`) are documented in [docs/LEVEL_FORMAT.md](docs/LEVEL_FORMAT.md), and `npm run validate` checks them (for example, it rejects a spawn point inside a solid 0-block).

## Checks

```bash
npm run check
```

This runs the Decodify name check, the secret scan, level validation, the typecheck, the unit tests and the production build. All of them pass.

## Asset credits

- **Art:** all graphics are drawn in code with Phaser Graphics. The starter's textures are in `src/core/textures.ts`, and our new ones are in `bitTextures.ts` and `archiveTextures.ts`. No external images are used.
- **Audio:** all sound effects (`src/audio/sfx.ts`) and music (`src/audio/music.ts`, composed for this game) are synthesised at runtime with the Web Audio API. No audio files are used.
- **Fonts:** browser default monospace and sans-serif fonts only.
- **Engine and libraries:** [Phaser 3.90](https://phaser.io) (MIT), Vite, TypeScript, Vitest.
- **Base game:** the Decodify starter kit by the Decode December organisers.

## Team

| Member | Part |
| :--- | :--- |
| Rahat | Bit Flip mechanic, checkpoints and respawn, AI Oracle, integration |
| Fardeen | Bug, Firewall, Decode Packet and Checkpoint entities and their art |
| Sahhil | World 2 level design (2-1, 2-2, 2-3) and archive theme |
| Mushfique | Sound, HUD, level timer and best times, menus, result screen |

AI coding assistants were used during development. Every change was tested in game and by `npm run check`.
