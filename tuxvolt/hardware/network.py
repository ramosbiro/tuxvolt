"""Network: bytes per second of what is really connected."""
import re
import time

_VIRTUAL = re.compile(r"^(lo|veth|docker|br-|virbr|vnet|tap|podman|cni|flannel|cali|ifb|sit|ip6tnl|bond\d+\.)")


class Network:
    def __init__(self, files):
        self.files, self._before = files, {}

    def read(self):
        now, found, counts = time.monotonic(), [], {}
        for line in self.files.text("/proc/net/dev").splitlines()[2:]:
            name, _, rest = line.partition(":")
            name, words = name.strip(), rest.split()
            if _VIRTUAL.match(name) or len(words) < 9:
                continue
            base = f"/sys/class/net/{name}/"
            kind = "wifi" if self.files.exists(base + "wireless") or self.files.exists(base + "phy80211") else "tunnel" if re.match(r"tun|wg|ppp|tailscale", name) else "cable"
            down, up = int(words[0]), int(words[8])
            had = self._before.get(name, (down, up, now))
            counts[name] = down, up, now
            passed = now - had[2]
            speed = self.files.number(base + "speed")
            found.append({"name": name, "kind": kind, "up": self.files.text(base + "operstate") != "down", "speed": speed if speed and speed > 0 else None, "total_down": down, "total_up": up,
                          "received": max(0, (down - had[0]) / passed) if passed > 0 else 0.0, "sent": max(0, (up - had[1]) / passed) if passed > 0 else 0.0})
        self._before = counts
        return sorted(found, key=lambda one: (not one["up"], one["kind"] == "tunnel", -one["total_down"]))
