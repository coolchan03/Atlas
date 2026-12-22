# Machine control (Windows)

Platform: Windows

Plugs in at: `src/windowsHost/screenTools.ts`, `src/services/tools/shellTool.ts` and `desktop/lib/screen.cjs`

## Done

- Permission modes for the shell tool, chosen on Coding rules in the Windows app: Off, Ask (the default), Allow list and Full. Allow-list mode runs only programs on the list and refuses chaining, redirection and commands started inside another command. Full still leaves the desktop shell's own refusals in place (wiping a drive, powering off the PC). The choice is kept per computer and is not restored from a backup.
- The shell tool, the work folder and the database browser were already in.
- Screen control (`screen_look`, `screen_click`, `screen_type`, `screen_key`, `screen_scroll`, `screen_drag`): look at the screen for numbered controls, text on the screen and a screenshot, click by number or a point from the screenshot, type, press keys, scroll the wheel and drag. No third-party driver is used: the screenshot comes from Electron's own desktopCapturer and the mouse, keys and control list from Windows' own user32, SendKeys and UI Automation. A click or drag needs a look under two minutes old with points on that screen.
- A vision model sees the screen: `screen_look` and `screen_wait` attach the screenshot as a picture on the tool result, so the model's vision projector (mmproj) reads it in the same turn and picks what to click. The picture stays in the live tool loop only and is not saved to chat history. Without a vision model, the numbered controls, open windows and screen text still work.
- Window actions: `screen_launch` opens an app, file or address, `screen_focus` brings a named window to the front, and `screen_wait` waits and looks again.
- Drive and folder limits for the shell, so a command runs only in allowed folders.
- A live command view: shell commands stream their output and have a Stop button.
- Screen control must be on under Coding rules and each action needs the person's yes.

## Still to do

- Check the live command view and screen actions on a real Windows PC
- Check screen control with a vision model on a real Windows PC
