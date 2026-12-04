# Blender cosmetics pipeline

Look studio accessories (hats) are authored in **Blender**, not hand-drawn SVG.

## Why

Avatar Lab pets stay SVG. Hats sit on top as **transparent PNG sprites** rendered from Blender (soft lighting, volume). The pet window loads those PNGs only.

## Layout

| Path | Role |
| ---- | ---- |
| `tools/blender/build_cosmetics.py` | Headless Blender builder |
| `src/cosmetics/hats/*.png` | Runtime sprites used by `cosmetics.js` |

Unlock ladder + Look studio UI stay in JS/Rust; only the accessory **art** comes from this pipeline.

## Rebuild

Requires [Blender](https://www.blender.org/) on `PATH` (macOS: `brew install --cask blender`).

```bash
npm run cosmetics:blender
```

Then commit updated hat PNGs if the look changed. The script also writes GLB meshes and review stills under `assets/blender/` for a local look at the meshes. Those files are not part of the repo, and the window never loads them. A later check could run this script on a machine that already has Blender and diff the hat PNGs; that does not belong in the default CI job.

## Attach point

`applyCosmetics` parents an `<img>` in `.orbit-cosmetic-accessory` above `#avatar-host`. Positioning is CSS (`src/styles.css`) — tweak `top` / `width` if a new hat’s framing changes.

## Dino / Drone

Shipping skins remain Avatar Lab JSON. The builder can still render local concept stills of those characters; do not commit them.
