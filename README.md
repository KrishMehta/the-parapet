# The Parapet

Cross a narrow wall in a storm on Conscription Day. The Parapet is an unofficial fan game inspired by Rebecca Yarros’s *Fourth Wing*. It uses TypeScript, Three.js, WebGL 2 and Vite.

## Local Installation

Use Node.js 24 and a browser with hardware acceleration.

```bash
npm ci
npm run dev
```

Open the local address printed by Vite. All the models, portraits, terrain, materials, fonts and audio needed at runtime are in this repository or the locked dependencies. See [ASSETS.md](ASSETS.md) for the credits and [public/credits.txt](public/credits.txt) for the distributed notices.

## The Crossing

Choose **Conscription Day** to play as Violet. The first selection loads the seven supporting riders. Practice and Time Trial load only the selected rider. You have one life in the story. Skip the introduction with Space, A on a gamepad or Skip on the screen. The storm sequence and timer start when you move forward at the opening. Retry starts at the opening.

Use **Practice** to repeat the same gusts without Jack. Turn balance guidance on or off in Settings. **Time Trial** uses the same conditions on each attempt and saves your fastest finish. Select **Change rider** on the title screen to choose any of the eleven riders for either mode.

Watch the banners and rain. The wind arrow points in the direction the gust pushes you. Shift the other way or brace before it arrives. The smooth brown left sole loses traction first. Dash in the lulls and let your stamina recover. Catch the lip within reach, then hold Pull until both boots are on the wall.

### Controls

| Action | Keyboard and mouse | Standard gamepad | Landscape touch |
| --- | --- | --- | --- |
| Move and shift weight | WASD or arrows | Left stick | Drag on the left |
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

The first visit starts in first person. Camera, rider, sound, head bob, reduced motion, guidance and Time Trial best share one local storage key, `parapet.v1`. When storage is unavailable, the settings last for the session. Reduced motion turns off head bob.

## Simulation

The crossing is 70 m long, 0.46 m wide and 61 m above the water at the north end. It rises 3.5 m toward the courtyard. [src/crossing.ts](src/crossing.ts) advances lateral momentum, pack sway, wet traction, foot contacts, grip and pursuit in steps of 1/120 s. The camera reads the same state in both views. The contact solver in [src/rider](src/rider) anchors the planted sole and both hands to the same stone surfaces.

The opening and arrival use original staging and captions. Violet’s recollections follow her steps. Sound includes spatial wind, rain, thunder, footsteps, breathing and leather. Muted play keeps the wind direction, balance, grip, effort and pursuit cues on screen.

## Rendering

The renderer selects a quality profile on startup. On desktop, [src/optics.ts](src/optics.ts) combines soft highlights, contact shading and light shafts in linear color. [src/reflection.ts](src/reflection.ts) reflects the scene across the slope of the stone and clips geometry below it. The reflection fades at steep angles and near the lip. Simplified shadow meshes keep the rider’s full silhouette when the camera is at eye level.

Touch devices use the sky probe for wet surfaces and skip the mirror, shadow map and screen-space contact shading. WebGL 2 devices without floating-point color targets use an 8-bit buffer. A shader smooths edges when hardware multisampling is unavailable. Sustained slow frames lower the drawing resolution independently of the menus, controls and simulation.

Reduced motion also suppresses lightning flashes and foot splashes and halves the amount of rain. The banners, wind arrow and brace prompt still signal gusts.

## Build and Test

```bash
npm test
npm run build
npm run preview
```

Open the printed `/the-parapet` address. The build places the HTML in `dist/the-parapet.html` and the game files under `dist/assets/the-parapet/`.

Run these checks after building. The browser checks use an installed copy of Google Chrome. Each command starts its own local server by default.

```bash
npm run verify
npm run test:controls
npm run test:play
```

- `verify` compares both page routes and every asset with the build, including crawler headers, script delivery and cache rules.
- `test:controls` exercises keyboard input, landscape multitouch and a simulated standard gamepad. It checks view changes, catches, falls, pause, retries and persistence.
- `test:play` completes the story in both views and a touch Time Trial. It uses ordinary controls and visible warnings. Frame intervals cover active walking only.

## Deployment

The private repository deploys `main` to a separate Vercel project. The domain project rewrites both game paths and the asset prefix before its portfolio fallback. Keep the game out of homepage links, preloads and discovery files. The HTML and responses use `noindex, nofollow, noarchive`.

Run the checks with the production origin or the full page URL as shown. Use the standalone project origin first when setting up routing.

```bash
npm run verify -- https://krishvmehta.com
npm run test:controls -- https://krishvmehta.com/the-parapet
npm run test:play -- https://krishvmehta.com/the-parapet
```

Alpine terrain adapted from swissALTI3D, ©swisstopo.
