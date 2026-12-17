"""tuxvolt: opens the window. tuxvolt report: the computer in text, for a bug report or a terminal."""
import sys

from . import __version__


def report():
    from .hardware import Files
    from .hardware.battery import Battery
    from .hardware.cpu import Cpu
    from .hardware.disks import Disks
    from .hardware.graphics import Graphics
    from .hardware.machine import Machine
    from .hardware.memory import Memory
    from .hardware.sensors import Sensors
    from .facts import disk_size, size
    files = Files()
    machine, cpu, battery = Machine(files), Cpu(files), Battery(files).read()
    system = machine.system()
    print(f"TuxVolt {__version__}\n{machine.name or machine.kind} ({machine.kind}{', virtual' if machine.virtual else ''})\nBIOS {machine.bios}\n{system['system']}, {system['kernel']}, {system['desktop']} {system['session']}")
    print(f"{cpu.full_name}, {cpu.cores} cores, {cpu.threads} threads, {cpu.governor()}\n{size(Memory(files).read()['total'])} of memory")
    for one in Graphics(files).read():
        print(f"{one['name']}: {one['driver']}, {one['state']}, {one['load']}%, {one['temperature']} °C")
    for one in Disks(files).read():
        print(f"{one['model']}: {disk_size(one['size'])}, {one['kind']}, {one['temperature']} °C")
    if battery:
        print(f"Battery: {battery['level']}%, {battery['state']}, health {battery['health']}, limit {battery['limit']}")
    for chip in Sensors(files).read():
        print(f"{chip['chip']}: " + ", ".join(f"{one['label'] or one['kind']} {one['value']:g}" for one in chip["sensors"]))
    from .hardware import asus
    found = asus.found(files)
    if found:  # what a model not yet known offers: enough for us to add it
        print("ASUS settings: " + (", ".join(f"{name}={one['value']}" + ("" if one["changes"] else " (shown)") for name, one in sorted(found["settings"].items())) or "none"))
        print("ASUS fan curves: " + (", ".join(f"{fan} {'own' if one['own'] else 'factory'} " + " ".join(f"{t}°/{s}%" for t, s in one["points"]) for fan, one in found["fans"].items()) or "none"))
        print("ASUS lights: " + (", ".join(f"{one['part']} 0b05:{one['product']} ({one['device']})" for one in found["lights"]) or "none"))
        print("All firmware attributes: " + (" ".join(files.list(asus.ARMOURY)) or "none"))


def main():
    words = sys.argv[1:]
    if "--version" in words:
        print(__version__)
    elif words[:1] == ["install"] and len(words) == 2:  # only data/install-update says this, as root
        from .update import install
        sys.exit(install(words[1]))
    elif words[:1] == ["--background"]:
        from .rules import background
        sys.exit(background())
    elif words[:1] == ["report"]:
        report()
    elif words and words[0] in ("--help", "-h"):
        print("tuxvolt            opens the window\ntuxvolt report     the computer in text\ntuxvolt --background  the automations, without the window\ntuxvolt --version")
    else:
        from .app import App
        sys.exit(App().run(sys.argv))


if __name__ == "__main__":
    main()
