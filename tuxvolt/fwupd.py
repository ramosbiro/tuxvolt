"""Firmware updates and the security of the firmware, read from fwupd (the service behind the LVFS). Nothing is installed
from here: the system's own software center or fwupdmgr does that."""
from gi.repository import Gio, GLib


def read():
    """{"security": "HSI:2", "devices": [{name, version, vendor, update}]} or None when fwupd is not there."""
    try:
        bus = Gio.bus_get_sync(Gio.BusType.SYSTEM, None)

        def call(method, arguments=None):
            return bus.call_sync("org.freedesktop.fwupd", "/", "org.freedesktop.fwupd", method, arguments, None, 0, 20000, None).unpack()[0]
        devices = call("GetDevices")
        security = bus.call_sync("org.freedesktop.fwupd", "/", "org.freedesktop.DBus.Properties", "Get", GLib.Variant("(ss)", ("org.freedesktop.fwupd", "HostSecurityId")), None, 0, 5000, None).unpack()[0]
    except GLib.Error:
        return None
    found = []
    for one in devices:
        if not one.get("Version") or not one.get("DeviceId"):
            continue
        update = None
        try:
            releases = call("GetUpgrades", GLib.Variant("(s)", (one["DeviceId"],)))
            update = releases[0].get("Version") if releases else None
        except GLib.Error:
            pass  # "no upgrades" comes as an error
        found.append({"name": one.get("Name", ""), "vendor": one.get("Vendor", ""), "version": one["Version"], "update": update})
    return {"security": (security or "").split(" ")[0], "devices": sorted(found, key=lambda d: (d["update"] is None, d["name"]))}
