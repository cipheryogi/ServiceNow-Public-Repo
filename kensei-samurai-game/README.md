# Kensei: a samurai duel arena on ServiceNow AIUX

Kensei is a third-person 3D sword-fighting game that runs as an AIUX (AI Experience Framework) app on a ServiceNow instance. It is built with the ServiceNow SDK, the AI Experience Lab VS Code extension and Three.js. All art, effects and sound are generated in code, so there are no asset files to host or license.

You fight three waves of swordsmen and spearmen in an autumn field, then duel the boss, Kagero, the White Ronin. The combat is built around parrying.

## Play

Open `https://<instance>.service-now.com/aiux/kensei-samurai-game/home`, select **Begin the duel**, and click the game view to capture the mouse.

| Input | Action |
| --- | --- |
| Mouse | Look around |
| W A S D | Move (hold Shift to run) |
| Left click | Light attack, up to three in a row |
| E | Heavy attack, breaks guards |
| Right click or F | Guard. Press just before a hit lands to parry |
| Space | Dodge |
| R or middle click | Lock on to an enemy |
| M | Mute |
| Esc | Pause |

A white glint on an enemy weapon means the attack can be parried. A red glint means it cannot be blocked or parried, only dodged.

## How the parry works

The rules live in [src/lux/game/combat.js](src/lux/game/combat.js) and the tuning values in [src/lux/game/constants.js](src/lux/game/constants.js).

- Pressing guard opens a perfect-parry window of 160 ms. A hit that lands inside it is parried. A tap counts too: the button does not need to be held.
- A hit that lands after the window, while guard is still held, is blocked. Blocking costs posture. When posture fills up, the guard breaks and you are stunned.
- A parry costs the attacker posture, staggers regular enemies and opens an 850 ms riposte window, in which a light attack becomes a heavy, unparryable counter. An enemy whose posture breaks can be killed with a finishing blow.
- Pressing guard repeatedly without parrying shrinks the window (100%, 66%, 40%, 25%). It resets after 0.9 s without a press, or straight away after a successful parry, so parrying every hit of a combo in rhythm is never penalised.
- Guard only works against attacks from the front (within 80 degrees). Pressing guard turns you toward the enemy that is attacking, so a correct read is not lost to the camera angle.
- The glint always appears 300 ms before the strike lands, whatever the wind-up length. The boss's delayed strike holds its wind-up to punish guessing; reading the glint beats it.
- The boss keeps attacking through a parried combo (losing posture on each parry) instead of staggering, so his combos test your rhythm.
- The simulation runs at a fixed 120 Hz, and each input is applied at the simulation step that matches when it actually happened. Frame rate and frame hitches do not change the timing windows.

## Develop

Requires Node.js 24.14.1 or later (see `.nvmrc`).

```bash
npm install        # also copies the AIUX agent skills into .claude/skills
npm test           # parry and hit-resolution unit tests (node --test)
npx eslint src     # AIUX lint rules, including SSR safety
npm run build      # builds the AIUX app and metadata
npm run deploy     # now-sdk install to the instance in your default auth profile
```

`npm run deploy` signs in with your now-sdk credentials (`now-sdk auth --list`). If your account uses MFA, run it in an interactive terminal so the SDK can ask for the code.

### Deploy to your own instance

The instance needs the AI Experience Framework (`sn_aixf`, `sn_aiux_builder` and `sn_aiux_components`). Before your first build:

1. In `now.config.json`, change `scope` to use your instance's vendor prefix, for example `x_acme_kensei`, and replace `scopeId` with a new 32-character lowercase hex GUID (for example `uuidgen | tr -d '-' | tr 'A-F' 'a-f'`).
2. In `aiux.json`, change `projectId` to match, for example `x-acme-kensei-kensei-samurai-game`.
3. Run `npm install`, `npm run build` and `npm run deploy`. The build writes `src/fluent/generated/keys.ts` with record IDs for your copy.

## Project layout

| Path | Contents |
| --- | --- |
| `src/lux/pages/home/page.js` | The game page: HUD, menus and overlays (Lit `AIUXElement`). Loads the engine with a dynamic import in `firstUpdated`, so server-side rendering never touches WebGL |
| `src/lux/game/game.js` | Engine: renderer, fixed-step loop, player control, hit resolution, waves, camera |
| `src/lux/game/combat.js` | Pure guard, parry and hit rules (no Three.js), unit tested |
| `src/lux/game/fighter.js` | Fighter state machine and pose selection |
| `src/lux/game/ai.js` | Enemy behaviour and attack tokens (at most one or two attackers at a time) |
| `src/lux/game/rig.js` | Procedural low-poly characters, with the weapon posed directly and arms placed by two-bone IK |
| `src/lux/game/world.js` | Sky, fog, wind-animated grass, maples, falling leaves, torii, lanterns |
| `src/lux/game/fx.js`, `audio.js` | Sparks, sword trails, glints, and Web Audio sound effects |
| `src/lux/game/__tests__/` | Unit tests |

## Platform notes

- The engine is a separate lazy-loaded chunk of about 536 kB (about 140 kB gzipped). Nothing else on the page waits for it.
- If frames get slow, the game lowers its render resolution first and then turns off bloom.
- The page has no ACL decorator, so any signed-in user of the instance can open it.
