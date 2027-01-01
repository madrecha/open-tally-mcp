# Releasing

Install, update and uninstall work with unsigned test builds. Signing, and updating from a real GitHub release, have
never been run.

**Unsigned betas**, such as `0.3.0`, are published by hand as a GitHub **pre-release** holding only the installer and its
checksum. Never add `releases.win.json` or the packages: installed copies would download them every day and refuse them
for having no signature. As a pre-release it is also skipped by `bun run release`, which looks for the last signed one.
1. Download the `unsigned-release` build of the commit and check it with `gh attestation verify`.
2. On Windows: `bun run release --dry-run --from <build folder>`.
3. `gh release create v<version> --prerelease --target <commit>` with `OpenTallyMCP-Setup.exe`.

The release command is `bun run release` (`scripts/release.ts`), the unsigned build is made by
`.github/workflows/release.yml`, and updates are in `apps/server/src/update`. App id `Madrecha.OpenTallyMCP`; data
folder `%LOCALAPPDATA%\OpenTallyMCP`, with the copy that AI apps start in its `bin` folder.

## Steps on the signing PC

Once:

1. Install Bun 1.5.0, Git, GitHub CLI (`gh auth login`, with write access to the repository) and the .NET SDK 10.
   The release command installs Velopack's packer, which brings its own `signtool`, into `.local/vpk`.
2. Create `.local/release.json` (never committed):
   `{ "certificateThumbprint": "<40 hex characters>" }`, or `"certificateSubject"` instead. `timestampUrl` is optional;
   the default is GlobalSign's.
3. Plug in the USB token with its driver, and check that the certificate's organisation (`O=`) is exactly
   `Madrecha Solutions Private Limited`. Installed copies refuse any update signed otherwise.

Each release:

1. Raise `version` in `package.json`, add a `## <version>` section to `CHANGELOG.md`, and push to `main`. The build
   starts because `package.json` changed; wait for both of its jobs, build and attest.
2. `git pull`, then `bun install --frozen-lockfile` and `bun run release`. Enter the token's PIN when asked.
3. Check the draft release on GitHub, try its installer, then press Publish.

## Proven on Windows

1 January 2027, Windows 11, unsigned builds, test app id and data folder, a fake Tally.

- Silent install: program in `%LOCALAPPDATA%\<app id>`, Start menu shortcut, uninstall entry, start at sign-in
  entry (`--background`), bridge copy in `bin`. A silent install does not start the app.
- The installed app listens on `127.0.0.1` only, serves the web page, loads Velopack's library from the AOT EXE, and
  answers an AI app through the bridge copy.
- Update from a local folder while a bridge was open and a post was waiting in Tally: the patch was downloaded, the
  rebuilt package was checked, the app waited for the post to finish and then restarted as the new version. Database,
  log and settings stayed. The open bridge carried on without an error, and its copy was replaced (the old one stays
  as `.old` until no bridge uses it).
- A bridge started while the installed EXE is briefly missing waits for it instead of running as the app itself.
- `taskkill /T` on the bridge or on its parent leaves the app running, also right after an update.
- Uninstall: app and bridges ended; program folder, shortcut, uninstall entry, sign-in entry and `bin` removed.
  Database, log and update settings are kept, and a later install uses them.
- A production-configured build refused an unsigned update and stayed on its version. A package holding another
  publisher's validly signed EXE is refused too.
- The normal (non-AOT) build: install, start, web page, bridge, uninstall.
- While a Bun listener holds a port on `127.0.0.1`, a second one cannot take it (same user, also with
  `SO_REUSEADDR`).
- Trial of `3d95c62` code with a pretend Tally: with another program on the port, the bridge and a second start sent
  only the proof question, without token or body, and the icon sent nothing. After a force-end and restart an open
  bridge carried on with the new token. Data from `c1c399c` loaded after updating. An update with a bridge open waited for a post in
  progress. The PIN question came up on top (without keyboard focus); No left the PIN. Uninstall removed the sign-in
  and uninstall entries and the program. The Start menu shortcut was not created or checked in this trial.

