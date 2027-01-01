PREFIX  ?= /usr/local
DESTDIR ?=
DATADIR  = $(PREFIX)/share
ID       = io.github.ramosbiro.TuxVolt
VERSION := $(shell sed -n 's/^__version__ = "\(.*\)"/\1/p' tuxvolt/__init__.py)
APP      = $(DESTDIR)$(DATADIR)/tuxvolt/tuxvolt
PYTHON  ?= /usr/bin/python3
UDEVDIR ?= /usr/lib/udev/rules.d

.PHONY: site check install install-user uninstall-user deb rpm dist clean

check:
	LANGUAGE=en LC_ALL=C.UTF-8 $(PYTHON) -m unittest discover -s tests

install:
	install -d $(APP)/hardware $(APP)/i18n $(APP)/web/vendor $(DESTDIR)$(PREFIX)/bin
	install -m644 tuxvolt/*.py tuxvolt/*.svg $(APP)/
	-git describe --always --dirty 2>/dev/null > $(APP)/commit
	install -m644 tuxvolt/hardware/*.py $(APP)/hardware/
	install -m644 tuxvolt/i18n/*.py tuxvolt/i18n/*.json $(APP)/i18n/
	install -m644 tuxvolt/web/*.html tuxvolt/web/*.css tuxvolt/web/*.js tuxvolt/web/*.woff2 tuxvolt/web/*.txt $(APP)/web/
	install -m644 tuxvolt/web/vendor/* $(APP)/web/vendor/
	sed 's|@datadir@|$(DATADIR)|' data/tuxvolt.in > $(DESTDIR)$(PREFIX)/bin/tuxvolt
	chmod 755 $(DESTDIR)$(PREFIX)/bin/tuxvolt
	install -Dm644 data/$(ID).desktop $(DESTDIR)$(DATADIR)/applications/$(ID).desktop
	install -Dm644 data/$(ID).svg $(DESTDIR)$(DATADIR)/icons/hicolor/scalable/apps/$(ID).svg
	install -Dm644 data/$(ID).metainfo.xml $(DESTDIR)$(DATADIR)/metainfo/$(ID).metainfo.xml
	install -Dm644 data/tuxvolt.1 $(DESTDIR)$(DATADIR)/man/man1/tuxvolt.1
	install -Dm644 data/70-tuxvolt-gear.rules $(DESTDIR)$(DATADIR)/tuxvolt/70-tuxvolt-gear.rules
ifndef NO_SYSTEM
	sed 's|@datadir@|$(DATADIR)|' data/install-update.in > $(DESTDIR)$(DATADIR)/tuxvolt/install-update
	chmod 755 $(DESTDIR)$(DATADIR)/tuxvolt/install-update
	sed 's|@datadir@|$(DATADIR)|' data/asus-helper.in > $(DESTDIR)$(DATADIR)/tuxvolt/asus-helper
	chmod 755 $(DESTDIR)$(DATADIR)/tuxvolt/asus-helper
	install -d $(DESTDIR)$(DATADIR)/polkit-1/actions $(DESTDIR)$(UDEVDIR)
	install -m644 data/70-tuxvolt-gear.rules $(DESTDIR)$(UDEVDIR)/70-tuxvolt-gear.rules
	sed 's|@datadir@|$(DATADIR)|' data/$(ID).policy.in > $(DESTDIR)$(DATADIR)/polkit-1/actions/$(ID).policy
endif

# Only your home folder, for read-only systems.
install-user:
	$(MAKE) install PREFIX=$(HOME)/.local NO_SYSTEM=1
	sed -i 's|^Exec=tuxvolt|Exec=$(HOME)/.local/bin/tuxvolt|' $(HOME)/.local/share/applications/$(ID).desktop

uninstall-user:
	-systemctl --user disable --now tuxvolt-update.timer 2>/dev/null
	rm -f $(HOME)/.config/systemd/user/tuxvolt-update.*
	rm -f $(HOME)/.config/autostart/$(ID).Tray.desktop
	rm -rf $(HOME)/.local/share/tuxvolt
	rm -f $(HOME)/.local/bin/tuxvolt $(HOME)/.local/share/applications/$(ID).desktop $(HOME)/.local/share/icons/hicolor/scalable/apps/$(ID).svg \
	      $(HOME)/.local/share/metainfo/$(ID).metainfo.xml $(HOME)/.local/share/man/man1/tuxvolt.1

dist:
	mkdir -p dist
	tar czf dist/tuxvolt-$(VERSION).tar.gz --exclude=__pycache__ --transform 's|^|tuxvolt-$(VERSION)/|' tuxvolt data tests packaging Makefile LICENSE README.md README.pt-BR.md CHANGELOG.md

deb: ; packaging/deb.sh $(VERSION)
rpm: dist ; packaging/rpm.sh $(VERSION)

clean: ; rm -rf dist build

# The website shows the program itself, with a made-up computer behind it.
site:
	rm -rf docs/app docs/i18n
	mkdir -p docs/app docs/i18n
	cp -r tuxvolt/web/* docs/app/
	cp tuxvolt/i18n/*.json docs/i18n/
