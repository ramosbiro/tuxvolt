import json
import unittest

from tuxvolt.update import newest_tag


class TestBuilds(unittest.TestCase):
    def test_the_newest_release_of_all_with_sums(self):
        listing = json.dumps([{"tag_name": "v0.1.93", "draft": False, "prerelease": True, "assets": [{"name": "SHA256SUMS"}]},
                              {"tag_name": "v0.2.0", "draft": True, "assets": [{"name": "SHA256SUMS"}]},
                              {"tag_name": "v0.1.95", "draft": False, "assets": []},
                              {"tag_name": "v0.1.1", "draft": False, "prerelease": False, "assets": [{"name": "SHA256SUMS"}]}])
        self.assertEqual(newest_tag(listing), "0.1.93")
        self.assertIsNone(newest_tag("[]"))
