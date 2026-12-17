"""Writes the few ASUS settings TuxVolt changes. Run as root by pkexec, after the password, only when asusd is not there.

It trusts nothing it receives: every value is checked again against what the kernel offers and against the safety rules
of hardware/asus.py, and only four things can be asked:
  setting NAME VALUE              screen overdrive, sound at boot and the like (hardware/asus.py SAFE)
  curve cpu|gpu|mid T1,..,T8 S1,..,S8   a fan curve in °C and %, then it is turned on
  factory cpu|gpu|mid             back to the curve of the factory
  light hidrawN EFFECT RRGGBB SPEED  the light of the keyboard or of the back window
  charge N, charge_start N        where the battery stops and starts charging (any laptop whose kernel offers it)
  charge_type T, charge_behaviour B  Long_Life, Fast, Adaptive...; auto or inhibit-charge
Answers ok, or a word that says what went wrong."""
import os
import re
import sys

from .hardware import Files
from .hardware import asus, firmware


def _write(files, path, value):
    with open(files.path(path), "w", encoding="ascii") as file:
        file.write(str(value))


def _charge(files, what, value):
    """The battery: end and start thresholds, the charge type, the behaviour on the charger. Thresholds go with the type
    Custom when the firmware has it: Dell, and UPower too, ignore them in any other type."""
    place, now = firmware.battery(files), firmware.charge(files)
    if not place or not now:
        return "refused"
    if what in ("charge", "charge_start"):
        number = int(value)
        end, start = (number, now["start"]) if what == "charge" else (now["end"], number)
        if what == "charge" and (now["end"] is None or not 50 <= number <= 100) or what == "charge_start" and (now["start"] is None or end is None or not 0 <= number <= end - 5):
            return "refused"
        if now["types"] and "Custom" in now["types"]["options"] and now["types"]["value"] != "Custom":
            _write(files, f"{place}/charge_types", "Custom")
        if what == "charge" and start is not None and start > number - 5:
            start = max(0, number - 10)
            _write(files, f"{place}/charge_control_start_threshold", start)
        _write(files, f"{place}/charge_control_{'end' if what == 'charge' else 'start'}_threshold", number)
        return "ok" if files.number(f"{place}/charge_control_{'end' if what == 'charge' else 'start'}_threshold") == number else "not_taken"
    key, file = ("types", "charge_types") if what == "charge_type" else ("behaviour", "charge_behaviour")
    if not now[key] or value not in now[key]["options"]:
        return "refused"
    _write(files, f"{place}/{file}", value)
    return "ok" if firmware.choices(files.text(f"{place}/{file}"))[1] == value else "not_taken"


def main(arguments, root="/"):
    files = Files(root)
    try:
        what, *rest = arguments
        if what == "setting" and len(rest) == 2:
            name, value = rest[0], int(rest[1])
            one = asus.settings(files).get(name)
            if not asus.check_setting(one, value):
                return "refused"
            path = f"{asus.OLD}/{one['old']}" if "old" in one else f"{asus.ARMOURY}/{name}/current_value"
            _write(files, path, value)
            return "ok" if files.number(path) == value else "not_taken"
        if what in ("curve", "factory") and rest and rest[0] in asus.FANS:
            place, n = asus.curve_place(files), asus.FANS.index(rest[0]) + 1
            if not place or rest[0] not in asus.fans(files):
                return "refused"
            if what == "factory":
                _write(files, f"{place}/pwm{n}_enable", 2)
                return "ok"
            if len(rest) != 3:
                return "refused"
            points = [[int(t), int(s)] for t, s in zip(rest[1].split(","), rest[2].split(","))]
            if asus.check_curve(points):
                return "refused"
            for p, (t, s) in enumerate(points, 1):
                _write(files, f"{place}/pwm{n}_auto_point{p}_temp", t)
                _write(files, f"{place}/pwm{n}_auto_point{p}_pwm", round(s * 255 / 100))
            _write(files, f"{place}/pwm{n}_enable", 1)
            return "ok" if asus.fans(files)[rest[0]]["own"] else "not_taken"
        if what in ("charge", "charge_start", "charge_type", "charge_behaviour") and len(rest) == 1:
            return _charge(files, what, rest[0])
        if what == "light" and len(rest) == 4:
            device, effect, color, speed = rest
            if not re.fullmatch(r"hidraw\d+", device) or not any(one["device"] == device for one in asus.lights(files)) or not asus.check_light(effect, color, speed):
                return "refused"
            handle = os.open(files.path(f"/dev/{device}"), os.O_WRONLY)
            try:
                for packet in asus.light_packets(effect, color, speed):
                    os.write(handle, packet)
            finally:
                os.close(handle)
            return "ok"
    except (ValueError, OSError):
        return "failed"
    return "refused"


if __name__ == "__main__":
    answer = main(sys.argv[1:])
    print(answer)
    sys.exit(answer != "ok")
