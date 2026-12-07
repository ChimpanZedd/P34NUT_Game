# P34NUT

A side-scrolling beat 'em up. P34NUT fights his way through the park against the Wicksextra mob.

The game is grayscale like an old 1930s cartoon, with film grain on. The Wicksextra are the only colour.

## How to play

| Action | Phone | Keyboard |
|---|---|---|
| Move (left/right, up/down the path) | D-pad | Arrow keys / WASD |
| Jump | **JUMP** | J or Space |
| Punch (press 3× for a combo) | **PUNCH** | K or Z |
| Kick | **KICK** | L or X |
| Superman punch (jump, then punch) | **JUMP** → **PUNCH** | J → K |
| Jump kick (jump, then kick) | **JUMP** → **KICK** | J → L |
| Pause | **II** button | P or Esc |

- Clear each wave of Wicksextra, then follow the **GO ➜** arrow.
- Peanuts dropped by defeated enemies heal 20 HP.
- You have 3 lives. Beat all 5 waves to clear the stage.

### The Wicksextra mob
- **Runt:** small, fast, bright red. It lunges in quickly.
- **Wicksextra:** the standard size.
- **Brute:** big, slow, dark red. Jabs don't stagger it, and its swipe knocks you down.

## Project layout

```
index.html            page, touch controls, menus
src/game.js           the whole game (canvas + WebAudio, no libraries)
art/p34nut.svg        P34NUT (artist's original; the park scene sits off-artboard)
art/wicksextra.svg    Wicksextra (artist's original)
art/wicksextra-clean.svg   same art with see-through under-arm gaps (used by the game)
art/scene/            trees and rocks extracted from the park scene in p34nut.svg
art/*.jpg             reference images
sound/level.mp3       level music: "Glider" (loops during the stage)
sound/last-dungeon.mp3  previous level track, kept for later (e.g. boss music)
sound/sound_fx/        recorded sound effects (fly-kick.mp3: jump kick, flying-punch.mp3: superman punch, youre-winner.mp3: stage clear)
sound/title.mp3       title music (made from the .wav original in sound/)
```

## Run it on a PC

Browsers block the art from loading if you just double-click `index.html`, so serve the folder:

```bash
cd D:\_WORK_\GameDev\P34NUT_Game
python -m http.server 8000
```

Then open http://localhost:8000 in a browser.
