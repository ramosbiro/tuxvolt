Name:           tuxvolt
Version:        %{tux_version}
Release:        1
Summary:        Hardware monitor and control center with a live 3D view
License:        GPL-3.0-or-later AND MIT AND OFL-1.1
URL:            https://ramosbiro.github.io/tuxvolt/
Source0:        tuxvolt-%{version}.tar.gz
BuildArch:      noarch
BuildRequires:  make
Requires:       python3 >= 3.10
# openSUSE splits PyGObject and the typelibs, and names them differently
Requires:       python3-gobject
Requires:       (python3-gobject-Gdk if openSUSE-release)
Requires:       (typelib-1_0-Gtk-3_0 if openSUSE-release else gtk3)
Requires:       (typelib-1_0-WebKit2-4_1 if openSUSE-release else webkit2gtk4.1)
Recommends:     (power-profiles-daemon or tuned-ppd)
Recommends:     upower
Recommends:     hwdata
Recommends:     python3-pyyaml
Recommends:     (typelib-1_0-GtkLayerShell-0_1 if openSUSE-release else gtk-layer-shell)
Recommends:     mangohud
Recommends:     polkit

%global __python %{nil}
%global __brp_python_bytecompile %{nil}

%description
TuxVolt draws the computer it runs on as a hologram, with its real parts lit
by their real temperature, and reads processor, graphics, memory, disks, fans,
battery, network and processes. It changes the power profile, the charge limit
and the lights through the services the system already has, never as root.

%prep
%setup -q

%install
make install DESTDIR=%{buildroot} PREFIX=/usr

%files
%license LICENSE
%doc README.md CHANGELOG.md
/usr/bin/tuxvolt
/usr/share/tuxvolt
/usr/share/applications/*.desktop
/usr/share/icons/hicolor/scalable/apps/*.svg
/usr/share/metainfo/*.xml
/usr/share/man/man1/tuxvolt.1*
/usr/share/polkit-1/actions/io.github.ramosbiro.TuxVolt.policy
/usr/lib/udev/rules.d/70-tuxvolt-gear.rules
