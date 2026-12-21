"""The controllers of a Legion Go as they speak (report 0x04 of their own interface), with the buttons behind and the sensors of movement, which
no ordinary controller has. Runs apart, only while the test is open, because only root may read there; it reads and never writes.
One line of JSON for each change. `zero` on its input: the way it is held now is the new level. It ends when its input ends."""
import glob
import json
import math
import os
import select
import struct
import sys
import time

# the bits of each byte, from the lowest (InputPlumber, src/drivers/legion_go/hid_report.rs)
BITS = {18: ("RIGHT", "LEFT", "DOWN", "UP", "R3", "L3", "LR", "LL"), 19: ("RT_END", "RB", "LT_END", "LB", "Y", "X", "B", "A"),
        20: ("MENU", "VIEW", "M3", "M2", "M1", "Y3", "Y2", "Y1"), 21: ("", "", "", "", "", "", "", "WHEEL")}
TURN, PULL, STILL = .07 * math.pi / 180, .8, .8  # rad/s per unit; how much gravity corrects it; seconds to learn the drift


def find():
    for one in sorted(glob.glob("/sys/class/hidraw/hidraw*")):
        place = os.path.realpath(one + "/device")
        try:
            with open(place + "/uevent", encoding="ascii") as file:
                if "000017EF" not in file.read().upper():
                    continue
            with open(os.path.dirname(place) + "/bInterfaceNumber", encoding="ascii") as file:
                if file.read().strip() == "02":
                    return "/dev/" + os.path.basename(one)
        except OSError:
            pass
    return None


def sticks(four):
    return [0.0 if abs((v - 128) / 127) < .03 else round(max(-1, (v - 128) / 127), 3) for v in four]


def buttons(data):
    """{on: [names], axes: [lx, ly, rx, ry], lt, rt, touch: [x, y] or None, wheel} of one report."""
    on = [name for at, names in BITS.items() for bit, name in enumerate(names) if name and data[at] >> bit & 1]
    wheel = data[25] - 128 if data[25] else 0
    x, y = struct.unpack_from(">HH", data, 26)
    return {"on": on, "axes": sticks(data[14:18]), "lt": round(data[22] / 255, 3), "rt": round(data[23] / 255, 3), "touch": [round(min(1, x / 1000), 3), round(min(1, y / 1000), 3)] if x or y else None, "wheel": wheel - 128 if 64 <= wheel <= 127 else wheel}


class Level:
    """How it is held, from the gyroscope corrected by gravity (Mahony). Axes: x right, y into the screen, z up."""

    def __init__(self):
        self.zero()

    @property
    def turned(self):
        """How it is held, as a matrix of the body's axes: up and down are the real ones, from gravity; only the side it faces
        is taken from the moment of the zero. So it looks right however it lay when it was zeroed, even flat on a table."""
        u = self._up or [0, 0, 1]
        ahead = [0, 1, -u[1]]  # into the screen, and the more it lies on its back the more its top edge: what is ahead of the eyes
        along = sum(ahead[i] * u[i] for i in range(3))
        y = [ahead[i] - along * u[i] for i in range(3)]
        size = math.sqrt(sum(v * v for v in y)) or 1
        y = [v / size for v in y]
        x = [y[1] * u[2] - y[2] * u[1], y[2] * u[0] - y[0] * u[2], y[0] * u[1] - y[1] * u[0]]
        world = [x, y, u]  # the rows take the zeroed pose's axes to the room's: right, ahead, up
        return [[sum(world[i][k] * self._turned[k][j] for k in range(3)) for j in range(3)] for i in range(3)]

    def zero(self):
        self._turned, self._up, self._drift, self._still, self._since, self._near = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], None, [0.0] * 3, [], None, []
        self._rest = False

    def step(self, pull, turn, dt, now):
        self._since = self._since or now
        size = math.sqrt(sum(v * v for v in pull)) or 1
        if now - self._since < STILL:
            self._still.append(turn)
            self._up = [v / size for v in pull]
            return None
        if self._still:
            self._drift, self._still = [sum(one[i] for one in self._still) / len(self._still) for i in range(3)], []
        self._near = [*self._near, (now, pull, turn)]
        self._near = [one for one in self._near if now - one[0] < .5]
        spread = lambda n, at: max(one[n][at] for one in self._near) - min(one[n][at] for one in self._near)  # noqa: E731
        quiet = now - self._near[0][0] > .4 and all(spread(2, i) < 40 and spread(1, i) < 120 for i in range(3))
        moving = max(abs(turn[i] - self._drift[i]) for i in range(3)) > 30  # about 2 degrees a second: a hand, not the error
        self._rest = not moving and (self._rest or quiet)  # it rests from a quiet half second until a real turn: no going back and forth
        still = self._rest
        if still:  # at rest, whatever the gyroscope says is its own error, learned slowly, and the drawing does not move
            self._drift = [self._drift[i] * .97 + turn[i] * .03 for i in range(3)]
        r, w = self._turned, [0.0] * 3 if still else [(turn[i] - self._drift[i]) * TURN for i in range(3)]
        if abs(size / 4096 - 1) < .35:
            a, v = [one / size for one in pull], [sum(r[k][i] * self._up[k] for k in range(3)) for i in range(3)]
            w = [w[0] + PULL * (a[1] * v[2] - a[2] * v[1]), w[1] + PULL * (a[2] * v[0] - a[0] * v[2]), w[2] + PULL * (a[0] * v[1] - a[1] * v[0])]
        x, y, z = (one * dt for one in w)
        small = [[1, -z, y], [z, 1, -x], [-y, x, 1]]
        m = [[sum(r[i][k] * small[k][j] for k in range(3)) for j in range(3)] for i in range(3)]
        unit = lambda one: [v / (math.sqrt(sum(u * u for u in one)) or 1) for v in one]  # noqa: E731
        a = unit([m[i][0] for i in range(3)])
        along = sum(m[i][1] * a[i] for i in range(3))
        b = unit([m[i][1] - along * a[i] for i in range(3)])
        c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
        self._turned = r = [[a[i], b[i], c[i]] for i in range(3)]
        return [round(math.degrees(v), 1) for v in (math.atan2(r[1][2], r[2][2]), math.atan2(-r[0][2], r[2][2]), math.atan2(r[1][0], r[0][0]))]  # forward, to the side, around


