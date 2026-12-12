<!-- Fill in what's relevant; delete the rest for tiny PRs. -->

## What this changes

<!-- One or two sentences. What's different after this PR? -->

## Why

<!-- Problem or motivation. Link an issue with "Closes #123" if there is one. -->

## Type of change

- [ ] Bug fix
- [ ] New feature
- [ ] New skin
- [ ] Refactor / cleanup
- [ ] Docs
- [ ] Build / CI

## How it was verified

<!--
Orbit is visual — "it compiles" isn't enough. Say what you ran and saw.
Screenshots or a short recording help for anything visual.
-->

- [ ] `npm run dev` — the change works in the real window
- [ ] `npm run preview` — checked in the browser (states / skins)
- [ ] `cargo clippy` and `cargo fmt --check` pass
- [ ] Checked status states: `working`, `waiting`, `blocked`, `failed`, `done`, `idle`

<!-- Screenshots / recording: -->

## Notes for the reviewer

<!-- Tradeoffs, dead ends, or follow-ups left out on purpose. -->

---

<details>
<summary>Checklist for changes touching specific areas</summary>

**If you added or changed a skin**
- [ ] Looks right at default and compact sizes
- [ ] Character validates with `@bible-strong/avatar-core`'s `validateCharacter`
- [ ] Registered in `src/skins.js`; `npm run check:skins` passes (tray catalog is generated)
- [ ] Head follows the pointer; silhouette still reads without relying on colour alone

**If you changed the hook script**
- [ ] Still exits `0` on every path, including malformed/empty stdin
- [ ] Still writes atomically (temp file + rename)
- [ ] Tested with a real hook payload piped on stdin

**If you changed the window or input handling**
- [ ] Click and drag still behave separately
- [ ] Still has no Dock icon and stays above other windows

</details>
