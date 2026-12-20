"""The setup of the machine (BIOS) cannot be opened while the system runs: it is asked to open at the next start, through
logind, which checks who may do it. Nothing of the BIOS is written here."""
from gi.repository import Gio, GLib

PLACE = ("org.freedesktop.login1", "/org/freedesktop/login1", "org.freedesktop.login1.Manager")


def _call(method, words=None):
    return Gio.bus_get_sync(Gio.BusType.SYSTEM, None).call_sync(*PLACE, method, words, None, Gio.DBusCallFlags.ALLOW_INTERACTIVE_AUTHORIZATION, 30000, None).unpack()


def can():
    try:
        return _call("CanRebootToFirmwareSetup")[0] in ("yes", "challenge")
    except GLib.Error:
        return False


def go():
    """Restarts into it. When the restart is refused, the next start stays an ordinary one."""
    try:
        _call("SetRebootToFirmwareSetup", GLib.Variant("(b)", (True,)))
    except GLib.Error:
        return False
    try:
        _call("Reboot", GLib.Variant("(b)", (True,)))
        return True
    except GLib.Error:
        try:
            _call("SetRebootToFirmwareSetup", GLib.Variant("(b)", (False,)))
        except GLib.Error:
            pass
        return False
