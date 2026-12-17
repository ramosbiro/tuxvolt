# TuxVolt

**See inside your Linux computer, live.** [Website, with the program running in the page](https://ramosbiro.github.io/tuxvolt/) · [Download](https://github.com/ramosbiro/tuxvolt/releases/latest) · [Português](README.pt-BR.md)

![A 2-in-1 drawn in layers, with its processor, fans, memory and battery in place](docs/shots/machine.webp)

TuxVolt draws the machine it runs on as a hologram: the parts it really has, where they are in a computer of its kind, in the color of their real temperature. Drag to turn it, touch a part and the camera dives into it.

- **Every core is a tower** that rises with its load. Fans turn as fast as they were measured, and energy runs from the battery to the chips as fast as it is spent.
- **2-in-1, laptop, desktop, full tower, mini PC, all-in-one and handheld**: it finds out which one yours is from what the maker wrote in the board, the battery, the screen, the fans and the disks. If it gets it wrong, you choose. The colors follow the maker. Six palettes, named after those of thermal cameras.
- **Everything measured**: processor with all its threads, graphics (NVIDIA, AMD, Intel), memory, disks, fans, battery, network, processes and every sensor the kernel publishes.
- **Controls your computer has**: power profile, charge limit, keyboard light and screen brightness. Each change is read back, to be sure that it worked.
- **Light and polite**: less than half a megabyte to download. A graphics card that sleeps to save battery is left asleep. On battery it draws half as often, and it shows how much it uses itself.
- **Never as root.** It only uses what Linux already offers to the person in front of the computer, and sends nothing anywhere.

In English, Portuguese and Spanish for now.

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
| 2 | ASUS: performance modes, fan curves, keyboard and Aura lights | Next. Each one only comes in after being tried on a real machine |
| 3 | Automatic modes: by power source, by game | Planned |
| 4 | Graphics cards: switching and limits | Planned |
| 5 | Lenovo, MSI, Gigabyte, Dell, HP | Planned, with the help of whoever has them |

[What has been tried, and where](docs/TESTED.md). This is a first version: if it runs on your computer, or does not, please [tell us](https://github.com/ramosbiro/tuxvolt/issues/new/choose).

## How it is made

Python 3 with GTK and WebKit for the window; WebGL with [three.js](https://threejs.org) for the hologram; `/proc`, `/sys`, hwmon and NVML for the readings; D-Bus (power-profiles-daemon or tuned, UPower, logind) for the controls. No build step. `python3 -m tests.fake desktop` opens it with a simulated computer.

Related projects: [asusctl](https://github.com/OpenGamingCollective/asusctl), [g-helper-linux](https://github.com/utajum/g-helper-linux), [OpenRGB](https://gitlab.com/CalcProgrammer1/OpenRGB).

Independent project, with no link to any maker. Brands belong to their owners and are named only to tell which computer is which. Provided with no warranty, under the [GPL 3.0](LICENSE). By [Leandro Ramos](https://github.com/ramosbiro).
