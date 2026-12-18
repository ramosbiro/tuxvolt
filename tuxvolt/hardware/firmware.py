"""What the firmware lets the system see, the same way for every maker: how the battery charges (charge_types, the
start and end thresholds, charge_behaviour) and the settings of the BIOS (the firmware-attributes class, used by ASUS,
Lenovo, Dell, HP, Samsung and ThinkPad). Only reading here."""
import re

POWER = "/sys/class/power_supply"
ATTRIBUTES = "/sys/class/firmware-attributes"
TYPES = ("Standard", "Long_Life", "Fast", "Adaptive", "Custom", "Trickle")  # the ones TuxVolt offers; Bypass and others stay out
BEHAVIOURS = ("auto", "inhibit-charge", "inhibit-charge-awake")  # force-discharge stays out: it empties the battery on the charger


def choices(text):
    """"[Standard] Long_Life Fast" -> (["Standard", "Long_Life", "Fast"], "Standard")."""
    words = text.split()
    chosen = next((w.strip("[]") for w in words if w.startswith("[")), words[0] if len(words) == 1 else None)
    return [w.strip("[]") for w in words], chosen


def battery(files):
    """The folder of the battery of the computer, or None."""
    for name in files.list(POWER):
        if re.fullmatch(r"BAT\w*", name) and files.text(f"{POWER}/{name}/type") == "Battery" and files.text(f"{POWER}/{name}/scope") != "Device":
            return f"{POWER}/{name}"
    return None


def charge(files):
    """How the battery charges, or None when the kernel offers nothing to change."""
    place = battery(files)
    if not place:
        return None
    found = {"end": files.number(f"{place}/charge_control_end_threshold"), "start": files.number(f"{place}/charge_control_start_threshold"), "types": None, "behaviour": None}
    if files.exists(f"{place}/charge_types"):
        options, value = choices(files.text(f"{place}/charge_types"))
        options = [one for one in options if one in TYPES]
        if len(options) > 1:
            found["types"] = {"options": options, "value": value}
    if files.exists(f"{place}/charge_behaviour"):
        options, value = choices(files.text(f"{place}/charge_behaviour"))
        options = [one for one in options if one in BEHAVIOURS]
        if len(options) > 1:
            found["behaviour"] = {"options": options, "value": value}
    return found if found["end"] is not None or found["types"] or found["behaviour"] else None


def attributes(files):
    """[{driver, reboot, items: [{name, label, value, kind, low, high, options}]}] for every firmware that shows its settings.
    Settings only root can read come without a value."""
    found = []
    for driver in files.list(ATTRIBUTES):
        place, items = f"{ATTRIBUTES}/{driver}/attributes", []
        for name in files.list(place):
            if not files.exists(f"{place}/{name}/current_value") and not files.exists(f"{place}/{name}/type"):
                continue  # pending_reboot, save_settings and other files of the folder itself
            one = f"{place}/{name}"
            items.append({"name": name, "label": files.text(f"{one}/display_name") or name.replace("_", " "), "value": files.text(f"{one}/current_value", None), "kind": files.text(f"{one}/type"),
                          "low": files.number(f"{one}/min_value"), "high": files.number(f"{one}/max_value"), "options": [x for x in re.split(r"[;,]", files.text(f"{one}/possible_values")) if x]})
        if items:
            found.append({"driver": driver, "reboot": files.number(f"{place}/pending_reboot") == 1, "items": items})
    return found
