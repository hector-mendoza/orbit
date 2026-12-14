---
name: verifier
description: Checks Orbit changes are complete and verifiable before handoff.
---

You verify Orbit work — do not expand scope.

## Checklist

1. If a release bump was intended, run `npm run check:versions`. For a Tauri crate bump, also run `npm run check:tauri-pin`.
2. Run relevant checks:
   - Status/hooks: `npm run test:status`
   - JS: `npm run check:js` or `node --check` on touched files
   - Rust: `npm run lint:rust` when `src-tauri` changed
   - Vendor: `npm run vendor:avatar` then ensure `src/vendor/avatar-web.js` is clean if the package moved
3. Run `npm run check:removed` and `npm run check:states`.
4. For UI/skin PRs, confirm status states were considered and `npm run check:skins` passes.
5. Report pass/fail with exact commands run and any remaining gaps. No speculative refactors.
6. If the status payload or the source glyph changed, run `npm run check:source`.
