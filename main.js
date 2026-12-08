import './style.css';

const STORE_KEY = 'orbit.conversations.v1';
const PREF_KEY = 'orbit.preferences.v1';
const SECRET_KEY = 'orbit.session-key';
const MODE_GUIDANCE = {
  balanced: '',
  learn: 'Act as a patient learning coach. Explain ideas in approachable steps, check assumptions, and use a small example when it helps.',
  maker: 'Act as a practical maker and collaborator. Prefer actionable steps, thoughtful trade-offs, and examples that can be put to use.',
  brief: 'Keep the answer concise. Lead with the useful part and use only as much detail as the question needs.',
  creative: 'Bring an imaginative, surprising perspective. Offer original options without sacrificing clarity or usefulness.'
};

const ui = {
  list: document.querySelector('#message-list'),
  view: document.querySelector('#conversation-view'),
  welcome: document.querySelector('#welcome-screen'),
  input: document.querySelector('#chat-input'),
  send: document.querySelector('#send-button'),
  stop: document.querySelector('#stop-button'),
  history: document.querySelector('#conversation-list'),
  search: document.querySelector('#history-search'),
  dialog: document.querySelector('#settings-dialog'),
  key: document.querySelector('#api-key'),
  provider: document.querySelector('#provider-select'),
  model: document.querySelector('#model-select'),
  endpoint: document.querySelector('#api-endpoint'),
  customModel: document.querySelector('#api-model'),
  customFields: document.querySelector('#custom-fields'),
  status: document.querySelector('#connection-pill'),
  toast: document.querySelector('#toast'),
  sidebar: document.querySelector('#sidebar'),
  scrim: document.querySelector('#mobile-scrim')
};

let chats = readJSON(STORE_KEY, []);
let preferences = readJSON(PREF_KEY, { provider: 'openrouter', model: 'openai/gpt-4o-mini', endpoint: '' });
let activeChatId = null;
let activeRequest = null;
let toastTimer;

function readJSON(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

function persistChats() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(chats));
  } catch {
    announce('This browser could not save your chat history.');
  }
}

function activeChat() {
  return chats.find(chat => chat.id === activeChatId) || null;
}

function announce(message) {
  ui.toast.textContent = message;
  ui.toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toast.classList.remove('visible'), 2600);
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

