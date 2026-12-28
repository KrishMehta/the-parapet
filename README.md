# The Parapet

[Play The Parapet](https://krishvmehta.com/the-parapet) · [Controls](#controls) · [Local installation](#local-installation) · [Technical architecture](#technical-architecture)

## Overview

The Parapet is a balance game set on Conscription Day. Cross a rain-soaked wall just 46 cm wide, brace against gusts and stay ahead of Jack. If your boots slip, catch the edge and pull yourself back up. The game uses TypeScript, Three.js and WebGL 2.

This is an unofficial fan game inspired by Rebecca Yarros’s *Fourth Wing*. It has no affiliation with or endorsement from the author or publisher.

## Gameplay Screenshots

[![A rider leans into a crosswind on the narrow wall above the waterfall](docs/images/crosswind.jpg)](https://krishvmehta.com/the-parapet)

| Halfway across | Catching the edge |
| --- | --- |
| [![First-person view along the parapet towards the courtyard in heavy rain](docs/images/midspan.jpg)](docs/images/midspan.jpg) | [![Both hands grip the edge of the parapet above the valley](docs/images/edge-grip.jpg)](docs/images/edge-grip.jpg) |

Alpine terrain adapted from swissALTI3D, ©swisstopo.

## Play Online

Open [krishvmehta.com/the-parapet](https://krishvmehta.com/the-parapet) in a browser with WebGL 2 and hardware acceleration. Choose **Conscription Day** to play as Violet. Press Space on a keyboard, A on a gamepad or tap **Skip** to go straight to the opening. Move forward to start the storm sequence and the timer.

The first visit starts in first person. Camera, rider, sound, head bob, reduced motion, guidance and Time Trial best share one local storage key, `parapet.v1`. When storage is unavailable, the settings last for the session. Reduced motion turns off head bob.

### Controls

| Action | Keyboard or mouse | Standard gamepad | Touch in landscape |
| --- | --- | --- | --- |
| Move and shift weight | W A S D or arrow keys | Left stick | Drag on the left |
| Look around | Drag or click to capture | Right stick | Swipe on the right |
| Switch view | V | D-pad Up | Camera |
| Look back | Hold Q | Hold Y | Hold Look back |
| Recenter | C | R3 | Center |
| Brace | Hold F or Ctrl | Hold LT or B | Hold Brace |
| Dash | Hold Shift | Hold RT | Toggle Dash |
| Catch | Hold E | Hold X or RB | Toggle Catch |
| Pull up | Hold Space | Hold A | Hold Pull |
| Pause | Esc or P | Menu | Pause |
| Retry | R | View | Pause, then Retry |

## Features

### Game Modes

- **Conscription Day** gives Violet one life. The first selection loads seven supporting riders. Retry returns you to the opening.
- **Practice** lets you repeat the same gusts without Jack. Turn balance guidance on or off in Settings.
- **Time Trial** uses the same conditions on each attempt and saves your fastest finish.

Choose **Change rider** on the title screen to select any of the eleven riders for Practice or Time Trial. These modes load only the rider you choose.

### The Crossing

Watch the banners and rain. The wind arrow points in the direction the gust pushes you. Shift the other way or brace before it arrives. The smooth brown left sole loses traction first. Dash in the lulls and let your stamina recover. Catch the lip within reach, then hold Pull until both boots are on the wall.

The opening and arrival use original staging and captions. Violet’s recollections follow her steps. Sound includes spatial wind, rain, thunder, footsteps, breathing and leather. Muted play keeps the wind direction, balance, grip, effort and pursuit cues on screen.

## Technical Architecture

| Source | Responsibility |
| --- | --- |
| [Game loop](src/main.ts) and [input](src/input.ts) | Player controls, simulation steps, camera updates and rendering |
| [Crossing](src/crossing.ts) and [footwork](src/footwork.ts) | Lateral momentum, foot placement, wind, stamina and pursuit |
| [Rider](src/rider/), [recovery](src/rider/recovery.ts) and [contact shading](src/contact.ts) | Handholds, pulling over the lip and shadows beneath hands and boots |
| [Camera](src/camera.ts) and [story](src/story.ts) | First- and third-person views, the opening, recollections and arrival |
| [Valley](src/valley/), [storm](src/storm.ts) and [rain](src/precipitation.ts) | Mountain scenery, weather and visible gust cues |
| [Sound](src/audio/) and [settings](src/settings.ts) | Spatial audio, player preferences and Time Trial records |
| [Tests](tests/) and [playthroughs](scripts/playtest.mjs) | Simulation checks and browser crossings with ordinary controls |

## Physics and Rendering

The crossing is 70 m long, 0.46 m wide and 61 m above the water at the north end. It rises 3.5 m toward the courtyard. [The simulation](src/crossing.ts) advances lateral momentum, pack sway, wet traction, foot contacts, grip and pursuit in steps of 1/120 s. The camera reads the same state in both views. The [rider contact solver](src/rider/) anchors the planted sole and both hands to the same stone surfaces.

The renderer selects a quality profile on startup. On a desktop, [the lighting pass](src/optics.ts) combines soft highlights, contact shading and light shafts in linear color. [The reflection pass](src/reflection.ts) reflects the scene across the slope of the stone and clips geometry below it. The reflection fades at steep angles and near the lip. Simplified shadow meshes keep the rider’s full silhouette when the camera is at eye level.

Touch devices use the sky probe for wet surfaces and skip the mirror, shadow map and screen-space contact shading. WebGL 2 devices without floating-point color targets use an 8-bit buffer. A shader smooths edges when hardware multisampling is unavailable. Sustained slow frames lower the drawing resolution independently of the menus, controls and simulation.

Reduced motion also suppresses lightning flashes and foot splashes and halves the amount of rain. The banners, wind arrow and brace prompt still signal gusts.

## Local Installation

Install Node.js 24 and npm. Run these commands from the project root.

```sh
npm ci
npm run dev
```

Open [the local game](http://127.0.0.1:5173/) or use the address Vite prints if the port is busy. The repository and locked dependencies include the models, portraits, terrain, materials, fonts and audio.

## Testing

Run the tests, then build and preview the game.

```sh
npm test
npm run build
npm run preview
```

Open [the production preview](http://127.0.0.1:4173/the-parapet). The build places the HTML in `dist/the-parapet.html` and the game files under `dist/assets/the-parapet/`.

Run these checks after building. The browser checks use an installed copy of Google Chrome. Each command starts its own local server by default.

```sh
npm run verify
npm run test:controls
npm run test:play
```

- `verify` compares both page routes and every asset with the build, including crawler headers, script delivery and cache rules.
- `test:controls` exercises keyboard input, landscape multitouch and a simulated standard gamepad. It checks view changes, catches, falls, pause, retries and persistence.
- `test:play` completes the story in both views and a touch Time Trial. It uses ordinary controls and visible warnings. Frame intervals cover active walking only.

### Production Build

Vercel deploys `main` independently of the portfolio. The domain routes `/the-parapet`, `/the-parapet/` and `/assets/the-parapet/` to this project. The game is linked from Selected work and retains its `noindex, nofollow, noarchive` policy.

Run the checks with the production origin or the full page URL as shown. Use the standalone project origin first when setting up routing.

```sh
npm run verify -- https://krishvmehta.com
npm run test:controls -- https://krishvmehta.com/the-parapet
npm run test:play -- https://krishvmehta.com/the-parapet
```

## Asset Credits

The eleven riders were modelled from AI-generated portraits for [The Gauntlet](https://github.com/KrishMehta/the-gauntlet). See [asset sources](ASSETS.md) for the rider models, terrain, stone, weather and sound, and [distributed credits](public/credits.txt) for the full notices. Keep the terrain credit with published images of the landscape.

## Licence

The [MIT licence](LICENSE) covers my original code. It excludes the characters, dialogue, artwork, models, music and other game assets. See [Third-Party Notices](THIRD_PARTY_NOTICES.md) for the scope and the terms for individual materials.

## Fourth Wing Games

[Play the collection](https://krishvmehta.com/#games) or browse the five repositories in story order. Each game runs independently and keeps its own saves.

**The Parapet** · [The Challenges](https://github.com/KrishMehta/the-challenges) · [The Gauntlet](https://github.com/KrishMehta/the-gauntlet) · [Squad Battle](https://github.com/KrishMehta/squad-battle) · [War Games](https://github.com/KrishMehta/war-games)
