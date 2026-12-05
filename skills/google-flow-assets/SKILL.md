---
name: google-flow-assets
description: Generates game assets (sprites, items, backgrounds, tilesets, UI, sprite sheets, and animations) through Google Flow using a pre-logged-in browser profile. Use when the person asks to generate assets with Google Flow or animate an asset via their browser profile.
---

# Google Flow Assets

Generate game assets through the person's logged-in Google Flow browser session (`https://flow.google.com/`), saving images and animation clips directly into the project.

## Workflow

1. **Check browser state**: Call `flow_browser_status`.
   - If `cdpConnected` is `false`, call `flow_launch_browser` to open the configured Chrome/Edge profile on the CDP port.
   - If `pageState.needsLogin` is `true`, ask the person to sign into their Google account in the opened browser window, then retry. Never ask for passwords or credentials in chat.
2. **Generate asset**: Call `flow_generate_asset` with a clear English visual prompt and the appropriate `assetType`:
   - `sprite`: Characters, enemies, NPCs (isolated on solid white background for easy background removal).
   - `item`: Weapons, pickups, icons, props.
   - `environment`: Backgrounds, parallax layers, scenes.
   - `tileset`: Modular grid tilesets or seamless textures.
   - `ui`: Frames, buttons, badges, HUD elements.
   - `spritesheet`: Multi-frame 2D animation sheet (specify grid layout such as `4x2` or `4 columns`, action such as `walk cycle`, `idle`, `attack`).
   - `animation`: Switches Google Flow to Video mode (Veo / Frames / Ingredients) to animate a prompt or a `referenceImagePath` (`referenceRole: "start_frame"` or `"ingredient"`).
   - `custom`: Sends `prompt` verbatim without template wrapping.
3. **Post-process for game readiness**:
   - For `sprite`, `item`, or `ui`, use `remove_image_background` on the saved file if transparent alpha is needed.
   - For `spritesheet`, inspect the saved image and split frames with `image_grid_split`, optionally removing background per frame.
   - For `animation` videos, set `extractFrames: true` (uses `ffmpeg` if installed) or use `video_frame_strip` / `compose_gif` to turn the clip into game frames or a looping GIF.
4. **Recovery**: If generation timed out in tool polling while Google Flow is still rendering or finished right after timeout, call `flow_inspect_page` or run the `capture-latest` command to pull the finished media from the open Flow tab. If native CDP is unavailable, `browser_use` can also operate the built-in Browser panel on `https://flow.google.com/`.
