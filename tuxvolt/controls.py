"""What can be changed, through the services the system already has: each one checks who may do what. TuxVolt never runs as root.

Every control is read again after it is set: `works` says whether the hardware took the value."""
import os
import re
import shutil
import subprocess

from gi.repository import Gio, GLib

from .hardware import Files, asus, firmware

PROFILES = ("power-saver", "balanced", "performance")


class _Service:
    """One object of the system bus. Everything answers None when it is not there."""

    def __init__(self, name, path, interface, changed=None):
        self._interface = interface
        try:
            self._proxy = Gio.DBusProxy.new_for_bus_sync(Gio.BusType.SYSTEM, Gio.DBusProxyFlags.NONE, None, name, path, interface, None)
        except GLib.Error:
            self._proxy = None
        if self._proxy and not self._proxy.get_name_owner():
            self._proxy = None
        if self._proxy and changed:
            self._proxy.connect("g-properties-changed", lambda *_a: changed())
            self._proxy.connect("g-signal", lambda *_a: changed())

    def __bool__(self):
        return self._proxy is not None

    def get(self, name):
        """Asked anew, not from the memory of the proxy."""
        try:
            return self._proxy.call_sync("org.freedesktop.DBus.Properties.Get", GLib.Variant("(ss)", (self._interface, name)), 0, 2000, None).unpack()[0]
        except (GLib.Error, AttributeError):
            return None

    def set(self, name, value):
        try:
            self._proxy.call_sync("org.freedesktop.DBus.Properties.Set", GLib.Variant("(ssv)", (self._interface, name, value)), 0, 30000, None)
            return True
        except (GLib.Error, AttributeError):
            return False

    def call(self, name, arguments=None):
        try:
            return self._proxy.call_sync(name, arguments, 0, 30000, None).unpack()
        except (GLib.Error, AttributeError):
            return None


class Profile:
    """power-profiles-daemon, or tuned, which answers by the same name."""
    id, kind = "profile", "choice"

    def __init__(self, changed):
        self._service = next((one for one in (_Service(*names, changed) for names in (
            ("org.freedesktop.UPower.PowerProfiles", "/org/freedesktop/UPower/PowerProfiles", "org.freedesktop.UPower.PowerProfiles"), ("net.hadess.PowerProfiles", "/net/hadess/PowerProfiles", "net.hadess.PowerProfiles"))) if one), None)
        there = [one.get("Profile") for one in (self._service.get("Profiles") or [])] if self._service else []
        self.options = [one for one in PROFILES if one in there]

    def __bool__(self):
        return len(self.options) > 1

    @property
    def value(self):
        return self._service.get("ActiveProfile")

    @property
    def note(self):
        """Why the computer holds back, when it does: lap-detected or high-operating-temperature."""
        return self._service.get("PerformanceDegraded") or ""

    def set(self, value):
        return value in self.options and self._service.set("ActiveProfile", GLib.Variant("s", value)) and self.value == value


class ChargeLimit:
    """Stops charging before the battery is full, so that it lasts more years."""
    id, kind = "charge", "switch"
    KNOWN = {"83E1": 80}  # where it stops, when the maker says it and the kernel does not

    def __init__(self, changed):
        self._product = Files().text("/sys/class/dmi/id/product_name")
        power, self._service = _Service("org.freedesktop.UPower", "/org/freedesktop/UPower", "org.freedesktop.UPower"), None
        for path in (power.call("EnumerateDevices") or [[]])[0] if power else []:
            one = _Service("org.freedesktop.UPower", path, "org.freedesktop.UPower.Device", changed)
            if one.get("Type") == 2 and one.get("PowerSupply") and one.get("ChargeThresholdSupported"):
                self._service = one
                break

    def __bool__(self):
        return bool(self._service)

    @property
    def value(self):
        return bool(self._service.get("ChargeThresholdEnabled"))

    @property
    def limit(self):
        end = self._service.get("ChargeEndThreshold")
        return end if end and end <= 100 else self.KNOWN.get(self._product)

    def set(self, value):
        return self._service.call("EnableChargeThreshold", GLib.Variant("(b)", (value,))) is not None and self.value == value


