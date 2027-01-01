# Changelog

This project follows [semantic versioning](https://semver.org).

## 0.3.0 (2027-01-01)

- **Icon in the notification area**, beside the clock: a touch opens TuxVolt, and the right button changes the power profile without opening anything. Turn it on at the top of the settings. It is a small process of its own, so the window does not stay in memory.
- The icon follows the colors of the panel, in KDE Plasma and in the other desktops that show these icons. GNOME needs the AppIndicator extension, and the settings have the link there.

## 0.2.13 (2026-12-31)

- A heart on the side bar, and at the top of the settings, opens the page to support the project, for whoever wishes to. After two weeks of use TuxVolt asks once, and never again. In the game mode there is none of it.

## 0.2.12 (2026-12-31)

- Closing TuxVolt right after turning the touch screen off turns the touch on again. It could stay off until the computer started again.
- How it is made: a technical overview of the program, in [English](TECHNOLOGY.md) and [Portuguese](TECNOLOGIA.md). The security page tells everything that asks for permission.

## 0.2.11 (2026-12-31)

- TuxVolt updates itself without its window open: a timer of the user looks every hour. The HUD and the automations start again by themselves with the new version. A package still asks for the password, and tells once that there is a new version. **Look for new versions**, in the settings, turns it off.

## 0.2.10 (2026-12-31, test build)

- Clearer wording in Portuguese.

## 0.2.9 (2026-12-29, test build)

- The window never opens larger than the screen.
- The Lenovo ThinkCentre M75q Gen 5 (Tiny) drawn in ink from Lenovo's own sheet and maintenance manual: the front and the back with every port where it really is, and inside the processor, the memory, the SSD and the fan in their places on the board.
- A Lenovo is called by its name, without the order code (13E1S00R00) after it.

## 0.2.8 (2026-12-29, test build)

- After an update of TuxVolt the HUD starts again by itself with the new version, with no need to turn it off and on.

## 0.2.7 (2026-12-29, test build)

- KWin now takes the HUD for a panel, as it is, and not for a normal window: effects that round the corners of windows (KDE Rounded Corners) no longer cut its corners, glued to the edge or not.

## 0.2.6 (2026-12-29, test build)

- The HUD follows a change in TuxVolt at once (place, distance, colors, size), instead of at the next second.
- Glued to the edge, its background and border reach the last pixel of the screen, with no line of light between them.
- The panel is called tuxvolt-hud on the desktop, so effects that round the corners of windows can leave it out by that name.

## 0.2.5 (2026-12-29, test build)

- With no ASUS gear plugged in, the side bar no longer shows an empty "Gear" heading between Computer and Settings.

## 0.2.4 (2026-12-29, test build)

- The border of the HUD: on or off, its color and its opacity.
- The distance from the edge of the screen, from 4 px by default down to 0, glued to it with square corners on that side; MangoHud follows it in games.
- Smaller, down to 40%, and tighter inside. It holds on to its corner: made smaller or bigger, it shrinks and grows from there.

## 0.2.3 (2026-12-29, test build)

- The HUD has four levels, as the overlay of Steam on a handheld and Armoury Crate show it: FPS only, one line, a column of numbers (medium), and full: every core of the processor, graphics with clock, watts and fan, video memory, RAM, swap, disk, network, battery with the time left, fans and the rate of the screen, each with the graph of the last minute.
- The watts of the processor, from its power sensor or from the energy counter of the kernel when a person may read it.
- Its look is yours: background color and its opacity down to transparent, text color, graphs in color or in the text color, size, thin border, colors of your own saved with the others of TuxVolt. In games MangoHud takes the same colors at once, also in a game already open.

## 0.2.2 (2026-12-29, test build)

- A HUD over every window, a game in full screen too, in Monitor > HUD: FPS only, medium (one line) or full (a column with graphs of the last minute), in any of eight places. Nobody can click it: clicks go to what is under it.
- In games MangoHud draws the FPS inside the picture, with the same level and corner, from TuxVolt's own MangoHud file (the person's own is never touched), turned on for the games of the Plasma session. While it shows, the panel of TuxVolt steps aside. Steam's Game Mode keeps its own meter.

## 0.2.1 (2026-12-22, test build)

