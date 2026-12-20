import unittest

from tuxvolt.pad import ABS, KEY, Pad


def one():
    return {"spans": {0: (-32768, 32767), 1: (-32768, 32767), 3: (-32768, 32767), 4: (-32768, 32767), 2: (0, 255), 5: (0, 255)}, "buttons": [0] * 16, "axes": [0, 0, 0, 0]}


class Note(unittest.TestCase):
    def test_south_is_button_zero(self):
        p = one()
        self.assertTrue(Pad.note(p, KEY, 0x130, 1))
        self.assertEqual(p["buttons"][0], 1)

    def test_the_hat_is_the_cross(self):
        p = one()
        self.assertTrue(Pad.note(p, ABS, 17, 1))
        self.assertEqual(p["buttons"][13], 1)

    def test_a_stick_to_the_end_is_one(self):
        p = one()
        self.assertFalse(Pad.note(p, ABS, 0, 32767))
        self.assertEqual(p["axes"][0], 1)

    def test_a_trigger_is_a_button(self):
        p = one()
        Pad.note(p, ABS, 5, 255)
        self.assertEqual(p["buttons"][7], 1)


if __name__ == "__main__":
    unittest.main()
