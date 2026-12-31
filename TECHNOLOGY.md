# TuxVolt: how it is made

[Português](TECNOLOGIA.md) · [Back to the README](README.md)

TuxVolt is a hardware control center for Linux that draws the computer it runs on in 3D, with its real parts in the color of their temperature. The hard part is variety: each maker, driver and system service exposes the hardware in its own way. The program has to discover what exists, read it without disturbing it and change it without running as root.

This document describes version 0.2.13.

## Stack

| Layer | Technology | Why |
|---|---|---|
| Program | Python 3.10 or later and PyGObject | Direct access to files of the kernel and to D-Bus, with no build step |
| Window | GTK 3 and WebKitGTK | Uses the web engine that the distribution already offers, instead of shipping one |
| 3D | WebGL with three.js (revision 180) and GLSL shaders | The hologram needs its own light, heat and reveal effects |
| Interface | HTML, CSS and JavaScript modules, with no framework | The same files run in the program and on the website |
| Readings | `/proc`, `/sys`, hwmon, DRM and NVML (through ctypes) | They are the sources of the kernel and of the NVIDIA driver |
| Controls | D-Bus: power-profiles-daemon or tuned, UPower, PowerStation, Handheld Daemon, InputPlumber, asusd | Each service already decides who may change what |
| Firmware and disks | fwupd (LVFS), firmware-attributes and UDisks2 | Standard interfaces, valid for several makers |
| HUD | Cairo, Pango, layer-shell and MangoHud | A panel over the windows, and the frame rate inside games |
| Permissions | polkit and a udev rule | A password only where needed; access to devices only for the person at the computer |
| Services | systemd timers and units of the user | Updates and button changes without a permanent service of root |

## Architecture

```mermaid
flowchart LR
  KERNEL["/proc, /sys, hwmon, DRM"] --> READERS["Readers (hardware/)"]
  NVML["NVML (NVIDIA)"] --> READERS
  READERS --> SAMPLER["Sampler, in a thread"]
  SAMPLER --> APP["GTK application"]
  SAMPLER --> HUD["HUD, separate process"]
  APP <-->|"JSON messages"| PAGE["Page in WebKitGTK"]
  PAGE --> SCENE["3D scene: three.js and GLSL"]
  APP --> CONTROLS["Controls"]
  CONTROLS --> DBUS["System services (D-Bus)"]
  CONTROLS --> HELPER["Helper (polkit)"]
  APP --> RULES["Automations"]
  RULES --> DBUS
```

Reading and changing are separate. The modules in [`hardware/`](tuxvolt/hardware/) only read, need no root and know nothing about windows. The [sampler](tuxvolt/sampler.py) calls them at each beat, outside the main thread, and hands the result to the window. Changes go through [`controls.py`](tuxvolt/controls.py) and sibling modules, which ask the services of the system and read the value again.

The page is loaded through an address scheme that exists only inside the window, so there is no local server. It exchanges JSON messages with Python. The HUD, the automations and the button service are separate modes of the same program and work with the window closed.

## Engineering decisions

**1. A monitor that does not wake what it measures.**
Problem: asking a dedicated graphics card for its state wakes it up and spends battery. Solution: [`graphics.py`](tuxvolt/hardware/graphics.py) first reads the power state published by the kernel. A sleeping card is not queried. An idle NVIDIA card that may sleep has its library closed after five readings, for 25 seconds. Consequence: the card can go back to sleep with the program open.

**2. Fake computers made of files.**
Problem: it is not possible to own every machine. Solution: each reader receives a [`Files`](tuxvolt/hardware/__init__.py) object with a root folder. The tests point it to an artificial tree of `/proc` and `/sys`, produced by [`tests/fake.py`](tests/fake.py). Consequence: discovery and readings are tested without hardware, and the whole program opens as another computer with `python3 -m tests.fake desktop`.

**3. A change only counts after being read back.**
Problem: a service may accept a value that the firmware ignores or cuts. Solution: the controls check the limits first and read the value again after writing. In [`powerstation.py`](tuxvolt/powerstation.py), the maximum declared by the firmware prevails over the one declared by the service. Consequence: the interface shows the value in effect, and says when the change did not take.

**4. The 3D adapts to the graphics card.**
Problem: the same scene runs on a gaming computer and on a handheld. Solution: the page measures the time between frames. When it stays high, [`scene.js`](tuxvolt/web/scene.js) lowers the resolution, then removes the glow and the smoothing; quality returns when there is room. On battery or without focus, it draws half as often. Consequence: no graphics setting has to be chosen by the person.

