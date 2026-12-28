# Virtual Pinball: Bootsektor

Pinball software for home-built cabinets with two screens: one in the table for the playfield, one on the wall for menu and score. It starts with one double-click, needs no installation and no separate table files.

**Status: early test version.** Menu, player selection, physics, rules, points and high scores work. The table has its own look in three colour stages but no sound yet. The program speaks German only.

![Menu](docs/menu.png)

## What you need

- Windows 10 or 11 PC. macOS and Linux are untested.
- One or two screens. With a single screen, the menu and the playfield share it.
- Buttons that Windows sees as a gamepad or a keyboard, as most USB arcade encoders do. Three are required (both flippers, launch), nine are supported.

## Fitting it to your cabinet

Nothing is tied to a certain PC. At the first start the program asks for each button. Optional buttons are skipped after 15 seconds.

| Topic | How it works |
|---|---|
| Which screen is the playfield | A portrait screen, otherwise the larger one. Can be swapped in the menu |
| Rotation | Automatic, or 0, 90 or 270 degrees |
| Resolution | Any. The picture keeps 9:16 (playfield) and 16:10 (wall) and gets a black border on other formats. The playfield can also be stretched to the edges |
| Ball feel | Gravity, flipper strength and bounce in the menu, more values in `tisch.json` |
| Check | Menu, Einstellungen, System, Prüfprogramm: buttons, screens and frame rate, saved as `Pruefbericht.txt` |

Not possible yet: moving or shrinking the picture to fit a bezel, rotating the wall screen, and measuring the delay of screen and buttons.

## Build and start

Needs [Node.js](https://nodejs.org) 24.

```
npm install
npm run package
```

Copy the content of `release/share/` to the cabinet PC and start `Bootsektor starten.bat`. It copies the program to `Bootsektor` in your user folder and runs it from there. German instructions: `docs/ANLEITUNG.txt`.

| Command | Purpose |
|---|---|
| `npm start` | Build and run in full screen |
| `npx electron . --windowed` | Run the last build in two windows on one screen |
| `npm test` | Unit tests |
| `npm run e2e` | Drive the real program; screenshots go to `e2e/out` |

## Structure

| Folder | Content |
|---|---|
| `src/engine/` | Physics, input, windows, values |
| `src/tables/bootsektor/` | Layout, rules and default values of the table |
| `src/menu/` | `model.ts` has the logic, `view.ts` draws it |
| `src/playfield/`, `src/score/` | The two windows. The playfield owns the state, the score window only draws it |
| `electron/` | Main process: screens, storage, autostart |

Settings, players, high scores, log and report are stored next to the program (`.data/` during development). Nothing is sent anywhere.

To start with your own player names, put a list such as `["Ida", "Timo"]` into `electron/spieler-vorgabe.json` before packaging.

## Changes and licence

What is new in each update: [CHANGELOG.md](CHANGELOG.md).

[MIT licence](LICENSE): use, change and share it freely, as long as the copyright notice stays. The bundled fonts have their own licence, see [ASSETS.md](ASSETS.md). Table, artwork and names are original work for this project.
