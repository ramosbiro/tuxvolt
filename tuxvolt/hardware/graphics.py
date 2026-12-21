"""Graphics cards. A card that sleeps to save battery is left asleep: asking it how it is would wake it up."""
import re
import time

from .nvidia import Nvidia

VENDORS = {"0x10de": "NVIDIA", "0x1002": "AMD", "0x8086": "Intel", "0x1af4": "Virtio", "0x1234": "QEMU", "0x15ad": "VMware", "0x1414": "Microsoft"}
IDS = ("/usr/share/hwdata/pci.ids", "/usr/share/misc/pci.ids")
CALM, REST = 5, 25        # readings without any load before it is left alone; seconds it is left alone


class Graphics:
    def __init__(self, files, nvidia=Nvidia):
        self.files, self._before, self.cards = files, {}, []
        for name in files.list("/sys/class/drm"):
            base = f"/sys/class/drm/{name}/"
            if not re.fullmatch(r"card\d+", name) or not files.exists(base + "device/vendor"):
                continue
            code, model = files.text(base + "device/vendor"), files.text(base + "device/device")
            hwmon = next((f"{base}device/hwmon/{one}/" for one in files.list(base + "device/hwmon")), None)
            self.cards.append({"card": name, "base": base, "hwmon": hwmon, "vendor": VENDORS.get(code, ""), "name": self._name(code, model), "main": files.text(base + "device/boot_vga") == "1", "inside": self._inside(code, base, hwmon)})
        self._nvidia = nvidia()
        self._calm, self._rest = 0, 0
        if self._nvidia and not any(card["vendor"] == "NVIDIA" for card in self.cards):  # WSL has the library without the card in /sys
            self.cards += [{"card": f"nvidia{i}", "base": None, "hwmon": None, "vendor": "NVIDIA", "name": one["name"], "main": False, "inside": False} for i, one in enumerate(self._nvidia.read())]
        self.cards.sort(key=lambda card: (card["vendor"] != "NVIDIA", not card["main"]))

    def _name(self, vendor, device):
        """As the list of the distribution calls it: the part in brackets is the name of the product."""
        text = next((found for found in (self.files.text(path) for path in IDS) if found), "")
        block = re.search(rf"^{vendor[2:]}  .*\n((?:[\t#].*\n)*)", text + "\n", re.M)
        line = re.search(rf"^\t{device[2:]}  (.+)$", block[1], re.M) if block else None
        if not line:
            return VENDORS.get(vendor, "")
        product = re.findall(r"\[(.+?)\]", line[1])
        name = product[-1] if product else line[1]
        maker = VENDORS.get(vendor, "")
        return name if name.startswith(maker) else f"{maker} {name}".strip()

    def _inside(self, vendor, base, hwmon):
        """In the same chip as the processor: AMD measures vddnb only there, and Intel keeps it always at the same address."""
        if vendor == "0x1002":
            return bool(hwmon) and self.files.text(hwmon + "in1_label") == "vddnb"
        return vendor == "0x8086" and "PCI_SLOT_NAME=0000:00:02.0" in (self.files.text(base + "device/uevent") or "")

    def _asleep(self, card):
        return bool(card["base"]) and self.files.text(card["base"] + "device/power/runtime_status") == "suspended"

    def _may_sleep(self, card):
        return bool(card["base"]) and self.files.text(card["base"] + "device/power/control") == "auto"

    def read(self):
        found, theirs = [], None
        for card in self.cards:
            empty = {"load": None, "memory_used": None, "memory": None, "shared": None, "temperature": None, "clock": None, "watts": None, "limit": None, "fan": None, "driver": "", "state": "awake"}
            if self._asleep(card):
                if card["vendor"] == "NVIDIA":
                    self._nvidia.close()
                    self._calm = 0
                found.append({**card, **empty, "state": "asleep"})
            elif card["vendor"] == "NVIDIA" and self._nvidia:
                if time.monotonic() < self._rest:
                    found.append({**card, **empty, "state": "resting"})
                    continue
                theirs = self._nvidia.read() if theirs is None else theirs
                one = theirs.pop(0) if theirs else {}
                found.append({**card, **empty, **{key: value for key, value in one.items() if key != "name" or value}})
                self._calm = self._calm + 1 if self._may_sleep(card) and not one.get("load") else 0
                if self._calm >= CALM:  # idle: closing the library lets it fall asleep
                    self._nvidia.close()
                    self._calm, self._rest = 0, time.monotonic() + REST
            else:
                found.append({**card, **empty, **self._open(card)})
        for one in found:  # RTX 3050 Ti Laptop GPU, RTX 3050 Ti Mobile
            one["name"] = re.sub(r" (Laptop GPU|Mobile( / Max-Q)?)$", "", one["name"])
        return found

    def _open(self, card):
        """AMD and Intel tell everything in files."""
        base, number = card["base"], self.files.number
        if not base:
            return {}
        result = {"driver": self.files.real(base + "device/driver").rpartition("/")[2] if self.files.exists(base + "device/driver") else ""}
        if card["hwmon"]:
            heat, power, clock = number(card["hwmon"] + "temp1_input"), number(card["hwmon"] + "power1_average") or number(card["hwmon"] + "power1_input"), number(card["hwmon"] + "freq1_input")
            result.update(temperature=heat / 1000 if heat else None, watts=power / 1e6 if power else None, clock=clock / 1e9 if clock else None)
        busy = number(base + "device/gpu_busy_percent")
        if busy is not None:
            result.update(load=float(busy), memory=number(base + "device/mem_info_vram_total"), memory_used=number(base + "device/mem_info_vram_used"), shared=number(base + "device/mem_info_gtt_used"))  # shared: what it borrows from the memory of the computer
        else:
            for clock in ("gt_act_freq_mhz", "gt/gt0/rps_act_freq_mhz", "device/tile0/gt0/freq0/act_freq"):
                speed = number(base + clock)
                if speed is not None:
                    result["clock"] = speed / 1000
                    break
            for idle in ("gt/gt0/rc6_residency_ms", "power/rc6_residency_ms", "device/tile0/gt0/gtidle/idle_residency_ms"):
                rested = number(base + idle)
                if rested is not None:
                    now = time.monotonic() * 1000
                    had = self._before.get(card["card"])
                    self._before[card["card"]] = rested, now
                    result["load"] = min(100.0, max(0.0, 100 * (1 - (rested - had[0]) / (now - had[1])))) if had and now > had[1] else 0.0
                    break
        return result

    def close(self):
        self._nvidia.close()
