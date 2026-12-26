# Setlog

A workout tracker for iPhone. It runs as a home screen web app, works offline, and keeps all data on the phone.

## Put it on your iPhone
1. Create a GitHub repository and upload the **contents** of this folder (`index.html` at the top level).
2. In the repository: Settings > Pages > Deploy from a branch > `main`, `/ (root)`.
3. Open the Pages address in Safari, then Share > Add to Home Screen.
4. Open Setlog **from the home screen**, go to Profile > Import Strong CSV, and pick your export.

Import from the home screen app, not Safari: iOS stores their data separately.
Do not upload your CSV or backups to the repository. A free GitHub Pages site is public.

## Run on your computer
    npm start        # then open http://localhost:8000

## Tests
Needs Node 20 or newer. No packages to install.

    npm test

The tests are already in place:

    setlog/
      package.json          <- "npm test" runs node --test
      tests/core.test.js    <- tests src/core.js (import, records, streaks)
      tests/storage.test.js <- tests src/storage.js and src/presets.js
      tests/offline.test.js <- checks that every file saved for offline use exists

If you copy files by hand, create a `tests` folder next to `src` and put all three test files in it.
`src/app.js` (the screens) has no unit tests; check it by using the app.

## Files
| File | What it does |
|---|---|
| `src/core.js` | Records, previous sets, streaks, CSV import |
| `src/app.js` | Screens and buttons |
| `src/presets.js` | Starting templates |
| `src/storage.js` | Saving and loading |
| `styles.css` | Colors and layout |
| `fonts/` | The Bricolage Grotesque font and its license |
| `sw.js` | Offline support |

## Using it
- **Edit a template:** tap it, then Edit. Change exercises, order, sets, reps, rest and notes.
- **Log:** tap a template, then Start Workout, then ✓ each set. Use Next and Previous to move between exercises. A blank set copies the previous numbers. Tap a set number to delete it.
- **Records and charts:** tap an exercise name.
- **Cardio and sports:** time is in minutes (or m:ss), distance in miles.
- **Back up:** Profile > Export backup. Deleting the home screen app deletes its data.

## Limits
- The rest timer beeps only while the app is open on screen. The silent switch may mute it.
- 1RM uses the Brzycki formula.
- Template records (times done, best volume, most sets) match workouts by name, so renaming a template starts them over.