function renderMarkdown(source) {
  const codeBlocks = [];
  let safe = String(source).replace(/```([\w-]*)\n?([\s\S]*?)```/g, (_, language, code) => {
    const index = codeBlocks.push({ language: language || 'text', code }) - 1;
    return `@@ORBIT_CODE_${index}@@`;
  });
  safe = escapeHTML(safe)
    .replace(/^######\s+(.+)$/gm, '<h6>$1</h6>')
    .replace(/^#####\s+(.+)$/gm, '<h5>$1</h5>')
    .replace(/^####\s+(.+)$/gm, '<h4>$1</h4>')
    .replace(/^###\s+(.+)$/gm, '<h3>$1</h3>')
    .replace(/^##\s+(.+)$/gm, '<h2>$1</h2>')
    .replace(/^#\s+(.+)$/gm, '<h1>$1</h1>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/~~(.+?)~~/g, '<del>$1</del>')
    .replace(/`([^`\n]+)`/g, '<code class="inline-code">$1</code>')
    .replace(/^&gt;\s?(.*)$/gm, '<blockquote>$1</blockquote>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/(^|\s)(https?:\/\/[^\s<]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');

  safe = safe.split('\n').map(line => {
    if (/^\s*[-*+]\s+/.test(line)) return `<li>${line.replace(/^\s*[-*+]\s+/, '')}</li>`;
    if (/^\s*\d+\.\s+/.test(line)) return `<li>${line.replace(/^\s*\d+\.\s+/, '')}</li>`;
    if (/^@@ORBIT_CODE_\d+@@$/.test(line)) return line;
    if (/^<(h[1-6]|blockquote|li|hr)/.test(line) || line.trim() === '') return line;
    return `<p>${line}</p>`;
  }).join('\n').replace(/(?:<li>.*?<\/li>\n?)+/gs, group => `<ul>${group.replace(/\n/g, '')}</ul>`);

  codeBlocks.forEach((block, index) => {
    const code = escapeHTML(block.code.replace(/\n$/, ''));
    const language = escapeHTML(block.language);
    safe = safe.replace(`@@ORBIT_CODE_${index}@@`, `<div class="code-card"><div class="code-card-top"><span>${language}</span><button class="copy-code" type="button">Copy</button></div><pre><code>${code}</code></pre></div>`);
  });
  return safe;
}

function messageElement(message, index) {
  const article = document.createElement('article');
  article.className = `message-row ${message.role === 'user' ? 'from-user' : 'from-assistant'}`;
  article.dataset.index = String(index);
  const mark = message.role === 'assistant' ? '<span class="message-mark">✳</span>' : '<span class="user-mark">Y</span>';
  const body = message.role === 'assistant' ? renderMarkdown(message.content || '') : `<p>${escapeHTML(message.content || '')}</p>`;
  article.innerHTML = `${mark}<div class="message-body"><span class="message-role">${message.role === 'user' ? 'You' : 'Orbit'}</span><div class="message-content">${body}</div></div>`;
  return article;
}

function renderChat() {
  const chat = activeChat();
  ui.list.replaceChildren();
  if (!chat) {
    ui.welcome.classList.remove('hidden');
    ui.list.classList.remove('has-messages');
    document.querySelector('#topbar-title').textContent = 'New conversation';
    return;
  }
  ui.welcome.classList.add('hidden');
  ui.list.classList.add('has-messages');
  document.querySelector('#topbar-title').textContent = chat.title;
  chat.messages.forEach((message, index) => ui.list.append(messageElement(message, index)));
  ui.list.scrollTop = ui.list.scrollHeight;
}

function renderHistory() {
  const query = ui.search.value.trim().toLowerCase();
  ui.history.replaceChildren();
  const visible = chats.filter(chat => chat.title.toLowerCase().includes(query));
  if (!visible.length) {
    const empty = document.createElement('p');
    empty.className = 'history-empty';
    empty.textContent = query ? 'No matching conversations' : 'Your conversations will appear here';
    ui.history.append(empty);
    return;
  }
  visible.forEach(chat => {
    const row = document.createElement('div');
    row.className = `history-row${chat.id === activeChatId ? ' is-active' : ''}`;
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'history-open';
    open.textContent = chat.title;
    open.title = chat.title;
    open.addEventListener('click', () => {
      activeChatId = chat.id;
      renderHistory();
      renderChat();
      closeMobileMenu();
    });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'history-remove';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `Delete ${chat.title}`);
    remove.addEventListener('click', () => {
      chats = chats.filter(item => item.id !== chat.id);
      if (activeChatId === chat.id) activeChatId = null;
      persistChats();
      renderHistory();
      renderChat();
      announce('Conversation removed');
    });
    row.append(open, remove);
    ui.history.append(row);
  });
}

function setConnected(connected) {
  ui.status.classList.toggle('is-connected', connected);
  ui.status.querySelector('span').textContent = connected ? 'Ready to chat' : 'Not connected';
  document.querySelector('#provider-label').textContent = connected ? `${preferences.provider === 'custom' ? 'Custom provider' : preferences.provider} · connected` : 'Connect an AI provider';
}

function openSettings() {
  ui.key.value = sessionStorage.getItem(SECRET_KEY) || '';
  ui.provider.value = preferences.provider;
  ui.endpoint.value = preferences.endpoint || '';
  ui.customModel.value = preferences.customModel || '';
  ui.model.value = preferences.model || 'openai/gpt-4o-mini';
  updateProviderFields();
  document.querySelector('#settings-error').textContent = '';
  ui.dialog.showModal();
  if (!ui.key.value) ui.key.focus();
}

function updateProviderFields() {
  const isCustom = ui.provider.value === 'custom';
  ui.customFields.classList.toggle('hidden', !isCustom);
  ui.model.closest('label')?.classList.toggle('hidden', isCustom);
  ui.model.classList.toggle('hidden', isCustom);
  document.querySelector('label[for="model-select"]').classList.toggle('hidden', isCustom);
}

async function sendMessage() {
  if (activeRequest) return;
  const text = ui.input.value.trim();
  if (!text) return;
  const apiKey = sessionStorage.getItem(SECRET_KEY);
  if (!apiKey) {
    openSettings();
    document.querySelector('#settings-error').textContent = 'Add an API key to start a conversation.';
    return;
  }
  let chat = activeChat();
  if (!chat) {
    chat = { id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()), title: text.replace(/\s+/g, ' ').slice(0, 42), messages: [], updatedAt: Date.now() };
    chats.unshift(chat);
    activeChatId = chat.id;
  }
  chat.messages.push({ role: 'user', content: text });
  ui.input.value = '';
  resizeInput();
  persistChats();
  renderHistory();
  renderChat();
  const assistantMessage = { role: 'assistant', content: '' };
  chat.messages.push(assistantMessage);
  const article = messageElement(assistantMessage, chat.messages.length - 1);
  ui.list.append(article);
  ui.list.scrollTop = ui.list.scrollHeight;
  activeRequest = new AbortController();
  ui.send.classList.add('hidden');
  ui.stop.classList.remove('hidden');
  try {
    await streamCompletion(chat, assistantMessage, article, activeRequest.signal);
  } catch (error) {
    if (error.name !== 'AbortError') {
      assistantMessage.content = error.message || 'That request did not go through. Check the connection and try again.';
      article.querySelector('.message-content').textContent = assistantMessage.content;
    }
  } finally {
    activeRequest = null;
    ui.send.classList.remove('hidden');
    ui.stop.classList.add('hidden');
    persistChats();
    renderHistory();
  }
}

async function streamCompletion(chat, assistantMessage, article, signal) {
  const provider = preferences.provider;
  const endpoint = provider === 'openai'
    ? 'https://api.openai.com/v1/chat/completions'
    : provider === 'custom'
      ? preferences.endpoint
      : 'https://openrouter.ai/api/v1/chat/completions';
  const model = provider === 'custom' ? preferences.customModel : preferences.model;
  const mode = MODE_GUIDANCE[document.querySelector('#mode-select').value];
  const messages = chat.messages.slice(0, -1).map(({ role, content }) => ({ role, content }));
  if (mode) messages.unshift({ role: 'system', content: mode });
  const response = await fetch(endpoint, {
    method: 'POST',
    signal,
    headers: {
      Authorization: `Bearer ${sessionStorage.getItem(SECRET_KEY)}`,
      'Content-Type': 'application/json',
      ...(provider === 'openrouter' ? { 'HTTP-Referer': window.location.origin, 'X-Title': 'Orbit AI Workspace' } : {})
    },
    body: JSON.stringify({ model, messages, stream: true, temperature: 0.7 })
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    const reason = detail.error?.message || detail.message || `Provider returned ${response.status}`;
    throw new Error(reason);
  }
  if (!response.body) throw new Error('This browser could not read the streaming response.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  let finished = false;
  while (!finished) {
    const { value, done } = await reader.read();
    if (done) break;
    pending += decoder.decode(value, { stream: true });
    const events = pending.split(/\r?\n/);
    pending = events.pop() || '';
    for (const line of events) {
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') { finished = true; break; }
      try {
        const part = JSON.parse(payload).choices?.[0]?.delta?.content;
        if (typeof part === 'string') {
          assistantMessage.content += part;
          article.querySelector('.message-content').innerHTML = renderMarkdown(assistantMessage.content);
          ui.list.scrollTop = ui.list.scrollHeight;
        }
      } catch {
        // Ignore partial or provider-specific event frames; the next frame may be valid JSON.
      }
    }
  }
  if (!assistantMessage.content && !signal.aborted) throw new Error('The model returned an empty reply. Try another model or send again.');
  if (signal.aborted) announce('Response stopped');
}

function resizeInput() {
  ui.input.style.height = 'auto';
  ui.input.style.height = `${Math.min(ui.input.scrollHeight, 180)}px`;
}

function startFreshChat() {
  activeChatId = null;
  renderHistory();
  renderChat();
  ui.input.focus();
  closeMobileMenu();
}

function closeMobileMenu() {
  ui.sidebar.classList.remove('is-open');
  ui.scrim.classList.remove('is-visible');
}

function exportConversation() {
  const chat = activeChat();
  if (!chat || !chat.messages.length) {
    announce('There is no conversation to export yet');
    return;
  }
  const transcript = `# ${chat.title}\n\n${chat.messages.map(message => `**${message.role === 'user' ? 'You' : 'Orbit'}**\n\n${message.content}`).join('\n\n---\n\n')}\n`;
  const file = new Blob([transcript], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${chat.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'orbit-chat'}.md`;
  link.click();
  URL.revokeObjectURL(url);
  announce('Conversation exported as Markdown');
}

ui.send.addEventListener('click', sendMessage);
ui.input.addEventListener('input', resizeInput);
ui.input.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); sendMessage(); }
});
ui.stop.addEventListener('click', () => activeRequest?.abort());
document.querySelector('#new-chat').addEventListener('click', startFreshChat);
document.querySelector('#open-settings').addEventListener('click', openSettings);
document.querySelector('#welcome-settings').addEventListener('click', openSettings);
document.querySelector('#close-settings').addEventListener('click', () => ui.dialog.close());
document.querySelector('#save-settings').addEventListener('click', () => {
  const key = ui.key.value.trim();
  const provider = ui.provider.value;
  const endpoint = ui.endpoint.value.trim();
  const customModel = ui.customModel.value.trim();
  if (!key) { document.querySelector('#settings-error').textContent = 'Paste an API key to connect.'; ui.key.focus(); return; }
  if (provider === 'custom' && (!endpoint.startsWith('https://') || !customModel)) {
    document.querySelector('#settings-error').textContent = 'Add an HTTPS endpoint and a model name.';
    return;
  }
  sessionStorage.setItem(SECRET_KEY, key);
  preferences = { provider, model: ui.model.value, endpoint, customModel };
  localStorage.setItem(PREF_KEY, JSON.stringify(preferences));
  setConnected(true);
  ui.dialog.close();
  announce('Your AI connection is ready');
});
document.querySelector('#forget-key').addEventListener('click', () => {
  sessionStorage.removeItem(SECRET_KEY);
  setConnected(false);
  ui.dialog.close();
  announce('AI provider disconnected');
});
ui.provider.addEventListener('change', updateProviderFields);
document.querySelector('#reveal-key').addEventListener('click', event => {
  ui.key.type = ui.key.type === 'password' ? 'text' : 'password';
  event.currentTarget.textContent = ui.key.type === 'password' ? 'Show' : 'Hide';
});
ui.search.addEventListener('input', renderHistory);
document.querySelector('#export-chat').addEventListener('click', exportConversation);
document.querySelector('#starter-grid').addEventListener('click', event => {
  const card = event.target.closest('[data-prompt]');
  if (card) { ui.input.value = card.dataset.prompt; resizeInput(); ui.input.focus(); }
});
document.querySelector('#message-list').addEventListener('click', async event => {
  const button = event.target.closest('.copy-code');
  if (!button) return;
  const code = button.closest('.code-card').querySelector('code').textContent;
  try {
    await navigator.clipboard.writeText(code);
    button.textContent = 'Copied';
    setTimeout(() => { button.textContent = 'Copy'; }, 1400);
  } catch { announce('Clipboard access is unavailable in this browser'); }
});
document.querySelector('#theme-toggle').addEventListener('click', () => {
  const light = document.body.classList.toggle('light-theme');
  localStorage.setItem('orbit.light-theme', light ? 'yes' : 'no');
  document.querySelector('#theme-toggle').textContent = light ? '☾' : '☼';
});
document.querySelector('#mobile-menu').addEventListener('click', () => {
  ui.sidebar.classList.add('is-open');
  ui.scrim.classList.add('is-visible');
});
ui.scrim.addEventListener('click', closeMobileMenu);
document.addEventListener('keydown', event => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); startFreshChat(); }
  if (event.key === 'Escape') closeMobileMenu();
});

if (localStorage.getItem('orbit.light-theme') === 'yes') {
  document.body.classList.add('light-theme');
  document.querySelector('#theme-toggle').textContent = '☾';
}
setConnected(Boolean(sessionStorage.getItem(SECRET_KEY)));
renderHistory();
renderChat();
if (!sessionStorage.getItem(SECRET_KEY)) setTimeout(() => announce('Connect your own API key in Workspace settings to begin.'), 700);
