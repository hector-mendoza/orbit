<!-- Use this template for skin-only PRs. -->

## Skin

- **Id** (file stem / `SKINS` key):
- **Display name** (en / es if different):

## What this changes

<!-- One sentence: new look, redesign, or fix. -->

## Checklist

- [ ] `src/characters/<id>.avatar.json` added or updated
- [ ] Registered in `src/skins.js` (`SKINS` + `SKIN_ORDER`)
- [ ] `palette.primary` / `secondary` / `accent` list every paint, and `primary` includes `colors.body`
- [ ] `npm run gen:skins` updated `src-tauri/src/skins_catalog.rs` (`npm run check:skins` passes)
- [ ] `validateCharacter` passes
- [ ] Checked default + compact sizes
- [ ] All four states: `working`, `waiting`, `done`, `idle`
- [ ] Pointer follow looks right; silhouette reads without colour alone
- [ ] Screenshot or short recording attached

## Notes

<!-- Palette choices, authoring source (Avatar Lab export vs hand-written), follow-ups. -->
