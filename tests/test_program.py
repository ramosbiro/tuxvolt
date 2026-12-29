import glob
import json
import os
import re
import tempfile
import unittest

from tuxvolt import controls, i18n
from tuxvolt.__main__ import without_overlay
from tuxvolt.config import Config
from tuxvolt.powerstation import boost_top, firmware_top
from tuxvolt.facts import disk_size, size
from tuxvolt.update import newest, numbers

HERE = os.path.dirname(os.path.dirname(os.path.realpath(__file__)))


class TextsTest(unittest.TestCase):
    def test_every_language_has_every_text(self):
        texts = {}
        for path in glob.glob(os.path.join(HERE, "tuxvolt/i18n/*.json")):
            with open(path, encoding="utf-8") as file:
                texts[os.path.basename(path)] = json.load(file)
        english = texts["en.json"]
        for name, known in texts.items():
            self.assertEqual(set(known), set(english), name)
            for key, words in known.items():
                self.assertEqual(words.count("{}"), english[key].count("{}"), (name, key))

    def test_what_the_page_says_exists(self):
        with open(os.path.join(HERE, "tuxvolt/i18n/en.json"), encoding="utf-8") as file:
            known = json.load(file)
        with open(os.path.join(HERE, "tuxvolt/web/app.js"), encoding="utf-8") as file:
            used = set(re.findall(r"_\('([a-z_]+)'", file.read()))
        self.assertEqual(used - set(known) - {"update_", "film_", "bd_", "fan_", "light_", "calibrated_", "tab_", "mouse_", "as_", "asus_by_", "a_", "e_", "ct_", "ps_", "gear_zone_", "gear_mode_", "hud_", "hud_graph_"}, set())


class ConfigTest(unittest.TestCase):
    def test_only_good_values_get_in(self):
        with tempfile.TemporaryDirectory() as folder:
            path = os.path.join(folder, "config.json")
            with open(path, "w", encoding="utf-8") as file:
                json.dump({"palette": "nothing", "every": 900, "motion": "yes", "fahrenheit": True, "other": 1}, file)
            config = Config(path)
            self.assertEqual((config["palette"], config["every"], config["motion"], config["fahrenheit"]), ("auto", 10.0, True, True))
            self.assertNotIn("other", config)
            config.accept({"colors": ["#12ab34", "red", 3], "gradients": ["#000000,#ffffff", "#000000"], "palette": "#000000,#ff0000,#ffffff"})
            self.assertEqual((config["colors"], config["gradients"], config["palette"]), (["#12ab34"], ["#000000,#ffffff"], "#000000,#ff0000,#ffffff"))
            config.accept({"palette": "arctic", "every": 2})
            self.assertEqual((Config(path)["palette"], Config(path)["every"]), ("arctic", 2))


class SmallThings(unittest.TestCase):
    def test_sizes(self):
        i18n.language.cache_clear()
        self.assertEqual(size(16 << 30, 0), "16 GB")
        self.assertEqual(disk_size(2000398934016), "2 TB")
        self.assertEqual(disk_size(512110190592), "512 GB")

    def test_updates(self):
        sums = "a" * 64 + "  tuxvolt_0.2.0_all.deb\n" + "b" * 64 + "  tuxvolt-0.2.0-1.noarch.rpm\n"
        self.assertEqual(newest(sums, "rpm"), ("0.2.0", "tuxvolt-0.2.0-1.noarch.rpm", "b" * 64))
        self.assertGreater(numbers("0.10.0"), numbers("0.9.9"))

    def test_the_top_of_the_boost_does_not_shrink(self):
        with tempfile.TemporaryDirectory() as root:
            self.assertIsNone(firmware_top("ppt_pl2_sppt", root))
            self.assertEqual([boost_top(20, 5, now, None) for now in (12, 11, 10)], [12, 12, 12])
            for name, top in (("ppt_pl2_sppt", 35), ("ppt_pl1_spl", 30)):
                os.makedirs(os.path.join(root, "x/attributes", name))
                with open(os.path.join(root, "x/attributes", name, "max_value"), "w", encoding="utf-8") as file:
                    file.write(f"{top}\n")
            self.assertEqual((firmware_top("ppt_pl1_spl", root), firmware_top("ppt_pl2_sppt", root)), (30, 35))
            self.assertEqual([boost_top(20, 5, now, 35) for now in (12, 10, 0)], [15, 15, 15])
            self.assertEqual([boost_top(tdp, 5, 0, 35) for tdp in (15, 30, 35)], [20, 5, 0])

    def test_the_overlay_of_steam_stays_out(self):
        self.assertEqual(without_overlay("/a/steamrt64/gameoverlayrenderer.so:/a/steamrt32/gameoverlayrenderer.so"), "")
        self.assertEqual(without_overlay("/a/gameoverlayrenderer.so:/b/other.so"), "/b/other.so")

    def test_the_screen_is_never_left_black(self):
        class Service:
            def call(self, _name, arguments):
                screen.asked = arguments.unpack()[2]
                return ()
        screen = controls.Screen.__new__(controls.Screen)
        screen._files, screen._name, screen.top, screen._service = type("F", (), {"number": lambda *_a: 8})(), "x", 400, Service()
        self.assertTrue(screen.set(0))
        self.assertEqual(screen.asked, 8)
