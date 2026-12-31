import json
import unittest
from unittest import mock

from tuxvolt import update
from tuxvolt.update import newest_tag


class TestBuilds(unittest.TestCase):
    def test_the_newest_release_of_all_with_sums(self):
        listing = json.dumps([{"tag_name": "v0.1.93", "draft": False, "prerelease": True, "assets": [{"name": "SHA256SUMS"}]},
                              {"tag_name": "v0.2.0", "draft": True, "assets": [{"name": "SHA256SUMS"}]},
                              {"tag_name": "v0.1.95", "draft": False, "assets": []},
                              {"tag_name": "v0.1.1", "draft": False, "prerelease": False, "assets": [{"name": "SHA256SUMS"}]}])
        self.assertEqual(newest_tag(listing), "0.1.93")
        self.assertIsNone(newest_tag("[]"))


class InTheBackground(unittest.TestCase):
    def run_it(self, version, kind="home", window=False, on=True):
        config = mock.MagicMock()
        config.__getitem__.side_effect = {"updates": on, "told": ""}.__getitem__
        with mock.patch.object(update, "kind_of", return_value=kind), mock.patch.object(update, "look", return_value=(version, "f", "0")), \
                mock.patch.object(update, "package", return_value=("f", b"new")), mock.patch.object(update, "replace_home") as put, mock.patch("tuxvolt.rules.notify") as told:
            self.assertEqual(update.in_background(config, window), 0)
        return put.called, told.called

    def test_replaces_only_a_copy_of_the_home_folder_with_a_newer_one(self):
        self.assertEqual(self.run_it("999.0"), (True, False))
        self.assertEqual(self.run_it("0.0.1"), (False, False))
        self.assertEqual(self.run_it("999.0", kind="rpm"), (False, True))
        self.assertEqual(self.run_it("999.0", kind=None), (False, False))

    def test_leaves_it_to_the_open_window_and_to_the_choice_of_the_person(self):
        self.assertEqual(self.run_it("999.0", window=True), (False, False))
        self.assertEqual(self.run_it("999.0", on=False), (False, False))
