"""The automations on a fake laptop: charger, battery and a Steam game."""
import json
import os
import unittest

from tests.fake import Fake
from tuxvolt import rules
from tuxvolt.hardware import Files

GAME = b"/home/x/.steam/ubuntu12_32/reaper\0SteamLaunch\0AppId=1091500\0--\0/home/x/.steam/steamapps/common/Cyberpunk 2077/bin/x64/Cyberpunk2077.exe\0"


class Profile:
    options, value = ["power-saver", "balanced", "performance"], "balanced"

    def set(self, value):
        self.value = value
        return True


class RulesTest(unittest.TestCase):
    def test_charger_game_and_the_choice_of_the_person(self):
        fake = Fake("laptop")
        files, profile = Files(fake.root), Profile()
        config = {"auto_ac": "performance", "auto_battery": "power-saver", "auto_game": "performance", "auto_notify": False}
        automation = rules.Rules(files, config, profile)
        self.assertIs(rules.plugged(files), False)
        os.makedirs(f"{fake.root}/proc/4242", exist_ok=True)
        with open(f"{fake.root}/proc/4242/cmdline", "wb") as file:
            file.write(GAME)
        self.assertEqual(rules.game(files), "Cyberpunk 2077")
        automation.tick()
        self.assertEqual(profile.value, "performance")
        os.remove(f"{fake.root}/proc/4242/cmdline")
        automation.tick()
        self.assertEqual(profile.value, "power-saver")
        profile.set("balanced")  # by hand: it stays until something changes
        automation.tick()
        self.assertEqual(profile.value, "balanced")
        fake.put("/sys/class/power_supply/AC0/online", 1)
        automation.tick()
        self.assertEqual(profile.value, "performance")

    def test_nothing_asked_nothing_done(self):
        self.assertEqual(rules.wanted({"auto_ac": "", "auto_battery": "", "auto_game": ""}, True, "game"), "")
        self.assertEqual(rules.plugged(Files(Fake("desktop").root)), None)


if __name__ == "__main__":
    unittest.main()


class ScreenTest(unittest.TestCase):
    def test_kde_and_sway(self):
        from tuxvolt import display
        kde = {"outputs": [{"name": "HDMI-A-1", "enabled": True, "currentModeId": "1", "modes": [{"id": "1", "size": {"width": 1920, "height": 1080}, "refreshRate": 60.0}]},
                           {"name": "eDP-1", "enabled": True, "currentModeId": "3", "modes": [{"id": "2", "size": {"width": 1920, "height": 1200}, "refreshRate": 60.0}, {"id": "3", "size": {"width": 1920, "height": 1200}, "refreshRate": 120.0}, {"id": "4", "size": {"width": 1280, "height": 800}, "refreshRate": 120.0}]}]}
        said = []

        def run(*command):
            said.append(command)
            if command[:2] == ("kscreen-doctor", "-j"):
                return json.dumps(kde)
            if command[0] == "kscreen-doctor":
                kde["outputs"][1]["currentModeId"] = command[1].rsplit(".", 1)[1]
            return ""
        display._run, panel = run, display.Panel.__new__(display.Panel)
        panel.way, panel.rates = "kde", []
        panel.read()
        self.assertEqual((panel.name, panel.rates, panel.current), ("eDP-1", [60, 120], 120))
        self.assertTrue(panel.set(60))
        self.assertIn(("kscreen-doctor", "output.eDP-1.mode.2"), said)
        config = {"auto_ac": "", "auto_battery": "", "auto_game": "", "auto_notify": False, "auto_refresh": True}
        fake = Fake("laptop")
        automation = rules.Rules(Files(fake.root), config, None, panel)
        panel.set(120)
        automation.tick()  # on battery: 60 Hz
        self.assertEqual(panel.current, 60)
        fake.put("/sys/class/power_supply/AC0/online", 1)
        automation.tick()
        self.assertEqual(panel.current, 120)
