# Blender cosmetics pipeline

Look studio accessories (hats) are authored in **Blender**, not hand-drawn SVG.

## Why

Avatar Lab pets stay SVG. Hats sit on top as **transparent PNG sprites** rendered from Blender (soft lighting, volume). GLB meshes ship alongside for tooling / a future optional WebGL path — the pet window does **not** load Three.js today.

## Layout

| Path | Role |
| ---- | ---- |
| `tools/blender/build_cosmetics.py` | Headless Blender builder |
| `src/cosmetics/hats/*.png` | Runtime sprites used by `cosmetics.js` |
| `assets/blender/glb/*.glb` | Mesh exports (`hat_starter`, `hat_2`, concept `dino` / `drone`) |
| `assets/blender/stills/*.png` | Hero stills for review |

Unlock ladder + Look studio UI stay in JS/Rust; only the accessory **art** comes from this pipeline.

## Rebuild

Requires [Blender](https://www.blender.org/) on `PATH` (macOS: `brew install --cask blender`).

```bash
npm run cosmetics:blender
```

Then commit updated PNGs/GLBs if the look changed.

## Attach point

`applyCosmetics` parents an `<img>` in `.orbit-cosmetic-accessory` above `#avatar-host`. Positioning is CSS (`src/styles.css`) — tweak `top` / `width` if a new hat’s framing changes.

## Dino / Drone

Concept GLB + stills are generated for Hector review. Shipping skins remain Avatar Lab JSON until we decide to replace or hybridize those characters.
