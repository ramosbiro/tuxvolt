#!/bin/sh
# Builds dist/tuxvolt_<version>_all.deb. Needs only dpkg-deb.
set -e
version=$1 root=build/deb
rm -rf "$root"; mkdir -p "$root/DEBIAN" dist
make -s install DESTDIR="$PWD/$root" PREFIX=/usr
gzip -9n "$root/usr/share/man/man1/tuxvolt.1"
install -Dm644 packaging/copyright "$root/usr/share/doc/tuxvolt/copyright"
gzip -9nc CHANGELOG.md > "$root/usr/share/doc/tuxvolt/NEWS.gz"
cat > "$root/DEBIAN/control" <<EOF
Package: tuxvolt
Version: $version
Architecture: all
Maintainer: Leandro Ramos <ramosbiro@users.noreply.github.com>
Installed-Size: $(du -sk "$root/usr" | cut -f1)
Depends: python3 (>= 3.10), python3-gi, gir1.2-gtk-3.0, gir1.2-webkit2-4.1 | gir1.2-webkit2-4.0
Recommends: power-profiles-daemon | tuned-ppd, upower, pci.ids, python3-yaml, pkexec | policykit-1, gir1.2-gtklayershell-0.1, mangohud
Section: utils
Priority: optional
Homepage: https://ramosbiro.github.io/tuxvolt/
Description: hardware monitor and control center with a live 3D view
 TuxVolt draws the computer it runs on as a hologram, with its real parts lit
 by their real temperature, and reads processor, graphics, memory, disks, fans,
 battery, network and processes. It changes the power profile, the charge limit
 and the lights through the services the system already has, never as root.
EOF
dpkg-deb --root-owner-group -Zxz --build "$root" "dist/tuxvolt_${version}_all.deb"
