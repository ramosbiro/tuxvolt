"""Settings that belong to somebody else (Steam, SteamOS, the desktop, the driver of the controller), each read from its owner and
changed through its owner, so that both sides always say the same.

Every class answers a list of items, and the page draws them all in the same way:
  {key, on: [pages], group, title, kind: toggle|choice|range|color|calibrate, value, options, low, high, step, unit, note, slow}"""
import json
import os
import shutil
import subprocess
import threading
import time

from gi.repository import Gio, GLib

from . import steam

CONTROLLER = "/sys/class/leds/go:rgb:joystick_rings/device"


def _run(*command, words=None):
    try:
        return subprocess.run(command, input=words, capture_output=True, text=True, timeout=10, check=False)
    except (OSError, subprocess.SubprocessError):
        return None


def item(key, on, group, kind, value, title=None, **more):
    return {"key": key, "on": on.split(), "group": group, "title": title or "s_" + key, "kind": kind, "value": value, **more}


def fits(one, value):
    """Only what the page was offered can be asked for."""
    if one["kind"] == "toggle":
        return isinstance(value, bool)
    if one["kind"] == "choice":
        return value in [option[0] for option in one["options"]]
    if one["kind"] == "range":
        return isinstance(value, (int, float)) and not isinstance(value, bool) and one["low"] <= value <= one["high"]
    if one["kind"] == "color":
        return isinstance(value, list) and len(value) == 3 and all(type(v) is int and 0 <= v <= 100 for v in value)
    return one["kind"] == "calibrate" and value in ("start", "stop")


class Items:
    """value is what was read last; look() reads again and answers whether it changed. Both may wait, so never in the main loop."""
    kind, slow = "items", True

    def __init__(self):
        self.value, self._one_at_a_time = [], threading.Lock()

    def look(self):
        with self._one_at_a_time:
            before, self.value = self.value, self._read()
            return before != self.value

    def set(self, asked):
        one = next((one for one in self.value if isinstance(asked, dict) and one["key"] == asked.get("key")), None)
        if not one or not fits(one, asked.get("value")):
            return False
        with self._one_at_a_time:
            worked = self._write(one["key"], asked["value"])
        if worked is False:
            self.look()
            return False
        for wait in (.25, .5, 1):  # the owner takes a moment to say it
            time.sleep(wait)
            self.look()
            now = next((other for other in self.value if other["key"] == one["key"]), None)
            if one["kind"] == "calibrate" or now and (now["value"] == asked["value"] or one["kind"] == "range" and abs(now["value"] - asked["value"]) <= max(one.get("step", 1), .02) or one["kind"] == "color" and max(abs(a - b) for a, b in zip(now["value"], asked["value"])) < 3):
                return True
        return False


