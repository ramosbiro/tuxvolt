"""User settings, one small JSON file in ~/.config/tuxvolt."""
import json
import os
import re

from gi.repository import GLib

from .hardware import asus

DEFAULTS = {"palette": "auto", "form": "auto", "fahrenheit": False, "every": 1.0, "motion": True, "size": [1180, 760], "updates": True, "asus_lights": {}, "auto_ac": "", "auto_battery": "", "auto_game": "", "auto_notify": True, "auto_background": False, "auto_refresh": False, "accent": "auto", "update_checked": 0, "version": "", "test_builds": False, "slim": False, "spin": True}

PALETTES = ("auto", "ironbow", "arctic", "lava", "phosphor", "ultraviolet", "whitehot")
FORMS = ("auto", "tablet", "laptop", "desktop", "tower", "mini", "allinone", "handheld")


class Config(dict):
    def __init__(self, path=None):
        super().__init__(json.loads(json.dumps(DEFAULTS)))
        self.path = path or os.path.join(GLib.get_user_config_dir(), "tuxvolt", "config.json")
        self._when = None
        self.reload()

    def reload(self):
        """Read again when the file changed: the window and tuxvolt --background share it."""
        try:
            when = os.stat(self.path).st_mtime_ns
        except OSError:
            when = 0
        if when == self._when:
            return
        self._when = when
        try:
            with open(self.path, encoding="utf-8") as file:
                saved = json.load(file)
        except (OSError, ValueError):
            saved = {}
        self._take(saved if isinstance(saved, dict) else {})

    def _take(self, saved):
        """The file may have been edited by hand: only values of the right kind get in."""
        for key, value in saved.items():
            if key in DEFAULTS and (type(value) is type(DEFAULTS[key]) or isinstance(DEFAULTS[key], float) and type(value) is int):
                self[key] = value
        if self["palette"] not in PALETTES:
            self["palette"] = "auto"
        if self["form"] not in FORMS:
            self["form"] = "auto"
        self["every"] = min(10.0, max(.5, float(self["every"])))
        for key in ("auto_ac", "auto_battery", "auto_game"):
            if self[key] not in ("", "power-saver", "balanced", "performance"):
                self[key] = ""
        if self["accent"] != "auto" and not re.fullmatch(r"#[0-9a-f]{6}", self["accent"]):
            self["accent"] = "auto"
        self["asus_lights"] = {k: v for k, v in self["asus_lights"].items() if isinstance(v, list) and len(v) == 3 and all(isinstance(x, str) for x in v) and asus.check_light(*v)}
        if len(self["size"]) != 2 or not all(type(one) is int and 300 <= one <= 10000 for one in self["size"]):
            self["size"] = list(DEFAULTS["size"])

    def accept(self, values):
        """From the page."""
        self._take(values)
        self.change()

    def change(self, **values):
        self.update(values)
        try:
            os.makedirs(os.path.dirname(self.path), exist_ok=True)
            with open(self.path + ".new", "w", encoding="utf-8") as file:
                json.dump(self, file, indent=2, ensure_ascii=False)
            os.replace(self.path + ".new", self.path)
        except OSError:
            pass
