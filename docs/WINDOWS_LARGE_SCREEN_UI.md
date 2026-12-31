# Windows UI on a large screen

Windows is its own app, not a stretched phone. The first slice is built: a chat list on the left of a wide window (see "Built" below). Everything else is still an idea.

## Built
- **Chat list on the left** (src/navigation/DesktopSidebar.tsx, shown by WideNavLayout): new chat, projects, coding mode and the 12 most recent chats. It shows only in the Windows app on a window at least 1100 wide. Phones, tablets and the plain web build never get it. New chat and coding mode run the same handlers as the keyboard shortcuts.

## Layout
- **Side navigation rail** instead of a bottom bar, with labels. Collapses to icons when the window is narrow.
- **Three panes where it helps:** chat list, the chat, and a side panel for files, sources or the sandbox.
- **Resizable panes** with a drag handle. The sizes are remembered per window.
- **Readable width:** message text stops at about 80 characters wide and is centred. Long code blocks scroll sideways.
- **Tabs for chats**, so several chats stay open and can be dragged to reorder.

## Input
- Keyboard shortcuts for new chat, switch chat, search, send, stop. Shown in the menu next to each action.
- Right-click menus on messages, chats and files, matching the long-press menu on Android.
- Drag and drop files into a chat or a project.
- Paste an image straight into the chat box.

## Window
- Remember window size, position and which panes are open.
- Respect Windows scaling (125 and 150 percent) and dark or light mode.
- Tray icon that keeps overnight tasks running when the window is closed.

## Screens that gain the most
- **Settings:** two columns, groups on the left, the open group on the right.
- **Projects and agents:** list on the left, editor on the right.
- **Coding:** file tree, editor, and the sandbox output side by side.
- **Tasks and overnight:** a table with sortable columns.

## Order
1. Side rail and readable width.
2. Resizable panes and window memory.
3. Shortcuts and right-click menus.
4. Tabs, drag and drop, tray.

## Chat first (Dec 14)
The owner asked for a chat-focused Windows app that shows the other features more quietly. It is on by default and can be turned off in Appearance.
- The app opens on a chat instead of Home.
- The bottom tab bar hides. The chat list on the left holds the recent chats, a folded Tools list (Schedule, Watchers, Daily brief, Ontology, Knowledge base, GitHub, Database, Roundtable, Literature review, Game sheets, How-to), one line on what is running, and a row of the other pages at the bottom.
- An empty chat shows four things to try, which change each day.
- Below 1100 pixels wide, or with the switch off, the earlier layout returns.
