---
name: google-flow-assets
description: Generates game assets (sprites, items, backgrounds, tilesets, UI, sprite sheets, and animations) through Google Flow using a dedicated persistent Chrome/Edge browser profile or an open CDP port. Use when asked to generate or animate game assets with Google Flow.
---

# Google Flow Assets

Generate game assets through a logged-in Google Flow browser session (`https://flow.google.com/`), saving images and animation clips directly into the project.

## Commands (OhMyGame v3)

- `omg google-flow-assets status` — Check CDP connection, managed browser process, installed programs (`chrome`, `edge`, `ffmpeg`), and Google Flow tab state.
- `omg google-flow-assets launch` — Launch a managed Chrome/Edge browser with a persistent dedicated profile (or attach in `cdp-only` mode) and open Google Flow.
- `omg google-flow-assets stop` — Stop the plugin-managed Google Flow browser process cleanly.
- `omg google-flow-assets generate "<prompt>" [--asset-type sprite] [--aspect-ratio 1:1] [--reference-image-path ...]` — Generate an image, spritesheet, or video animation and save outputs into the project.
- `omg google-flow-assets capture-latest [--count 4] [--media-type all|image|video]` — Download the newest generated media already visible on the open Google Flow tab.
- `omg google-flow-assets inspect` — Inspect DOM elements and media currently visible on the Google Flow tab for debugging.

## Workflow

1. **Check browser state**: Run `omg google-flow-assets status`.
   - If `cdpConnected` is `false`, run `omg google-flow-assets launch` to open Chrome/Edge with the plugin's persistent `dedicated` profile (or use `profileMode: "cdp-only"` if the user launched Chrome/Edge externally with `--remote-debugging-port=9222`).
   - If `chrome` or `edge` is not auto-detected, instruct the user to configure it via `omg plugin program google-flow-assets chrome <path>`.
   - If `pageState.needsLogin` is `true`, ask the user to sign in to their Google account in the opened browser window, then retry. Never ask for passwords or credentials in chat.
2. **Generate asset**: Run `omg google-flow-assets generate` with a clear English visual prompt and the appropriate `assetType`:
   - `sprite`: Characters, enemies, NPCs (isolated on solid white background for easy background removal).
   - `item`: Weapons, pickups, icons, props.
   - `environment`: Backgrounds, parallax layers, scenes.
   - `tileset`: Modular grid tilesets or seamless textures.
   - `ui`: Frames, buttons, badges, HUD elements.
   - `spritesheet`: Multi-frame 2D animation sheet (specify grid layout such as `4x2` or `4 columns`, action such as `walk cycle`, `idle`, `attack`).
   - `animation`: Switches Google Flow to Video mode (Veo / Frames / Ingredients) to animate a prompt or a `referenceImagePath` (`referenceRole: "start_frame"` or `"ingredient"`).
   - `custom`: Sends `prompt` verbatim without template wrapping.
3. **Post-process for game readiness**:
   - For `sprite`, `item`, or `ui`, use `omg image cutout` (or OhMyGame's image tools) on the saved file if transparent alpha is needed.
   - For `spritesheet`, inspect the saved image and split frames before wiring animations.
   - For `animation` videos, pass `--extract-frames` (runs `ffmpeg` via `host.run` if installed) to extract a looping `.gif` preview and PNG frame sequence.
4. **Recovery**: If generation timed out while Google Flow was still rendering, run `omg google-flow-assets inspect` or `omg google-flow-assets capture-latest` to download the finished media from the open Flow tab.