class GameMode(Items):
    """The screen and the picture in the game mode of Steam."""
    id = "gamemode"
    # name: (place, number, kind)
    PLAIN = {"night": (steam.SYSTEM, 10, bool), "night_strength": (steam.SYSTEM, 11, float), "night_schedule": (steam.SYSTEM, 17, bool), "night_from": (steam.SYSTEM, 18, float), "night_to": (steam.SYSTEM, 19, float),
             "vibrance": (steam.SYSTEM, 32, float), "warmth": (steam.SYSTEM, 35, float), "adaptive": (steam.SYSTEM, 7, bool), "dim_battery": (steam.SYSTEM, 1, float), "dim_ac": (steam.SYSTEM, 2, float),
             "tearing": (steam.CLIENT, 21009, bool), "hdr": (steam.CLIENT, 21015, bool), "steam_rate": (steam.CLIENT, 21006, bool),
             "filter": (steam.PERF, 24, int), "scaler": (steam.PERF, 25, int), "sharpness": (steam.PERF, 9, int), "vrr": (steam.PERF, 20, bool), "low_latency": (steam.PERF, 12, bool)}

    def __bool__(self):
        return bool(os.environ.get("GAMESCOPE_WAYLAND_DISPLAY"))

    def _read(self):
        now = steam.read()
        if not now:
            return self.value
        self._game = now["id"]
        system, game, limits, client, screen = now["system"], now["game"], now["limits"], now["client"], now["screen"]
        low, high = limits.get(11) or screen.get(12) or 60, limits.get(12) or screen.get(13) or 60
        self._high, free = high, client.get("gamescope_disable_framelimit")
        aim = client.get("gamescope_app_target_framerate") or high
        rate = client.get("gamescope_display_refresh_rate") if free else self._shown()
        found = [item("refresh", "lights", "g_panel", "choice", rate if rate in (low, high) else high, options=[[low, f"{low} Hz"], [high, f"{high} Hz"]])]
        found += [item("fps", "lights performance", "g_panel", "range", high if free or not client.get("gamescope_enable_app_target_framerate") else min(high, aim), low=15, high=high, step=1, unit="fps", full="s_fps_off"),
                  item("steam_rate", "lights", "g_panel", "toggle", bool(client.get("gamescope_use_game_refresh_rate_in_steam")))]
        if screen.get(14):
            found.append(item("vrr", "lights", "g_panel", "toggle", bool(game.get(20))))
        if screen.get(16):
            found.append(item("hdr", "lights", "g_panel", "toggle", bool(client.get("gamescope_hdr_enabled"))))
        if system.get(6):
            found.append(item("adaptive", "lights", "g_panel", "toggle", bool(system.get(7))))
        waits = [[0.0, "never"], *([float(s), f"{s // 60} min"] for s in (60, 120, 300, 600, 1800))]
        for key, number in (("dim_battery", 1), ("dim_ac", 2)):
            if number in system:
                value = system[number]
                found.append(item(key, "lights battery", "g_rest", "choice", value, options=waits if any(value == one[0] for one in waits) else sorted([*waits, [value, f"{value / 60:.0f} min"]])))
        if system.get(34):
            middle = system.get(36) or 6500.0
            found.append(item("warmth", "lights", "g_colors", "range", system.get(35), low=middle - 3500, high=middle + 3500, step=100, unit="K", plain=middle))
        if system.get(31):
            found.append(item("vibrance", "lights", "g_colors", "range", system.get(32), low=0, high=1, step=.0625, unit="%", plain=.5))
        found += [item("night", "lights", "g_night", "toggle", bool(system.get(10))), item("night_strength", "lights", "g_night", "range", max(.1, system.get(11, .5)), low=.1, high=1, step=.05, unit="%"),
                  item("night_schedule", "lights", "g_night", "toggle", bool(system.get(17)))]
        if system.get(17):
            found += [item(key, "lights", "g_night", "range", system.get(number, 0), low=0, high=23.5, step=.5, unit="h") for key, number in (("night_from", 18), ("night_to", 19))]
        several = lambda number: limits.get(number) if isinstance(limits.get(number), list) else [limits[number]] if number in limits else []  # noqa: E731
        filters, scalers = ([[one, names[one]] for one in sorted(several(number)) if one in names] for number, names in (
            (26, {1: "v_linear", 2: "v_nearest", 3: "v_sharp"}), (27, {1: "v_auto", 2: "v_integer", 3: "v_fit", 4: "v_fill", 5: "v_stretch"})))
        if scalers:
            found.append(item("scaler", "lights", "g_picture", "choice", game.get(25), options=scalers))
        if filters:
            found.append(item("filter", "lights", "g_picture", "choice", game.get(24), options=filters))
        if game.get(24) == 3 and limits.get(4):
            found.append(item("sharpness", "lights", "g_picture", "range", game.get(9, 0), low=limits.get(3, 0), high=limits[4], step=1, unit=""))
        found += [item("tearing", "lights performance", "g_picture", "toggle", bool(client.get("gamescope_allow_tearing")))]
        if 12 in game:
            found.append(item("low_latency", "lights performance", "g_picture", "toggle", bool(game[12])))
        found.append(item("overlay", "performance", "g_meter", "choice", now["every"].get(5, 0), options=[[0, "i_off"], [1, "1"], [2, "2"], [3, "3"], [4, "4"]]))
        return found

    @staticmethod
    def _shown():
        """The rate the screen is at now, said by gamescope on its root window."""
        from .touch import Root
        root = Root(b"GAMESCOPE_DISPLAY_REFRESH_RATE_FEEDBACK")
        value = root.get()
        root.close()
        return value

    def _write(self, key, value):
        if key == "refresh":  # with a limit of frames gamescope picks the rate by itself, so the limit goes first
            return steam.write(steam.CLIENT, [(21004, True)]) and steam.write(steam.CLIENT, [(21005, int(value))])
        if key == "fps":
            if value >= self._high:
                return steam.write(steam.CLIENT, [(21002, self._high)]) and steam.write(steam.CLIENT, [(21005, self._high)]) and steam.write(steam.CLIENT, [(21004, True)])
            return steam.write(steam.CLIENT, [(21003, True)]) and steam.write(steam.CLIENT, [(21004, False)]) and steam.write(steam.CLIENT, [(21002, int(value))])
        if key == "overlay":
            return steam.write(steam.PERF, [(5, int(value))], self._game, everywhere=True)
        place, number, kind = self.PLAIN[key]
        return steam.write(place, [(number, kind(value))], self._game)


