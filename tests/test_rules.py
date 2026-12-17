"""The automations on a fake laptop: charger, battery and a Steam game."""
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