### The icon near the clock

1 January 2027, same machine and method, AOT build (the normal build: start, picture, icons and uninstall only). Clicks, menu
choices and the Explorer restart were messages posted to the icon's own hidden window.

- It runs from the bridge folder (`bin`), so Velopack, which ends everything in the install folder, never ends it.
- Plain and waiting pictures match the `.ico` entry for the taskbar's size (0 of 400 pixels differ at 20 px); the
  picture Windows itself recorded for the icon matches too.
- Update from A to B with the icon showing: it left when the app stopped and the new one appeared, never two.
- Uninstall with the icon showing: it removed itself before anything was ended by force.
- A killed app takes the icon with it in about a second, also with the menu open. A killed icon is back in about
  20 seconds. After "Quit" a connected AI app does not start the app by itself; its next real request does.
- The program, installer, `Update.exe`, Start menu shortcut and uninstall entry all carry the logo.

`vpk pack --icon` puts `setup.ico` inside the update package, which the update check has to allow.

## Measured

| What | Size or time |
|---|---|
| AOT EXE | 95 MB (normal build: 171 MB) |
| Installer | 59 MB |
| Full update package | 50 MB |
| Patch between two builds differing only in version | 10 KB (a real code change will be larger) |
| Making a patch | about 1 minute |
| App unavailable during an update | about 6 seconds |

## Tried by the owner

Reported on 1 January 2027 for `0.1.0`: the installer run by hand, the icon with a real mouse and keyboard and dragged
out of `^`, the start at the next sign-in, and the shortcut keys in the browser. It also works on a second PC with a
licensed TallyPrime.

## Not proven

- Signing with the USB token, timestamps, and the checks `release` makes on signed files.
- A real GitHub release: the download from Actions, `gh attestation verify`, and updating from GitHub. The separate
  attest job has not run.
- Removal from Windows Settings, and the message shown at uninstall.
- Windows SmartScreen and antivirus programs with a signed installer.
- AI apps other than OpenCode with an installed copy and a real Tally.
- The icon near the clock after a real Explorer restart, and on screens at other scalings than 125%.

To repeat an install test, build with `OTM_BUILD` (see `update/build.ts`): another app id, data folder, start entry
and port, a folder as update source, `"signer": ""` and `"quiet": true`. Put a dead or fake Tally port in the test data
folder before the first start. Then `bun run release --dry-run --from <build folder>`, with `--previous` for the patch.
The first run of a newly unpacked .NET SDK adds its tools folder to the user's PATH. Set
`DOTNET_ADD_GLOBAL_TOOLS_TO_PATH=false` for every `dotnet` and `release` command, or remove the entry afterwards.

**On a PC with a real installation:** a test build takes its app id as title (`packTitle`), so give it another id. Any
built EXE refreshes the skill files saved for AI apps when it starts; for the last trial that call was removed in the
trial's own copy of the code, and it ran with `USERPROFILE`, `APPDATA` and the AI apps' folder variables pointing at an
empty folder. The installer then needs `AppData\Local` inside that folder, and installs there.

## Known limits

- **Uninstall leaves AI apps' settings as they are.** Their entries still name the deleted bridge copy, and the AI app
  reports that the server does not start. Disconnect in the web page before uninstalling, or remove the entry by hand.
  The uninstall does not edit other programs' settings.
- The signer is matched by the organisation name only, not by the country or the certificate.
- While an update starts, new changes are refused with a message to try again in a minute. Velopack's updater waits
  60 seconds for the app to end and then ends it, so it is only started once nothing is being sent.
- If the icon's process is forced to end (Task Manager, for example), Windows
  leaves a dead icon until the pointer
  passes over it.
- An AI app that ends a Windows job object with no silent breakaway would also end the app (`connect-notes.md`).
- Each update check that ends in a refusal downloads the package again the next day.
