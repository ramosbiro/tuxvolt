"""Memory and swap, in bytes."""
import re


class Memory:
    def __init__(self, files):
        self.files = files

    def read(self):
        known = {name: int(size) * 1024 for name, size in re.findall(r"^(\w+)(?:\(\w+\))?:\s+(\d+) kB", self.files.text("/proc/meminfo"), re.M)}
        total = known.get("MemTotal", 0)
        free = known.get("MemAvailable", known.get("MemFree", 0))
        swap = known.get("SwapTotal", 0)
        return {"total": total, "used": total - free, "load": 100 * (total - free) / total if total else 0.0, "cached": known.get("Cached", 0) + known.get("SReclaimable", 0),
                "swap": swap, "swap_used": swap - known.get("SwapFree", 0)}
