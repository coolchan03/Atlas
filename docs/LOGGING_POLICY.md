# Logging policy

Logs are how a problem on a real device becomes something that can be fixed from here. This is what is written, where it is kept,
and what to send back. It applies to Android, and to Windows and web where noted.

## What gets written

- Every `logger.log / warn / error` line, tagged by area: `[SYNC ...]`, `[COMPOSER-SM]`, `[GEN-SM]`, `[TTS-SM]`, `[LONG-MSG]`, `[ROUTE-SM]` and the other state-machine tags.
- Release builds copy the same lines into a crash journal on the phone. The journal keeps the **last five launches**. Each launch starts
  with one line saying how the launch before it ended: a JavaScript error, sent to the background and stopped, or stopped while
  running with no error. It also records the app going to the background and coming back, how long a long message was, and a failed chat save.
- Debug builds also write `Documents/offgrid-debug.log` (see CLAUDE.md for pulling it from an iPhone or Android over a cable).

## Never written

Message text, document text, file contents, passwords, PINs, API keys, tokens, or pairing secrets. Log sizes, counts, ids shortened to six characters, event names and error messages.

## Two-device problems (sync, pairing)

One log cannot show both sides of a failed pairing. Every sync and pairing line reads `[SYNC me=<6 chars> peer=<6 chars>] <event>`. Phone A's `peer`
is phone B's `me`, so the two logs lay side by side. Events written: `pairing-code-shown <code>` (the code is the same on both phones),
`recv <kind> <size> newPair=<bool>`, `applied chats= projects= agents= files=`, `sync-start`, `joined`, `join-failed <reason>`, and every `error <reason>`.
If one phone writes `pairing-code-shown` and the other never writes `recv`, the request never reached it (network or firewall).
If both write `recv` but one ends in `error`, the reason line says which side refused and why.

## What to send back

1. Reproduce the problem once, then **immediately** open Settings > Debug Logs on **each** phone involved.
2. Tap **Last launch** if the app closed or crashed (it holds the five launches, newest last); tap **Share** otherwise.
3. Send the shared text from each phone, say which phone is which, and the Atlas version and build shown in Settings.
4. For a crash: reopen Atlas once after it, then share **Last launch** (the first line says how it ended).
5. Say roughly what time it happened. Lines are stamped.

## Windows and web

The Windows app writes the same lines to its developer console (Help > Open the data folder has the files; the in-app Debug Logs screen works the same
as on Android). The web build keeps them in the browser console. Desktop-only events are tagged `[VOICEBOX]`, `[SHELL]` and `[OPENCLAW]`.

## Rules for new code

- A state machine, sync step, download, or anything that can fail on a device writes a tagged line at each state change and at each failure, with the reason.
- Two-device features write `me` and `peer` ids as above, never full ids.
- Do not log inside tight loops (per token, per frame); log the start, the end, and the count.
