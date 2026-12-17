# Security

- TuxVolt runs as the person who opens it, never as root. Controls go through services of the system (power-profiles-daemon or tuned, UPower, logind), which decide who may do what.
- The only thing that asks for a password is installing a new version. The helper takes nothing but a version number, downloads the package from the releases of this repository and checks its SHA-256.
- The window shows pages of the program itself, by an address that only exists inside it. Nothing listens on the network, and no page from outside can be opened in it.
- It only ends processes of the same user, and checks that the process is still the same one.
- It goes online only to look for a new version. There is no telemetry. `tuxvolt report` has no serial numbers.

Please report problems privately through [GitHub security advisories](https://github.com/ramosbiro/tuxvolt/security/advisories/new).
