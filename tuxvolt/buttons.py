"""What each button of the controller does: another button, a key, a click, up to four of them together, or nothing. InputPlumber does
the work: here its profile is read, the changes are added to it, and it is handed back. Nothing of the system is written, and when it
starts again it is as it was: a small service of the person (`tuxvolt --buttons`) puts the changes back, also after Steam's overlay
loads its own profile."""
import json
import os
import subprocess
import sys
import threading
import time

from gi.repository import Gio, GLib

try:
    import yaml
except ImportError:
    yaml = None

BUS, PLACE, KIND = "org.shadowblip.InputPlumber", "/org/shadowblip/InputPlumber/CompositeDevice0", "org.shadowblip.Input.CompositeDevice"
MARK, OURS = " + TuxVolt", "tuxvolt "
PAD = {"A": "South", "B": "East", "X": "West", "Y": "North", "UP": "DPadUp", "DOWN": "DPadDown", "LEFT": "DPadLeft", "RIGHT": "DPadRight", "LB": "LeftBumper", "RB": "RightBumper", "LT": "LeftTrigger", "RT": "RightTrigger",
       "L3": "LeftStick", "R3": "RightStick", "VIEW": "Select", "MENU": "Start", "LL": "Guide", "LR": "QuickAccess", "Y1": "LeftPaddle1", "Y2": "LeftPaddle2", "Y3": "RightPaddle1", "M3": "RightPaddle2", "M2": "RightPaddle3"}
PULLS = ("LT", "RT")
KEYS = [*(f"Key{one}" for one in "ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890"), *(f"KeyF{n}" for n in range(1, 13)), "KeyEnter", "KeyEsc", "KeySpace", "KeyTab", "KeyBackspace", "KeyDelete", "KeyInsert", "KeyHome", "KeyEnd", "KeyPageUp", "KeyPageDown",
        "KeyUp", "KeyDown", "KeyLeft", "KeyRight", "KeyLeftCtrl", "KeyLeftShift", "KeyLeftAlt", "KeyLeftMeta", "KeyVolumeUp", "KeyVolumeDown", "KeyMute", "KeyPlayPause", "KeyNextSong", "KeyPreviousSong"]
MOUSE = ["Left", "Right", "Middle", "WheelUp", "WheelDown"]
MOST = 4
FILE = os.path.join(GLib.get_user_config_dir(), "tuxvolt", "buttons.json")
UNIT = os.path.join(GLib.get_user_config_dir(), "systemd", "user", "tuxvolt-buttons.service")


def known():
    """The keys this InputPlumber has: it says them in its own schema."""
    try:
        with open("/usr/share/inputplumber/schema/device_profile_v1.json", encoding="utf-8") as file:
            have = set(json.load(file)["definitions"]["Event"]["properties"]["keyboard"]["enum"])
        return [one for one in KEYS if one in have]
    except (OSError, ValueError, KeyError):
        return []


def right(changes, keys):
    """Only what may be written: {button: [pad:X | key:X | mouse:X]}; an empty list is a button that does nothing."""
    allowed = {*(f"pad:{one}" for one in PAD if one != "M2"), *(f"key:{one}" for one in keys), *(f"mouse:{one}" for one in MOUSE)}
    return {name: does for name, does in changes.items() if name in PAD and isinstance(does, list) and len(does) <= MOST and all(one in allowed for one in does)} if isinstance(changes, dict) else {}


def event(does):
    kind, name = does.split(":", 1)
    if kind == "key":
        return {"keyboard": name}
    if kind == "mouse":
        return {"mouse": {"button": name}}
    return {"gamepad": {"trigger": {"name": PAD[name]}} if name in PULLS else {"button": PAD[name]}}


def source(entry):
    """(kind, name) of the button an entry of a profile is about, or None."""
    pad = (entry.get("source_event") or {}).get("gamepad") or {}
    return ("button", pad["button"]) if "button" in pad else ("trigger", pad["trigger"].get("name")) if "trigger" in pad else None


def mixed(profile, changes):
    """The profile with the changes in the place of what it said of the same buttons."""
    ours = []
    for name, does in changes.items():
        if name in PULLS:  # it speaks twice: how far it is, and the click at the end
            ours += [{"name": OURS + name, "source_event": {"gamepad": {"trigger": {"name": PAD[name], "deadzone": .3}}}, "target_events": [event(one) for one in does]},
                     {"name": OURS + name + " end", "source_event": {"gamepad": {"button": PAD[name]}}, "target_events": [{"gamepad": {"button": PAD[one[4:]]}} for one in does if one[4:] in PULLS]}]
        else:
            ours.append({"name": OURS + name, "source_event": {"gamepad": {"button": PAD[name]}}, "target_events": [event(one) for one in does]})
    taken = {source(one) for one in ours}
    return {**profile, "name": profile.get("name", "").removesuffix(MARK) + MARK, "mapping": [one for one in profile.get("mapping") or [] if source(one) not in taken] + ours}


