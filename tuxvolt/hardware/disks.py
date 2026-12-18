"""Disks: what they are, how full, how busy, how warm."""
import os
import re
import time

_SKIP = re.compile(r"^(loop|ram|zram|dm-|md|sr|fd|nbd)")
SECTOR = 512


class Disks:
    def __init__(self, files):
        self.files, self._before, self._mounts, self._full = files, {}, 0, {}
        self.disks = []
        for name in files.list("/sys/block"):
            base = f"/sys/block/{name}/"
            size = (files.number(base + "size") or 0) * SECTOR
            if _SKIP.match(name) or not size:
                continue
            model = re.sub(r"\s+", " ", files.text(base + "device/model") or files.text(base + "device/name")) or name  # memory cards say "name"
            kind = "nvme" if name.startswith("nvme") else "hdd" if files.number(base + "queue/rotational") else "flash" if name.startswith("mmcblk") else "ssd"
            if files.number(base + "removable"):
                kind = "usb"
            self.disks.append({"name": name, "model": model, "size": size, "kind": kind, "heat": self._find_temperature(base)})
        # the main one first: an NVMe before a memory card (Legion Go, Steam Deck) or a USB stick
        self.disks.sort(key=lambda one: ("nvme", "ssd", "hdd", "flash", "usb").index(one["kind"]))

    def _find_temperature(self, base):
        for place in (base + "device/hwmon", base + "device/device/hwmon", base + "device"):
            for folder in self.files.list(place):
                if folder.startswith("hwmon") and self.files.exists(f"{place}/{folder}/temp1_input"):
                    return f"{place}/{folder}/temp1_input"
        return None

    def _usage(self):
        """Of each disk: (used, total) of the file systems that are mounted from it. Asked now and then: it changes slowly."""
        if time.monotonic() - self._mounts < 20 and self._full:
            return self._full
        self._mounts, seen, self._full = time.monotonic(), set(), {}
        for line in self.files.text("/proc/mounts").splitlines():
            device, _, rest = line.partition(" ")
            if not device.startswith("/dev/") or device in seen:
                continue
            seen.add(device)
            for name in self._under(os.path.basename(os.path.realpath(device))):
                try:
                    room = os.statvfs(rest.split(" ")[0].encode().decode("unicode_escape"))
                except (OSError, UnicodeDecodeError):
                    continue
                used, total = self._full.get(name, (0, 0))
                whole = room.f_blocks * room.f_frsize
                self._full[name] = used + whole - room.f_bfree * room.f_frsize, total + whole
        return self._full

    def _under(self, name, depth=0):
        """The disks below a partition, also through encryption and LVM."""
        below = self.files.list(f"/sys/class/block/{name}/slaves") if depth < 5 else []
        if below:
            return {disk for one in below for disk in self._under(one, depth + 1)}
        return {one["name"] for one in self.disks if name == one["name"] or re.fullmatch(re.escape(one["name"]) + r"p?\d+", name)}

    def read(self):
        now, counts, full, found = time.monotonic(), {}, self._usage(), []
        for line in self.files.text("/proc/diskstats").splitlines():
            words = line.split()
            if len(words) >= 13:
                counts[words[2]] = int(words[5]) * SECTOR, int(words[9]) * SECTOR, int(words[12]), now
        for disk in self.disks:
            have = counts.get(disk["name"], (0, 0, 0, now))
            had = self._before.get(disk["name"], have)
            passed = have[3] - had[3]
            read, written, busy = ((have[i] - had[i]) / passed if passed > 0 else 0.0 for i in range(3))
            heat = self.files.number(disk["heat"]) if disk["heat"] else None
            used, total = full.get(disk["name"], (None, None))
            found.append({**disk, "read": max(0, read), "write": max(0, written), "load": min(100.0, max(0.0, busy / 10)), "temperature": heat / 1000 if heat else None, "used": used, "room": total})
        self._before = counts
        return found
