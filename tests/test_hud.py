import os
import tempfile
import unittest
from unittest import mock

from tuxvolt import hud
from tuxvolt.config import Config

NOW = {
    "cpu": {"load": 12.4, "temperature": 54.2, "clock": 3.21},
    "graphics": [{"name": "a", "load": 2.0, "temperature": 40, "watts": None, "main": True, "memory": 4 * 1024 ** 3, "memory_used": 1024 ** 3},
                 {"name": "b", "load": 31.0, "temperature": 61, "watts": 15.4, "main": False, "memory": 8 * 1024 ** 3, "memory_used": 2 * 1024 ** 3}],
    "memory": {"total": 16 * 1024 ** 3, "used": 7 * 1024 ** 3},
    "disks": [{"read": 2 * 1024 ** 2, "write": 0}],
    "network": [{"up": True, "received": 1500, "sent": 50}, {"up": False, "received": 9e9, "sent": 9e9}],
    "battery": {"level": 80, "capacity": 50.0, "watts": 9.2, "state": "discharging"},
    "fans": [("cpu", 2400.0)],
}


class Hud(unittest.TestCase):
    def test_mangohud_gets_the_same_level_and_corner(self):
        text = hud.mango_text("full", "bottom-right")
        self.assertIn("preset=4\n", text)
        self.assertIn("position=bottom-right\n", text)
        self.assertIn("control=tuxvolt-hud-%p\n", text)
        self.assertIn("preset=1\n", hud.mango_text("fps", "top-left"))
        self.assertIn("position=top-left\n", hud.mango_text("nonsense", "nowhere"))

    def test_the_games_drawn_by_mangohud_are_found_by_their_socket(self):
        table = ("Num       RefCount Protocol Flags    Type St Inode Path\n"
                 "0000000000000000: 00000002 00000000 00010000 0001 01 1234 @tuxvolt-hud-4242\n"
                 "0000000000000000: 00000002 00000000 00010000 0001 01 1235 @mangohud-77\n"
                 "0000000000000000: 00000002 00000000 00010000 0001 01 1236 /run/user/1000/bus\n"
                 "0000000000000000: 00000002 00000000 00010000 0001 01 1237 @tuxvolt-hud-x\n")
        self.assertEqual(hud.hooked(table), {4242})

    def test_fps_only_has_nothing_out_of_games(self):
        self.assertEqual(hud.rows(NOW, "fps"), [])
        self.assertEqual(hud.rows({}, "mid"), [])

    def test_the_line_and_the_column(self):
        line = hud.rows(NOW, "mid", clock="14:32")
        self.assertEqual([one[0] for one in line[:3]], ["CPU", "GPU", "RAM"])
        self.assertEqual(line[0][1], "12%  54°")
        self.assertEqual(line[1][1], "31%  61°  15 W")  # the card that works now
        self.assertEqual(line[-1][1], "14:32")
        full = hud.rows(NOW, "full", fahrenheit=True, clock="14:32")
        lines = [one[2] for one in full]
        for wanted in ("cpu", "gpu", "ram", "vram", "disk", "net", "battery", "fans"):
            self.assertIn(wanted, lines)
        self.assertTrue(full[0][1].startswith("12%  130°"))
        self.assertAlmostEqual(dict((one[2], one[3]) for one in full)["ram"], 7 / 16)

    def test_corners(self):
        self.assertEqual(hud.anchors("top-left"), (True, False, True, False))
        self.assertEqual(hud.anchors("bottom-center"), (False, True, False, False))
        self.assertEqual(hud.anchors("middle-right"), (False, False, False, True))

    def test_turning_on_and_off_writes_and_takes_away(self):
        with tempfile.TemporaryDirectory() as home, mock.patch.object(hud, "_config_dir", lambda: home):
            config = Config(os.path.join(home, "tuxvolt", "config.json"))
            config.change(hud=True, hud_level="full", hud_place="top-right")
            hud.apply(config, start=False)
            with open(hud.mango_file(), encoding="utf-8") as file:
                self.assertIn("position=top-right", file.read())
            with open(hud.env_file(), encoding="utf-8") as file:
                self.assertIn("export MANGOHUD=1", file.read())
            self.assertTrue(os.path.exists(hud.autostart_file()))
            config.change(hud=False)
            hud.apply(config, start=False)
            self.assertFalse(os.path.exists(hud.env_file()))
            self.assertFalse(os.path.exists(hud.autostart_file()))

    def test_settings_by_hand_are_checked(self):
        with tempfile.TemporaryDirectory() as home:
            path = os.path.join(home, "config.json")
            with open(path, "w", encoding="utf-8") as file:
                file.write('{"hud": true, "hud_level": "max", "hud_place": "middle-center"}')
            config = Config(path)
            self.assertTrue(config["hud"])
            self.assertEqual((config["hud_level"], config["hud_place"]), ("mid", "top-left"))


if __name__ == "__main__":
    unittest.main()
