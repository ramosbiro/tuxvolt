import os
import tempfile
import unittest
from unittest import mock

from tuxvolt import hud
from tuxvolt.config import Config

NOW = {
    "cpu": {"load": 12.4, "temperature": 54.2, "clock": 3.21, "threads": [10, 20]},
    "cpu_watts": 25.2,
    "graphics": [{"name": "a", "load": 2.0, "temperature": 40, "watts": None, "main": True, "memory": 4 * 1024 ** 3, "memory_used": 1024 ** 3},
                 {"name": "b", "load": 31.0, "temperature": 61, "watts": 15.4, "main": False, "memory": 8 * 1024 ** 3, "memory_used": 2 * 1024 ** 3}],
    "memory": {"total": 16 * 1024 ** 3, "used": 7 * 1024 ** 3, "swap": 8 * 1024 ** 3, "swap_used": 0},
    "disks": [{"read": 2 * 1024 ** 2, "write": 0}],
    "network": [{"up": True, "received": 1500, "sent": 50}, {"up": False, "received": 9e9, "sent": 9e9}],
    "battery": {"level": 80, "capacity": 50.0, "watts": 9.2, "state": "discharging", "hours": 1.5},
    "fans": [("cpu", 2400.0)],
}


class Hud(unittest.TestCase):
    def test_mangohud_gets_the_same_level_corner_and_colors(self):
        text = hud.mango_text({"hud_level": "full", "hud_place": "bottom-right", "hud_bg": "#102030", "hud_alpha": 40, "hud_text": "#ffd23f", "hud_graph": "text", "hud_scale": 150})
        for line in ("full=1", "position=bottom-right", "control=tuxvolt-hud-%p", "background_color=102030", "background_alpha=0.4", "text_color=FFD23F", "font_scale=1.5", "cpu_color=FFD23F"):
            self.assertIn(line + "\n", text)
        self.assertIn("fps_only=1\n", hud.mango_text({"hud_level": "fps"}))
        self.assertIn("horizontal=1\n", hud.mango_text({"hud_level": "line"}))
        plain = hud.mango_text({"hud_level": "nonsense", "hud_place": "nowhere", "hud_bg": "red"})
        self.assertIn("position=top-left\n", plain)
        self.assertIn("horizontal=1\n", plain)
        self.assertIn("background_color=000000\n", plain)
        self.assertNotIn("cpu_color", plain)  # colored graphs keep MangoHud's own colors

    def test_the_games_drawn_by_mangohud_are_found_by_their_socket(self):
        table = ("Num       RefCount Protocol Flags    Type St Inode Path\n"
                 "0000000000000000: 00000002 00000000 00010000 0001 01 1234 @tuxvolt-hud-4242\n"
                 "0000000000000000: 00000002 00000000 00010000 0001 01 1235 @mangohud-77\n"
                 "0000000000000000: 00000002 00000000 00010000 0001 01 1236 /run/user/1000/bus\n"
                 "0000000000000000: 00000002 00000000 00010000 0001 01 1237 @tuxvolt-hud-x\n")
        self.assertEqual(hud.hooked(table), {4242})

    def test_fps_only_has_nothing_out_of_games(self):
        self.assertEqual(hud.rows(NOW, "fps"), [])
        self.assertEqual(hud.rows({}, "line"), [])

    def test_the_four_levels(self):
        line = hud.rows(NOW, "line", clock="14:32")
        self.assertEqual([one[0] for one in line[:3]], ["CPU", "GPU", "RAM"])
        self.assertEqual(line[0][1], "12%  54°")
        self.assertEqual(line[1][1], "31%  61°  15 W")  # the card that works now
        self.assertEqual(line[-1][1], "14:32")
        mid = hud.rows(NOW, "mid", clock="14:32")
        self.assertEqual(mid[0][1], "12%  54°  3.2 GHz  25 W")
        self.assertIn("vram", [one[2] for one in mid])
        self.assertIn("1 h 30", dict((one[2], one[1]) for one in mid)["battery"])
        self.assertNotIn("disk", [one[2] for one in mid])
        full = hud.rows(NOW, "full", fahrenheit=True, clock="14:32", screen=144)
        lines = [one[2] for one in full]
        for wanted in ("cpu", "gpu", "ram", "swap", "vram", "disk", "net", "battery", "fans", "screen"):
            self.assertIn(wanted, lines)
        self.assertTrue(full[0][1].startswith("12%  130°"))
        self.assertAlmostEqual(dict((one[2], one[3]) for one in full)["ram"], 7 / 16)

    def test_the_watts_of_the_processor(self):
        sensors = {"sensors": [{"part": "cpu", "sensors": [{"kind": "temperature", "value": 50}, {"kind": "power", "value": 17.5}]}]}
        self.assertEqual(hud.cpu_watts(sensors), 17.5)
        self.assertEqual(hud.cpu_watts({"cpu_watts": 9.0}), 9.0)
        self.assertIsNone(hud.cpu_watts({}))
        with tempfile.TemporaryDirectory() as folder:
            path = os.path.join(folder, "energy_uj")
            counter = hud.Rapl(path)
            self.assertIsNone(counter.read())
            with open(path, "w", encoding="ascii") as file:
                file.write("1000000")
            self.assertIsNone(counter.read())  # the first one only starts the count
            counter.before = (0, counter.before[1] - 1)
            self.assertAlmostEqual(counter.read(), 1.0, places=1)

    def test_the_look_is_checked(self):
        self.assertEqual(tuple(hud.look({})), ("#000000", .8, "#ffffff", "color", 1.0, True, "#ffffff", .18, 4))
        mine = hud.look({"hud_bg": "blue", "hud_alpha": 300, "hud_scale": 5, "hud_graph": "x", "hud_border": False, "hud_border_color": "#ff0000", "hud_border_alpha": -4, "hud_margin": 900})
        self.assertEqual(tuple(mine), ("#000000", 1.0, "#ffffff", "color", .4, False, "#ff0000", 0.0, 64))

    def test_glued_to_the_edge(self):
        self.assertIn("offset_x=0\nround_corners=0\n".replace("\nround", "\noffset_y=0\nround"), hud.mango_text({"hud_margin": 0}))
        self.assertIn("round_corners=12\n", hud.mango_text({"hud_margin": 4}))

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
            self.assertEqual((config["hud_level"], config["hud_place"]), ("line", "top-left"))


if __name__ == "__main__":
    unittest.main()
