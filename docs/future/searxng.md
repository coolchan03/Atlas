# Local SearXNG search

Platform: Windows

Plugs in at: desktop/main.cjs and the web search tool

Needs:
- Optional local metasearch service
- Falls back to the current search when it is off

## Already in the app
- A built-in metasearch (DuckDuckGo, Brave, Mojeek and Wikipedia at once, merged) and a SearXNG server address setting, both under web search settings (src/services/tools/webSearchProviders.ts).

## Still to do
- A bundled local SearXNG the desktop shell starts on request, with the built-in metasearch as the fallback when it is off. It needs Python or a container, so it stays optional.
