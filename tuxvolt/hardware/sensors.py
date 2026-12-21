"""Every sensor the kernel publishes in hwmon: temperatures, fans, power, voltage."""
import re

KINDS = {"temp": ("temperature", 1000), "fan": ("fan", 1), "power": ("power", 1_000_000), "in": ("voltage", 1000), "curr": ("current", 1000)}
NAMES = {"coretemp": "cpu", "k10temp": "cpu", "zenpower": "cpu", "amdgpu": "gpu", "nvidia": "gpu", "nouveau": "gpu", "i915": "gpu", "xe": "gpu", "nvme": "disk", "drivetemp": "disk",
         "acpitz": "board", "asus": "board", "asus_custom_fan_curve": "board", "thinkpad": "board", "dell_smm": "board", "iwlwifi_1": "wifi", "BAT0": "battery", "BAT1": "battery", "BATT": "battery", "lenovo_wmi_other": "fans"}
_INPUT = re.compile(r"(temp|fan|power|in|curr)(\d+)_(input|average)")


class Sensors:
    def __init__(self, files):
        self.files, self.range = files, {}

    def read(self):
        """[{chip, part, sensors: [{label, kind, value, low, high}]}]; low and high since the program is open."""
        chips = []
        for folder in self.files.list("/sys/class/hwmon"):
            base, sensors, seen = f"/sys/class/hwmon/{folder}/", [], set()
            chip = self.files.text(base + "name") or folder
            for name in sorted(self.files.list(base), key=lambda one: [int(part) if part.isdigit() else part for part in re.split(r"(\d+)", one)]):
                found = _INPUT.fullmatch(name)
                if not found or (found[1], found[2]) in seen:
                    continue
                value = self.files.number(base + name)
                kind, scale = KINDS[found[1]]
                if chip == "lenovo_wmi_other" and kind == "fan" and int(found[2]) > 1 and not value and not self.range.get((folder, name), (0, 0))[1]:
                    continue  # this driver, told to show every fan, also shows the ones the machine does not have: they never turn
                if chip.startswith("ucsi_source_psy") and kind == "voltage" and not value:
                    continue  # the port does not say it
                if value is None or kind == "temperature" and not -60_000 < value < 200_000:
                    continue  # a sensor that is not connected says absurd things
                seen.add((found[1], found[2]))
                value /= scale
                low, high = self.range.get((folder, name), (value, value))
                self.range[folder, name] = low, high = min(low, value), max(high, value)
                limit = self.files.number(base + found[1] + found[2] + "_crit") if kind == "temperature" else None
                sensors.append({"label": self.files.text(base + found[1] + found[2] + "_label"), "number": int(found[2]), "kind": kind, "value": value, "low": low, "high": high, "limit": limit / 1000 if limit and limit < 200_000 else None})
            if sensors:
                chips.append({"chip": chip, "part": NAMES.get(chip, "wifi" if chip.startswith(("iwlwifi", "mt7", "ath1")) else "usb" if chip.startswith("ucsi_source_psy") else "other"), "sensors": sensors})
        return chips


def fans(chips):
    """Only the fans, one after the other: [(label, turns per minute)]."""
    # this driver, told to show every fan, also shows the ones the machine does not have: they never turn
    ghost = lambda chip, one: chip["chip"] == "lenovo_wmi_other" and one["number"] > 1 and not one["value"]
    return [(one["label"] or f"#{one['number']}", one["value"]) for chip in chips for one in chip["sensors"] if one["kind"] == "fan" and not ghost(chip, one)]
