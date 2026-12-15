![TuxArsenal](imagens/capa.svg)

# TuxArsenal

**Open-source control center for ASUS hardware on Linux.** · [Português](README.md)

> 🚧 **In development, early stage (December 2026).** There is nothing to download yet. This page shows the goal, the scope and the progress.

## Why

Armoury Crate, the ASUS app that controls performance, fans, power and lighting, only exists for Windows. People who run Linux as their main system have to combine several tools and commands. TuxArsenal aims to bring that control together in one place, with a complete graphical interface.

## Scope

| Area | Planned scope | Status |
|---|---|---|
| Dashboard | Live temperatures, clocks, power draw, fans, memory and battery | Planned |
| Performance | Silent, Balanced, Turbo and Manual profiles | Planned |
| Fans | Per-profile curves, where the hardware allows it | Planned |
| Power | CPU and GPU power limits, battery charge limit | Planned |
| GPU | Graphics modes and integrated/dedicated switching | Planned |
| Lighting | Keyboard, light bars and accessories, synchronized | Planned |
| Peripherals | ASUS keyboards and mice connected to the computer | Planned |
| Scenarios | Automatic profile switching by app, AC or battery | Planned |

## How

- A **system service** with minimal privileges that talks to the Linux kernel through its public interfaces. It is the only part that touches the hardware, and only within the limits the hardware itself reports.
- A separate **graphical interface** that never runs as administrator.
- **Hardware detection**: only what a given model really supports is shown.
- `.deb` (Debian, Ubuntu and derivatives) and `.rpm` (Fedora) **packages**. Flatpak for the interface at a later stage.

First test machine: ROG Flow Z13 (2022, i9-12900H and RTX 3050 Ti).

## Related projects

[asusctl](https://github.com/OpenGamingCollective/asusctl), [g-helper-linux](https://github.com/utajum/g-helper-linux) and [OpenRGB](https://gitlab.com/CalcProgrammer1/OpenRGB) already cover important parts of this. The focus here is a single interface, packaged for Debian and Fedora, with minimal privileges, building on what already works.

## Disclaimer

Independent project, not affiliated with, sponsored or endorsed by ASUS. ASUS, ROG, Armoury Crate and Aura Sync are trademarks of ASUSTeK Computer Inc., mentioned only to indicate compatibility.

## License

[GPL-3.0](LICENSE) · By [Leandro Ramos](https://github.com/ramosbiro)
