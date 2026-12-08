# Orbit — your AI workspace

Orbit is a browser-based AI chat workspace. Add a provider key in Workspace settings and the app sends requests directly from your browser to the selected AI provider. There is no Orbit server in the request path.

## Start using Orbit

1. Run `npm install`.
2. Start the development server with `npm run dev`, or build for deployment with `npm run build`.
3. Open **Workspace settings**, choose your provider, paste its API key, select a model, and save.
4. Start a conversation or pick one of the idea starters.

OpenRouter and OpenAI are supported. A custom OpenAI-compatible HTTPS endpoint is available for services that accept streaming chat-completions requests. Custom endpoints may need to allow the app's origin through CORS.

## A more useful chat workspace

- **Style dial:** choose Balanced, Learning coach, Maker mode, Keep it brief, or Creative spark. The style is applied to the next model request.
- **Pinned threads:** keep important conversations at the top, name threads, and search your recent history.
- **Try another answer:** regenerate an assistant response without losing the preceding question.
- **Field notes:** save useful assistant replies across chats in a small, locally stored reference shelf.
- **Markdown export:** download a conversation as a Markdown document.
- **Streaming, stop, and code copy:** responses arrive as generated; stop generation or copy fenced code blocks.
- **Personal workspace:** switch color themes, use the mobile sidebar, and move around with keyboard shortcuts. Enter sends, Shift+Enter adds a line, and Ctrl/⌘+K starts a fresh conversation.

## Where information goes

The API key is stored in `sessionStorage` and is cleared when the browser tab session ends. It is not added to conversations or sent to an Orbit server. Requests travel directly from the browser to the provider you selected. A key entered in a browser is still available to the browser and its extensions; use provider-side usage limits, and do not use this arrangement for a shared multi-user deployment. A production service should keep credentials on a trusted backend.

Conversation history, pinned state, notes, and preferences are stored in this browser's `localStorage`. They are not synced to an account. Clearing site data removes them.

## Providers

- OpenRouter: `https://openrouter.ai/api/v1/chat/completions`
- OpenAI: `https://api.openai.com/v1/chat/completions`
- Custom: provide an HTTPS chat-completions endpoint, bearer key, and model name. The endpoint must support streaming server-sent events.

Provider access, model availability, billing, rate limits, and CORS behavior are controlled by the provider. Orbit does not proxy or validate keys on a server.

## Project commands

- `npm run dev` — local development server
- `npm run build` — production output in `dist/`

Orbit is an independent project. Provider and model names are trademarks of their respective owners.
