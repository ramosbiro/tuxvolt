"""The ASUS module on a fake ROG Flow Z13: what is found, what the helper accepts and what it refuses."""
import unittest

from tests.fake import Fake
from tuxvolt import asus_helper
from tuxvolt.hardware import Files, asus

SAFE_CURVE = [[40, 10], [50, 20], [60, 30], [70, 45], [80, 60], [90, 75], [100, 90], [105, 100]]


class AsusTest(unittest.TestCase):
    def setUp(self):
        self.fake = Fake("laptop")
        self.files = Files(self.fake.root)

    def ask(self, *words):
        return asus_helper.main([str(w) for w in words], root=self.fake.root)

    def test_only_an_asus_is_one(self):
        self.assertIsNone(asus.found(Files(Fake("desktop").root)))
        found = asus.found(self.files)
        self.assertEqual(sorted(found["settings"]), ["boot_sound", "dgpu_disable", "panel_overdrive"])
        self.assertEqual(sorted(found["fans"]), ["cpu", "gpu"])
        self.assertEqual([one["part"] for one in found["lights"]], ["keyboard", "back_light"])

    def test_settings(self):
        self.assertEqual(self.ask("setting", "panel_overdrive", 0), "ok")
        self.assertEqual(asus.settings(self.files)["panel_overdrive"]["value"], 0)
        self.assertEqual(self.ask("setting", "panel_overdrive", 7), "refused")
        self.assertEqual(self.ask("setting", "dgpu_disable", 1), "refused")  # only shown in this version
        self.assertEqual(self.ask("setting", "../../etc/passwd", 1), "refused")

    def test_curves(self):
        self.assertEqual(self.ask("curve", "cpu", ",".join(str(p[0]) for p in SAFE_CURVE), ",".join(str(p[1]) for p in SAFE_CURVE)), "ok")
        self.assertEqual(asus.fans(self.files)["cpu"], {"points": SAFE_CURVE, "own": True})
        self.assertEqual(self.ask("factory", "cpu"), "ok")
        self.assertFalse(asus.fans(self.files)["cpu"]["own"])
        self.assertEqual(self.ask("curve", "mid", "40,50,60,70,80,90,100,105", "10,20,30,45,60,75,90,100"), "refused")  # no such fan here

    def test_unsafe_curves(self):
        self.assertIsNone(asus.check_curve(SAFE_CURVE))
        self.assertEqual(asus.check_curve([[40, 10], [50, 20], [60, 30], [70, 35], [80, 35], [90, 75], [100, 90], [105, 100]]), "curve_too_slow")
        self.assertEqual(asus.check_curve([[40, 10], [50, 15], [60, 20], [70, 30], [80, 40], [90, 45], [100, 50], [105, 55]]), "curve_too_slow")
        self.assertEqual(asus.check_curve([SAFE_CURVE[1], SAFE_CURVE[0], *SAFE_CURVE[2:]]), "curve_temps")
        self.assertEqual(asus.check_curve(SAFE_CURVE[:3] + [[70, 25]] + SAFE_CURVE[4:]), "curve_speeds")
        self.assertEqual(asus.check_curve(SAFE_CURVE[:7]), "curve_shape")
        self.assertEqual(self.ask("curve", "cpu", "40,50,60,70,80,90,100,105", "0,0,0,0,10,75,90,100"), "refused")

    def test_charge_level(self):
        self.assertEqual(self.ask("charge", 60), "ok")
        self.assertEqual(self.files.number("/sys/class/power_supply/BAT0/charge_control_end_threshold"), 60)
        self.assertEqual(self.ask("charge", 50), "refused")
        self.assertEqual(asus_helper.main(["charge", "80"], root=Fake("desktop").root), "refused")

    def test_lights(self):
        effect, keep, apply = asus.light_packets("breathe", "ff2200", "fast", "0000ff")
        self.assertEqual(effect[:13], bytes([0x5D, 0xB3, 0, 1, 0xFF, 0x22, 0, 0xF5, 0, 0, 0, 0, 0xFF]))
        self.assertEqual((len(effect), keep[:2], apply[:2]), (64, b"\x5d\xb5", b"\x5d\xb4"))
        self.assertEqual(self.ask("light", "hidraw0", "static", "00ffaa", "slow"), "ok")
        with open(f"{self.fake.root}/dev/hidraw0", "rb") as file:
            self.assertEqual(file.read()[:7], bytes([0x5D, 0xB3, 0, 0, 0, 0xFF, 0xAA]))
        for wrong in (("hidraw9", "static", "00ffaa", "slow"), ("../hidraw0", "static", "00ffaa", "slow"), ("hidraw0", "laser", "00ffaa", "slow"), ("hidraw0", "static", "green", "slow")):
            self.assertEqual(self.ask("light", *wrong), "refused")


if __name__ == "__main__":
    unittest.main()