class SteamOS(Items):
    """What the service of SteamOS changes for Steam (steamos-manager), on the bus of the session."""
    id = "steamos"
    NAME, PATH = "com.steampowered.SteamOSManager1", "/com/steampowered/SteamOSManager1"
    # key: (interface, property, type, list of options)
    WHAT = {"governor": ("CpuScaling1", "CpuScalingGovernor", "s", "AvailableCpuScalingGovernors"), "scheduler": ("CpuScheduler1", "CpuScheduler", "s", "AvailableCpuSchedulers"),
            "gpu_level": ("GpuPerformanceLevel1", "GpuPerformanceLevel", "s", "AvailableGpuPerformanceLevels"),
            "cec": ("HdmiCec2", "EnableControl", "b", None)}

    def __bool__(self):
        try:
            return self._bus().call_sync("org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", "NameHasOwner", GLib.Variant("(s)", (self.NAME,)), None, 0, 2000, None).unpack()[0]
        except GLib.Error:
            return False

    @staticmethod
    def _bus():
        return Gio.bus_get_sync(Gio.BusType.SESSION, None)

    def _all(self, interface):
        try:
            return self._bus().call_sync(self.NAME, self.PATH, "org.freedesktop.DBus.Properties", "GetAll", GLib.Variant("(s)", (f"{self.NAME}.{interface}",)), None, 0, 4000, None).unpack()[0]
        except GLib.Error:
            return {}

    def _read(self):
        found, names = [], {"governor": "performance cpu", "scheduler": "performance cpu", "gpu_level": "performance gpu", "cec": "lights"}
        for key, (interface, name, kind, options) in self.WHAT.items():
            said = self._all(interface)
            if name not in said or options and len(said.get(options) or []) < 2:
                continue
            where = names[key]
            group = {"cpu": "processor", "gpu": "graphics"}.get(where.split()[-1], "g_rest")
            if options:
                # a fixed clock is chosen where the clock itself is, and the peak profiles are for measuring
                found.append(item(key, where, group, "choice", said[name], options=[[one, f"v_{one}"] for one in said[options] if one != "profile_peak" or said[name] == one]))
            else:
                found.append(item(key, where, group, "toggle", bool(said[name])))
        return found

    def _write(self, key, value):
        interface, name, kind, _options = self.WHAT[key]
        value = int(value) if kind == "u" else value
        try:
            self._bus().call_sync(self.NAME, self.PATH, "org.freedesktop.DBus.Properties", "Set", GLib.Variant("(ssv)", (f"{self.NAME}.{interface}", name, GLib.Variant(kind, value))), None, 0, 10000, None)
            return True
        except GLib.Error:
            return False


class Driver(Items):
    """Files of a driver: written by the person when the system lets them, or through sudo where it asks for no password."""

    def __init__(self, files):
        super().__init__()
        self._files = files
        self._sudo = None

    def _may(self, path):
        if os.access(self._files.path(path), os.W_OK):
            return True
        if self._sudo is None:
            asked = _run("sudo", "-n", "true") if shutil.which("sudo") else None
            self._sudo = bool(asked) and asked.returncode == 0
        return self._sudo and self._files.exists(path)

    def _put(self, path, value):
        real = self._files.path(path)
        if os.access(real, os.W_OK):
            try:
                with open(real, "w", encoding="ascii") as file:
                    file.write(str(value))
                return True
            except OSError:
                return False
        asked = _run("sudo", "-n", "tee", real, words=str(value))
        return bool(asked) and asked.returncode == 0

    def _words(self, path):
        return self._files.text(path).split()