- The ROG Flow Z13 (2022 to 2024, GZ301) drawn in ink to the millimetre of the ASUS E-Manual: the window on the back, the 06 grille, the kickstand, both fans, every port where it really is. Its keyboard cover only shows when it is plugged in.
- Gear: the keyboards, mice, headsets and controllers plugged in, by USB or Bluetooth, each with its own page below the parts, drawn in the same ink.
- ROG Spatha X: profile, the four DPI steps with their colors, polling rate, angle snapping, the lights of each zone and sleep on battery, as in Armoury Crate, straight to the mouse. Every button pressed lights on the drawing.
- ROG Falchion Ace 75 HE: ROG Gear Link, the official ASUS page, opens inside TuxVolt and reaches the keyboard as Chrome would (WebHID): actuation point, Rapid Trigger, keys, lights, profiles. Every key pressed sinks and lights on the drawing.
- ROG Cetra True Wireless: the connection and the battery, with the case and both buds drawn.
- A udev rule lets the person at the computer reach these devices, as with game controllers; a copy in the home folder shows the one command that installs it.

## 0.2.0 (2026-12-22)

- The whole Legion Go, front and back, from the owner's photos: triggers, grips, rear buttons, the wheel, the fan where the manual has it. It follows the hands and every finger: pinch, twist, turn.
- Chips with the graphics inside, like the Z1 Extreme, Z2 Extreme and the Steam Deck chip, are drawn as one chip split in the middle; the processor page lights the left half, the graphics page the right one.
- All of the performance lives in the processor page: power limit, boost with the total as a panel lit watt by watt, profile, temperature, Turbo, SMT, fixed graphics clock, FPS limit, tearing and low latency. The separate performance page is gone. Limits come from the firmware.
- Controllers: test of every button, stick, trigger and gyroscope, calibration and remapping; where each side is (device or 2.4 GHz receiver) and its battery.
- A BIOS page with the way into it; the battery page starts with what can be changed and tells how fast it charges.
- Settings anew: own colors and gradients, a library of backgrounds that lie under the machine and dissolve to the sides, long lists folded in two rows.
- Every page in cards, one option per card, technical names kept as they are, Celsius or Fahrenheit, texts in all 18 languages.
- The controller goes row by row and reaches everything.
- Smoother: 60 frames a second on a handheld, only what changed is drawn again, and the Steam overlay is kept out (it held the window 50 ms nine times a second, which made it flash after a while).


Also since 0.1.1 (it came first in the test builds 0.1.90 to 0.1.95):

- A new layout, like a hardware center: a side bar with the pages and the parts, pages only when the machine has them, and an accent color.
- Handhelds: power limit (TDP) and boost through PowerStation, and the settings of Handheld Daemon where it runs.
- ASUS: performance modes, fan curves, keyboard and Aura lights, through asusd or the kernel, with the password asked by the system only where needed. It waits for a real ASUS with Linux to be tried.
- Battery care: how it charges and up to where, as the firmware lets it, and its health kept day by day.
- Firmware: updates and security from the LVFS (fwupd), and the settings of the firmware the kernel shows.
- Disks: how worn they are (UDisks2). Batteries of mice, keyboards, headsets and controllers (UPower).
- Automations: the energy profile follows the charger and the games, with a notice; the screen lowers its refresh rate on battery.
- Touch and controller in every page, also in the game mode of Steam, where the window does not hear of the controller by itself.
- Get test builds, in the settings of updates, off by default.
- 18 languages.

## 0.1.1 (2026-12-17)

- Three more shapes: full tower, with up to six fans and four disks in place, mini PC and all-in-one.
- It finds out the shape better: besides what the maker wrote in the board, it looks at the battery, the screen, the fans and the disks. If it is still wrong, as it may be in a computer built at home, pick the right one in the settings.
- The picture no longer goes dark for an instant when the window changes size, and the outlines of the chips no longer tremble.
- Smoother lines, and a lighter picture from the first second on computers without a graphics card.

## 0.1.0 (2026-12-16)

First version.

- The computer as a hologram, in four kinds: 2-in-1, laptop, desktop and handheld. Its real parts, in the color of their temperature. Touch one to dive into it.
- Readings of processor, graphics, memory, disks, fans, battery, network and every sensor, with the last two minutes of each.
- Processes, with search and the way to end them.
- Power profile, charge limit, keyboard light and screen brightness, when the computer has them.
- Six palettes, picked by the maker of the computer or by you.
- Updates by itself, with your permission. In English, Portuguese and Spanish.
