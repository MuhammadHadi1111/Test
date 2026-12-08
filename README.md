# Orbit — your AI workspace

Orbit is a responsive, browser-based AI chat workspace built with vanilla JavaScript. Bring a provider key, choose a model, and start chatting. There is no application server in the request path: the browser calls the provider directly.

## Get started

1. Install dependencies with `npm install`.
2. Start the development server with `npm run dev`, or create a production build with `npm run build`.
3. Open the app and choose **Workspace settings** in the sidebar.
4. Choose a provider, paste your API key, select a model, and save.

OpenRouter is the default and offers a choice of compatible models. OpenAI is also available. Choose **Custom OpenAI-compatible endpoint** to provide an HTTPS chat-completions URL and model identifier for another compatible service.

## What makes Orbit different

- **Conversation styles:** switch between Balanced, Learning coach, Maker mode, Keep it brief, and Creative spark. The selected style guides the next request.
- **Idea starters:** jump into a learning detour, a project plan, a code review, or a fresh creative prompt.
- **Local conversation library:** search and revisit prior chats, with one-click removal.
- **Markdown export:** download a conversation as a `.md` file.
- **Markdown and code:** readable formatting, fenced code blocks, and one-click code copying.
- **Streaming and stop:** watch responses arrive as they are generated and stop a response whenever you like.
- **A workspace that adapts:** responsive mobile navigation and a saved light/dark theme.
- **Keyboard flow:** press Enter to send, Shift+Enter for a line break, and Ctrl/⌘+K to start a fresh chat.

## Key and privacy notes

The API key is kept in `sessionStorage`, so it is cleared when the browser tab session ends. It is not written into the chat history or sent to an Orbit server. Requests go from the browser directly to the selected AI provider. A browser-based key is still accessible to the browser and its extensions; use a key with appropriate provider-side limits, and do not deploy this pattern for a shared or public multi-user service. For a production service, keep provider credentials on a trusted backend.

Conversation text and provider preferences are stored locally in this browser using `localStorage`. Removing browser data will remove those conversations. No account or cloud sync is included.

## Provider compatibility

- OpenRouter uses `https://openrouter.ai/api/v1/chat/completions`.
- OpenAI uses `https://api.openai.com/v1/chat/completions`.
- Custom endpoints must accept an OpenAI-compatible streaming chat-completions request, bearer authorization, and server-sent events. Your provider may require CORS to allow the app's origin.

Some models, endpoints, and keys have provider-specific access, billing, or rate limits. If a request fails, check those settings with your provider. Orbit does not proxy or validate keys on a server.

## Project commands

- `npm run dev` — local development server
- `npm run build` — production bundle in `dist/`

Orbit is an independent project. Provider and model names are trademarks of their respective owners.
