![TuxVolt](imagens/capa.svg)

# TuxVolt

**Open-source hardware control center for Linux.** · **[Website](https://ramosbiro.github.io/tuxvolt/?lang=en)** · [Português](README.md)

> 🚧 **In development, early stage (December 2026).** There is nothing to download yet. This page shows the goal, the scope and the progress.

## Why

On Windows, each manufacturer ships its own app to control performance, fans, power and lighting. Almost none of them exist for Linux, so people have to combine several tools. TuxVolt aims to bring it all together in one place, with a complete graphical interface.

## How it works

- **General dashboard, for any PC:** CPU, memory, graphics card, disks, temperatures, fans, power draw and battery in real time, depending on what the hardware reports to Linux.
- **Arsenals, one module per brand:** each one brings that manufacturer's controls. The program detects the hardware and shows only what it supports.

The dashboard shows the hardware of any PC; control is available on compatible models, which will be listed here as they are tested.

## Roadmap

| Stage | Arsenal | Scope | Status |
|---|---|---|---|
| 1 | General dashboard | Information and sensors on any PC | Planned |
| 2 | ASUS | Performance profiles, fan curves, power, battery, keyboard and lighting | Planned |
| 3 | Graphics cards | NVIDIA, then AMD and Intel | Planned |
| 4 | Lighting | Multiple brands, integrating with OpenRGB | Planned |
| 5 | Other brands | Lenovo, MSI, Gigabyte, Dell, HP and whatever the community can test | Planned |

First test machine: ASUS ROG Flow Z13 (2022, i9-12900H and RTX 3050 Ti).

## Design

- A **system service** with minimal privileges that talks to the Linux kernel through its public interfaces. It is the only part that touches the hardware, and only within the limits the hardware itself reports.
- A separate **graphical interface** that never runs as administrator.
- **No untested controls:** a module only enables commands on models where they have been verified.
- `.deb` (Debian, Ubuntu and derivatives) and `.rpm` (Fedora) **packages**. Flatpak for the interface at a later stage.

## Related projects

[asusctl](https://github.com/OpenGamingCollective/asusctl), [g-helper-linux](https://github.com/utajum/g-helper-linux) and [OpenRGB](https://gitlab.com/CalcProgrammer1/OpenRGB) already cover important parts of this. The focus here is a single interface for several brands, building on what already works.

## Advanced settings: at your own risk

Overclocking, power limits and manual fan control can cause instability, data loss, wear or hardware damage, and may affect the manufacturer's warranty. You decide and take that risk. The app will ask you to read and accept this notice before the first advanced change, will keep it available in the settings, and will let you return to factory defaults at any time. The software is provided without warranty, under the terms of the GPL-3.0.

## Disclaimer

Independent project, not affiliated with, sponsored or endorsed by any manufacturer. Brand names belong to their owners and are mentioned only to indicate compatibility.

## License

[GPL-3.0](LICENSE) · By [Leandro Ramos](https://github.com/ramosbiro)
