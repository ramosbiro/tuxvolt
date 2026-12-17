# Contributing to TuxVolt

Thank you for being here. English or Portuguese, both are fine.

**Tell us it works, or that it does not:** open an issue with the output of `tuxvolt report`. Reports of success matter too: they go into [docs/TESTED.md](docs/TESTED.md).

**Change the code:**

    sudo apt install python3-gi gir1.2-gtk-3.0 gir1.2-webkit2-4.1   # or your distribution's names
    python3 -m tuxvolt              # run it
    python3 -m tests.fake desktop   # with a simulated computer: laptop or desktop
    make check                      # test it

| File | Job |
|---|---|
| `hardware/` | reads the computer. One file for each part, nothing is written, nothing needs root |
| `controls.py` | what can be changed, through services of the system |
| `sampler.py`, `app.py` | the beat of the readings; the window and the messages with the page |
| `web/scene.js` | the hologram |
| `web/app.js`, `web/palette.js` | what floats over it; colors as temperatures |
| `web/demo.js` | a made-up computer, for the website and for working in a browser |

A control only comes in with a test on a real machine, and must read back what it wrote. One subject per pull request.
