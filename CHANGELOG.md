# Changelog

What changed with each update, newest first.

## 0.5.0, 2026-12-31

### Added
- English as a second language: menu, score screen, playfield, button setup, hardware check and report.
- The language is chosen under Settings, System, "Sprache / Language". A new installation starts in German on a German Windows, otherwise in English.

## 0.4.0, 2026-12-30

### Added
- The program can play sound effects and music. The audio files themselves are not part of the public repository, see the README.
- Sound effects for flippers, bumpers, slingshots, launch, drain and the computer events (floppy, modem, disc drive, crash).
- Music: one piece for the menu, one for each colour stage and one for multiball and the final fight.
- Sparks, rings and floating points on the table. "Weniger Blitzen" calms them.
- The start file on the share also puts `Virtual Pinball.bat` on the desktop.

### Changed
- The program is now called Virtual Pinball; Bootsektor is the name of its first table. Buttons, players and high scores are taken over from the old folder.

## 0.3.0, 2026-12-28

### Added
- The Bootsektor look on the playfield: circuit board, coloured ramps, bumper chips, virus window, install window and sling rubbers.
- Three colour stages per player: 4 colours, 16 colours and 256 colours. The right ramp moves to the next stage.

### Changed
- The playfield background is black around the table.

## 0.2.0, 2026-12-28

First feedback from a real cabinet: ball and flippers feel good.

### Added
- Points and rules: skill shot, bonus lanes, double scoring, two timed games, three-ball multiball with jackpots and a final fight.
- Score screen during the game, ranking and rematch after it. Results go into the high score list.
- Pause with a short press of COIN or the player button. The game also pauses when the button box is unplugged.
- Balls push each other away in multiball.
- Setting to stretch the playfield to the edges of the screen.
- The report shows the longest press of each button.

### Changed
- The border around the playfield is black instead of green.

### Fixed
- Leaving a game no longer needs a button held for 3 seconds. Some USB button boxes report short gaps, which broke the hold; holding now tolerates them.
- The score window can no longer stay on an old picture: it is refreshed every second and shows a message if drawing fails.
- Typing mistake in the quit question.

## 2026-12-28: licence

### Added
- MIT licence.
- This changelog.

## 2026-12-28: first public version (0.1.0)

### Added
- Arcade menu for the wall screen: choose table, players, high score lists, settings. Works with the cabinet buttons alone.
- Button setup at the first start, screen selection and rotation, optional autostart with Windows.
- Ball physics with flippers, plunger, nudging and magnets, adjustable in the menu.
- Bootsektor table layout in grey, without artwork, sound and scoring.
- Check program for buttons, screens and frame rate.
