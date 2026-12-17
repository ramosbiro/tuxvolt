"""Writes the few ASUS settings TuxVolt changes. Run as root by pkexec, after the password, only when asusd is not there.

It trusts nothing it receives: every value is checked again against what the kernel offers and against the safety rules
of hardware/asus.py, and only four things can be asked:
  setting NAME VALUE              screen overdrive, sound at boot and the like (hardware/asus.py SAFE)
  curve cpu|gpu|mid T1,..,T8 S1,..,S8   a fan curve in °C and %, then it is turned on
  factory cpu|gpu|mid             back to the curve of the factory
  light hidrawN EFFECT RRGGBB SPEED  the light of the keyboard or of the back window
  charge 60|80|100                where the battery stops charging (any laptop whose kernel offers it)
Answers ok, or a word that says what went wrong."""
import os
import re
import sys

from .hardware import Files
from .hardware import asus


def _write(files, path, value):
    with open(files.path(path), "w", encoding="ascii") as file:
        file.write(str(value))


def charge_places(files):
    """The threshold files of the batteries; with a bad name, nothing."""
    found = []
    for name in files.list("/sys/class/power_supply"):
        place = f"/sys/class/power_supply/{name}/charge_control_end_threshold"
        if re.fullmatch(r"BAT\w*", name) and files.text(f"/sys/class/power_supply/{name}/type") == "Battery" and files.exists(place):
            found.append(place)
    return found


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
        if what == "charge" and len(rest) == 1 and rest[0] in ("60", "80", "100"):
            places = charge_places(files)
            if not places:
                return "refused"
            for place in places:
                _write(files, place, int(rest[0]))
            return "ok" if all(files.number(place) == int(rest[0]) for place in places) else "not_taken"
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
