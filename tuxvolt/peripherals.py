"""Batteries of mice, keyboards, headsets and game controllers, read from UPower: the same list the desktop has."""
from gi.repository import Gio, GLib

# UPower Device.Type: 3 UPS... the ones that are things in the hand or on the head
KINDS = {5: "mouse", 6: "keyboard", 12: "gaming_input", 17: "headset", 18: "speakers", 19: "headphones", 25: "touchpad", 8: "phone", 9: "media_player", 10: "tablet", 11: "computer", 14: "pen"}


def read():
    """[{name, kind, level}] or [] when UPower is not there."""
    try:
        bus = Gio.bus_get_sync(Gio.BusType.SYSTEM, None)
        paths = bus.call_sync("org.freedesktop.UPower", "/org/freedesktop/UPower", "org.freedesktop.UPower", "EnumerateDevices", None, None, 0, 3000, None).unpack()[0]
    except GLib.Error:
        return []
    found = []
    for path in paths:
        try:
            every = bus.call_sync("org.freedesktop.UPower", path, "org.freedesktop.DBus.Properties", "GetAll", GLib.Variant("(s)", ("org.freedesktop.UPower.Device",)), None, 0, 3000, None).unpack()[0]
        except GLib.Error:
            continue
        if every.get("PowerSupply") or every.get("Type") not in KINDS or not every.get("IsPresent", True):
            continue
        found.append({"name": every.get("Model") or every.get("Vendor") or KINDS[every["Type"]], "kind": KINDS[every["Type"]], "level": round(every["Percentage"]) if every.get("Percentage") else None})
    return sorted(found, key=lambda one: one["name"])
