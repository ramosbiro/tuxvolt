"""Automations: the energy profile follows the charger and the games, and a notice tells what changed.

They run in the window while it is open, or in `tuxvolt --background` (started with the session) when the person wants
them with the window closed. Only one of the two runs them: the background one owns a name on the session bus.

A rule acts only when what it asks for changes (the charger is plugged, a game opens or closes). In between, the person
may choose another profile by hand and the rule leaves it alone."""
import os
import re
import shutil
import sys

from gi.repository import Gio, GLib

from . import APP_ID
from .i18n import _

AGENT = APP_ID + ".Agent"
EVERY = 3  # seconds between looks
LAUNCHERS = re.compile(r"(?:^|/)(?:lutris-wrapper|legendary|gogdl|nile|umu-run|heroic)\b")


def plugged(files):
    """True on the charger, False on battery, None when there is no battery."""
    supplies = files.list("/sys/class/power_supply")
    if not any(files.text(f"/sys/class/power_supply/{one}/type") == "Battery" for one in supplies):
        return None
    return any(files.text(f"/sys/class/power_supply/{one}/type") in ("Mains", "USB", "USB_C") and files.number(f"/sys/class/power_supply/{one}/online") == 1 for one in supplies)


def game(files):
    """The name of a game running now, or None: Steam games (SteamLaunch AppId), Lutris, Heroic and umu."""
    for pid in files.list("/proc"):
        if not pid.isdigit():
            continue
        try:
            with open(files.path(f"/proc/{pid}/cmdline"), "rb") as file:
                words = file.read().decode("utf-8", "replace").split("\0")
        except OSError:
            continue
        line = " ".join(words)
        if "SteamLaunch" in words and re.search(r"AppId=\d+", line):
            folder = re.search(r"/steamapps/common/([^/]+)/", line)
            return folder.group(1) if folder else "Steam"
        if words and words[0].startswith("lutris-wrapper:"):
            return words[0].split(":", 1)[1].strip() or "Lutris"
        if LAUNCHERS.search(words[0] if words else ""):
            return "game"
    return None


def wanted(config, on_charger, playing):
    """The profile the rules ask for now, or "" when they ask nothing."""
    if playing and config["auto_game"]:
        return config["auto_game"]
    if on_charger is True:
        return config["auto_ac"]
    if on_charger is False:
        return config["auto_battery"]
    return ""


class Rules:
    def __init__(self, files, config, profile, panel=None):
        self._files, self._config, self._profile, self._panel = files, config, profile, panel
        self._asked, self._before, self._seen, self._game, self._plugged = None, None, None, None, None

    def _screen(self, on_charger):
        """The screen of the laptop: fastest on the charger, 60 Hz (or the slowest it has) on battery. Only when that changes."""
        if on_charger is None or on_charger == self._plugged or not self._config.get("auto_refresh"):
            self._plugged = on_charger
            return
        self._plugged = on_charger
        if self._panel is None:
            from .display import Panel
            self._panel = Panel()
        if self._panel.read():
            rates = self._panel.rates
            self._panel.set(max(rates) if on_charger else min((r for r in rates if r >= 60), default=min(rates)))

    def tick(self):
        self._screen(plugged(self._files))
        if not self._profile:
            return True
        playing = game(self._files) if self._config["auto_game"] else None
        if playing and not self._game:
            self._before = self._profile.value
        want = wanted(self._config, plugged(self._files), playing)
        if not want and self._game and not playing and self._before:  # the game closed and nothing else asks: back to before
            want = self._before
        self._game = playing
        if want and want != self._asked and want in self._profile.options:
            self._profile.set(want)
        self._asked = want or None
        now = self._profile.value
        if self._seen is not None and now != self._seen and self._config["auto_notify"]:
            notify(_("profile_now").format(_(now)) + (f" · {playing}" if playing and playing != "game" else ""))
        self._seen = now
        return True


def notify(body):
    """A notice of the desktop, which every desktop shows in its own style."""
    try:
        bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
        bus.call_sync("org.freedesktop.Notifications", "/org/freedesktop/Notifications", "org.freedesktop.Notifications", "Notify",
                      GLib.Variant("(susssasa{sv}i)", ("TuxVolt", 0, APP_ID, "TuxVolt", body, [], {"transient": GLib.Variant("b", True)}, 2500)), None, 0, 2000, None)
    except GLib.Error:
        pass


def agent_running(name=AGENT):
    try:
        bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
        return bus.call_sync("org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", "NameHasOwner", GLib.Variant("(s)", (name,)), None, 0, 1000, None).unpack()[0]
    except GLib.Error:
        return False


def command():
    """How to start TuxVolt again: the launcher when installed, else this same Python."""
    found = shutil.which("tuxvolt")
    return [found] if found else ["env", f"PYTHONPATH={os.path.dirname(os.path.dirname(os.path.abspath(__file__)))}", sys.executable, "-m", "tuxvolt"]


def autostart(on):
    """With the session, or not. Starts it now too, when it is not running."""
    path = os.path.join(GLib.get_user_config_dir(), "autostart", AGENT + ".desktop")
    if not on:
        try:
            os.remove(path)
        except OSError:
            pass
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as file:
        file.write(f"[Desktop Entry]\nType=Application\nName=TuxVolt\nComment={_('auto_background')}\nExec={' '.join(command())} --background\nIcon={APP_ID}\nNoDisplay=true\nX-GNOME-Autostart-enabled=true\n")
    if not agent_running():
        GLib.spawn_async([*command(), "--background"], flags=GLib.SpawnFlags.SEARCH_PATH)


def background():
    """tuxvolt --background: the rules without the window. Leaves when they are turned off in the window."""
    from . import controls
    from .config import Config
    from .hardware import Files
    from .update import keep
    loop, files = GLib.MainLoop(), Files()
    config = Config()
    born = os.stat(__file__).st_mtime
    keep(config)

    def updated():
        try:
            return os.stat(__file__).st_mtime != born
        except OSError:
            return False

    def owned(*_a):
        profile = controls.Profile(lambda: None)
        rules = Rules(files, config, profile)

        def tick():
            config.reload()
            if updated():  # TuxVolt was updated: again, with the new code
                os.execvp(command()[0], [*command(), "--background"])
            if not config["auto_background"]:
                loop.quit()
                return False
            return rules.tick()
        tick()
        GLib.timeout_add_seconds(EVERY, tick)

    Gio.bus_own_name(Gio.BusType.SESSION, AGENT, Gio.BusNameOwnerFlags.DO_NOT_QUEUE, None, owned, lambda *_a: loop.quit())
    GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, 15, loop.quit)
    loop.run()
    return 0
