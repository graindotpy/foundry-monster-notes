# [Grainserver] Monster Notes

A Foundry VTT v14 module that keeps a how-to-play write-up for each monster, opened from its sheet or from the bar of
[Argon - Combat HUD](https://github.com/theripper93/enhancedcombathud). The GM-facing guide is [GUIDE.md](GUIDE.md).

## Install

Manifest URL:

```
https://github.com/graindotpy/foundry-monster-notes/releases/latest/download/module.json
```

Foundry v14 only (verified 14.371, with dnd5e 6.1.2). Argon is optional; tested with Argon 6.0.9 and its dnd5e module
6.1.3, in the Compact and Classic styles.

## How it works

- A write-up is HTML in the flag `flags.grainserver-monster-notes.note` on the **world actor**. Opening or saving one
  from an unlinked token goes to the token's base actor, so nothing is written to a token's own data. Being a flag, it
  goes along when an actor is duplicated, exported or put in a compendium.
- Flags reach every client, as all actor data does. The module shows write-ups to GMs only, but that is not encryption.
- Flags aren't cleaned by the server, so the HTML goes through `foundry.utils.cleanHTML` before it is shown.
- The window (`scripts/window.mjs`) is Foundry's own toggled `<prose-mirror>` editor.
- The sheet button is added to the title bar on `renderActorSheetV2`. Argon's is added to its portrait button row on
  `renderPortraitPanelArgonComponent`. Nothing in either is replaced or patched.

## API

`game.modules.get("grainserver-monster-notes").api`, ready from the `init` hook. `actor` is a world actor or a token's.

| Call | What it does |
| --- | --- |
| `has(actor)` | Whether there is a write-up. Always false for players. |
| `get(actor)` | The write-up's HTML, or `""`. Always `""` for players. |
| `open(actor)` | Opens the window, or brings it to the front. Does nothing for players. |
| `set(actor, html)` | Saves a write-up. Empty text removes it. GM only. |
| `setMany({ [actorId]: html })` | Saves many in one update. Resolves to `{ written, missing }`, where `missing` lists ids the world doesn't have. GM only. |

## Development

- `npm test` runs the unit tests.
- `node tests/live/run-live.mjs [instance]` runs the live test on a private Foundry v14 instance with FoundryKeeper's
  `fk-live` tool (Adam-PC, with `FK_LIVE_HOME` set to the `live-test-v14` folder). It needs unzipped copies of
  `enhancedcombathud` and `enhancedcombathud-dnd5e` in `argon-test-modules` there. Screenshots go to
  `monster-notes-shots`.

## Releases

Every merge to `main` publishes a GitHub release (`.github/workflows/release.yml`): version = MAJOR.MINOR from
`module.json` plus the workflow run number, and the zip + `module.json` are attached so the manifest URL above
always points at the latest build.
