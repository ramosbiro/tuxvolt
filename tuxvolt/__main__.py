"""tuxvolt: opens the window. tuxvolt report: the computer in text, for a bug report or a terminal."""
import sys

from . import __version__


def _commit():
    """ (main abc1234) when it runs from a copy of the code, so that a report says exactly what was tested."""
    import os
    here = os.path.dirname(os.path.abspath(__file__))
    try:  # written by make install
        with open(os.path.join(here, "commit"), encoding="utf-8") as file:
            text = file.read().strip()
        if text:
            return f" ({text})"
    except OSError:
        pass
    git = os.path.join(os.path.dirname(here), ".git")
    try:
        with open(os.path.join(git, "HEAD"), encoding="utf-8") as file:
            head = file.read().strip()
        branch = head.removeprefix("ref: refs/heads/")
        with open(os.path.join(git, head[5:]) if head.startswith("ref: ") else os.devnull, encoding="utf-8") as file:
            commit = file.read().strip()[:7] or head[:7]
        return f" ({branch} {commit})"
    except OSError:
        return ""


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
    print(f"TuxVolt {__version__}{_commit()}\n{machine.name or machine.kind} ({machine.kind}{', virtual' if machine.virtual else ''})\nBIOS {machine.bios}\n{system['system']}, {system['kernel']}, {system['desktop']} {system['session']}")
    print(f"{cpu.full_name}, {cpu.cores} cores, {cpu.threads} threads, {cpu.governor()}\n{size(Memory(files).read()['total'])} of memory")
    for one in Graphics(files).read():
        print(f"{one['name']}: {one['driver']}, {one['state']}, {one['load']}%, {one['temperature']} °C")
    for one in Disks(files).read():
        print(f"{one['model']}: {disk_size(one['size'])}, {one['kind']}" + (f", {one['temperature']:.0f} °C" if one["temperature"] is not None else ""))
    if battery:
        print(f"Battery: {battery['level']}%, {battery['state']}" + (f", health {battery['health']:.0f}%" if battery["health"] else "") + (f", charging stops at {battery['limit']}%" if battery["limit"] else "") + (f", {battery['cycles']} cycles" if battery["cycles"] else ""))
    for chip in Sensors(files).read():
        print(f"{chip['chip']}: " + ", ".join(f"{one['label'] or one['kind']} {one['value']:g}" for one in chip["sensors"]))
    from .hardware import asus, firmware
    care = firmware.charge(files)
    print("Battery care: " + (", ".join(f"{k} {v}" for k, v in care.items() if v is not None) if care else "nothing the kernel offers"))
    print("Firmware settings: " + (", ".join(f"{one['driver']} ({len(one['items'])})" for one in firmware.attributes(files)) or "none") + "; folders: " + (" ".join(files.list(firmware.ATTRIBUTES)) or "none"))
    found = asus.found(files)
    if found:  # what a model not yet known offers: enough for us to add it
        print("ASUS settings: " + (", ".join(f"{name}={one['value']}" + ("" if one["changes"] else " (shown)") for name, one in sorted(found["settings"].items())) or "none"))
        print("ASUS fan curves: " + (", ".join(f"{fan} {'own' if one['own'] else 'factory'} " + " ".join(f"{t}°/{s}%" for t, s in one["points"]) for fan, one in found["fans"].items()) or "none"))
        print("ASUS lights: " + (", ".join(f"{one['part']} 0b05:{one['product']} ({one['device']})" for one in found["lights"]) or "none"))
        print("All firmware attributes: " + (" ".join(files.list(asus.ARMOURY)) or "none"))


def without_overlay(preload):
    """What is left of LD_PRELOAD without the overlay of Steam."""
    return ":".join(one for one in preload.replace(" ", ":").split(":") if one and not one.endswith("gameoverlayrenderer.so"))


def _leave_overlay():
    """Steam puts its overlay inside whatever it opens. After half an hour it held the window for 50 ms several times a
    second, waiting for itself. The program starts again without it, in the same process, and Steam still sees it open."""
    import os
    preload = os.environ.get("LD_PRELOAD", "")
    if "gameoverlayrenderer.so" not in preload:
        return
    left = without_overlay(preload)
    if left:
        os.environ["LD_PRELOAD"] = left
    else:
        del os.environ["LD_PRELOAD"]
    try:
        os.execv(sys.executable, [sys.executable, *sys.orig_argv[1:]])
    except OSError:
        pass  # with the overlay, then


def _tray():
    """The icon in the notification area: a touch opens the window, and the menu changes the power profile."""
    from . import tray
    from .controls import Profile
    from .i18n import _
    found = [None]

    def menu(start, leave):
        if not found[0]:  # the service of the profiles may come after the session
            found[0] = Profile(lambda: None)
        profile = found[0]
        now = profile.value if profile else None
        choices = [(_(one), lambda one=one: profile.set(one), one == now) for one in profile.options] if profile else []
        return [*choices, *([None] if choices else []), ("TuxVolt", start, None), (_("leave"), leave, None)]
    return tray.run(menu)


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
    elif words[:1] == ["--update"]:
        from . import APP_ID
        from .config import Config
        from .rules import agent_running
        from .update import in_background
        sys.exit(in_background(Config(), agent_running(APP_ID)))
    elif words[:1] == ["--buttons"]:
        from .buttons import watch
        sys.exit(watch())
    elif words[:1] == ["--tray"]:
        sys.exit(_tray())
    elif words[:1] == ["--hud"]:
        from .hud import run
        sys.exit(run())
    elif words[:1] == ["report"]:
        report()
    elif words and words[0] in ("--help", "-h"):
        print("tuxvolt            opens the window\ntuxvolt report     the computer in text\ntuxvolt --background  the automations, without the window\ntuxvolt --hud      the HUD over every window\ntuxvolt --tray     the icon in the notification area\ntuxvolt --update   a newer version, if there is one\ntuxvolt --version")
    else:
        _leave_overlay()
        from .app import App
        sys.exit(App().run(sys.argv))


if __name__ == "__main__":
    main()