class ChargeCare:
    """How the battery charges, the way the kernel offers it for every maker: thresholds, the charge type and whether
    it charges at all on the charger. asusd for the end threshold when it runs; the helper, after the password, for the rest."""
    id, kind, slow = "charge_care", "care", True

    def __init__(self, files, changed):
        self._files = files
        self._daemon = _Service("xyz.ljones.Asusd", "/xyz/ljones", "xyz.ljones.Platform", changed) if firmware.charge(files) else None
        self._helper = os.path.exists(Asus.HELPER) and shutil.which("pkexec")

    def __bool__(self):
        return bool(firmware.charge(self._files)) and bool(self._daemon or self._helper)

    @property
    def value(self):
        return firmware.charge(self._files)

    def set(self, value):
        what, wanted = (value.get("what"), value.get("value")) if isinstance(value, dict) else (None, None)
        if what not in ("charge", "charge_start", "charge_type", "charge_behaviour"):
            return False
        if what == "charge" and self._daemon and type(wanted) is int and 50 <= wanted <= 100:
            self._daemon.set("ChargeControlEndThreshold", GLib.Variant("y", wanted))
        else:
            try:
                subprocess.run(["pkexec", Asus.HELPER, what, str(wanted)], capture_output=True, timeout=120, check=False)
            except (OSError, subprocess.SubprocessError):
                return False
        now = self.value or {}
        return {"charge": now.get("end"), "charge_start": now.get("start"), "charge_type": (now.get("types") or {}).get("value"), "charge_behaviour": (now.get("behaviour") or {}).get("value")}[what] == wanted


class Keyboard:
    """The light of the keyboard."""
    id, kind = "keyboard", "range"

    def __init__(self, changed):
        path = "/org/freedesktop/UPower/KbdBacklight"
        self._service = _Service("org.freedesktop.UPower", path, "org.freedesktop.UPower.KbdBacklight", changed)
        self.top = (self._service.call("GetMaxBrightness") or [0])[0] if self._service else 0

    def __bool__(self):
        return self.top > 0

    @property
    def value(self):
        return (self._service.call("GetBrightness") or [0])[0]

    def set(self, value):
        value = min(self.top, max(0, int(value)))
        return self._service.call("SetBrightness", GLib.Variant("(i)", (value,))) is not None and self.value == value


class Screen:
    """The light of the screen of a laptop. logind lets the person in front of it change it."""
    id, kind, KINDS = "screen", "range", ("firmware", "platform", "raw")

    def __init__(self, files):
        self._files, found = files, []
        for name in files.list("/sys/class/backlight"):
            kind, top = files.text(f"/sys/class/backlight/{name}/type"), files.number(f"/sys/class/backlight/{name}/max_brightness")
            if top:
                found.append((self.KINDS.index(kind) if kind in self.KINDS else 3, name, top))
        _order, self._name, self.top = min(found) if found else (0, "", 0)
        self._service = _Service("org.freedesktop.login1", "/org/freedesktop/login1/session/auto", "org.freedesktop.login1.Session") if found else None

    def __bool__(self):
        return bool(self._service) and self.top > 0

    @property
    def value(self):
        return self._files.number(f"/sys/class/backlight/{self._name}/brightness") or 0

    def set(self, value):
        value = min(self.top, max(round(self.top / 50), int(value)))  # never black: nobody would find the way back
        return self._service.call("SetBrightness", GLib.Variant("(ssu)", ("backlight", self._name, value))) is not None and abs(self.value - value) <= max(1, self.top // 50)


class Asus:
    """The ASUS settings, fans and lights. asusd, when it runs, owns them and we only ask it (one owner per thing); without
    it our own helper writes them, after the password. Every change is read back from the kernel."""
    id, kind, slow = "asus", "asus", True
    HELPER = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "asus-helper")
    PROFILES = {"balanced": 0, "performance": 1, "quiet": 2, "low-power": 3, "power-saver": 3, "custom": 4}

    def __init__(self, files, changed, chosen=None):
        self._files, self._chosen = files, chosen if chosen is not None else {}
        self._found = asus.found(files)
        self._daemon = _Service("xyz.ljones.Asusd", "/xyz/ljones", "xyz.ljones.Platform", changed) if self._found else None
        self.owner = "asusd" if self._daemon else "helper" if os.path.exists(self.HELPER) and shutil.which("pkexec") else "none"

    def __bool__(self):
        return bool(self._found) and any(self._found.values())

    @property
    def value(self):
        self._found = asus.found(self._files) or self._found
        return {**self._found, "owner": self.owner, "chosen": self._chosen}

    def set(self, value):
        """value: {what: setting|curve|factory|light, ...}. Answers whether the machine took it."""
        what = value.get("what") if isinstance(value, dict) else None
        if self.owner == "none" or what not in ("setting", "curve", "factory", "light"):
            return False
        if what == "setting":
            one = self._found["settings"].get(value.get("name"))
            if not asus.check_setting(one, value.get("value")):
                return False
            done = self._asusd_setting(value["name"], value["value"]) if self.owner == "asusd" else self._helper("setting", value["name"], value["value"])
            return done and asus.settings(self._files).get(value["name"], {}).get("value") == value["value"]
        if what in ("curve", "factory"):
            fan = value.get("fan")
            if fan not in self._found["fans"] or what == "curve" and asus.check_curve(value.get("points")):
                return False
            if self.owner == "asusd":
                return self._asusd_curve(fan, value.get("points"))
            if what == "factory":
                return self._helper("factory", fan)
            return self._helper("curve", fan, ",".join(str(p[0]) for p in value["points"]), ",".join(str(p[1]) for p in value["points"]))
        device, effect, color, speed = (value.get(k) for k in ("device", "effect", "color", "speed"))
        light = next((one for one in self._found["lights"] if one["device"] == device), None)
        if not light or not asus.check_light(effect, color, speed):
            return False
        done = self._asusd_light(light["product"], effect, color, speed) if self.owner == "asusd" else self._helper("light", device, effect, color.lower(), speed)
        if done:
            self._chosen[light["product"]] = [effect, color.lower(), speed]
        return done

    def _helper(self, *arguments):
        try:
            return subprocess.run(["pkexec", self.HELPER, *map(str, arguments)], capture_output=True, text=True, timeout=120, check=False).stdout.strip() == "ok"
        except (OSError, subprocess.SubprocessError):
            return False

    def _asusd_setting(self, name, value):
        return _Service("xyz.ljones.Asusd", f"/xyz/ljones/asus_armoury/{name}", "xyz.ljones.AsusArmoury").set("CurrentValue", GLib.Variant("i", value))

    def _asusd_curve(self, fan, points):
        curves = _Service("xyz.ljones.Asusd", "/xyz/ljones", "xyz.ljones.FanCurves")
        profile = self._daemon.get("PlatformProfile")
        if not curves or profile is None:
            return False
        if points is None:  # the factory curves come back for every fan of this mode at once
            return curves.call("SetCurvesToDefaults", GLib.Variant("(u)", (profile,))) is not None
        data = (fan.upper(), bytes(round(p[1] * 255 / 100) for p in points), bytes(p[0] for p in points), True)
        return curves.call("SetFanCurve", GLib.Variant("(u(sayayb))", (profile, data))) is not None and curves.call("SetFanCurvesEnabled", GLib.Variant("(ub)", (profile, True))) is not None

    def _asusd_light(self, product, effect, color, speed):
        """asusd keeps one object for each light, named after the product; the number at the end changes when it comes back."""
        node = _Service("xyz.ljones.Asusd", "/xyz/ljones/aura", "org.freedesktop.DBus.Introspectable").call("org.freedesktop.DBus.Introspectable.Introspect")
        name = next((one for one in re.findall(r'<node name="([^"]+)"', node[0] if node else "") if one.lower().startswith(product)), None)
        aura = name and _Service("xyz.ljones.Asusd", f"/xyz/ljones/aura/{name}", "xyz.ljones.Aura")
        rgb = tuple(bytes.fromhex(color))
        speed = {"slow": "Low", "medium": "Med", "fast": "High"}[speed]
        return bool(aura) and aura.set("LedModeData", GLib.Variant("(uu(yyy)(yyy)ss)", (asus.EFFECTS[effect], 0, rgb, (0, 0, 0), speed, "Right")))


