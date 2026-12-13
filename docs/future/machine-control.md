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

## Still to do

- Screenshot and click with coordinate checks (the screen-control part)
- Licence check of the driver library before use
- Drive and folder limits, so a mode can be allowed for chosen folders only
- Show each command and its result as it runs, with a stop button
