"""What can be changed, through the services the system already has: each one checks who may do what. TuxVolt never runs as root.

Every control is read again after it is set: `works` says whether the hardware took the value."""
from gi.repository import Gio, GLib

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

    def __init__(self, changed):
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
        return end if end and end <= 100 else None

    def set(self, value):
        return self._service.call("EnableChargeThreshold", GLib.Variant("(b)", (value,))) is not None and self.value == value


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


def find(files, changed):
    """The controls this computer has."""
    return [one for one in (Profile(changed), ChargeLimit(changed), Keyboard(changed), Screen(files)) if one]
