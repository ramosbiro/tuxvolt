"""The computer drawn as a circuit board: each chip is a part that is really there, and the current in the traces runs as
fast as that part works.

It is made of three layers, to be light on the computer it measures: the board, painted once; the readings, painted when
they change; and what moves, the only thing painted at each frame, and only where it is."""
import math
import time

import cairo
import gi

gi.require_version("Gtk", "3.0")
from gi.repository import Gtk  # noqa: E402

from .i18n import _, number  # noqa: E402
from .look import degrees, disk_size, mix, rounded, size, text  # noqa: E402

FRAME, GLIDE = 1 / 25, .36      # seconds between two frames, and for a reading to settle
CONDENSED = "Saira Condensed"


class Part:
    """A chip on the board. `place` is x, y, width, height; `page` is what a touch on it opens."""

    def __init__(self, kind, key, page):
        self.kind, self.key, self.page, self.place, self.turn, self.shown, self.plate = kind, key, page, (0, 0, 0, 0), 0.0, {}, None

    def near(self, name, wanted, share):
        """Numbers glide to their new value instead of jumping."""
        had = self.shown.get(name, wanted)
        self.shown[name] = had + (wanted - had) * share if abs(wanted - had) > .05 else wanted
        return self.shown[name]


def wires(a, b, count=3, gap=8):
    """Traces from the side of one chip to the side of another, the way boards have them: straight, with corners cut at 45 degrees."""
    (ax, ay, aw, ah), (bx, by, bw, bh) = a, b
    across = ay < by + bh and by < ay + ah  # side by side; otherwise one is below the other
    if not across:
        (ax, ay, aw, ah), (bx, by, bw, bh) = (ay, ax, ah, aw), (by, bx, bh, bw)
    start, end = (ax + aw, bx) if ax + aw <= bx else (ax, bx + bw)
    way, room, half = 1 if end > start else -1, abs(end - start), count * gap / 2 + 22

    def inside(value, low, long):
        return min(max(value, low + min(half, long / 2)), low + long - min(half, long / 2))
    y0 = inside(by + bh / 2, ay, ah)  # as near as possible to where it goes
    y1 = inside(y0, by, bh)
    y0 = inside(y1 + (ay + ah / 2 - y1) * .5, ay, ah) if abs(y1 - y0) < 1 else y0
    if abs(y1 - y0) > room - 12:
        y1 = y0 + math.copysign(room - 12, y1 - y0)
    paths = []
    for n in range(count):
        shift = (n - (count - 1) / 2) * gap
        first, second = y0 + shift, y1 + shift
        bend = abs(second - first)
        turn = start + way * (room - bend) / 2 - (shift * .41 if (second > first) == (way > 0) else -shift * .41) * (bend > 1)
        points = [(start, first), (turn, first), (turn + way * bend, second), (end, second)]
        paths.append(points if across else [(y, x) for x, y in points])
    return paths


