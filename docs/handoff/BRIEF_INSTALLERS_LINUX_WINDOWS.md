# Brief: Linux and Windows installers with choices, and portable builds

For a Claude Code session (or Alex at a terminal). Read STATE_OF_PLAY.md
(same folder) first for the house rules: atomic commits, push the working
branch, no PR or merge unless Alex asks, and paste-ready Terminal steps with
the folder and branch for anything Alex runs.

This touches installers only. It does not touch the shared library or its
sync (BRIEF_LIBRARY_LOCATION_SYNC.md covers that).

## Where the work is

Repo **Enkerli/enkerli-juce**, branch **`installers/options-portable`**
(off main at `599e2c3`, not merged). Everything below is on that branch.

| File | What changed |
|---|---|
| `tools/make-windows` | Ready-made format choices on the Select Components page; "for everyone" or "for me only" (no admin); a portable `.zip`; the Microsoft C++ runtime carried with the apps and installed for the plug-ins; Release builds picked before MinSizeRel. |
| `tools/make-linux` | The tarball's `install.sh` asks for scope, formats and pieces (or takes `--formats`, `--only`, `--yes`, `--gui`, `--check`); the tarball's README explains running without installing; Release builds picked first. |
| `tools/linux-install` | New: the Linux counterpart of `pkg-install` (picks from CI, asks formats, installs for you or `--system`, or `--deb`). |
| `.github/workflows/installers-linux-windows.yml` | Checks the new choices in CI and keeps the portable `.zip` with the `setup.exe`. |
| `README.md` | "Installing on Linux" and "Installing on Windows" sections. |

CI: workflow **Installers (Linux, Windows)**, run by hand on the branch
(`gh workflow run installers-linux-windows.yml -R Enkerli/enkerli-juce --ref installers/options-portable`).
Last run on the branch: **49201902077**, all 24 jobs green (14 Dec 2026):
12 Linux and 10 Windows installers plus the two suite ones. The suite's
setup.exe is now 90 MB (54 MB before): Release VST3s instead of MinSizeRel,
and Microsoft's vc_redist.x64.exe inside. The portable suite zip is 106 MB.

## What each platform gets now

### Windows (`<piece>-windows`, `mtilt-suite-windows`)

- **`…-windows-x64-setup.exe`** (Inno Setup, unsigned)
  - First screen: *Install for all users* or *Install for me only*. For me
    only needs no admin rights: VST3 to `%LOCALAPPDATA%\Programs\Common\VST3`,
    CLAP to `…\Common\CLAP` (the per-user folders both specs name), apps to
    `%LOCALAPPDATA%\Programs\Enkerli\<piece>`, Start menu under MTILT Suite.
  - Select Components opens on a ready-made choice: Everything; VST3 and
    standalone apps (no CLAP); VST3 only; Plug-ins only (VST3 and CLAP);
    Standalone apps only; Choose piece by piece. A choice is offered only when
    it differs from the others for that installer.
  - Silent: `/VERYSILENT /CURRENTUSER /TYPE=noclap` (types `full`, `noclap`,
    `vst3`, `plugins`, `apps`, whichever that installer offers; or
    `/COMPONENTS="flue\vst3,flue\app"`).
  - The builds load `MSVCP140.dll` and `VCRUNTIME140*.dll` (CI's dumpbin step
    shows it). Apps now carry those DLLs beside them. For everyone, the setup
    runs Microsoft's `vc_redist.x64.exe` when the computer lacks the runtime
    or has an older one; for me only, it says at the end that plug-ins need
    it, with Microsoft's download link.
