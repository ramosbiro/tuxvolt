import unittest

from tuxvolt.touch import Touch


class Root:
    def __init__(self, value):
        self.value = value

    def get(self):
        return self.value

    def set(self, value):
        self.value = value


class TouchTest(unittest.TestCase):
    def test_fingers_only_while_in_use(self):
        root = Root(1)
        touch = Touch(root)
        touch.start()
        self.assertEqual(root.value, 4)
        root.value = 2  # Steam changed it meanwhile
        touch._keep()
        self.assertEqual(root.value, 4)
        touch.rest()
        self.assertEqual(root.value, 2)

    def test_no_game_mode(self):
        root = Root(None)
        touch = Touch(root)
        touch.start()
        touch.rest()
        self.assertIsNone(root.value)
