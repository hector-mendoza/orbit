# Contributing to Orbit

Thanks for taking a look. Issues and PRs are welcome — adding a new creature is
straightforward.

## Getting set up

```bash
npm install
npm run vendor:avatar   # rebuilds src/vendor/avatar-web.js if the package version changed
npm run install-hooks   # Claude Code + Cursor hooks (add --with-codex for Codex CLI)
npm run test:status     # status writer unit tests
npm run dev
```

You need Node 18+, a Rust toolchain, and the platform
[Tauri prerequisites](https://tauri.app/start/prerequisites/). See
[Install](README.md#install) and [Build from source](README.md#build-from-source).

## The fast feedback loop

Rebuilding the Tauri app for a visual tweak is slow. The renderer runs standalone in a
browser, and that's where most work should happen:

```bash
npm run preview     # serves src/ on :4317
npm run gallery     # same server; open http://localhost:4317/gallery.html
```

- `?state=waiting` — pin a state instead of cycling
- `?skin=cat` — pin a skin (any id in `src/skins.js`)
- `?compact=1` — remount the Avatar Lab pet at the compact SVG size

Move the pointer over the preview: every skin follows it (`followPointer`).

Only reach for `npm run dev` once it looks right in the browser, to confirm it behaves in
a real transparent always-on-top window.

## Before opening a PR

```bash
npm run lint:rust
npm run check:js
for f in src/characters/*.avatar.json; do
  node --input-type=module -e "import { validateCharacter } from '@bible-strong/avatar-core'; import { readFileSync } from 'fs'; const v = validateCharacter(JSON.parse(readFileSync(process.argv[1],'utf8'))); if (v !== true && v?.ok === false) { console.error(process.argv[1], v); process.exit(1); } console.log('ok', process.argv[1])" "$f"
done
```

CI runs parse/compile checks. Verifying that it *looks and behaves* right is manual — say what
you checked in the PR, and attach a screenshot or recording for anything visual.

Please check Orbit states (`working`, `waiting`, `blocked`, `failed`, `done`, `idle`). They map onto
Avatar Lab catalogue states in `src/config.js` (`AVATAR_STATE`).

## Adding a skin

A skin is one `.avatar.json` character plus one catalogue entry:

1. `src/characters/<id>.avatar.json` — body, colours, face (see the [character authoring guide](https://avatars.bible-strong.app/character-authoring.md))
2. an entry in `SKINS` / `SKIN_ORDER` in `src/skins.js`
3. a `palette` on that entry: `primary`, `secondary`, and `accent`, each an array of `#rrggbb` paints copied from the character. The first hex is the swatch. `primary` includes `colors.body`. Every paint (`colors.body`, `colors.eyes`, `style.outline.color`, and each node `color`) belongs to exactly one role. Nodes with no `color` inherit the body, so they are not listed.

Then `npm run gen:skins`. The tray list is generated, and the gallery iterates `SKIN_ORDER`. `npm run check:skins` fails if the catalogue drifts, if the README is missing the new id and labels, or if a paint is missing from the palette.

Everything else — status polling, confetti, glow, click/drag, pointer gaze — you get for free
from `orb.js`.

Validate the character before committing:

```bash
node --input-type=module -e "
import { validateCharacter } from '@bible-strong/avatar-core';
import { readFileSync } from 'fs';
console.log(validateCharacter(JSON.parse(readFileSync('src/characters/YOUR.avatar.json','utf8'))));
"
```

You can draft shapes in the [Avatar Lab Studio](https://avatars.bible-strong.app/) and export,
or hand-write JSON. Prefer silhouettes that stay clear at the default desktop size.

### What makes a good skin

- **A silhouette you can name without colour.** Ears, a moon, a drip, a trail — something that
  still reads when the state glow is grey.
- **It has to survive being small.** Check both default and compact window sizes.
- **Keep resting geometry inside about ±130** of the Avatar Lab view box (−150…150), so clips
  that stretch and hop do not clip badly in the small window.
- **Stay distinctive.** Clear palette, outline, and parts — avoid a lone tinted sphere.

## Avatar runtime

Orbit vendors `@bible-strong/avatar-web` into `src/vendor/avatar-web.js` so the Tauri app and
the no-bundler preview both load a single ESM file. After bumping the dependency:

```bash
npm install @bible-strong/avatar-web@latest
npm run vendor:avatar
```

## Touching the hook script

`scripts/update-status.sh` runs inside every Claude Code session, so two rules are
absolute:

1. **Every path exits `0`.** A non-zero exit surfaces as a hook failure in someone's
   session. Missing files, malformed stdin, no python3 — all must degrade quietly.
2. **Writes are atomic** (temp file + rename). The window polls that file; a partial read
   would show a broken state.

Test it directly rather than through a real session:

```bash
echo '{"session_id":"t1","cwd":"'"$PWD"'","transcript_path":"/path/to/transcript.jsonl"}' \
  | bash scripts/update-status.sh working
cat ~/.claude-orb/status.json
```

Worth testing: empty stdin, malformed JSON, and a missing transcript.

## Third-party work

If a contribution derives from someone else's artwork or code — a skin traced from an
existing design, a snippet lifted from another project — add it to
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) with the source, the license, and what
exactly was used. Most permissive licenses require their copyright notice to travel with
the work, so this isn't just courtesy. Please also check the license actually permits
reuse before opening the PR.

## Cutting a release

Releases are built by CI, not by hand — push a version tag:

```bash
git tag v0.3.0
git push origin v0.3.0
```

[`.github/workflows/release.yml`](.github/workflows/release.yml) builds a **universal**
macOS binary (Intel + Apple Silicon), creates a **draft** release, and attaches the `.dmg`.
Review the draft, then publish it.

Builds are **unsigned and un-notarized**, so downloaders hit a Gatekeeper warning; the
release notes explain the workaround. To fix that properly, add the Apple secrets
(`APPLE_CERTIFICATE`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD`,
`APPLE_TEAM_ID`, …) to the repository and reference them in the workflow's `env` — the
workflow is written so that's the only change needed.

Bump the version before tagging. `npm run check:versions` fails if the version files disagree, and names the file that is behind.

## Style

- Match the surrounding code; there's no linter for the JS beyond a parse check.
- Comment the *why*, especially where a value was calibrated or a naive approach failed.
- Rust is `cargo fmt` default, clippy-clean under `-D warnings`.
