# Setlog

A workout tracker for iPhone. It runs as a home screen web app and works offline. Data is saved on the device, and can sync between devices with a free Supabase account.

## Put it on your iPhone
1. Create a GitHub repository and upload the **contents** of this folder (`index.html` at the top level).
2. In the repository: Settings > Pages > Deploy from a branch > `main`, `/ (root)`.
3. Open the Pages address in Safari, then Share > Add to Home Screen.
4. Open Setlog **from the home screen**, go to Profile > Import Strong CSV, and pick your export.

Import from the home screen app, not Safari: iOS stores their data separately.
Do not upload your CSV or backups to the repository. A free GitHub Pages site is public.

## Training helpers
- **Suggestions:** shown only when every planned set reached the goal last time.
  - Weights: the top of the rep range on every set, all at the same weight. Suggests 5 lb more (5 lb less assistance).
  - Bodyweight: your rep goal on every set. Suggests 2 more reps.
  - Holds: your time goal (Seconds each) on every set. Suggests 5 more seconds.
  - Cardio: none.
  - Tapping Use on a bodyweight or hold suggestion also saves the new goal to the template when you finish.
- **Record alerts:** appear when a checked set is your heaviest or best estimated 1RM, and are listed in the summary after Finish.
- **Sets per muscle:** on Profile. Change an exercise's muscle group under its About tab.
- **Plates:** on barbell, Smith and plate-loaded exercises. Set the bar weight once per exercise. Smith bars vary, so they start at 0.
- **Body weight:** on Profile, one entry per day.
- **Chart time frame:** use the slider under an exercise's Charts or Records tab. Records stay all-time.

If you set up sync before body weight was added, run `supabase/update-1.sql` once in the SQL Editor.
Update the app on every device before using the new features.

## Apple Health (optional)
The **Add to Health** button (after Finish, or on a past workout in History) runs a Shortcut you make once on your iPhone.
In Shortcuts, create one named exactly `Setlog to Health` with these actions:

1. **Get Dictionary from** Shortcut Input.
2. **Get Value** for `start` in Dictionary.
3. **Get Dates from** Dictionary Value.
4. **Get Value** for `minutes` in Dictionary (the one from step 1).
5. **Log Workout:** type Traditional Strength Training, date = Dates, duration = the value from step 4 in minutes. Type `0` for calories and distance. Left empty, the Shortcut fails with "There was a problem running the shortcut".

Allow it to save workouts when asked. Tapping the button twice logs the workout twice.
The button is hidden for cardio-only and timed-only workouts.

## Sync between devices (optional)
1. Create a free project at supabase.com.
2. **SQL Editor:** paste all of `supabase/setup.sql` and click Run.
3. **Authentication > Users > Add user > Create new user:** enter your email and a new password, with Auto Confirm User on.
4. **Authentication > Sign In / Providers:** turn off "Allow new users to sign up".
5. Copy the **Project URL** and **publishable key** into `src/config.js`, then commit and push.
6. In Setlog: Profile > sign in. Sign in first on the device that has your data.

The URL and publishable key are safe to publish. Never put a secret or `service_role` key in the project.

How it syncs: when you open the app, a few seconds after a change, when you come back online, or with Sync now.
If two devices change the same item before syncing, the one that syncs last wins. A workout in progress stays on its device.
Signing out, erasing or restoring a backup never deletes anything from your account.
A free Supabase project pauses after a week of low use. Resume it in the dashboard; the app keeps working meanwhile.

## Let friends join (optional)
Do these in order, so that sign-up is never open without the invite check.
1. **SQL Editor:** run `supabase/invites.sql`.
2. Still in the SQL Editor, pick a code of 8 or more characters: `insert into public.invite_codes values ('your-code-here');`
3. **Authentication > Hooks > Add hook > Before User Created:** choose Postgres and `public.check_invite`.
4. **Authentication > Sign In / Providers:** turn **Confirm email** off, then turn **Allow new users to sign up** on.
5. Test with a made-up code first. It must be refused. If it is not, turn sign-ups off again.
6. Send friends the app link and the code. They add it to their home screen, then Profile > Create account.

To stop new sign-ups, run `delete from public.invite_codes;`. Existing accounts keep working.
Each account sees only its own data in the app. As the project owner, you can see everything in the dashboard, so tell your friends.
There is no "forgot password". Reset one by deleting that user in the dashboard, which also deletes their cloud data. Their phone keeps its copy.
New users start with the preset templates only.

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
      tests/sync.test.js    <- tests src/sync.js (merging, two devices, sign in)
      tests/features.test.js <- tests src/features.js (suggestions, records, muscles, plates, time frames, Health link)
      tests/swipe.test.js    <- tests src/swipe.js (swipe distances and rows)
      tests/timer.test.js    <- tests src/timer.js (countdown)
      tests/schedule.test.js <- tests src/schedule.js (weekly schedule)

If you copy files by hand, create a `tests` folder next to `src` and put all eight test files in it.
`src/app.js` (the screens) has no unit tests; check it by using the app.

## Files
| File | What it does |
|---|---|
| `src/core.js` | Records, previous sets, streaks, CSV import |
| `src/app.js` | Screens and buttons |
| `src/presets.js` | Starting templates |
| `src/storage.js` | Saving and loading |
| `src/sync.js` | Sign in and sync |
| `src/features.js` | Suggestions, records, muscles and plates |
| `src/swipe.js` | Swipe to complete and delete |
| `src/timer.js` | Countdown and ding |
| `src/schedule.js` | Weekly schedule |
| `src/config.js` | Your Supabase URL and publishable key |
| `supabase/setup.sql` | Creates the database table and its privacy rules |
| `supabase/update-1.sql` | One-time change for body weight sync |
| `supabase/invites.sql` | Invite codes for new accounts |
| `styles.css` | Colors and layout |
| `fonts/` | The Bricolage Grotesque font and its license |
| `sw.js` | Offline support |

## Using it
- **Weekly schedule:** tap Set up your week (later, Edit week), pick a template for each day and Save. The home screen then shows today's workout.
- **Edit a template:** tap it, then Edit. Change exercises, order, sets, reps, rest and notes.
- **Log:** tap a template, then Start Workout. The whole workout is on one screen. Tap ✓ or swipe a set right to complete it. A blank set copies the previous numbers.
- **Delete:** swipe left, then tap the red trash icon. Works on sets, on an exercise's name, on exercises in the template editor, and on templates and presets.
- **Restore presets:** open Presets and tap Restore deleted presets.
- **Records and charts:** tap an exercise name.
- **Cardio and sports:** one entry with a duration (minutes or m:ss) instead of sets and reps. Cardio also has distance in miles.
- **Holds:** planks, side planks, wall sits and balance work use sets, each with a time in seconds (or m:ss).
- **Exercise timer:** tap ▶ on a hold, or Start timer on cardio and sports. After a 5 second get-ready count and a short tone, it counts down in the rest timer bar, dings, and checks the set off. Stop keeps the time done so far.
- **Treadmill:** speed (mph) and incline (%) appear for cardio names containing walk, run, jog, sprint or treadmill.
- **Wrong boxes?** Tap the exercise name, then About, and change "Tracked as".
- **Back up:** Profile > Export backup. Deleting the home screen app deletes its data.

## Limits
- Timers ding only while Setlog is open on screen, so it asks the phone to stay awake. The silent switch may mute the ding.
- 1RM uses the Brzycki formula.
- Template records (times done, best volume, most sets) match workouts by name, so renaming a template starts them over.