class Handheld:
    """What Handheld Daemon offers on this machine (power limits, modes, fans), changed through it (hhd.py)."""
    id, kind, slow = "hhd", "hhd", True

    def __init__(self):
        from . import hhd
        self._hhd, self._found = hhd, hhd.read()

    def __bool__(self):
        return bool(self._found)

    @property
    def value(self):
        self._found = self._hhd.read() or self._found
        return self._found

    def set(self, value):
        path, wanted = (value.get("path"), value.get("value")) if isinstance(value, dict) else (None, None)
        if not isinstance(path, str) or not path.startswith(tuple(f"{one}." for one in self._hhd.SECTIONS)) or not self._hhd.check(self._hhd.find(self._found["tree"], path), wanted):
            return False
        state = self._hhd.change(path, wanted)
        if state is None:
            return False
        self._found["state"] = state
        node = state
        for word in path.split("."):
            node = node.get(word) if isinstance(node, dict) else None
        return node == wanted or self._hhd.find(self._found["tree"], path).get("type") == "action"


class Performance:
    """The power limit of a handheld through PowerStation (powerstation.py)."""
    id, kind, slow = "powerstation", "powerstation", True

    def __init__(self):
        from . import powerstation
        self._ps, self._found = powerstation, powerstation.read()

    def __bool__(self):
        return bool(self._found)

    @property
    def value(self):
        self._found = self._ps.read() or self._found
        return self._found

    def set(self, value):
        return isinstance(value, dict) and self._ps.change(self._found, value.get("what"), value.get("value"))


def find(files, changed, chosen=None):
    """The controls this computer has."""
    return [one for one in (Performance(), Handheld(), Profile(changed), ChargeLimit(changed), ChargeCare(files, changed), Keyboard(changed), Screen(files), Asus(files, changed, chosen)) if one]
