"""User settings, one small JSON file in ~/.config/tuxvolt."""
import json
import os

from gi.repository import GLib

DEFAULTS = {"mask": "auto", "light": "", "fahrenheit": False, "every": 1.0, "motion": True, "page": "board", "size": [1180, 760], "updates": True, "update_checked": 0, "version": ""}


class Config(dict):
    def __init__(self, path=None):
        super().__init__(json.loads(json.dumps(DEFAULTS)))
        self.path = path or os.path.join(GLib.get_user_config_dir(), "tuxvolt", "config.json")
        try:
            with open(self.path, encoding="utf-8") as file:
                saved = json.load(file)
        except (OSError, ValueError):
            saved = {}
        for key, value in saved.items() if isinstance(saved, dict) else ():
            if key in DEFAULTS and (type(value) is type(DEFAULTS[key]) or isinstance(DEFAULTS[key], float) and type(value) is int):  # somebody may have edited it by hand
                self[key] = value
        self["every"] = min(10.0, max(.5, float(self["every"])))
        if len(self["size"]) != 2 or not all(type(one) is int and 300 <= one <= 10000 for one in self["size"]):
            self["size"] = list(DEFAULTS["size"])

    def change(self, **values):
        self.update(values)
        try:
            os.makedirs(os.path.dirname(self.path), exist_ok=True)
            with open(self.path + ".new", "w", encoding="utf-8") as file:
                json.dump(self, file, indent=2, ensure_ascii=False)
            os.replace(self.path + ".new", self.path)
        except OSError:
            pass
