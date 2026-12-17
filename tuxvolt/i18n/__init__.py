"""Interface texts. One JSON file per language."""
import functools
import json
import os

from gi.repository import GLib

_FOLDER = os.path.dirname(__file__)
_CLOSEST = {"zh_HK": "zh_TW", "zh_MO": "zh_TW", "zh": "zh_CN", "no": "nb", "nn": "nb", "sh": "hr", "bs": "hr"}


def available():
    return sorted(f[:-5] for f in os.listdir(_FOLDER) if f.endswith(".json"))


@functools.lru_cache(maxsize=1)
def language():
    for tag in GLib.get_language_names():  # e.g. pt_BR.UTF-8, pt_BR, pt, C
        for name in (tag, tag.split("_")[0]):
            name = _CLOSEST.get(name, name)
            if name in available():
                return name
    return "en"


@functools.lru_cache(maxsize=1)
def _texts():
    texts = {}
    for name in ("en", language()):
        with open(os.path.join(_FOLDER, name + ".json"), encoding="utf-8") as file:
            texts.update(json.load(file))
    return texts


def _(key):
    return _texts().get(key, key)


def number(value, digits=0):
    """1.5 is written 1,5 in most languages."""
    text = f"{value:.{digits}f}"
    return text if language().split("_")[0] in ("en", "zh", "ja", "ko", "th", "he", "hi", "ms") else text.replace(".", ",")
