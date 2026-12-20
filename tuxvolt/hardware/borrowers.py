"""Whose memory it is: what each program has for itself, and what the graphics card took for each one, as the driver itself counts it."""
import glob
import os

PAGE = os.sysconf("SC_PAGE_SIZE")
SCALE = {"KiB": 1024, "MiB": 1024 ** 2, "GiB": 1024 ** 3}


def _name(place):
    with open(place + "/comm", encoding="utf-8", errors="replace") as file:
        return file.read().strip()


def _largest(found, count):
    return sorted(([name, size] for name, size in found.items() if size >= 1024 ** 2), key=lambda one: -one[1])[:count]


def programs(count=5, root="/proc"):
    """[[name, bytes]], the largest first; processes of one name together, without what they share."""
    found = {}
    for place in glob.glob(root + "/[0-9]*"):
        try:
            with open(place + "/statm", encoding="ascii") as file:
                resident, shared = map(int, file.read().split()[1:3])
            name = _name(place)
        except (OSError, ValueError):
            continue
        found[name] = found.get(name, 0) + max(0, resident - shared) * PAGE
    return _largest(found, count)


def graphics(count=5, root="/proc"):
    """[[name, bytes]] of the memory each program has in the graphics card, its own and the one borrowed; only the processes of who asks can be read."""
    found, seen = {}, set()
    for place in glob.glob(root + "/[0-9]*"):
        try:
            if os.stat(place).st_uid != os.getuid():
                continue
            devices = [one.name for one in os.scandir(place + "/fd") if os.readlink(one.path).startswith("/dev/dri/")]
            name = _name(place)
        except OSError:
            continue
        for device in devices:
            try:
                with open(f"{place}/fdinfo/{device}", encoding="ascii", errors="replace") as file:
                    said = dict(line.split(":", 1) for line in file if ":" in line)
            except OSError:
                continue
            client = (said.get("drm-pdev", "").strip(), said.get("drm-client-id", "").strip())
            if not client[1] or client in seen:  # the same one, seen through two doors
                continue
            seen.add(client)
            for kind in ("vram", "gtt"):
                words = (said.get(f"drm-resident-{kind}") or said.get(f"drm-memory-{kind}") or "0").split()
                found[name] = found.get(name, 0) + int(words[0]) * SCALE.get(words[1] if len(words) > 1 else "", 1)
    return _largest(found, count)