class Lamps(Driver):
    """The light around the sticks."""
    id = "lamps"

    def __init__(self, files):
        super().__init__(files)
        self._place = next((f"/sys/class/leds/{one}" for one in files.list("/sys/class/leds") if ":rgb:" in one and files.exists(f"/sys/class/leds/{one}/multi_intensity") and files.exists(f"/sys/class/leds/{one}/effect")), None)

    def __bool__(self):
        return bool(self._place) and self._may(f"{self._place}/multi_intensity")

    def _read(self):
        text, number, at = self._files.text, self._files.number, self._place
        effects, top = self._words(f"{at}/effect_index"), number(f"{at}/max_brightness") or 100
        color, best = [int(one) for one in self._words(f"{at}/multi_intensity")[:3]], [int(one) for one in self._words(f"{at}/multi_max_intensity")[:3]] or [100] * 3
        self._best, self._top, effect = best, top, text(f"{at}/effect")
        found = [item("lamp", "lights pad", "g_lamps", "toggle", text(f"{at}/enabled") == "true")] if self._files.exists(f"{at}/enabled") else []
        if effects:
            found.append(item("lamp_effect", "lights pad", "g_lamps", "choice", effect, options=[[one, f"v_{one}"] for one in effects]))
        if effect in ("monocolor", "breathe", "") and len(color) == 3:
            found.append(item("lamp_color", "lights pad", "g_lamps", "color", [min(100, round(100 * a / (b or 100))) for a, b in zip(color, best)]))
        found.append(item("lamp_light", "lights pad", "g_lamps", "range", round(100 * (number(f"{at}/brightness") or 0) / top), low=0, high=100, step=5, unit="%%"))
        if effect != "monocolor" and number(f"{at}/speed") is not None:
            found.append(item("lamp_speed", "lights pad", "g_lamps", "range", number(f"{at}/speed"), low=0, high=100, step=1, unit="%%"))
        return found

    def _write(self, key, value):
        at = self._place
        if key == "lamp":
            return self._put(f"{at}/enabled", str(value).lower())
        if key == "lamp_color":
            return self._put(f"{at}/multi_intensity", " ".join(str(round(v * b / 100)) for v, b in zip(value, self._best)))
        if key == "lamp_light":
            return self._put(f"{at}/brightness", round(value * self._top / 100))
        return self._put(f"{at}/{'effect' if key == 'lamp_effect' else 'speed'}", value if key == "lamp_effect" else int(value))


class Finger(Driver):
    """The touch screen itself. Off, it comes back by itself after some seconds unless somebody says, with the controller, that it stays off."""
    id, BACK = "finger", 15

    def __init__(self, files):
        super().__init__(files)
        self._place, self._timer = None, None
        for one in files.list("/sys/class/input"):
            at = f"/sys/class/input/{one}/device"
            # INPUT_PROP_DIRECT, with positions of several fingers: a touch screen, not a touchpad
            if one.startswith("event") and int(files.text(f"{at}/properties", "0") or "0", 16) & 2 and int(files.text(f"{at}/capabilities/abs", "0").split()[0] or "0", 16) and files.exists(f"{at}/inhibited") and not files.exists(f"{at}/device/wacom"):
                self._place = at
                break

    def __bool__(self):
        return bool(self._place) and self._may(f"{self._place}/inhibited")

    def _read(self):
        return [item("touch", "lights", "g_touch", "toggle", self._files.text(f"{self._place}/inhibited") != "1", note="s_touch_note", name=self._files.text(f"{self._place}/name"))]

    def _write(self, _key, value):
        if self._timer:
            self._timer.cancel()
            self._timer = None
        worked = self._put(f"{self._place}/inhibited", 0 if value else 1)
        if worked and not value:
            self._timer = threading.Timer(self.BACK, lambda: self._put(f"{self._place}/inhibited", 0))
            self._timer.daemon = True
            self._timer.start()
        return worked

    def keep(self):
        if self._timer:
            self._timer.cancel()
            self._timer = None

    def rest(self):
        """The window closes in the middle of the wait: the touch comes back now."""
        if self._timer:
            self._write("touch", True)