def main():
    place = find()
    if not place:
        print('{"error": 1}', flush=True)
        return 1
    if sys.argv[1:] == ["--state"]:  # one look, for the first page: the charge of each side and the bytes that say how they are
        wire, until, seen = os.open(place, os.O_RDONLY), time.monotonic() + 2, []
        while time.monotonic() < until and len(seen) < 20:  # a few looks: one alone may be the instant of a change
            if select.select([wire], [], [], .5)[0]:
                data = os.read(wire, 64)
                if len(data) >= 60 and data[0] == 4 and data[2] == 0x74:
                    seen.append(bytes(data[3:14]))
        if not seen:
            return 1
        most = max(set(seen), key=seen.count)
        print(json.dumps({"left": most[2], "right": most[4], "bytes": list(most)}), flush=True)
        return 0
    wire, level, last, told, before, way = os.open(place, os.O_RDONLY), Level(), None, 0.0, None, []
    while True:
        ready, _w, _x = select.select([wire, sys.stdin], [], [], 5)
        if sys.stdin in ready:
            words = os.read(sys.stdin.fileno(), 100)
            if not words:
                return 0
            level.zero()
        if wire not in ready:
            continue
        try:
            data = os.read(wire, 64)
        except OSError:  # a side taken off or put back: the controller comes again under another name
            os.close(wire)
            wire = None
            while wire is None:
                time.sleep(.3)
                again = find()
                try:
                    wire = again and os.open(again, os.O_RDONLY) or None
                except OSError:
                    wire = None
            continue
        if len(data) < 60 or data[0] != 4 or data[2] != 0x74:
            continue
        now = time.monotonic()
        pull_x, pull_z, pull_y, turn_x, turn_z, turn_y = struct.unpack_from(">hhhhhh", data, 35)
        held = level.step((-pull_x, pull_y, pull_z), (-turn_x, turn_y, turn_z), min(.05, now - before) if before else .008, now)
        before = now
        if not way or way[-1] != data[14:18]:
            way = [*way[-31:], data[14:18]]  # where the sticks went between two messages: a fast turn would lose pieces of its circle
        if data[18:22] != (last or b"")[4:8] or data[14:30] != last and now - told > .015 or now - told > .04:
            last, told = data[14:30], now
            try:
                print(json.dumps({**buttons(data), "held": held, "turned": held and [round(v, 4) for row in level.turned for v in row], "state": {"left": data[5], "right": data[7], "bytes": list(data[3:14])}, "way": [sticks(one) for one in way]}, separators=(",", ":")), flush=True)
                way = []
            except BrokenPipeError:
                return 0


if __name__ == "__main__":
    sys.exit(main())
