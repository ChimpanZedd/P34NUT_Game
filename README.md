# P34NUT

A side-scrolling beat 'em up. P34NUT fights his way through the park against the Wicksextra mob.

The game is grayscale like an old 1930s cartoon, with film grain on. The Wicksextra are the only colour.

## How to play

| Action | Phone | Keyboard |
|---|---|---|
| Move (left/right, up/down the path) | D-pad | Arrow keys / WASD |
| Dash (you can punch or kick mid-dash without slowing down) | Flick the D-pad twice the same way | Double-tap a direction |
| Jump | **JUMP** | J or Space |
| Punch (press 3× for a combo) | **PUNCH** | K or Z |
| Kick | **KICK** | L or X |
| Superman punch (jump, then punch) | **JUMP** → **PUNCH** | J → K |
| Jump kick (jump, then kick) | **JUMP** → **KICK** | J → L |
| Super mode (when the energy bar is full) | **SUPER** | O or C |
| Banana boomerang (once unlocked) | **BANANA** | B |
| Pause | **II** button | P or Esc |

- Clear each wave of Wicksextra, then follow the **GO ➜** arrow.
- Peanuts dropped by defeated enemies heal 20 HP.
- You have **one life**. Beat all 5 waves, then the boss, to clear the stage. If you go down, it's back to the start.

- You can punch and kick while walking.

### Secret bananas
Three bananas are hidden in the park. They only show up when you're right next to them, though each one glints now and then. Find all three to unlock the **banana boomerang**: a one-time throw that flies out, curves back to you, and hits everything in its path (once going out, once coming back) for 10× the damage of the superman punch.

### Energy and super mode
- The thin bar under your health fills with every hit you land (15 clean hits fill it).
- Taking any damage empties it.
- When it's full, press **SUPER** (O) to go super for 20 seconds: you glow and flash gold, move 3× faster and hit 2× harder.

### The Wicksextra mob
- **Runt:** small, fast, bright red. It lunges in quickly.
- **Wicksextra** come in three colours:
  - **Red:** fights up close with its claws.
  - **Yellow:** keeps its distance, lines up with you and throws claws. Jump them, step aside, or punch them away.
  - **Purple:** marks a circle on the ground under you and calls down purple lightning a moment later. Get out of the circle.
- **Brute:** big, slow, dark red. Jabs don't stagger it, and its swipe knocks you down.
- **The Big Wicksextra (boss):** waits at the end of the park. It throws claws from range (jump over them, step out of their line, or punch them away), lowers its head and charges with a headbutt (it's dazed if it hits the edge of the screen), and swipes up close. At half health it gets faster and throws three claws at once.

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
sound/last-dungeon.mp3  boss fight music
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