class Controller(Driver):
    """The controllers of the Legion Go, through the driver of the kernel (hid-lenovo-go)."""
    id = "controller"
    BOTH = ("rumble_mode", "rumble_notification", "imu_enabled", "auto_sleep_time", "calibrate_joystick", "calibrate_trigger", "calibrate_gyro")

    def __bool__(self):
        return self._files.exists(f"{CONTROLLER}/rumble_intensity") and self._may(f"{CONTROLLER}/rumble_intensity")

    def _read(self):
        text, at, left = self._files.text, CONTROLLER, f"{CONTROLLER}/left_handle"
        options = lambda path: [[one, f"v_{one}" if not one.isdigit() else one] for one in self._words(path)]  # noqa: E731
        found = [item("rumble_intensity", "pad", "g_rumble", "choice", text(f"{at}/rumble_intensity"), options=options(f"{at}/rumble_intensity_index"))]
        if text(f"{left}/rumble_mode") not in ("", "unknown"):  # some firmware answers that it does not know the style: then it is not offered
            found.append(item("rumble_mode", "pad", "g_rumble", "choice", text(f"{left}/rumble_mode"), options=options(f"{left}/rumble_mode_index")))
        found.append(item("rumble_notification", "pad", "g_rumble", "toggle", text(f"{left}/rumble_notification") == "true"))
        found += [item("pad_touch", "pad", "g_touchpad", "toggle", text(f"{at}/touchpad/enabled") == "true"), item("pad_buzz", "pad", "g_touchpad", "toggle", text(f"{at}/touchpad/vibration_enabled") == "true"),
                  item("pad_buzz_force", "pad", "g_touchpad", "choice", text(f"{at}/touchpad/vibration_intensity"), options=options(f"{at}/touchpad/vibration_intensity_index"))]
        found += [item("imu_enabled", "pad", "g_gyro", "toggle", text(f"{left}/imu_enabled") == "true"),
                  item("dpi", "pad", "g_fps", "choice", text(f"{at}/fps_mode_dpi"), options=[[one, one] for one in self._words(f"{at}/fps_mode_dpi_index")], note="s_dpi_note")]
        nap = self._files.number(f"{left}/auto_sleep_time")
        if nap is not None:
            found.append(item("auto_sleep_time", "pad", "g_rest", "range", min(60, nap), low=0, high=60, step=5, unit="min", nothing="never"))
        for what in ("joystick", "trigger", "gyro"):
            said = [text(f"{at}/{side}_handle/calibrate_{what}_status") for side in ("left", "right")]
            found.append(item(f"calibrate_{what}", "pad", "g_calibrate", "calibrate", "failure" if any("fail" in one for one in said) else "success" if all("succ" in one or one == "ok" for one in said) else "unknown", note=f"s_calibrate_{what}_note"))
        return found

    def _write(self, key, value):
        words = str(value).lower() if isinstance(value, bool) else str(int(value)) if isinstance(value, float) else str(value)
        if key in self.BOTH:
            return all([self._put(f"{CONTROLLER}/{side}_handle/{key}", words) for side in ("left", "right")])
        return self._put(f"{CONTROLLER}/{ {'pad_touch': 'touchpad/enabled', 'pad_buzz': 'touchpad/vibration_enabled', 'pad_buzz_force': 'touchpad/vibration_intensity', 'dpi': 'fps_mode_dpi'}.get(key, key)}", words)

    def facts(self):
        text = self._files.text
        return [(what, text(f"{CONTROLLER}/{path}")) for what, path in (("pad_base", "firmware_version"), ("pad_left", "left_handle/firmware_version"), ("pad_right", "right_handle/firmware_version"), ("pad_mode", "mode"), ("pad_switch", "fps_switch_status")) if text(f"{CONTROLLER}/{path}")]


