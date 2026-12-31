"""User settings, one small JSON file in ~/.config/tuxvolt."""
import json
import os
import re

from gi.repository import GLib

from .hardware import asus

DEFAULTS = {"palette": "auto", "form": "auto", "fahrenheit": False, "every": 1.0, "motion": True, "size": [1180, 760], "updates": True, "asus_lights": {}, "auto_ac": "", "auto_battery": "", "auto_game": "", "auto_notify": True, "auto_background": False, "auto_refresh": False, "accent": "auto", "update_checked": 0, "told": "", "version": "", "test_builds": False, "slim": False, "spin": True, "colors": [], "gradients": [], "backdrop": "contours", "backdrop_full": False, "backdrop_color": "auto", "backdrop_light": 1.0, "hud": False, "hud_level": "line", "hud_place": "top-left", "hud_bg": "#000000", "hud_alpha": 80, "hud_text": "#ffffff", "hud_graph": "color", "hud_scale": 100, "hud_border": True, "hud_border_color": "#ffffff", "hud_border_alpha": 18, "hud_margin": 4, "since": 0, "invited": False}

PALETTES = ("auto", "ironbow", "arctic", "lava", "phosphor", "ultraviolet", "whitehot", "turbo", "viridis", "plasma", "inferno", "magma", "synthwave")
BACKDROPS = ("contours", "circuit", "network", "hexagons", "lightning", "tornado", "grid", "rain", "stars", "tunnel", "aurora", "nebula", "waves", "radar", "bars", "dna", "fiber", "reactor", "pulse", "orbits", "galaxy", "fire", "crystals", "triangles", "gears", "heartbeat", "particles", "none")
COLOR = re.compile(r"#[0-9a-f]{6}")
GRADIENT = re.compile(r"#[0-9a-f]{6}(,#[0-9a-f]{6}){1,7}")  # two to eight colors, from cold to hot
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
        if self["palette"] not in PALETTES and not GRADIENT.fullmatch(self["palette"]):
            self["palette"] = "auto"
        if self["form"] not in FORMS:
            self["form"] = "auto"
        self["every"] = min(10.0, max(.5, float(self["every"])))
        for key in ("auto_ac", "auto_battery", "auto_game"):
            if self[key] not in ("", "power-saver", "balanced", "performance"):
                self[key] = ""
        for key in ("accent", "backdrop_color"):
            if self[key] != "auto" and not COLOR.fullmatch(self[key]):
                self[key] = "auto"
        if self["hud_level"] not in ("fps", "line", "mid", "full"):
            self["hud_level"] = "line"
        for key, plain in (("hud_bg", "#000000"), ("hud_text", "#ffffff"), ("hud_border_color", "#ffffff")):
            if not COLOR.fullmatch(self[key]):
                self[key] = plain
        if self["hud_graph"] not in ("color", "text"):
            self["hud_graph"] = "color"
        self["hud_alpha"] = min(100, max(0, int(self["hud_alpha"])))
        self["hud_scale"] = min(200, max(40, int(self["hud_scale"])))
        self["hud_border_alpha"] = min(100, max(0, int(self["hud_border_alpha"])))
        self["hud_margin"] = min(64, max(0, int(self["hud_margin"])))
        if self["hud_place"] not in ("top-left", "top-center", "top-right", "middle-left", "middle-right", "bottom-left", "bottom-center", "bottom-right"):
            self["hud_place"] = "top-left"
        if self["backdrop"] not in BACKDROPS:
            self["backdrop"] = "contours"
        self["backdrop_light"] = min(2.0, max(.2, float(self["backdrop_light"])))
        for key, rule in (("colors", COLOR), ("gradients", GRADIENT)):  # what the person mixed and saved
            self[key] = [one for one in self[key] if isinstance(one, str) and rule.fullmatch(one)][-24:]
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
