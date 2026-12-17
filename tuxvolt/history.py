"""The health of the battery, one line a day, kept in the folder of the person. No program for Linux keeps it, and it
is the only way to see how fast a battery wears."""
import json
import os
import time

from gi.repository import GLib

DAYS = 400


class History:
    def __init__(self, path=None):
        self.path = path or os.path.join(GLib.get_user_state_dir(), "tuxvolt", "battery.json")
        try:
            with open(self.path, encoding="utf-8") as file:
                self.days = {k: v for k, v in json.load(file).items() if isinstance(v, list) and len(v) == 2}
        except (OSError, ValueError, AttributeError):
            self.days = {}

    def note(self, battery, today=None):
        """Once a day: [health %, cycles]. Answers True when it wrote."""
        today = today or time.strftime("%Y-%m-%d")
        if not battery or not battery.get("health") or today in self.days:
            return False
        self.days[today] = [round(battery["health"], 1), battery.get("cycles")]
        self.days = dict(sorted(self.days.items())[-DAYS:])
        try:
            os.makedirs(os.path.dirname(self.path), exist_ok=True)
            with open(self.path + ".new", "w", encoding="utf-8") as file:
                json.dump(self.days, file)
            os.replace(self.path + ".new", self.path)
        except OSError:
            return False
        return True
