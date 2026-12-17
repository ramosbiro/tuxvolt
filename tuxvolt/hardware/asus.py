"""What an ASUS computer lets change, read from the files the kernel gives (asus-armoury, asus-nb-wmi, the fan curve and the
lights). Only what this machine really has shows up: nothing comes from a list of models.

The safety rules live here too, because the helper that writes as root and the window must agree on them."""
import re

ARMOURY = "/sys/class/firmware-attributes/asus-armoury/attributes"
OLD = "/sys/devices/platform/asus-nb-wmi"
# Changed by TuxVolt: harmless, and asked again after every change.
SAFE = ("panel_overdrive", "boot_sound", "screen_auto_brightness", "mcu_powersave", "mini_led_mode")
# Only shown: they need the tests of a later version (power limits, graphics switching, memory of the graphics).
SHOWN = ("ppt_pl1_spl", "ppt_pl2_sppt", "ppt_pl3_fppt", "ppt_apu_sppt", "ppt_platform_sppt", "nv_dynamic_boost", "nv_temp_target", "nv_tgp", "dgpu_disable", "gpu_mux_mode", "egpu_enable", "apu_mem", "charge_mode")
OLD_NAMES = {"panel_od": "panel_overdrive", "boot_sound": "boot_sound"}
FANS = ("cpu", "gpu", "mid")
POINTS = 8
# Lights of ASUS that speak the 0x5d report (asusctl, rog-aura). Others are left alone.
LIGHTS = {"1a30": "keyboard", "19b6": "keyboard", "1866": "keyboard", "1869": "keyboard", "1854": "keyboard", "1abe": "keyboard", "18c6": "back_light"}
EFFECTS = {"static": 0, "breathe": 1, "cycle": 2, "pulse": 10}
SPEEDS = {"slow": 0xE1, "medium": 0xEB, "fast": 0xF5}


def found(files):
    """Everything ASUS on this computer, or None when it is not an ASUS."""
    vendor = files.text("/sys/class/dmi/id/sys_vendor") + files.text("/sys/class/dmi/id/board_vendor")
    if "ASUS" not in vendor.upper():
        return None
    return {"settings": settings(files), "fans": fans(files), "lights": lights(files)}


def settings(files):
    """name: {value, options or low/high, default, changes}. The new driver first; the old one only for what it alone has."""
    found = {}
    for name in files.list(ARMOURY):
        if name not in SAFE + SHOWN:
            continue
        place = f"{ARMOURY}/{name}"
        value = files.number(f"{place}/current_value")
        if value is None:
            continue
        one = {"value": value, "default": files.number(f"{place}/default_value"), "changes": name in SAFE}
        options = [int(x) for x in re.split(r"[;,\s]+", files.text(f"{place}/possible_values")) if x.lstrip("-").isdigit()]
        if options:
            one["options"] = options
        else:
            one["low"], one["high"] = files.number(f"{place}/min_value"), files.number(f"{place}/max_value")
        found[name] = one
    for old, name in OLD_NAMES.items():
        value = files.number(f"{OLD}/{old}")
        if name not in found and value is not None:
            found[name] = {"value": value, "default": None, "changes": True, "options": [0, 1], "old": old}
    return found


def curve_place(files):
    """The hwmon folder of the fan curves, or None."""
    for name in files.list("/sys/class/hwmon"):
        if files.text(f"/sys/class/hwmon/{name}/name") == "asus_custom_fan_curve":
            return f"/sys/class/hwmon/{name}"
    return None


def fans(files):
    """fan: {points: [[°C, %] × 8], own: bool}. % is what the window shows; the kernel counts 0 to 255."""
    place, found = curve_place(files), {}
    for n, fan in enumerate(FANS, 1) if place else ():
        temps = [files.number(f"{place}/pwm{n}_auto_point{p}_temp") for p in range(1, POINTS + 1)]
        speeds = [files.number(f"{place}/pwm{n}_auto_point{p}_pwm") for p in range(1, POINTS + 1)]
        if None in temps + speeds:
            continue
        found[fan] = {"points": [[t, round(s * 100 / 255)] for t, s in zip(temps, speeds)], "own": files.number(f"{place}/pwm{n}_enable") == 1}
    return found


def lights(files):
    """[{device: hidrawN, product, part}] for the ASUS lights that answer the 0x5d report."""
    found = []
    for name in files.list("/sys/class/hidraw"):
        product = light_product(files, name)
        if product and b"\x85\x5d" in report(files, name):
            found.append({"device": name, "product": product, "part": LIGHTS[product]})
    return found


def light_product(files, name):
    """The product of an ASUS light behind /dev/hidrawN, or None."""
    match = re.search(r"HID_ID=\w+:00000B05:0000(\w{4})", files.text(f"/sys/class/hidraw/{name}/device/uevent"), re.I)
    return match and match.group(1).lower() in LIGHTS and match.group(1).lower()


def report(files, name):
    try:
        with open(files.path(f"/sys/class/hidraw/{name}/device/report_descriptor"), "rb") as file:
            return file.read()
    except OSError:
        return b""


def check_setting(one, value):
    """True when the value is one the kernel offers for it."""
    if not one or not one["changes"] or type(value) is not int:
        return False
    if "options" in one:
        return value in one["options"]
    return one["low"] is not None and one["high"] is not None and one["low"] <= value <= one["high"]


def check_curve(points):
    """None when the curve is safe, or the name of what is wrong with it. points: [[°C, %] × 8].

    Besides the order the kernel asks for, two rules of our own: the fan never stays below 40% from 75 °C on, and the
    last point is at least 60%. A mistake in the editor must not cook the machine."""
    if not isinstance(points, list) or len(points) != POINTS or not all(isinstance(p, list) and len(p) == 2 and all(type(x) is int for x in p) for p in points):
        return "curve_shape"
    temps, speeds = [p[0] for p in points], [p[1] for p in points]
    if not all(20 <= t <= 110 for t in temps) or any(b <= a for a, b in zip(temps, temps[1:])):
        return "curve_temps"
    if not all(0 <= s <= 100 for s in speeds) or any(b < a for a, b in zip(speeds, speeds[1:])):
        return "curve_speeds"
    if any(t >= 75 and s < 40 for t, s in points) or speeds[-1] < 60:
        return "curve_too_slow"
    return None


def light_packets(effect, color, speed, second="000000"):
    """The three reports that change the light and keep it: effect, set, apply. 64 bytes each, as some keyboards ask."""
    rgb = bytes.fromhex(color) + bytes.fromhex(second)
    first = bytes([0x5D, 0xB3, 0, EFFECTS[effect], *rgb[:3], SPEEDS[speed], 0, 0, *rgb[3:]])
    return [part.ljust(64, b"\0") for part in (first, bytes([0x5D, 0xB5]), bytes([0x5D, 0xB4]))]


def check_light(effect, color, speed):
    return effect in EFFECTS and speed in SPEEDS and isinstance(color, str) and re.fullmatch(r"[0-9a-fA-F]{6}", color) is not None