- **`…-windows-x64-portable.zip`**: `Apps\<piece>\<piece>.exe` (with the
  runtime DLLs), `VST3\`, `CLAP\`, `Install plug-ins for me.cmd`,
  `Remove plug-ins for me.cmd`, `README.txt`. Nothing needs admin rights.

### Linux (`<piece>-linux`, `mtilt-suite-linux`)

- **`.deb`**: unchanged, everything through apt (`enkerli-<piece>` or
  `enkerli-suite`).
- **`…-linux-x86_64.tar.gz`**: `./install.sh` in a terminal asks *you or
  everyone* (sudo), *which formats* (lv2 vst3 clap app; Enter for all) and,
  for the suite, *which pieces*. Flags: `--yes`, `--formats vst3,app`,
  `--only Flue` (repeat), `--system`, `--uninstall`, `--gui` (zenity
  checklists), `--check` (names missing libraries, WebKitGTK included).
- **Portable**: the same tarball, unpacked anywhere. Apps run in place
  (`./apps/flue/Flue`); hosts can point at its `clap`, `vst3`, `lv2` folders
  (Bitwig: Settings > Locations > Plug-in Locations).
- **`tools/linux-install`**: picks from the newest green run on main (or
  `--run ID`), asks pieces and formats, installs for you by default.

## What to test

CI already checks: the `.deb` installs; `install.sh --formats vst3,app` puts
in only VST3 and apps and `--uninstall` takes them out; the setup.exe
installs for everyone and, with `/CURRENTUSER /TYPE=noclap`, for one person
with no CLAP; the portable zip's two `.cmd` files copy and remove the
plug-ins; each portable app has the runtime DLLs beside it.

Still to try by hand:

1. **Ubuntu box, Bitwig.** The branch isn't on main yet, so take
   `linux-install` from the branch and point it at the branch run:

   ```bash
   mkdir -p ~/bin
   gh api 'repos/Enkerli/enkerli-juce/contents/tools/linux-install?ref=installers/options-portable' \
     -H 'Accept: application/vnd.github.raw' > ~/bin/linux-install
   chmod +x ~/bin/linux-install
   run=$(gh run list -R Enkerli/enkerli-juce -w "Installers (Linux, Windows)" -b installers/options-portable -s success -L 1 --json databaseId -q '.[0].databaseId')
   ~/bin/linux-install --run "$run" --formats clap,app flue
   ```

   Then in Bitwig: Settings > Locations, rescan; Flue should show as CLAP
   only. Take it back out with
   `~/bin/linux-install --run "$run" --uninstall --formats clap,app flue`.
   For the questions themselves: `~/bin/linux-install --run "$run" --keep flue`,
   then `~/.cache/linux-install/flue/flue-*/install.sh` (and `--gui`).
2. **Windows** (a VM or a borrowed PC, fresh if possible): from the branch
   run's page, download `flue-windows`; try *for me only* with *VST3 and
   standalone apps (no CLAP)*, open Flue from the Start menu, load the VST3
   in a host. On a fresh Windows, check whether the *for me only* message
   about the runtime appears and whether the plug-in loads without it.
   Then unzip the portable zip on a USB key and open an app from there.
3. **Upgrade over an older install**: install the main-branch setup.exe,
   then the branch one, for everyone: one entry in Apps & features, files
   replaced.

## Troubleshooting

- **SmartScreen "Windows protected your PC":** unsigned; More info > Run
  anyway. Signing needs a code-signing certificate, which costs money: Alex's
  call.
- **Plug-in won't load on Windows, app works:** the C++ runtime is missing
  or old. Run the setup.exe for everyone, or Microsoft's
  `vc_redist.x64.exe`. The lasting fix is a static runtime (next steps).
- **App opens with an empty window on Windows:** WebView2 runtime missing
  (Windows 10 without updates). The README inside the zip says so.
- **`install.sh --check` names WebKitGTK:** `sudo apt install libwebkit2gtk-4.1-0`.
- **`install.sh` says "no piece":** names come from `pieces.txt` in the
  tarball (case doesn't matter; slugs like `progression-studio` work).
- **The setup.exe build stops after listing the builds:** read the
  `vswhere:` lines in the log; `--vc-redist DIR` points `make-windows` at a
  `VC\Redist\MSVC\<version>` folder by hand.
- **"no Linux build of X is kept on main":** CI keeps piece builds 14 days;
  rerun that piece's own CI (see `tools/ci-builds --help`).

## Next steps, ranked

1. **Alex tries the Ubuntu steps above**, then decides on merging the branch
   (a PR only when Alex asks).
2. **Static C++ runtime in the piece builds** (each piece repo's Windows CI:
   `CMAKE_MSVC_RUNTIME_LIBRARY=MultiThreaded$<$<CONFIG:Debug>:Debug>`, or in
   `cmake/EnkerliPlugin.cmake` for pieces that use it). Then plug-ins need
   nothing installed and the vc_redist step can go. Touches every piece repo.
3. **Windows builds of the DPF pieces** (Consort, GloriArp, Twirl) and of
   Vane FX and Cushion on Linux and Windows, so the suite is whole there.
4. **AppImage for the standalone apps** (Linux "portable" without system
   libraries). Risky: the UIs are WebKitGTK web views, which are hard to
   bundle (helper processes at fixed paths). Try one app with
   `linuxdeploy --plugin gtk` before planning more. The tarball already runs
   in place on a computer that has the libraries.
5. **Linux on ARM (the Pi rig)**: the tools are ready for an arm64 tarball
   once pieces build for `aarch64` in CI; `make-linux` hardcodes `amd64` and
   `x86_64` in names, so parameterise those.
6. **Signing** (Windows Authenticode, the Mac Developer ID secrets): Alex's
   decision, as both cost money or need Alex's own accounts.
7. Smaller: LV2 on Windows (DrawnQurve already builds one) as a format;
   winget or Scoop manifests once releases have stable URLs.
