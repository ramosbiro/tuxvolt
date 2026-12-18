"""Handheld Daemon (HHD), which owns the power limits, fans and lights of handhelds on Bazzite and other systems.
TuxVolt asks it through its local HTTP API instead of writing the same files: one owner per thing.

HHD describes its own settings (a tree of containers, modes, numbers, choices), so the window shows exactly what HHD
offers on this machine, with the same limits. Only the sections below are shown."""
import json
import os
import urllib.error
import urllib.request

SECTIONS = ("tdp",)
PORT = 5335


def _token():
    try:
        with open(os.path.expanduser("~/.config/hhd/token"), encoding="utf-8") as file:
            return file.read().strip()
    except OSError:
        return None


def _ask(path, body=None, port=PORT):
    token = _token()
    request = urllib.request.Request(f"http://127.0.0.1:{port}/api/v1/{path}", data=json.dumps(body).encode() if body is not None else None, method="POST" if body is not None else "GET")
    request.add_header("Content-Type", "application/json")
    if token:
        request.add_header("Authorization", f"Bearer {token}")
    with urllib.request.urlopen(request, timeout=8) as answer:  # local only: 127.0.0.1
        return json.load(answer)


def read():
    """{"tree": {section: settings}, "state": {section: values}} or None when HHD does not answer."""
    try:
        tree, state = _ask("settings"), _ask("state")
    except (OSError, ValueError, urllib.error.URLError):
        return None
    tree = {name: tree[name] for name in SECTIONS if isinstance(tree.get(name), dict)}
    return {"tree": tree, "state": {name: state.get(name, {}) for name in tree}} if tree else None


def find(tree, path):
    """The setting at "tdp.lenovo.tdp", walking containers and modes as HHD names them, or None."""
    words, node = path.split("."), {"type": "container", "children": tree}
    for word in words:
        if not isinstance(node, dict):
            return None
        if node.get("type") == "container":
            node = node.get("children", {}).get(word)
        elif node.get("type") == "mode":
            node = {"type": "mode-value", "options": list(node.get("modes", {}))} if word == "mode" else node.get("modes", {}).get(word)
        else:
            return None
    return node


def check(setting, value):
    """Whether HHD would take this value for this setting, before asking it."""
    kind = setting.get("type") if setting else None
    if kind == "bool" or kind == "action":
        return isinstance(value, bool)
    if kind in ("multiple", "mode-value"):
        return value in (setting["options"] if kind == "mode-value" else setting.get("options", {}))
    if kind == "discrete":
        return value in setting.get("options", [])
    if kind in ("int", "float"):
        return isinstance(value, (int, float)) and not isinstance(value, bool) and (setting.get("min") is None or value >= setting["min"]) and (setting.get("max") is None or value <= setting["max"])
    return False


def change(path, value):
    """Asks HHD; answers the new state of the sections, or None."""
    try:
        state = _ask("state", {path: value})
    except (OSError, ValueError, urllib.error.URLError):
        return None
    return {name: state.get(name, {}) for name in SECTIONS}
