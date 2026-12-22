"""WebHID for pages that configure ASUS gear (ROG Gear Link), inside TuxVolt's own window.

WebKitGTK has no navigator.hid: the page gets one written here (HID_SHIM), and every call it makes comes to Python, which
talks to the device through /dev/hidraw, as Chrome does on Linux. Only ASUS devices (vendor 0x0b05) are ever offered, and
only to the ASUS pages this view is allowed to load. Reading and writing /dev/hidraw needs the udev rule TuxVolt installs
(data/70-tuxvolt-gear.rules, TAG+="uaccess"): the person at the computer, never root.
"""
import fcntl
import json
import os

from gi.repository import GLib

ASUS = 0x0B05
HOME = "https://gearlink.asus.com/"
ALLOWED = ("gearlink.asus.com", "dlcdnets.asus.com", "dlcdnwebimgs.asus.com", "rog.asus.com", "www.asus.com", "account.asus.com")


def _ioc(number, size):
    return 3 << 30 | size << 16 | ord("H") << 8 | number  # _IOC(_IOC_READ | _IOC_WRITE, 'H', number, size)


def collections(descriptor):
    """The top-level collections of a HID report descriptor, as WebHID tells them: usage page, usage and the report IDs of
    each kind. Only short items are read; long items are skipped."""
    out, page, usages, depth, report, i = [], 0, [], 0, 0, 0
    current = None
    while i < len(descriptor):
        head = descriptor[i]
        if head == 0xFE:  # long item
            i += 3 + (descriptor[i + 1] if i + 1 < len(descriptor) else 0)
            continue
        size = (0, 1, 2, 4)[head & 3]
        data = int.from_bytes(descriptor[i + 1:i + 1 + size], "little")
        kind, tag = head >> 2 & 3, head >> 4
        i += 1 + size
        if kind == 1:  # global
            if tag == 0:
                page = data
            elif tag == 8:
                report = data
        elif kind == 2:  # local
            if tag == 0:
                usages.append(data if size == 4 else page << 16 | data)
        elif kind == 0:  # main
            if tag == 0xA:  # collection
                if depth == 0:
                    usage = usages[0] if usages else page << 16
                    current = {"usagePage": usage >> 16, "usage": usage & 0xFFFF, "type": data, "children": [], "inputReports": [], "outputReports": [], "featureReports": []}
                    out.append(current)
                depth += 1
            elif tag == 0xC:  # end collection
                depth = max(0, depth - 1)
            elif current is not None and tag in (0x8, 0x9, 0xB):  # input, output, feature
                name = {0x8: "inputReports", 0x9: "outputReports", 0xB: "featureReports"}[tag]
                if not any(r["reportId"] == report for r in current[name]):
                    current[name].append({"reportId": report, "items": []})
            usages = []
    return out


def devices(sys="/sys/class/hidraw"):
    """The ASUS HID interfaces there are now: one per hidraw node, with what WebHID tells of each."""
    found = []
    try:
        names = sorted(os.listdir(sys))
    except OSError:
        return found
    for name in names:
        try:
            with open(os.path.join(sys, name, "device/uevent"), encoding="utf-8") as file:
                facts = dict(line.split("=", 1) for line in file.read().splitlines() if "=" in line)
            with open(os.path.join(sys, name, "device/report_descriptor"), "rb") as file:
                descriptor = file.read()
        except OSError:
            continue
        bus, vendor, product = (int(part, 16) for part in facts.get("HID_ID", "0:0:0").split(":"))
        if vendor != ASUS:
            continue
        found.append({"id": name, "vendorId": vendor, "productId": product, "productName": facts.get("HID_NAME", ""), "collections": collections(descriptor), "bus": bus})
    return found


