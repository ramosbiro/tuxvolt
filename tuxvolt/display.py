"""The refresh rate of the screen of the laptop itself (eDP), through the desktop that owns it: KDE (kscreen-doctor),
GNOME (Mutter's DisplayConfig) or Sway (swaymsg). Only the rate changes; size, place and scale stay as they are."""
import json
import os
import re
import shutil
import subprocess

from gi.repository import Gio, GLib

BUILT_IN = re.compile(r"^(eDP|LVDS|DSI)", re.I)


def _run(*command):
    try:
        return subprocess.run(command, capture_output=True, text=True, timeout=10, check=False).stdout
    except (OSError, subprocess.SubprocessError):
        return ""


class Panel:
    """rates: the refresh rates (Hz) of the current size, current: the one in use. Falsy when there is nothing to do."""

    def __init__(self):
        desktop = os.environ.get("XDG_CURRENT_DESKTOP", "").upper()
        self.way = "kde" if "KDE" in desktop and shutil.which("kscreen-doctor") else "sway" if os.environ.get("SWAYSOCK") and shutil.which("swaymsg") else "gnome" if "GNOME" in desktop else None
        self.name, self.rates, self.current = None, [], None
        self.read()

    def __bool__(self):
        return len(self.rates) > 1

    def read(self):
        try:
            getattr(self, "_read_" + self.way)() if self.way else None
        except (ValueError, KeyError, TypeError, IndexError, StopIteration, GLib.Error):  # no screen of a laptop: nothing to do
            self.rates = []
        return self

    def set(self, rate):
        """Answers whether the screen is at that rate afterwards."""
        if rate not in self.rates:
            return False
        try:
            getattr(self, "_set_" + self.way)(rate)
        except (ValueError, KeyError, TypeError, IndexError, StopIteration, GLib.Error):
            return False
        return self.read().current == rate

    # ---- KDE ----
    def _read_kde(self):
        outputs = json.loads(_run("kscreen-doctor", "-j") or "{}").get("outputs", [])
        one = next(o for o in outputs if o.get("enabled") and BUILT_IN.match(o.get("name", "")))
        now = next(m for m in one["modes"] if m["id"] == one["currentModeId"])
        self._modes = {round(m["refreshRate"]): m["id"] for m in one["modes"] if m["size"] == now["size"]}
        self.name, self.current, self.rates = one["name"], round(now["refreshRate"]), sorted(self._modes)

    def _set_kde(self, rate):
        _run("kscreen-doctor", f"output.{self.name}.mode.{self._modes[rate]}")

    # ---- Sway ----
    def _read_sway(self):
        one = next(o for o in json.loads(_run("swaymsg", "-t", "get_outputs", "-r") or "[]") if o.get("active") and BUILT_IN.match(o["name"]))
        now = one["current_mode"]
        self._size = (now["width"], now["height"])
        self._modes = {round(m["refresh"] / 1000): m["refresh"] for m in one["modes"] if (m["width"], m["height"]) == self._size}
        self.name, self.current, self.rates = one["name"], round(now["refresh"] / 1000), sorted(self._modes)

    def _set_sway(self, rate):
        _run("swaymsg", "output", self.name, "mode", f"{self._size[0]}x{self._size[1]}@{self._modes[rate] / 1000:.3f}Hz")

    # ---- GNOME ----
    def _bus(self, method, arguments=None):
        bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
        return bus.call_sync("org.gnome.Mutter.DisplayConfig", "/org/gnome/Mutter/DisplayConfig", "org.gnome.Mutter.DisplayConfig", method, arguments, None, 0, 10000, None)

    def _read_gnome(self):
        self._serial, monitors, self._logical, _properties = self._bus("GetCurrentState").unpack()
        spec, modes, _more = next(m for m in monitors if BUILT_IN.match(m[0][0]))
        now = next(m for m in modes if m[6].get("is-current"))
        self._modes = {round(m[4]): m[0] for m in modes if (m[1], m[2]) == (now[1], now[2])}
        self.name, self.current, self.rates = spec[0], round(now[4]), sorted(self._modes)

    def _set_gnome(self, rate):
        """Every logical monitor goes back as it is, with the mode of each monitor in use; only ours gets the new mode."""
        _serial, monitors, logical, _p = self._bus("GetCurrentState").unpack()
        using = {m[0][0]: next(x[0] for x in m[1] if x[6].get("is-current")) for m in monitors if any(x[6].get("is-current") for x in m[1])}
        using[self.name] = self._modes[rate]
        layout = [(x, y, scale, transform, primary, [(spec[0], using[spec[0]], {}) for spec in specs]) for x, y, scale, transform, primary, specs, _more in logical]
        self._bus("ApplyMonitorsConfig", GLib.Variant("(uua(iiduba(ssa{sv}))a{sv})", (self._serial, 1, layout, {})))
