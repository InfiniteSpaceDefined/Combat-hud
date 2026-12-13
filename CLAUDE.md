# Combat HUD

Adam's free, unofficial D&D 2024 combat companion. It reads D&D Beyond PDF exports. Single-file PWA on GitHub Pages, plus an optional shared-sessions server on AWS.

## How Adam wants to work

- One piece of feedback at a time: build it, test it, give Adam a way to try it, tell him exactly what to try, then wait for his go-ahead.
- Don't add or edit documents beyond what he asks. Confirm first.
- Nothing goes to GitHub (main, tags or releases) until he says.
- One command at a time when he's running steps himself.
- Casual, friendly tone, UK English, short replies (he often reads on his phone).
- Be honest about what wasn't tested. iPhone/iPad and Safari have never been tested on real devices.

## Hard rules for the app

- Must keep working solo and offline. Shared sessions are opt-in.
- Stays free and unofficial. No donations, no public launch.
- PDFs are never uploaded. Only parsed play data is shared, and the guide says so.
- Each player is the only writer of their own character. The DM owns initiative, the turn and enemies.
- Must suit phones, tablets and laptops.
- All shared text is rendered with textContent (the `el()` helper), never as HTML.

## Layout

- `index.html`: the whole app (sheet, sessions, DM screen, offline DM prep). `APP_VERSION` is set near the top.
- `sw.js`: service worker. `VERSION` must match `APP_VERSION`.
- `guide.html`: the user guide.
- `CHANGELOG.md`
- `server/`: the shared-sessions server.
  - `handler.js` (WebSocket Lambda)
  - `killswitch.js`
  - `template.src.yaml`, the source template. `npm run build` inlines both JS files into `template.yaml`.
- `tests/`: local tests (see below).

## Testing

1. Install dependencies once: `npm --prefix server install` and `npm --prefix tests install`.
2. Put the character fixtures (`<id>-char.json`) in `tests/fixtures/`. They're gitignored because they're the group's real characters. Adam keeps a copy.
3. Run `npm --prefix server test` for the server (36 + 6 tests).
4. Run `npm --prefix tests test` for the app (undo 21, main 52, Extra Attack, and the e2e sessions 27). The e2e suite runs the real `handler.js` against a local API Gateway emulator with dynalite.
5. For manual testing, `npm --prefix tests run serve` serves the app on http://localhost:48300 against the local emulator (passphrase `correct horse battery`). Restart it after editing `index.html`.

## Server and AWS

- Stack `combatHUDDeployment` in eu-west-2 (London), deployed by Adam through the CloudFormation console by uploading `server/template.yaml`.
- Keep `template.yaml` under 51,200 bytes if it might ever be deployed from the CLI. The console route via S3 is fine above that.
- Adam's account needs `ReservedConcurrency=0`.
- `AllowedOrigins` should be the GitHub Pages URL only. Add localhost only for a test, and remove it afterwards.
- Cost guard rails:
  - kill switch on CloudWatch alarms
  - $5 budget
  - 5 seats
  - host passphrase
- Adam turns the server off between games with `./hud-off` and `./hud-on` in CloudShell.

## Release routine

1. Bump `APP_VERSION` in `index.html` and `VERSION` in `sw.js`.
2. Add a `CHANGELOG.md` section.
3. Create a milestone and one issue per change.
4. Push one commit with "Closes #n" for each issue.
5. Verify the files on GitHub.
6. Publish a pre-release tag `vX.Y.Z`.
7. Remind Adam to set `AllowedOrigins` back if it was changed, and to run `./hud-off`.

## Current state

- 0.9.0 is live. The guide was updated for 0.9.
- 0.9.1 is on branch `wip-0.9.1`, waiting for Adam's real-phone test:
  - Extra Attack fix
  - rejoin fixes: resume probe, Reconnect now, Leave frees the seat, DM can remove a player, join errors shown at the top
  - server `leave` and `kick` routes
- Versions on that branch are still 0.9.0.

## Parked (not decided)

- Move both Lambdas from `nodejs22.x` to `nodejs24.x` before 30 May 2027. Both handlers are already async.
- Attack lines in the DM feed: attacks only, or spells and saves too; everyone or DM only.
- DM rejoin with code and passphrase.
- A DM off button in the app.
- Auto-off when idle.
- Find Steed always-prepared.
- Damage rolls for the other smites.
- Maps slice (S3).
- The "ends at" label could say "tomorrow".