class Bridge:
    """What the shim asks for, answered from /dev/hidraw. `say(js)` runs JavaScript in the page."""

    def __init__(self, say, dev="/dev"):
        self.say, self.dev, self.open = say, dev, {}

    def ask(self, message):
        call, args, ask = message.get("call"), message.get("args") or {}, message.get("id")
        try:
            result = getattr(self, "_" + call)(**args)
            self._answer(ask, result, None)
        except Exception as error:  # noqa: BLE001 -- every failure goes back to the page as a rejected promise
            self._answer(ask, None, f"{type(error).__name__}: {error}")

    def _answer(self, ask, result, error):
        self.say(f"window.__tuxhid && window.__tuxhid.answer({json.dumps(ask)}, {json.dumps(result)}, {json.dumps(error)})")

    def _list(self):
        return devices()

    def _open(self, id):
        if id in self.open:
            return True
        if not id.startswith("hidraw") or not any(one["id"] == id for one in devices()):
            raise PermissionError(id)
        fd = os.open(os.path.join(self.dev, id), os.O_RDWR | os.O_NONBLOCK | os.O_CLOEXEC)
        watch = GLib.io_add_watch(fd, GLib.PRIORITY_DEFAULT, GLib.IO_IN | GLib.IO_HUP | GLib.IO_ERR, self._heard, id)
        self.open[id] = (fd, watch, self._numbered(id))
        return True

    def _numbered(self, id):
        return any(r["reportId"] for one in devices() if one["id"] == id for c in one["collections"] for k in ("inputReports", "outputReports", "featureReports") for r in c[k])

    def _close(self, id):
        fd, watch, _n = self.open.pop(id, (None, None, None))
        if fd is not None:
            GLib.source_remove(watch)
            os.close(fd)
        return True

    def close_all(self):
        for id in list(self.open):
            self._close(id)

    def _heard(self, fd, _condition, id):
        try:
            data = os.read(fd, 4096)
        except BlockingIOError:
            return True
        except OSError:
            data = b""
        if not data:
            self.open.pop(id, None)
            os.close(fd)
            self.say(f"window.__tuxhid && window.__tuxhid.gone({json.dumps(id)})")
            return False
        numbered = self.open[id][2]
        report, body = (data[0], data[1:]) if numbered else (0, data)
        self.say(f"window.__tuxhid && window.__tuxhid.input({json.dumps(id)}, {report}, {json.dumps(list(body))})")
        return True

    def _send(self, id, report, data):
        os.write(self.open[id][0], bytes([report]) + bytes(data))
        return True

    def _set_feature(self, id, report, data):
        buffer = bytearray([report]) + bytearray(data)
        fcntl.ioctl(self.open[id][0], _ioc(0x06, len(buffer)), buffer)
        return True

    def _get_feature(self, id, report, size=64):
        buffer = bytearray([report]) + bytearray(size)
        fcntl.ioctl(self.open[id][0], _ioc(0x07, len(buffer)), buffer)
        return list(buffer[1:] if report else buffer)


# The page side: navigator.hid as Chrome has it, sending every call to TuxVolt (handler "tuxhid") and taking the answers.
HID_SHIM = r"""(() => {
  if (navigator.hid) return;
  const asks = new Map(); let next = 1;
  const call = (call, args = {}) => new Promise((ok, no) => { const id = next++; asks.set(id, { ok, no }); window.webkit.messageHandlers.tuxhid.postMessage({ id, call, args }); });
  const devices = new Map();
  class HIDDevice extends EventTarget {
    constructor(f) { super(); Object.assign(this, { vendorId: f.vendorId, productId: f.productId, productName: f.productName, collections: f.collections }); this._id = f.id; this.opened = false; this.oninputreport = null; }
    async open() { await call('open', { id: this._id }); this.opened = true; }
    async close() { await call('close', { id: this._id }); this.opened = false; }
    async forget() { await this.close(); }
    sendReport(report, data) { return call('send', { id: this._id, report, data: Array.from(new Uint8Array(data.buffer ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : data)) }).then(() => undefined); }
    sendFeatureReport(report, data) { return call('set_feature', { id: this._id, report, data: Array.from(new Uint8Array(data.buffer ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : data)) }).then(() => undefined); }
    async receiveFeatureReport(report) { const bytes = await call('get_feature', { id: this._id, report }); return new DataView(new Uint8Array([report, ...bytes]).buffer); }
  }
  const known = list => list.map(f => { if (!devices.has(f.id)) devices.set(f.id, new HIDDevice(f)); return devices.get(f.id); });
  const match = (d, filters) => !filters || !filters.length || filters.some(f => (f.vendorId == null || f.vendorId === d.vendorId) && (f.productId == null || f.productId === d.productId)
    && (f.usagePage == null || d.collections.some(c => c.usagePage === f.usagePage)) && (f.usage == null || d.collections.some(c => c.usage === f.usage)));
  const granted = new Set(JSON.parse(localStorage.getItem('__tuxhid') || '[]'));
  class HID extends EventTarget {
    async getDevices() { return known(await call('list')).filter(d => granted.has(`${d.vendorId}:${d.productId}`)); }
    async requestDevice({ filters } = {}) { const list = known(await call('list')).filter(d => match(d, filters)); list.forEach(d => granted.add(`${d.vendorId}:${d.productId}`)); localStorage.setItem('__tuxhid', JSON.stringify([...granted])); return list; }
  }
  const hid = new HID();
  Object.defineProperty(navigator, 'hid', { value: hid, configurable: false });
  window.__tuxhid = {
    answer(id, result, error) { const a = asks.get(id); if (!a) return; asks.delete(id); error ? a.no(new DOMException(error, 'NotAllowedError')) : a.ok(result); },
    input(id, report, bytes) { const d = devices.get(id); if (!d) return; const e = new Event('inputreport'); Object.assign(e, { device: d, reportId: report, data: new DataView(new Uint8Array(bytes).buffer) }); d.oninputreport?.(e); d.dispatchEvent(e); },
    gone(id) { const d = devices.get(id); if (!d) return; d.opened = false; const e = new Event('disconnect'); e.device = d; hid.dispatchEvent(e); hid.ondisconnect?.(e); },
  };
})();"""


def allowed(uri):
    """Whether the gear view may go there: the ASUS pages, nothing else (links elsewhere open in the browser)."""
    host = GLib.Uri.parse(uri, GLib.UriFlags.NONE).get_host() if uri.startswith("http") else ""
    return uri.startswith("about:") or (uri.startswith("https://") and any(host == one or host.endswith("." + one) for one in ALLOWED))

