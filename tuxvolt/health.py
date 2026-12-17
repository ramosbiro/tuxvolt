"""How worn the disks are, from UDisks2 (the service the file manager uses): no password, nothing written."""
from gi.repository import Gio, GLib


def disks():
    """{block name (nvme0n1, sda): {worn %, hours, warning, healthy}}; {} when UDisks2 is not there."""
    try:
        bus = Gio.bus_get_sync(Gio.BusType.SYSTEM, None)
        objects = bus.call_sync("org.freedesktop.UDisks2", "/org/freedesktop/UDisks2", "org.freedesktop.DBus.ObjectManager", "GetManagedObjects", None, None, 0, 5000, None).unpack()[0]
    except GLib.Error:
        return {}
    found = {}
    for path, parts in objects.items():
        block = parts.get("org.freedesktop.UDisks2.Block")
        if not block or block.get("PartitionTable") is None and "org.freedesktop.UDisks2.Partition" in parts:
            continue
        drive = objects.get(block.get("Drive"), {})
        name = bytes(block.get("Device", b"")).rstrip(b"\0").decode(errors="replace").removeprefix("/dev/")
        nvme, ata = drive.get("org.freedesktop.UDisks2.NVMe.Controller"), drive.get("org.freedesktop.UDisks2.Drive.Ata")
        if nvme and nvme.get("SmartUpdated"):
            found[name] = {"worn": nvme.get("SmartPercentUsed"), "hours": nvme.get("SmartPowerOnHours"), "warning": bool(nvme.get("SmartCriticalWarning")), "healthy": not nvme.get("SmartCriticalWarning")}
        elif ata and ata.get("SmartEnabled") and ata.get("SmartUpdated"):
            found[name] = {"worn": None, "hours": (ata.get("SmartPowerOnSeconds") or 0) // 3600 or None, "warning": bool(ata.get("SmartFailing")), "healthy": not ata.get("SmartFailing")}
    return found