class Desktop(Items):
    """The screen on the desktop of KDE, through its own tools."""
    id = "kde"

    def __bool__(self):
        return "KDE" in os.environ.get("XDG_CURRENT_DESKTOP", "").upper() and not os.environ.get("GAMESCOPE_WAYLAND_DISPLAY") and bool(shutil.which("kscreen-doctor"))

    def _read(self):
        from .display import BUILT_IN
        said = _run("kscreen-doctor", "-j")
        try:
            outputs = [one for one in json.loads(said.stdout).get("outputs", []) if one.get("enabled")]
            one = next((o for o in outputs if BUILT_IN.match(o.get("name", ""))), outputs[0])
            now = next(m for m in one["modes"] if m["id"] == one["currentModeId"])
        except (AttributeError, ValueError, KeyError, IndexError, StopIteration):
            return self.value
        self._name, self._now, self._modes = one["name"], now, one["modes"]
        size = lambda m: f"{m['size']['width']}x{m['size']['height']}"  # noqa: E731
        sizes = sorted({size(m): m["size"]["width"] * m["size"]["height"] for m in one["modes"]}.items(), key=lambda p: -p[1])[:8]
        self._rates = {round(m["refreshRate"]): m["id"] for m in one["modes"] if size(m) == size(now)}
        found = [item("refresh", "lights", "g_panel", "choice", round(now["refreshRate"]), options=[[rate, f"{rate} Hz"] for rate in sorted(self._rates)]),
                 item("size", "lights", "g_panel", "choice", size(now), options=[[name, name.replace("x", " × ")] for name in dict([*sizes, (size(now), 0)])]),
                 item("scale", "lights", "g_panel", "range", round(one.get("scale", 1), 2), low=1, high=3, step=.05, unit="%"),
                 item("turned", "lights", "g_panel", "choice", {1: "none", 2: "left", 4: "inverted", 8: "right"}.get(one.get("rotation"), "none"), options=[[v, f"v_turn_{v}"] for v in ("none", "left", "right", "inverted")])]
        if one.get("vrrPolicy") is not None and one.get("capabilities", 0) & 2:
            found.append(item("vrr", "lights", "g_panel", "choice", one["vrrPolicy"], options=[[0, "never"], [2, "v_auto"], [1, "always"]]))
        if one.get("capabilities", 0) & 8:
            found.append(item("hdr", "lights", "g_panel", "toggle", bool(one.get("hdr"))))
        config = {name: (_run("kreadconfig6", "--file", "kwinrc", "--group", "NightColor", "--key", name, "--default", plain).stdout.strip() or plain) for name, plain in (("Active", "false"), ("NightTemperature", "4500"))} if shutil.which("kreadconfig6") else None
        if config:
            found += [item("night", "lights", "g_night", "toggle", config["Active"] == "true"), item("night_warmth", "lights", "g_night", "range", int(config["NightTemperature"]), low=1000, high=6500, step=100, unit="K")]
        return found

    def _write(self, key, value):
        if key in ("night", "night_warmth"):
            name, words = ("Active", str(value).lower()) if key == "night" else ("NightTemperature", str(int(value)))
            done = _run("kwriteconfig6", "--file", "kwinrc", "--group", "NightColor", "--key", name, words)
            _run("busctl", "--user", "call", "org.kde.KWin", "/KWin", "org.kde.KWin", "reconfigure")
            return bool(done) and done.returncode == 0
        if key == "size":
            mode = max((m for m in self._modes if f"{m['size']['width']}x{m['size']['height']}" == value), key=lambda m: (round(m["refreshRate"]) == round(self._now["refreshRate"]), m["refreshRate"]))["id"]
        words = {"refresh": lambda: f"mode.{self._rates[value]}", "size": lambda: f"mode.{mode}", "scale": lambda: f"scale.{value}", "turned": lambda: f"rotation.{value}", "vrr": lambda: f"vrrpolicy.{ {0: 'never', 1: 'always', 2: 'automatic'}[value]}",
                 "hdr": lambda: f"hdr.{'enable' if value else 'disable'}"}[key]()
        done = _run("kscreen-doctor", f"output.{self._name}.{words}")
        return bool(done) and done.returncode == 0


def find(files):
    return [one for one in (GameMode(), Desktop(), Finger(files), SteamOS(), Lamps(files), Controller(files)) if one]
