"""Battery of the computer itself, never of mice and headsets."""


class Battery:
    def __init__(self, files):
        self.files = files

    def read(self):
        base = None
        online = None
        for name in self.files.list("/sys/class/power_supply"):
            path = f"/sys/class/power_supply/{name}/"
            kind = self.files.text(path + "type")
            if kind in ("Mains", "USB") and self.files.number(path + "online") is not None:
                online = bool(online) or bool(self.files.number(path + "online"))
            elif kind == "Battery" and self.files.text(path + "scope") != "Device" and self.files.number(path + "present") != 0:
                base = base or path
        if not base:
            return None
        number = self.files.number
        volts = (number(base + "voltage_now") or 0) / 1e6
        watts = number(base + "power_now")
        watts = watts / 1e6 if watts is not None else (number(base + "current_now") or 0) / 1e6 * volts if number(base + "current_now") is not None else None
        kinds = {kind: [number(base + f"{unit}_{kind}") for unit in ("energy", "charge")] for kind in ("now", "full", "full_design")}
        unit = 0 if kinds["full"][0] else 1
        now, full, design = (kinds[kind][unit] for kind in ("now", "full", "full_design"))
        scale = 1 if unit == 0 else volts  # charge is in ampere-hours
        state = self.files.text(base + "status").lower()
        if state == "discharging" and online and watts is not None and abs(watts) < 1:
            state = "not charging"  # full and on the charger: a trickle back and forth, not the battery at work
        hours = None
        if watts and watts > .5 and now is not None and full:
            hours = now * scale / 1e6 / watts if state == "discharging" else (full - now) * scale / 1e6 / watts if state == "charging" else None
        return {"level": number(base + "capacity"), "state": state, "online": online, "watts": abs(watts) if watts is not None else None, "health": min(100.0, 100 * full / design) if full and design else None,
                "cycles": max(0, number(base + "cycle_count") or 0) or None, "hours": hours, "capacity": full * scale / 1e6 if full else None, "design": design * scale / 1e6 if design else None,
                "limit": number(base + "charge_control_end_threshold"), "name": " ".join(one for one in (self.files.text(base + "manufacturer"), self.files.text(base + "model_name")) if one),
                "technology": self.files.text(base + "technology"), "volts": volts or None, "energy": now * scale / 1e6 if now is not None else None, "serial": self.files.text(base + "serial_number")}
