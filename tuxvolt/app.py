"""Puts the window, the readings and the settings together."""
import sys

import gi

gi.require_version("Gdk", "3.0")
gi.require_version("Gtk", "3.0")
from gi.repository import Gdk, Gio, GLib, Gtk  # noqa: E402

from . import APP_ID, __version__, controls as system_controls, look  # noqa: E402
from .config import Config  # noqa: E402
from .hardware.nvidia import Nvidia  # noqa: E402
from .i18n import _  # noqa: E402
from .pages import link  # noqa: E402
from .sampler import Sampler  # noqa: E402
from .update import Updater  # noqa: E402
from .window import Window  # noqa: E402


class App(Gtk.Application):
    def __init__(self, root="/", nvidia=Nvidia, controls=system_controls.find):
        super().__init__(application_id=APP_ID)
        self._root, self._nvidia, self._controls, self.window = root, nvidia, controls, None
        self._again = False

    def do_startup(self):
        Gtk.Application.do_startup(self)
        Gtk.Settings.get_default().set_property("gtk-theme-name", "Adwaita")
        look.load_fonts()
        self.config = Config()
        self.sampler = Sampler(self._root, self.config["every"], self._nvidia)
        self.look, self._style = look.Look(self.config, self.sampler.machine), Gtk.CssProvider()
        Gtk.StyleContext.add_provider_for_screen(Gdk.Screen.get_default(), self._style, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)
        self._style.load_from_data(self.look.css().encode())
        self.updater = Updater(self.config, lambda: False, self._update_ready, self._restart)
        install = Gio.SimpleAction.new("update", None)
        install.connect("activate", lambda *_a: (self.withdraw_notification("update"), self.updater.install()))
        self.add_action(install)
        self.updater.start()
        self.config.change(version=__version__)
        GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, 15, self.quit)

    def do_activate(self):
        if not self.window:
            self.window = Window(self, self._controls(self.sampler.files, self._changed))
            self.sampler.start()
        self.window.present()

    def do_shutdown(self):
        if self.window:
            self.sampler.rest()
        self.updater.finish()
        Gtk.Application.do_shutdown(self)
        if self._again:
            GLib.spawn_async([sys.executable, *sys.orig_argv[1:]], flags=GLib.SpawnFlags.SEARCH_PATH)

    def _changed(self):
        if self.window and self.window.page == "controls":
            GLib.idle_add(lambda: self.window.pages["controls"].refresh() and False)

    def restyle(self, **values):
        self.config.change(**values)
        self.look.refresh()
        self._style.load_from_data(self.look.css().encode())
        self.window.restyle()

    def pace(self, every):
        self.config.change(every=every)
        self.sampler.rest()
        self.sampler.every = every
        GLib.timeout_add(150, lambda: self.sampler.start() and False)

    def _update_ready(self, version):
        note = Gio.Notification.new(f"TuxVolt {version}")
        note.set_body(_("update_ready").format(version))
        note.add_button(_("install"), "app.update")
        self.send_notification("update", note)

    def _restart(self):
        self._again = True
        self.quit()

    @staticmethod
    def open_link(address):
        link(address)
