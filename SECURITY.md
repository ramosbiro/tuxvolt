# Security

- TuxVolt runs as the person who opens it, never as root. Controls go through services of the system (power-profiles-daemon or tuned, UPower, logind), which decide who may do what.
- Two helpers go through polkit. The one that installs a new version always asks for the password of an administrator; it takes nothing but a version number, downloads the package from the releases of this repository and checks its SHA-256. The one for the settings that only root may write (ASUS computers and the charge limit of the battery) takes a closed list of actions, and checks each value again with what the kernel offers.
- Some functions of handhelds use `sudo` only where the system already allows it without a password. Anywhere else, they are not offered.
- The window shows pages of the program itself, by an address that only exists inside it. Nothing listens on the network. The only page from outside is ROG Gear Link, by ASUS, opened when you ask, for a keyboard that uses it: it stays in a view of its own, limited to a list of addresses and to devices of ASUS.
- It only ends processes of the same user, and checks that the process is still the same one.
- It goes online by itself only to look for a new version, which can be turned off. There is no telemetry. `tuxvolt report` has no serial numbers.

Please report problems privately through [GitHub security advisories](https://github.com/ramosbiro/tuxvolt/security/advisories/new).
