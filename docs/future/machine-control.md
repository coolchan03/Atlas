# Machine control (Windows)

Platform: Windows

Plugs in at: desktop/lib/shell.cjs and a computer tool

Needs:
- Permission modes: deny, ask, allow list, full
- Screenshot and click with coordinate checks
- Licence check of the driver library before use

## Done (first slice)

- Permission modes for the shell tool, chosen on Coding rules in the Windows app: Off, Ask (the default), Allow list and Full. Allow-list mode runs only programs on the list and refuses chaining, redirection and commands started inside another command. Full still leaves the desktop shell's own refusals in place (wiping a drive, powering off the PC). The choice is kept per computer and is not restored from a backup.
- The shell tool, the work folder and the database browser were already in.
- Screen control (`screen_look`, `screen_click`, `screen_type`, `screen_key`, `screen_scroll`, `screen_drag`): look at the screen for numbered controls and a screenshot, click by number or point, type, press keys, scroll the wheel and drag. No third-party driver is used (no licence to check): the screenshot comes from Electron's own desktopCapturer and the mouse, keys and control list from Windows' own user32, SendKeys and UI Automation. Screen control must be on under Coding rules, each action needs the person's yes, and a click or drag needs a look under two minutes old with points on that screen.
- Screenshot and click with coordinate checks.
- Drive and folder limits for the shell, so a command runs only in allowed folders.
- A live command view: shell commands stream their output and have a Stop button.

## Still to do

- Window actions: bring a named window to the front, and list windows with the keyboard focus one first
- Opening an app or program by name (`screen_launch`)
- Check the live command view and screen actions on a real Windows PC