class Plumber:
    """InputPlumber on the system bus."""

    def __init__(self):
        self.bus = Gio.bus_get_sync(Gio.BusType.SYSTEM, None)

    def call(self, method, words=None, kind=KIND):
        answer = self.bus.call_sync(BUS, PLACE, kind, method, words, None, Gio.DBusCallFlags.NO_AUTO_START, 4000, None).unpack()
        return answer[0] if answer else None

    def get(self, name):
        return self.call("Get", GLib.Variant("(ss)", (KIND, name)), "org.freedesktop.DBus.Properties")

    def changed(self):
        return str(self.get("ProfileName")).endswith(MARK)

    def apply(self, kept):
        """Put the changes on what is loaded now. What was there first is remembered, to go back to it."""
        if not self.changed():
            kept["base"], kept["path"] = self.call("GetProfileYaml"), self.get("ProfilePath")
        base = yaml.safe_load(kept.get("base") or "") or {"version": 1, "kind": "DeviceProfile", "name": "Default", "mapping": []}
        if kept["changes"]:
            self.call("LoadProfileFromYaml", GLib.Variant("(s)", (yaml.safe_dump(mixed(base, kept["changes"]), sort_keys=False),)))
        elif self.changed():
            if kept.get("path") and os.path.exists(kept["path"]):
                self.call("LoadProfilePath", GLib.Variant("(s)", (kept["path"],)))
            else:
                self.call("LoadProfileFromYaml", GLib.Variant("(s)", (kept["base"],)))


def load():
    try:
        with open(FILE, encoding="utf-8") as file:
            kept = json.load(file)
        return {**kept, "changes": right(kept.get("changes"), KEYS)}
    except (OSError, ValueError, AttributeError):
        return {"changes": {}}


def save(kept):
    os.makedirs(os.path.dirname(FILE), exist_ok=True)
    with open(FILE + ".new", "w", encoding="utf-8") as file:
        json.dump(kept, file, indent=1)
    os.replace(FILE + ".new", FILE)


def serve(on):
    """The service that puts them back, only while there is something to put back."""
    run = lambda *words: subprocess.run(["systemctl", "--user", *words], capture_output=True, check=False)  # noqa: E731
    if not on:
        if os.path.exists(UNIT):
            run("disable", "--now", os.path.basename(UNIT))
            os.remove(UNIT)
            run("daemon-reload")
        return
    words = (f"[Unit]\nDescription=TuxVolt: what the buttons of the controller do\n\n[Service]\nEnvironment=PYTHONPATH={os.path.dirname(os.path.dirname(os.path.abspath(__file__)))}\n"
             f"UnsetEnvironment=LD_PRELOAD\nExecStart={sys.executable} -m tuxvolt --buttons\nRestart=on-failure\nRestartSec=10\n\n[Install]\nWantedBy=default.target\n")
    old = None
    if os.path.exists(UNIT):
        with open(UNIT, encoding="utf-8") as file:
            old = file.read()
    if old != words:
        os.makedirs(os.path.dirname(UNIT), exist_ok=True)
        with open(UNIT, "w", encoding="utf-8") as file:
            file.write(words)
        run("daemon-reload")
    run("enable", "--now", os.path.basename(UNIT))


class Buttons:
    """The control of the page. set({"key": button, "does": [..]}), {"key": button, "does": None} as it came, {"all": None} everything as it came."""
    id, kind, slow = "buttons", "buttons", True

    def __init__(self):
        self._plumber, self._lock, self._keys, self._kept = Plumber(), threading.Lock(), known(), load()
        self._have = self._plumber.get("Capabilities")

    @property
    def value(self):
        have = [name for name, theirs in PAD.items() if f"Gamepad:Button:{theirs}" in self._have or name in PULLS and f"Gamepad:Trigger:{theirs}" in self._have]
        return {"buttons": have, "changes": self._kept["changes"], "keys": self._keys, "mouse": MOUSE, "most": MOST}

    def set(self, asked):
        with self._lock:
            kept = load()
            before = dict(kept["changes"])
            if "all" in asked:
                kept["changes"] = {}
            elif asked.get("key") in PAD:
                kept["changes"].pop(asked["key"], None)
                if asked.get("does") is not None:
                    new = right({asked["key"]: asked["does"]}, self._keys)
                    if not new:
                        return False
                    kept["changes"].update(new)
            try:
                self._plumber.apply(kept)
                time.sleep(.3)
                worked = self._plumber.changed() == bool(kept["changes"])
            except (GLib.Error, yaml.YAMLError):
                worked = False
            if not worked:  # as it was
                kept["changes"] = before
                try:
                    self._plumber.apply(kept)
                except GLib.Error:
                    pass
                return False
            save(kept)
            self._kept = kept
            serve(bool(kept["changes"]))
            return True


def find():
    """The control, where InputPlumber takes care of a controller; nothing anywhere else."""
    try:
        return [Buttons()] if yaml else []
    except GLib.Error:
        return []


def watch():
    """tuxvolt --buttons: whenever another profile is loaded, or the controller comes back, the changes go on top of it."""
    loop, plumber, done = GLib.MainLoop(), Plumber(), []

    def again():
        done[:] = [one for one in done if time.monotonic() - one < 60]
        kept = load()
        if not kept["changes"]:
            loop.quit()
            return False
        try:
            if not plumber.changed() and len(done) < 12:  # never a tug of war with another program
                done.append(time.monotonic())
                plumber.apply(kept)
                save(kept)
        except (GLib.Error, yaml.YAMLError):
            pass  # no controller now: the next look finds it
        return True
    plumber.bus.signal_subscribe(BUS, "org.freedesktop.DBus.Properties", "PropertiesChanged", PLACE, None, Gio.DBusSignalFlags.NONE, lambda *what: "ProfileName" in what[5].unpack()[1] and GLib.timeout_add(400, lambda: again() and False))
    GLib.timeout_add_seconds(15, again)
    again()
    GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, 15, loop.quit)
    loop.run()
    return 0
