"""The computer told in lines, for its page, for a bug report and for the terminal."""
from .i18n import _, number


def size(amount, digits=None):
    """Bytes, the way Linux counts them."""
    units = ["B", "KB", "MB", "GB", "TB"]
    while abs(amount) >= 1000 and len(units) > 1:
        amount /= 1024
        units.pop(0)
    return f"{number(amount, (0 if amount >= 100 or units[0] in ('B', 'KB') else 1) if digits is None else digits)} {units[0]}"


def disk_size(amount):
    """As written on the box of the disk: in thousands."""
    return f"{number(amount / 1e12, 0 if round(amount / 1e12, 1) % 1 == 0 else 1)} TB" if amount >= 1e12 else f"{amount / 1e9:.0f} GB"


def facts(sampler, display=None):
    """[(what, value)], in the language of the person."""
    machine, cpu, now = sampler.machine, sampler.cpu, sampler.now
    system, up = machine.system(), int(machine.system()["up"])
    found = [("kind", _("virtual" if machine.virtual else machine.kind)), ("motherboard", machine.board), ("BIOS", machine.bios), ("processor", cpu.full_name), ("cores", _("cores_and_threads").format(cpu.cores, cpu.threads)), ("memory", size(now["memory"]["total"]))]
    found += [("graphics", one["name"]) for one in now["graphics"]]
    found += [("disk", f"{one['model']}  {disk_size(one['size'])}") for one in now["disks"]]
    battery = now["battery"]
    if battery:
        found.append(("battery", "  ".join(part for part in (battery["name"], f"{number(battery['capacity'], 1)} Wh" if battery["capacity"] else "", _("health_of").format(f"{battery['health']:.0f}%") if battery["health"] else "") if part)))
    for one in (display.get_monitor(n) for n in range(display.get_n_monitors())) if display else ():
        area, scale, rate, model = one.get_geometry(), one.get_scale_factor(), one.get_refresh_rate(), one.get_model()
        found.append(("screen", f"{'' if model in (None, 'Unknown') else model}  {area.width * scale} × {area.height * scale}" + (f"  {rate / 1000:.0f} Hz" if rate else "")))
    found += [("system", system["system"]), ("kernel", f"{system['kernel']}  {system['architecture']}"), ("environment", "  ".join(one for one in (system["desktop"], system["session"]) if one)),
              ("running_for", _("days_hours").format(up // 86400, up % 86400 // 3600, up % 3600 // 60).removeprefix("0 d "))]
    return [(one if one == "BIOS" else _(one), value.strip()) for one, value in found if value and value.strip()]
