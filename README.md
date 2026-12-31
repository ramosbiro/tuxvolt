# TuxVolt

**See inside your Linux computer, live.** [Website, with the program running in the page](https://ramosbiro.github.io/tuxvolt/) · [Download](https://github.com/ramosbiro/tuxvolt/releases/latest) · [Português](README.pt-BR.md)

![A Lenovo Legion Go drawn in ink, with its parts seen through it and the readings around](docs/shots/machine.webp)

TuxVolt is a hardware control center for Linux. It draws the machine it runs on in 3D, with the parts it really has, where they are, in the color of their real temperature, and it changes what the maker lets change. Drag to turn it, touch a part and the camera dives into it.

- **Your machine, as it is.** A Lenovo Legion Go is drawn from its official measures, front and back: controllers, triggers, rear buttons, the wheel and the fan, with the parts seen through it. Other computers get the shape of their kind, found out by itself: 2-in-1, laptop, desktop, full tower, mini PC, all-in-one or handheld.
- **All of the performance in one place**: power limit (TDP), boost with the total lit watt by watt, energy profile, temperature limit, Turbo, SMT, fixed graphics clock, FPS limit, tearing and low latency, through PowerStation, Handheld Daemon, the firmware and Steam. Limits come from the firmware and every change is read back.
- **Controllers**: a test of every button, stick, trigger and gyroscope, calibration, and changing what each button does (InputPlumber), with where each side is and its battery.
- **Battery, BIOS and firmware**: how the battery charges and up to where, its health day by day, a BIOS page, firmware updates from the LVFS, how worn the disks are, and the batteries of mice, headsets and controllers.
- **ASUS**: performance modes, fan curves, keyboard and Aura lights, through asusd or the kernel.
- **HUD over everything**: FPS only, a line, a column of numbers or everything with graphs and every core, in the corner, colors, opacity and size you pick, over every window and over games in full screen; in games MangoHud adds the FPS with the same look.
- **Automations**: the energy profile follows the charger and the games; the screen lowers its refresh rate on battery.
- **Everything measured**: every thread of the processor, graphics (NVIDIA, AMD, Intel), memory and who uses it, disks, fans, battery, network, processes and every sensor the kernel publishes.
- **Touch and controller everywhere**, also in the game mode of Steam, at 60 frames a second on a handheld. Own colors, gradients and backgrounds. In 18 languages.
- **Polite**: a graphics card that sleeps to save battery is left asleep, it shows how much it uses itself, and it sends nothing anywhere. It only uses what Linux already offers; what needs an administrator asks for the password through the system (polkit), or uses `sudo` only where it asks for no password.


<p><img src="docs/shots/legion.webp" width="49%" alt="The Legion Go from behind"> <img src="docs/shots/cpu.webp" width="49%" alt="The processor page: power limit, boost and the total watt by watt"> <img src="docs/shots/controllers.webp" width="49%" alt="The test of the controllers"> <img src="docs/shots/controls.webp" width="49%" alt="The BIOS page"></p>

## Install

Download the package from the [latest release](https://github.com/ramosbiro/tuxvolt/releases/latest).

| System | Command |
|---|---|
| Debian, Ubuntu, Mint, Pop!_OS | `sudo apt install ./tuxvolt_*_all.deb` |
| Fedora, Nobara | `sudo dnf install ./tuxvolt-*.noarch.rpm` |
| Bazzite, Silverblue, Kinoite | `sudo rpm-ostree install ./tuxvolt-*.noarch.rpm`, then restart |
| openSUSE | `sudo zypper install --allow-unsigned-rpm ./tuxvolt-*.noarch.rpm` |
| Arch, CachyOS | `makepkg -si` with [this PKGBUILD](packaging/PKGBUILD) |
| Without touching the system | `make install-user` in the source folder |

It looks for new versions by itself and installs them with your permission.

## Where it is going

| Step | What | State |
|---|---|---|
| 1 | Readings and the controls Linux offers, on any PC | **0.1.0** |
| 2 | Handhelds: power limit, controllers, the Legion Go drawn as it is | **0.2.0**, tried on a Legion Go |
| 3 | ASUS: modes, fan curves, keyboard and Aura lights | In 0.2.0, waiting for a real ASUS with Linux |
| 4 | Automatic modes: by power source, by game | **0.2.0** |
| 5 | Graphics cards: switching and limits | Planned |
| 6 | MSI, Gigabyte, Dell, HP and more machines drawn as they are | Planned, with the help of whoever has them |

[What has been tried, and where](docs/TESTED.md). If it runs on your computer, or does not, please [tell us](https://github.com/ramosbiro/tuxvolt/issues/new/choose) with the output of `tuxvolt report`.

## How it is made

- **Program:** Python 3 with GTK and WebKit for the window, with no build step.
- **Hologram:** WebGL with [three.js](https://threejs.org) and GLSL shaders.
- **Readings:** `/proc`, `/sys`, hwmon and NVML. The controllers of the Legion Go are read from their own HID interface.
- **Controls:** D-Bus (power-profiles-daemon or tuned, UPower, logind, PowerStation, Handheld Daemon, InputPlumber, asusd, fwupd, UDisks2) and the firmware-attributes of the kernel.
- **Central idea:** reading and changing are separate. Readers need no root and accept a simulated computer: `python3 -m tests.fake desktop` opens one. Changes go through the services of the system and are read back.

Architecture, decisions, numbers and limits: **[TECHNOLOGY.md](TECHNOLOGY.md)**.

Related projects: [asusctl](https://github.com/OpenGamingCollective/asusctl), [g-helper-linux](https://github.com/utajum/g-helper-linux), [OpenRGB](https://gitlab.com/CalcProgrammer1/OpenRGB).

## Support
This project is made by one person, in free time, and it is free, with no ads and no accounts. If it was useful to you, your support, of any amount, helps the work to go on. **[Support](https://ramosbiro.github.io/apoio/?lang=en)** (Pix, for Brazilian banks). A star or a report also helps.

Independent project, with no link to any maker. Brands belong to their owners and are named only to tell which computer is which. Provided with no warranty, under the [GPL 3.0](LICENSE). By [Leandro Ramos](https://github.com/ramosbiro).
