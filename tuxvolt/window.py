"""The window: a rail with the pages at the left, the page at the right."""
import math

import gi

gi.require_version("Gtk", "3.0")
from gi.repository import GLib, Gtk  # noqa: E402

from . import pages  # noqa: E402
from .board import Board  # noqa: E402
from .i18n import _  # noqa: E402

NARROW = 900
ORDER = ("board", "performance", "processes", "sensors", "controls", "computer", "settings")


def icon(cr, name, s):
    """Line drawings in a square of 20."""
    cr.scale(s / 20, s / 20)
    cr.set_line_width(1.7)
    cr.set_line_join(1)
    cr.set_line_cap(1)
    if name == "board":
        cr.rectangle(5.5, 5.5, 9, 9)
        for n in (7.5, 12.5):
            for a, b, c, d in ((n, 2, n, 5.5), (n, 14.5, n, 18), (2, n, 5.5, n), (14.5, n, 18, n)):
                cr.move_to(a, b)
                cr.line_to(c, d)
    elif name == "performance":
        for n, (x, y) in enumerate(((2, 12), (6, 12), (8.5, 4), (12, 16), (14.5, 9), (18, 9))):
            (cr.line_to if n else cr.move_to)(x, y)
    elif name == "processes":
        for y in (5, 10, 15):
            cr.move_to(3, y)
            cr.line_to(3.1, y)
            cr.move_to(7, y)
            cr.line_to(17, y)
    elif name == "sensors":
        cr.arc(8, 14, 3.4, -.9, 4)
        cr.line_to(5.8, 5)
        cr.arc(8, 5, 2.2, math.pi, 2 * math.pi)
        cr.line_to(10.2, 11.4)
        cr.move_to(14, 5)
        cr.line_to(17, 5)
        cr.move_to(14, 9)
        cr.line_to(17, 9)
    elif name == "controls":
        for x, y in ((4.5, 12), (10, 6), (15.5, 13)):
            cr.move_to(x, 2.5)
            cr.line_to(x, y - 2)
            cr.move_to(x, y + 2)
            cr.line_to(x, 17.5)
            cr.new_sub_path()
            cr.arc(x, y, 2, 0, 7)
    elif name == "computer":
        cr.rectangle(3, 4, 14, 9.5)
        cr.move_to(1.5, 16.5)
        cr.line_to(18.5, 16.5)
    else:
        cr.arc(10, 10, 2.7, 0, 7)
        for n in range(8):
            turn = n * math.pi / 4
            cr.move_to(10 + 5.4 * math.cos(turn), 10 + 5.4 * math.sin(turn))
            cr.line_to(10 + 7.9 * math.cos(turn), 10 + 7.9 * math.sin(turn))
    cr.stroke()


class Window(Gtk.ApplicationWindow):
    def __init__(self, app, controls):
        super().__init__(application=app, title="TuxVolt", icon_name=app.get_application_id())
        self.app, self.page = app, None
        self.set_default_size(*app.config["size"])
        self._stack = Gtk.Stack(transition_type=Gtk.StackTransitionType.CROSSFADE, transition_duration=140, hhomogeneous=False, vhomogeneous=False)
        self.pages = {"board": Gtk.ScrolledWindow(hscrollbar_policy=Gtk.PolicyType.NEVER), "performance": pages.Performance(app), "processes": pages.Processes(app), "sensors": pages.Sensors(app), "controls": pages.Controls(app, controls), "computer": pages.Computer(app), "settings": pages.Settings(app)}
        self.board = Board(app.sampler, app.look, app.config, self.open)
        self.pages["board"].add(self.board)
        for name, page in self.pages.items():
            self._stack.add_named(page, name)
        self._rail, self._buttons, self._words, group = pages.box(4, style="rail"), {}, [], None
        for name in ORDER:
            one = Gtk.RadioButton.new_from_widget(group)
            group = group or one
            one.set_mode(False)
            one.set_tooltip_text(_(name))
            one.get_accessible().set_name(_(name))
            sign, words = Gtk.DrawingArea(), pages.label(_(name))
            sign.set_size_request(20, 20)
            sign.set_valign(Gtk.Align.CENTER)
            sign.connect("draw", self._draw_icon, name, one)
            one.add(pages.box(13, True, sign, words))
            one.connect("toggled", lambda button, n=name: button.get_active() and self.show_page(n))
            self._rail.pack_start(one, False, False, 0)
            self._buttons[name] = one
            words.show()
            words.set_no_show_all(True)
            words.hide()  # _fit shows them when there is room: a window that starts large does not shrink by itself
            self._words.append(words)
        across = Gtk.Box()
        across.pack_start(self._rail, False, False, 0)
        across.pack_start(self._stack, True, True, 0)
        self.add(across)
        across.show_all()
        self.connect("size-allocate", lambda *_a: self._fit())
        self.connect("delete-event", lambda *_a: self._leave())
        self.connect("window-state-event", lambda _w, event: self._state(event.new_window_state))
        self.connect("key-press-event", self._key)
        app.sampler.heard.append(self._heard)
        self.show_page(app.config["page"] if app.config["page"] in self.pages else "board")

    def _draw_icon(self, area, cr, name, one):
        look = self.app.look
        cr.set_source_rgb(*(look.light if one.get_active() and not look.pale else look.silk if one.get_active() else look.muted))
        icon(cr, name, 20)

    def _fit(self):
        wide = self.get_allocated_width() >= NARROW
        if self._words[0].get_visible() != wide:
            GLib.idle_add(lambda: [one.set_visible(wide) for one in self._words] and False)

    def _state(self, state):
        """Nobody looks at a window that is put away: the readings stop."""
        self.app.sampler.rest() if state & 2 else self.app.sampler.start()  # 2: iconified

    def _key(self, _window, event):
        if event.state & 4 and 0x31 <= event.keyval < 0x31 + len(ORDER):  # Ctrl+1 to Ctrl+7
            self._buttons[ORDER[event.keyval - 0x31]].set_active(True)
            return True
        return False

    def show_page(self, name):
        if name == self.page:
            return
        had = self.pages.get(self.page)
        if hasattr(had, "hidden"):
            had.hidden()
        self.page = name
        self._stack.set_visible_child_name(name)
        self._buttons[name].set_active(True)
        self.app.config.change(page=name)
        if hasattr(self.pages[name], "shown"):
            self.pages[name].shown()

    def open(self, page):
        """From a touch on the board."""
        if page == "sensors":
            self._buttons[page].set_active(True)
        else:
            self._buttons["performance"].set_active(True)
            self.pages["performance"].open(page)

    def _heard(self, now):
        page = self.board if self.page == "board" else self.pages[self.page]
        page.heard(now)

    def restyle(self):
        self.board.refresh()
        self.queue_draw()

    def _leave(self):
        self.app.config.change(size=list(self.get_size()))
        return False
