import unittest

from tuxvolt import buttons


class ButtonsTest(unittest.TestCase):
    BASE = {"version": 1, "kind": "DeviceProfile", "name": "Theirs", "mapping": [{"name": "k", "source_event": {"gamepad": {"button": "Keyboard"}}, "target_events": [{"dbus": "ui_osk"}]}, {"name": "a", "source_event": {"gamepad": {"button": "South"}}, "target_events": []}]}

    def test_only_what_may_be_written(self):
        self.assertEqual(buttons.right({"A": ["pad:B"], "B": ["key:KeyNo"], "C": [], "X": [], "Y": ["pad:A"] * 5, "LT": "pad:A"}, buttons.KEYS), {"A": ["pad:B"], "X": []})
        self.assertEqual(buttons.right(None, buttons.KEYS), {})

    def test_the_rest_of_the_profile_stays(self):
        made = buttons.mixed(self.BASE, {"A": ["key:KeyLeftCtrl", "mouse:Left"]})
        self.assertEqual([one["name"] for one in made["mapping"]], ["k", "tuxvolt A"])
        self.assertEqual(made["mapping"][1]["target_events"], [{"keyboard": "KeyLeftCtrl"}, {"mouse": {"button": "Left"}}])
        self.assertEqual(buttons.mixed(made, {})["name"], "Theirs" + buttons.MARK)

    def test_a_trigger_is_moved_whole(self):
        made = buttons.mixed(self.BASE, {"LT": ["pad:RT"]})["mapping"][-2:]
        self.assertEqual([one["target_events"] for one in made], [[{"gamepad": {"trigger": {"name": "RightTrigger"}}}], [{"gamepad": {"button": "RightTrigger"}}]])


if __name__ == "__main__":
    unittest.main()