**5. Two meters that never overlap.**
Problem: only something inside the game knows its frame rate, but a desktop panel is needed outside it. Solution: [`hud.py`](tuxvolt/hud.py) draws a layer-shell panel that lets clicks through, and writes a MangoHud file of its own with the same look. When it detects a game drawn by MangoHud, the panel steps aside. Consequence: the look is continuous, and the MangoHud file of the person is not touched.

**6. Button changes that live with other programs.**
Problem: Steam and other programs load their own controller profile and erase the changes. Solution: [`buttons.py`](tuxvolt/buttons.py) keeps only the differences and applies them over the profile in use. A user service listens for profile changes and applies them again, with a limit of attempts per minute. Consequence: the original profile can be restored, and two programs do not fight forever.

**7. Updates without the window open.**
Problem: who only uses the HUD seldom opens the window, and stayed on an old version. Solution: since 0.2.11, [`update.py`](tuxvolt/update.py) creates an hourly systemd timer of the user, with a random delay. A copy in the home folder is replaced as a whole. A package only produces a notice, once per version, because installing it needs the password. Consequence: the HUD and the automations notice the new files and restart by themselves. Turning updates off also disables the timer.

## Numbers

Measured in the repository at version 0.2.13.

| What was counted | Value |
|---|---|
| Python modules in `tuxvolt/` | 45 |
| Lines of Python in `tuxvolt/` | 5,455 |
| Lines of JavaScript of its own in `tuxvolt/web/` (without three.js) | 2,737 |
| Shader materials created in `scene.js` and `gear3d.js` | 16 |
| Automated tests executed by `make check` | 68 |
| Interface languages | 18 |
| Interface texts in each language | 652 |

## Quality and releases

- The tests cover readings, computer shapes, controls, automations, HUD, fan curves, mouse protocol and updates. Hardware is simulated.
- The CI runs them in containers of Debian 12 and 13, Ubuntu 22.04 and 24.04 and the current Fedora.
- A version tag builds the deb and rpm packages and publishes them with `SHA256SUMS`. There is also a PKGBUILD.
- Versions marked as test builds in the changelog are published as pre-releases. They reach only who asked for them.
- Every package downloaded by the updater is held in memory, has a size limit and is compared with the published SHA-256 before it reaches the disk.
- What was tried on real machines is listed in [TESTED.md](docs/TESTED.md), apart from what was only simulated.

## Privacy and security

- There is no telemetry and no account. Settings and the daily battery health stay in the folder of the user.
- The program goes online to look for its own updates on GitHub, which can be turned off. The ROG Gear Link page of ASUS is opened only when the person asks for it, for a compatible keyboard.
- The window runs as the user. The main page has a Content Security Policy and cannot navigate outside the program. The ASUS page stays in a separate view, limited to a list of ASUS addresses and to ASUS devices.
- The [update helper](data/install-update.in) runs through polkit, always asks for the administrator password and receives only a version number. It refuses versions that are not newer.
- The [settings helper](tuxvolt/asus_helper.py) also goes through polkit. It accepts a closed list of actions and checks each value again against what the kernel offers.
- Some functions of handhelds use `sudo` only where the system already allows it without a password. Otherwise, those functions are unavailable.
- The [udev rule](data/70-tuxvolt-gear.rules) covers two ASUS devices by their identifiers, and only for the person at the computer.
- Only processes of the same user can be ended. The start time is checked, so that a reused process number does not hit another program.

## Known limits

- Real tests are concentrated on a Lenovo Legion Go. Calibration, buttons changed inside a game, ASUS machines with Linux, and AMD and Intel graphics outside simulations are listed as not tried in [TESTED.md](docs/TESTED.md).
- Only some models are drawn as they are. The others receive the general shape of their type.
- What can be changed depends on the kernel, the firmware and the services installed.
- Changing buttons needs InputPlumber and PyYAML. The frame rate in games needs MangoHud.
- On systems based on OSTree, an updated package starts working after a restart.
- The packages carry no signature of their own; integrity is checked by SHA-256.

## License and credits

- TuxVolt: [GPL-3.0-or-later](LICENSE).
- [three.js](https://threejs.org), distributed with the program: [MIT](tuxvolt/web/vendor/LICENSE).
- Saira font, distributed with the program: [SIL Open Font License 1.1](tuxvolt/web/saira-OFL.txt).
- G-Helper (GPL, as noted in the source) documents the messages of the ASUS mice, and libratbag the data of the models. InputPlumber documents the report of the Legion Go controllers.
- GTK, WebKitGTK, PyGObject, PyYAML, MangoHud and the system services are used from the system and are not distributed with the project.

Independent project, not affiliated with any manufacturer.
