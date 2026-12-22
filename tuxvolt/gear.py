"""The gear plugged into the computer: ASUS keyboards, mice, headsets and controllers, by USB, their receivers or Bluetooth.

Models TuxVolt knows (MODELS) get their own drawing and page; any other ASUS device is still listed, by the name it gives.
Bluetooth comes from BlueZ (the service the desktop uses), with the battery when the device reports it. Only reading.
"""
import os

# (vendor, product) -> (model, kind, name, link); USB IDs as read from the devices themselves
USB = {(0x0B05, 0x1C7D): ("falchion-ace-75-he", "keyboard", "ROG Falchion Ace 75 HE", "USB"),
       (0x0B05, 0x1C7E): ("falchion-ace-75-he", "keyboard", "ROG Falchion Ace 75 HE", "USB"),
       (0x0B05, 0x1977): ("spatha-x", "mouse", "ROG Spatha X", "USB"),
       (0x0B05, 0x1979): ("spatha-x", "mouse", "ROG Spatha X", "2.4 GHz")}
# Bluetooth names -> (model, kind)
BLUETOOTH = {"ROG CETRA TRUE WIRELESS": ("cetra-tw", "earbuds"), "ROG KUNAI 3 GAMEPAD": ("kunai-3", "gamepad")}
SKIP = {0x1A30, 0x18C6, 0x19B6, 0x1866, 0x1869, 0x1854}  # the machine's own: the Z13 cover and the built-in keyboards (asus.py, machine.py)


def _text(path):
    try:
        with open(path, encoding="utf-8", errors="replace") as file:
            return file.read().strip()
    except OSError:
        return ""


def usb(root="/"):
    """ASUS gear on USB, one entry per device (a mouse seen by its cable and its receiver is two links of one)."""
    found, base = {}, os.path.join(root, "sys/bus/usb/devices")
    try:
        names = sorted(os.listdir(base))
    except OSError:
        return []
    for name in names:
        vendor, product = _text(os.path.join(base, name, "idVendor")), _text(os.path.join(base, name, "idProduct"))
        if not vendor or not product or ":" in name:
            continue
        key = (int(vendor, 16), int(product, 16))
        if key[0] != 0x0B05 or key[1] in SKIP:
            continue
        model, kind, label, link = USB.get(key, (None, "other", _text(os.path.join(base, name, "product")) or f"ASUS {product}", "USB"))
        one = found.setdefault(model or f"usb:{product}", {"model": model, "kind": kind, "name": label, "links": [], "battery": None})
        if link not in one["links"]:
            one["links"].append(link)
    return list(found.values())


def bluetooth():
    """Connected Bluetooth gear from BlueZ: ROG models by name, with the battery BlueZ knows (Battery1)."""
    try:
        from gi.repository import Gio, GLib
        bus = Gio.bus_get_sync(Gio.BusType.SYSTEM, None)
        objects = bus.call_sync("org.bluez", "/", "org.freedesktop.DBus.ObjectManager", "GetManagedObjects", None, None, Gio.DBusCallFlags.NONE, 1500, None).unpack()[0]
    except Exception:  # noqa: BLE001 -- no Bluetooth service: nothing to list
        return []
    found = []
    for _path, faces in objects.items():
        device = faces.get("org.bluez.Device1")
        if not device or not device.get("Connected"):
            continue
        name = device.get("Alias") or device.get("Name") or ""
        model, kind = BLUETOOTH.get(name.upper(), (None, None))
        if not model and not name.upper().startswith(("ROG", "ASUS", "TUF")):
            continue
        battery = faces.get("org.bluez.Battery1", {}).get("Percentage")
        found.append({"model": model, "kind": kind or "other", "name": name, "links": ["Bluetooth"], "battery": battery})
    return found


def find(root="/"):
    return [*usb(root), *(bluetooth() if root == "/" else [])]
