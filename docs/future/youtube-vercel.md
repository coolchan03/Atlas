# YouTube and Vercel tools

Platform: Windows first (the YouTube tool also works on Android)

Plugs in at: src/youtube (transcript tool), Tools and the browser agent

## Done

- `youtube_transcript` reads the captions a video already has, as timestamped paragraphs, so the chat can make notes from them. It asks first like any tool that reads the network. A video with no captions gets a plain sentence saying so; nothing is transcribed here. The page and caption fetch is the only network code, and the parsing is tested without a network.

## Still to do

- Transcript to notes in one step: save the notes as a project document with the video link
- On the web build the browser blocks the YouTube request, so the tool needs the desktop shell to fetch for it
- Vercel deploy status, read only. It needs a Vercel token kept in the system keychain (never in code or settings), then one call to list the latest deployments and their state