class Board(Gtk.DrawingArea):
    def __init__(self, sampler, look, config, opened):
        super().__init__(can_focus=True)
        self.sampler, self.look, self.config, self._opened = sampler, look, config, opened
        self.parts, self._still, self._shown, self._last, self._settled, self._flow, self._ways, self._over, self._names = [], None, None, time.monotonic(), 0.0, {}, {}, None, ()
        self.add_events(0x4 | 0x100 | 0x200 | 0x2000 | 0x400000)  # moves, presses, leaving and touch
        self.connect("draw", self._draw)
        self.connect("size-allocate", lambda *_a: self._arrange())
        self.connect("motion-notify-event", lambda _w, event: self._hover(event.x, event.y))
        self.connect("leave-notify-event", lambda *_a: self._hover(-1, -1))
        self.connect("button-release-event", lambda _w, event: self._touch(event.x, event.y))
        self.add_tick_callback(self._tick)
        self.get_accessible().set_name(_("board"))
        self.refresh()

    # ---- what there is ---------------------------------------------------

    def _wanted(self):
        now, keys = self.sampler.now, [("cpu", "cpu")]
        keys += [("gpu", one["card"]) for one in now["graphics"][:2]]
        keys.append(("memory", "memory"))
        keys += [("disk", one["name"]) for one in sorted(now["disks"], key=lambda one: (one["room"] is None, ("nvme", "ssd", "hdd", "flash", "usb").index(one["kind"]), -one["size"]))[:3]]
        keys += [("fans", "fans")] if now["fans"] else []
        keys += [("battery", "battery")] if now["battery"] else []
        keys += [("net", one["name"]) for one in now["network"][:1]]
        return keys

    def refresh(self):
        """A part came or went, or the colors changed."""
        pages = {"cpu": "cpu", "memory": "memory", "battery": "battery", "fans": "sensors"}
        keys = self._wanted()
        had = {(part.kind, part.key): part for part in self.parts}
        self.parts = [had.get(one) or Part(*one, pages.get(one[0]) or f"{'gpu' if one[0] == 'gpu' else 'disk' if one[0] == 'disk' else 'net'}.{one[1]}") for one in keys]
        self._names = keys
        self._arrange()

    def heard(self, _now):
        if self._wanted() != self._names:
            self.refresh()
        self._settled = time.monotonic() + GLIDE if self._moves() else 0.0
        self._shown = None
        self.queue_draw()

    def _of(self, kind):
        return [part for part in self.parts if part.kind == kind]

    def _arrange(self):
        self._still, self._ways = None, {}
        width, height = self.get_allocated_width(), self.get_allocated_height()
        if width < 50 or not self.parts:
            return
        cpu, gpus, memory, disks = self._of("cpu")[0], self._of("gpu"), self._of("memory")[0], self._of("disk")
        below = self._of("fans") + self._of("battery") + self._of("net")
        if width < 640:  # a phone-like window: one under the other
            edge, y = 22, 24
            wide = width - 2 * edge
            for part, tall in [(cpu, min(wide, 300)), *((one, 150) for one in gpus), (memory, 92), *((one, 84) for one in disks), *((one, 100) for one in below)]:
                part.place = edge, y, wide, tall
                y += tall + 30
            self.set_size_request(-1, int(y))
            self.queue_draw()
            return
        self.set_size_request(-1, 470)
        edge, foot = max(24, width * .03), min(130, height * .2)
        top, room = edge, height - 2 * edge - foot - 46
        side = min(width * .31, room * .96, 440)
        cpu.place = width * .5 - side / 2, top + (room - side) / 2, side, side
        gap = max(48, width * .055)
        left, right = cpu.place[0] - gap - edge, width - edge - (cpu.place[0] + side + gap)
        pile = [memory, *disks]
        head = 52  # the name of the computer
        slot = min((room - head) / len(pile), 150)
        start = top + max(head, (room - slot * len(pile)) / 2)
        for n, part in enumerate(pile):
            tall = min(slot - 22, 112 if part.kind == "memory" else 96)
            part.place = edge, start + n * slot + (slot - tall) / 2, left, tall
        others, below = (gpus, below) if gpus else (self._of("net"), [one for one in below if one.kind != "net"])
        slot = room / max(1, len(others))
        for n, part in enumerate(others):
            tall = min(slot - 26, 270 if n == 0 and len(others) == 1 else 200)
            part.place = width - edge - right, top + n * slot + (slot - tall) / 2, right, tall
        wide = (width - 2 * edge - 34 * (len(below) - 1)) / max(1, len(below))
        for n, part in enumerate(below):
            part.place = edge + n * (wide + 34), height - edge - foot, wide, foot
        self.queue_draw()

    # ---- moving ----------------------------------------------------------

    def _moves(self):
        return self.config["motion"] and Gtk.Settings.get_default().get_property("gtk-enable-animations")

    def _tick(self, *_a):
        now = time.monotonic()
        if not self.get_mapped() or not self._moves() or now - self._last < FRAME:
            return True
        if now < self._settled + FRAME:
            self._shown = None
            self.queue_draw()
        elif self._still:
            for area in self._moving():
                self.queue_draw_area(*area)
        return True

    def _moving(self):
        """Where something moves by itself, as rectangles."""
        for part in self.parts[1:]:
            points = [point for path in self._paths(part) for point in path]
            left, top = min(x for x, _y in points) - 4, min(y for _x, y in points) - 4
            yield int(left), int(top), int(max(x for x, _y in points) - left) + 5, int(max(y for _x, y in points) - top) + 5
            if part.kind == "fans":
                for _label, _speed, cx, cy, radius, _room in self._fans(part):
                    yield int(cx - radius) - 1, int(cy - radius) - 1, int(2 * radius) + 3, int(2 * radius) + 3
            elif part.kind == "disk" and part.plate:
                cx, cy, radius = part.plate
                yield int(cx - radius) - 1, int(cy - radius) - 1, int(2 * radius) + 3, int(2 * radius) + 3

    def _hover(self, x, y):
        over = next((part for part in self.parts if part.place[0] <= x <= part.place[0] + part.place[2] and part.place[1] <= y <= part.place[1] + part.place[3]), None)
        if over is not self._over:
            self._over = over
            window = self.get_window()
            if window:
                window.set_cursor(None if not over else __import__("gi.repository.Gdk", fromlist=["Gdk"]).Cursor.new_from_name(self.get_display(), "pointer"))
            self.queue_draw()

    def _touch(self, x, y):
        self._hover(x, y)
        if self._over:
            self._opened(self._over.page)

    def _loads(self, part):
        """(how much it works from 0 to 1, its temperature)."""
        now = self.sampler.now
        if part.kind == "cpu":
            return now["cpu"]["load"] / 100, now["cpu"]["temperature"]
        if part.kind == "memory":
            return .12 + now["cpu"]["load"] / 160, None
        if part.kind == "gpu":
            one = self._find("graphics", "card", part.key)
            return ((one["load"] or 0) / 100, one["temperature"]) if one else (0, None)
        if part.kind == "disk":
            one = self._find("disks", "name", part.key)
            return (one["load"] / 100, one["temperature"]) if one else (0, None)
        if part.kind == "net":
            one = self._find("network", "name", part.key)
            return min(1, math.log10(1 + (one["received"] + one["sent"]) / 1e4) / 4) if one else 0, None
        if part.kind == "battery":
            one = now["battery"]
            return (min(1, (one["watts"] or 0) / 60) if one else 0), None
        return min(1, max([speed for _l, speed in now["fans"]] or [0]) / 5000), None

    def _find(self, group, key, value):
        return next((one for one in self.sampler.now[group] if one[key] == value), None)

    # ---- painting --------------------------------------------------------

    def _draw(self, _widget, cr):
        now = time.monotonic()
        passed, self._last = min(.2, now - self._last), now
        width, height, scale = self.get_allocated_width(), self.get_allocated_height(), self.get_scale_factor()
        def layer():
            made = cr.get_target().create_similar_image(cairo.Format.RGB24, width * scale, height * scale)
            made.set_device_scale(scale, scale)
            return made, cairo.Context(made)
        if not self._still:
            self._still, brush = layer()
            self._paint_still(brush, width, height)
            self._shown = None
        if not self._shown:
            glide = 1 - math.exp(-passed * 12) if self._moves() and now < self._settled else 1.0
            self._shown, brush = layer()
            brush.set_source_surface(self._still, 0, 0)
            brush.paint()
            for part in self.parts:
                brush.save()
                getattr(self, "_live_" + part.kind)(brush, part, *part.place, glide)
                brush.restore()
        cr.set_source_surface(self._shown, 0, 0)
        cr.paint()
        for part in self.parts[1:]:
            self._current(cr, part, passed)
            if part.kind == "fans":
                self._turn_fans(cr, part, passed)
            elif part.kind == "disk" and part.plate:
                self._turn_plate(cr, part, passed)
        if self._over:
            x, y, w, h = self._over.place
            rounded(cr, x - 5, y - 5, w + 10, h + 10, 14)
            cr.set_source_rgba(*self.look.light, .9)
            cr.set_line_width(2)
            cr.stroke()

    def _paths(self, part):
        if part in self._ways:
            return self._ways[part]
        to = self.parts[0] if self.get_allocated_width() >= 640 else self.parts[self.parts.index(part) - 1]  # in a pile, each to the one above
        self._ways[part] = wires(part.place, to.place, 2 if part.kind in ("fans", "battery", "net") else 4)
        return self._ways[part]

    def _trace(self, cr, path):
        cr.move_to(*path[0])
        for point in path[1:]:
            cr.line_to(*point)

    def _current(self, cr, part, passed):
        load, heat = self._loads(part)
        load = part.near("flow", 100 * load, .12) / 100
        self._flow[part.key] = flow = (self._flow.get(part.key, 0) + passed * (14 + 260 * load)) % 10000
        cr.set_line_width(3)
        cr.set_line_join(cairo.LineJoin.ROUND)
        cr.set_line_cap(cairo.LineCap.ROUND)
        color = self.look.heat(heat)
        for n, path in enumerate(self._paths(part)):
            away = part.kind in ("memory", "disk", "net") and n % 2
            dash = 10 + 34 * load
            cr.set_dash([dash, 92 - 40 * load], (flow if away else -flow) + n * 31)
            cr.set_source_rgba(*color, .35 + .65 * min(1, load * 1.6))
            self._trace(cr, path)
            cr.stroke()
        cr.set_dash([])

    def _paint_still(self, cr, width, height):
        look = self.look
        cr.set_source_rgb(*look.board)
        cr.paint()
        # the plating that fills what is empty: thin diagonal lines, barely there
        cr.set_source_rgba(*look.trace, .28)
        cr.set_line_width(1)
        for x in range(-height, width, 14):
            cr.move_to(x, height)
            cr.line_to(x + height, 0)
        cr.stroke()
        cr.set_line_join(cairo.LineJoin.ROUND)
        for part in self.parts[1:]:
            for path in self._paths(part):
                cr.set_line_width(9)
                cr.set_source_rgb(*look.board)
                self._trace(cr, path)
                cr.stroke()
                cr.set_line_width(3)
                cr.set_source_rgb(*look.trace)
                self._trace(cr, path)
                cr.stroke()
        if width >= 640:  # printed on the board, as makers do
            machine, system = self.sampler.machine, self.sampler.machine.system()
            edge, cpu = max(24, width * .03), self.parts[0].place
            room = (cpu[0] if cpu[1] < edge + 62 else self._of("gpu")[0].place[0] if self._of("gpu") else width) - edge - 20
            text(cr, machine.name or system["host"], edge, edge + 10, 21, look.silk, "Saira Expanded", width=room)
            text(cr, "  ".join(one for one in (system["system"], system["kernel"].split("-")[0]) if one), edge, edge + 35, 14, look.muted, width=room)
        for part in self.parts:
            x, y, w, h = part.place
            for grow in (14, 8, 3):  # the shadow on the board
                rounded(cr, x - grow / 2, y - grow / 2 + 5, w + grow, h + grow, 12 + grow / 2)
                cr.set_source_rgba(0, 0, 0, .10 if look.pale else .16)
                cr.fill()
            getattr(self, "_still_" + part.kind, self._still_chip)(cr, part, x, y, w, h)

    def _pins(self, cr, x, y, w, h, sides="lrtb", step=13, long=9):
        cr.set_source_rgb(*mix((.78, .80, .80), self.look.board, .12))
        if "l" in sides or "r" in sides:
            count = int((h - 28) / step)
            for n in range(count):
                at = y + (h - (count - 1) * step) / 2 + n * step - 2.5
                if "l" in sides:
                    cr.rectangle(x - long, at, long + 2, 5)
                if "r" in sides:
                    cr.rectangle(x + w - 2, at, long + 2, 5)
        if "t" in sides or "b" in sides:
            count = int((w - 28) / step)
            for n in range(count):
                at = x + (w - (count - 1) * step) / 2 + n * step - 2.5
                if "t" in sides:
                    cr.rectangle(at, y - long, 5, long + 2)
                if "b" in sides:
                    cr.rectangle(at, y + h - 2, 5, long + 2)
        cr.fill()

    def _body(self, cr, x, y, w, h, radius=9, dot=True):
        rounded(cr, x, y, w, h, radius)
        cr.set_source_rgb(*self.look.chip)
        cr.fill_preserve()
        shine = cairo.LinearGradient(0, y, 0, y + h)
        shine.add_color_stop_rgba(0, 1, 1, 1, .10)
        shine.add_color_stop_rgba(.3, 1, 1, 1, .02)
        shine.add_color_stop_rgba(1, 0, 0, 0, .12)
        cr.set_source(shine)
        cr.fill()
        if dot:
            cr.arc(x + 13, y + 13, 3.5, 0, 7)
            cr.set_source_rgba(1, 1, 1, .16)
            cr.fill()

    def _still_chip(self, cr, _part, x, y, w, h):
        self._pins(cr, x, y, w, h)
        self._body(cr, x, y, w, h)

    def _still_memory(self, cr, _part, x, y, w, h):
        self._body(cr, x, y, w, h, 5, dot=False)
        cr.set_source_rgb(.83, .66, .33)  # the gold of the contacts
        at, step = x + 12, 7
        while at < x + w - 14:
            if not x + w * .56 < at < x + w * .56 + 12:
                cr.rectangle(at, y + h - 9, 4.5, 9)
            at += step
        cr.fill()

    def _still_disk(self, cr, part, x, y, w, h):
        one = self._find("disks", "name", part.key)
        self._body(cr, x, y, w, h, 5 if one and one["kind"] == "nvme" else 9, dot=False)
        if one and one["kind"] == "nvme":
            cr.set_source_rgb(.83, .66, .33)
            for n in range(int((h - 16) / 7)):
                cr.rectangle(x + w - 8, y + 8 + n * 7, 8, 4.5)
            cr.fill()

    def _still_fans(self, cr, _part, x, y, w, h):
        self._body(cr, x, y, w, h, 9, dot=False)

    _still_battery = _still_fans

    def _still_net(self, cr, _part, x, y, w, h):
        self._pins(cr, x, y, w, h, "b")
        self._body(cr, x, y, w, h, 9, dot=False)

    # ---- what moves, part by part ----------------------------------------

    def _live_cpu(self, cr, part, x, y, w, h, glide):
        look, now, cpu = self.look, self.sampler.now["cpu"], self.sampler.cpu
        load, heat = part.near("load", now["load"], glide), now["temperature"]
        color, unit = look.heat(heat), min(w, h) / 320
        glow = cairo.RadialGradient(x + w / 2, y + h / 2, 10, x + w / 2, y + h / 2, w * .75)
        glow.add_color_stop_rgba(0, *color, .05 + .16 * load / 100)
        glow.add_color_stop_rgba(1, *color, 0)
        cr.save()
        rounded(cr, x, y, w, h, 9)
        cr.clip()
        cr.set_source(glow)
        cr.paint()
        cr.restore()
        text(cr, cpu.name or _("processor"), x + 28 * unit, y + 27 * unit, 15 * unit, look.on_chip_muted, width=w - 50 * unit)
        wide = text(cr, f"{load:.0f}", x + 24 * unit, y + 88 * unit, 96 * unit, look.on_chip, CONDENSED)
        text(cr, "%", x + 30 * unit + wide, y + 104 * unit, 36 * unit, look.on_chip_muted, CONDENSED)
        right = x + w - 24 * unit
        if heat is not None:
            text(cr, degrees(heat, self.config["fahrenheit"]), right, y + 76 * unit, 34 * unit, look.warm(heat), CONDENSED, 1)
        if now["clock"]:
            text(cr, f"{number(now['clock'], 2)} GHz", right, y + 110 * unit, 20 * unit, look.on_chip_muted, CONDENSED, 1)
        # one cell for each thread; the small cores have small cells
        threads, top, room = now["threads"], y + 146 * unit, h - 170 * unit
        rows = 1 if len(threads) <= 10 else 2 if len(threads) <= 36 else 4
        each = math.ceil(len(threads) / rows)
        step, tall = (w - 48 * unit) / each, (room - (rows - 1) * 9 * unit) / rows
        for n, one in enumerate(threads):
            shown = part.near(n, one, glide) / 100
            cx, cy = x + 24 * unit + (n % each) * step, top + (n // each) * (tall + 9 * unit)
            small = n in cpu.efficient
            broad = max(2, step - max(2, 5 * unit)) * (.66 if small else 1)
            rounded(cr, cx, cy, broad, tall, 3)
            cr.set_source_rgba(1, 1, 1, .07)
            cr.fill()
            high = max(2, tall * shown)
            rounded(cr, cx, cy + tall - high, broad, high, 3)
            cr.set_source_rgba(*color, .45 + .55 * shown)
            cr.fill()

    def _live_gpu(self, cr, part, x, y, w, h, glide):
        look, one = self.look, self._find("graphics", "card", part.key)
        if not one:
            return
        unit = min(1.15, max(.62, min(w / 270, h / 190)))
        text(cr, one["name"] or _("graphics"), x + 24, y + 22 * unit, 14 * unit + 1, look.on_chip_muted, width=w - 40)
        if one["state"] == "asleep" or one["load"] is None:
            words = {"asleep": "asleep", "resting": "resting"}.get(one["state"], "no_reading")
            text(cr, _(words), x + 22, y + h / 2 - 4, 30 * unit, look.on_chip, CONDENSED, width=w - 40)
            if words != "no_reading":
                text(cr, _(words + "_note"), x + 22, y + h / 2 + 24 * unit, 14 * unit, look.on_chip_muted, width=w - 40)
            return
        load, heat = part.near("load", one["load"], glide), one["temperature"]
        color = look.heat(heat, 65, 90)
        wide = text(cr, f"{load:.0f}", x + 22, y + 66 * unit, 64 * unit, look.on_chip, CONDENSED)
        text(cr, "%", x + 27 + wide, y + 77 * unit, 26 * unit, look.on_chip_muted, CONDENSED)
        right = x + w - 20
        if heat is not None:
            text(cr, degrees(heat, self.config["fahrenheit"]), right, y + 57 * unit, 25 * unit, look.warm(heat), CONDENSED, 1)
        facts = [f"{number(one['watts'], 0)} W" if one["watts"] else "", f"{number(one['clock'], 2)} GHz" if one["clock"] else ""]
        text(cr, "  ".join(fact for fact in facts if fact), right, y + 82 * unit, 16 * unit, look.on_chip_muted, CONDENSED, 1)
        bar = y + 108 * unit
        self._bar(cr, x + 22, bar, w - 42, 9, load / 100, color)
        if one["memory"] and h > 120:
            # its own memory: the chips around it, full or empty
            share, top = part.near("memory", 100 * one["memory_used"] / one["memory"], glide) / 100, bar + 28 * unit
            text(cr, _("video_memory"), x + 22, top, 14 * unit, look.on_chip_muted)
            text(cr, f"{size(one['memory_used'])} / {size(one['memory'], 0)}", right, top, 15 * unit, look.on_chip, CONDENSED, 1)
            self._cells(cr, x + 22, top + 15 * unit, w - 42, max(12, min(34, y + h - top - 15 * unit - 18)), 8, share, look.light)

    def _live_memory(self, cr, part, x, y, w, h, glide):
        look, now = self.look, self.sampler.now["memory"]
        share = part.near("load", now["load"], glide) / 100
        text(cr, _("memory"), x + 14, y + 18, 14, look.on_chip_muted)
        text(cr, f"{size(now['used'])} / {size(now['total'], 0)}", x + w - 14, y + 18, 16, look.on_chip, CONDENSED, 1)
        self._cells(cr, x + 14, y + 34, w - 28, h - 34 - 18, 8, share, look.heat(100 * share, 80, 98))

    def _cells(self, cr, x, y, w, h, count, share, color):
        step = w / count
        for n in range(count):
            full = min(1, max(0, share * count - n))
            rounded(cr, x + n * step, y, step - 5, h, 3)
            cr.set_source_rgba(1, 1, 1, .07)
            cr.fill()
            if full > .02:
                rounded(cr, x + n * step, y, (step - 5) * full, h, 3)
                cr.set_source_rgba(*color, .85)
                cr.fill()

    def _bar(self, cr, x, y, w, h, share, color):
        rounded(cr, x, y, w, h, h / 2)
        cr.set_source_rgba(1, 1, 1, .09)
        cr.fill()
        if share > .005:
            rounded(cr, x, y, max(h, w * min(1, share)), h, h / 2)
            cr.set_source_rgb(*color)
            cr.fill()

    def _live_disk(self, cr, part, x, y, w, h, glide):
        look, one = self.look, self._find("disks", "name", part.key)
        if not one:
            return
        left, right = x + 14, x + w - (20 if one["kind"] == "nvme" else 14)
        if one["kind"] == "hdd":
            radius = min(h / 2 - 12, 34)
            part.plate = x + 12 + radius, y + h / 2, radius
            left = x + 2 * radius + 26
        heat = one["temperature"]
        wide = text(cr, degrees(heat, self.config["fahrenheit"]), right, y + 19, 16, look.warm(heat, 55, 75), CONDENSED, 1) if heat is not None else 0
        text(cr, one["model"], left, y + 19, 14, look.on_chip_muted, width=right - left - wide - 8)
        quick = h > 68
        middle = y + h * .5 + 1
        if quick:
            text(cr, f"↓ {size(one['read'])}/s", left, middle, 16, look.on_chip, CONDENSED)
            text(cr, f"↑ {size(one['write'])}/s", right, middle, 16, look.on_chip, CONDENSED, 1)
        if one["room"]:
            share = part.near("full", 100 * one["used"] / one["room"], glide) / 100
            self._bar(cr, left, y + h - 18, right - left, 6, share, look.heat(100 * share, 85, 98))
        else:
            text(cr, disk_size(one["size"]), left, y + h - 16, 13, look.on_chip_muted)

    def _turn_plate(self, cr, part, passed):
        """The plate of a hard disk turns faster when it has work."""
        (cx, cy, radius), one = part.plate, self._find("disks", "name", part.key)
        part.turn += passed * (2 + 9 * (one["load"] if one else 0) / 100)
        cr.arc(cx, cy, radius, 0, 7)
        cr.set_source_rgb(*mix(self.look.chip, (1, 1, 1), .2))
        cr.fill()
        cr.set_line_width(1.5)
        cr.set_source_rgba(1, 1, 1, .25)
        for n in range(3):
            cr.arc(cx, cy, radius * (.45 + .2 * n), part.turn + n, part.turn + n + 1.6)
            cr.stroke()
        cr.arc(cx, cy, 5, 0, 7)
        cr.set_source_rgb(*self.look.light)
        cr.fill()

    def _fans(self, part):
        """[(label, speed, middle x, middle y, radius, room for the letters)] of the fans that fit."""
        (x, y, w, h), fans = part.place, self.sampler.now["fans"]
        shown = fans[:max(1, min(4, int(w / 118)))]
        step = w / max(1, len(shown))
        radius = min(h / 2 - 14, 46, (step - 28) * .26)
        return [(label, speed, x + n * step + 14 + radius, y + h / 2, radius, step - 2 * radius - 30) for n, (label, speed) in enumerate(shown)]

    def _live_fans(self, cr, part, _x, _y, _w, _h, _glide):
        look = self.look
        for label, speed, cx, cy, radius, room in self._fans(part):
            cr.arc(cx, cy, radius, 0, 7)
            cr.set_source_rgba(1, 1, 1, .06)
            cr.fill()
            if room > 44:
                text(cr, f"{speed:.0f}", cx + radius + 11, cy - 10, min(27, room * .42), look.on_chip, CONDENSED)
                text(cr, fan_name(label) if room > 70 else "rpm", cx + radius + 11, cy + 15, 14, look.on_chip_muted, width=room)

    def _turn_fans(self, cr, part, passed):
        look = self.look
        for n, (_label, speed, cx, cy, radius, _room) in enumerate(self._fans(part)):
            part.shown["turn", n] = turn = part.shown.get(("turn", n), n * .7) + passed * min(11, speed / 330)  # slower than real: the eye would see it stand still
            cr.save()
            cr.translate(cx, cy)
            cr.rotate(turn)
            for _blade in range(7):
                cr.rotate(2 * math.pi / 7)
                cr.move_to(radius * .24, 0)
                cr.curve_to(radius * .5, -radius * .42, radius * .86, -radius * .36, radius * .93, -radius * .04)
                cr.curve_to(radius * .7, -radius * .02, radius * .5, radius * .12, radius * .24, radius * .1)
                cr.close_path()
            cr.set_source_rgba(*(look.light if speed else look.on_chip_muted), .85 if speed else .4)
            cr.fill()
            cr.restore()
            cr.arc(cx, cy, radius * .26, 0, 7)
            cr.set_source_rgb(*mix(look.chip, (1, 1, 1), .22))
            cr.fill()

    def _live_battery(self, cr, part, x, y, w, h, glide):
        look, now = self.look, self.sampler.now["battery"]
        if not now:
            return
        share = part.near("level", now["level"] or 0, glide) / 100
        wide, tall = min(w * .42, 150), min(h - 36, 58)
        left, top = x + 18, y + (h - tall) / 2
        rounded(cr, left, top, wide, tall, 8)
        cr.set_source_rgba(1, 1, 1, .28)
        cr.set_line_width(2.5)
        cr.stroke()
        rounded(cr, left + wide + 3, top + tall * .3, 5, tall * .4, 2)
        cr.fill()
        color = look.hot if share < .15 and now["state"] == "discharging" else look.light
        cells = 6
        step = (wide - 10) / cells
        for n in range(cells):
            full = min(1, max(0, share * cells - n))
            if now["state"] == "charging" and n == int(share * cells):
                full = .35 + .5 * (int(time.monotonic()) % 2)
            rounded(cr, left + 6 + n * step, top + 6, step - 3, tall - 12, 3)
            cr.set_source_rgba(*color, .10 + .85 * full)
            cr.fill()
        at = left + wide + 24
        text(cr, f"{share * 100:.0f}%", at, y + h / 2 - 12, 30, look.on_chip, CONDENSED)
        words = _({"discharging": "on_battery", "charging": "charging", "full": "full"}.get(now["state"], "plugged"))
        if now["watts"] and now["watts"] > .5:
            words = f"{number(now['watts'], 1)} W  {words}"
        text(cr, words, at, y + h / 2 + 16, 14, look.on_chip_muted, width=x + w - at - 12)

    def _live_net(self, cr, part, x, y, w, h, _glide):
        look, one = self.look, self._find("network", "name", part.key)
        if not one:
            return
        text(cr, f"{_({'wifi': 'wifi', 'tunnel': 'tunnel'}.get(one['kind'], 'cable'))}  {one['name']}", x + 18, y + 20, 14, look.on_chip_muted, width=w - 36)
        half = (w - 36) / 2
        for n, (sign, key) in enumerate((("↓", "received"), ("↑", "sent"))):
            text(cr, f"{sign} {size(one[key])}/s", x + 18 + n * half, y + h / 2 + 2, min(26, half / 5), look.on_chip, CONDENSED, width=half - 6)
            text(cr, _(key), x + 18 + n * half, y + h / 2 + 26, 13, look.on_chip_muted, width=half - 6)


def fan_name(label):
    """cpu_fan is a fan for the processor."""
    words = label.lower()
    return _("processor") if "cpu" in words else _("graphics") if "gpu" in words else _("fan") + " " + label if label.startswith("#") else label.replace("_", " ") or _("fan")
