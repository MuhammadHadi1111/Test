import './style.css';
import { loadObject, saveObject, makeId } from './src/index.js';

const CHAT_KEY = 'orbit.conversations.v2';
const LEGACY_CHAT_KEY = 'orbit.conversations.v1';
const PREF_KEY = 'orbit.preferences.v1';
const NOTE_KEY = 'orbit.field-notes.v1';
const SECRET_KEY = 'orbit.session-key';
const STYLE_PROMPTS = {
  balanced: '',
  learn: 'Be a patient learning coach. Explain unfamiliar ideas in approachable steps and use a small example when it helps.',
  maker: 'Be a practical collaborator. Offer clear next steps, useful examples, and honest trade-offs.',
  brief: 'Keep the answer concise. Lead with the useful part and use only as much detail as the question needs.',
  creative: 'Bring an imaginative, surprising perspective. Offer original options without sacrificing clarity or usefulness.'
};

const ui = {
  list: document.querySelector('#message-list'),
  welcome: document.querySelector('#welcome-screen'),
  input: document.querySelector('#chat-input'),
  send: document.querySelector('#send-button'),
  stop: document.querySelector('#stop-button'),
  history: document.querySelector('#conversation-list'),
  pinned: document.querySelector('#pinned-list'),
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
  scrim: document.querySelector('#mobile-scrim'),
  notesDialog: document.querySelector('#notes-dialog'),
  notes: document.querySelector('#saved-notes')
};

const previousChats = loadObject(CHAT_KEY, loadObject(LEGACY_CHAT_KEY, []));
let chats = Array.isArray(previousChats) ? previousChats.map(chat => ({ ...chat, pinned: Boolean(chat.pinned) })) : [];
let notes = loadObject(NOTE_KEY, []);
let preferences = loadObject(PREF_KEY, { provider: 'openrouter', model: 'openai/gpt-4o-mini', endpoint: '' });
let activeChatId = null;
let activeRequest = null;
let toastTimer;

function announce(message) {
  ui.toast.textContent = message;
  ui.toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toast.classList.remove('visible'), 2600);
}

function persistChats() {
  saveObject(CHAT_KEY, chats, () => announce('This browser could not save your chat history.'));
}

function currentChat() {
  return chats.find(chat => chat.id === activeChatId) || null;
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

function formatMarkdown(source) {
  const blocks = [];
  let content = String(source).replace(/```([\w-]*)\n?([\s\S]*?)```/g, (_, language, code) => {
    const index = blocks.push({ language: language || 'text', code }) - 1;
    return `@@ORBIT_BLOCK_${index}@@`;
  });
  content = escapeHTML(content)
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

  content = content.split('\n').map(line => {
    if (/^\s*[-*+]\s+/.test(line)) return `<li>${line.replace(/^\s*[-*+]\s+/, '')}</li>`;
    if (/^\s*\d+\.\s+/.test(line)) return `<li>${line.replace(/^\s*\d+\.\s+/, '')}</li>`;
    if (/^@@ORBIT_BLOCK_\d+@@$/.test(line) || /^<(h[1-6]|blockquote|li|hr)/.test(line) || line.trim() === '') return line;
    return `<p>${line}</p>`;
  }).join('\n').replace(/(?:<li>.*?<\/li>\n?)+/gs, group => `<ul>${group.replace(/\n/g, '')}</ul>`);

  blocks.forEach((block, index) => {
    const code = escapeHTML(block.code.replace(/\n$/, ''));
    content = content.replace(`@@ORBIT_BLOCK_${index}@@`, `<div class="code-card"><div class="code-card-top"><span>${escapeHTML(block.language)}</span><button class="copy-code" type="button">Copy</button></div><pre><code>${code}</code></pre></div>`);
  });
  return content;
}

function makeMessage(message, index) {
  const row = document.createElement('article');
  row.className = `message-row ${message.role === 'user' ? 'from-user' : 'from-assistant'}`;
  row.dataset.index = String(index);
  const icon = message.role === 'assistant' ? '<span class="message-mark">✳</span>' : '<span class="user-mark">Y</span>';
  const content = message.role === 'assistant' ? formatMarkdown(message.content || '') : `<p>${escapeHTML(message.content || '')}</p>`;
  const actions = message.role === 'assistant' && message.content
    ? '<div class="message-actions"><button type="button" data-action="copy-answer">Copy</button><button type="button" data-action="save-note">Save as a field note</button><button type="button" data-action="retry-answer">Try another answer</button></div>'
    : '';
  row.innerHTML = `${icon}<div class="message-body"><span class="message-role">${message.role === 'user' ? 'You' : 'Orbit'}</span><div class="message-content">${content}</div>${actions}</div>`;
  return row;
}

function renderConversation() {
  const chat = currentChat();
  ui.list.replaceChildren();
  document.querySelector('#topbar-title').textContent = chat?.title || 'New conversation';
  document.querySelector('#rename-chat').classList.toggle('hidden', !chat);
  ui.welcome.classList.toggle('hidden', Boolean(chat));
  ui.list.classList.toggle('has-messages', Boolean(chat));
  if (!chat) return;
  chat.messages.forEach((message, index) => ui.list.append(makeMessage(message, index)));
  ui.list.scrollTop = ui.list.scrollHeight;
}

function makeHistoryRow(chat) {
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
    renderConversation();
    closeMobileMenu();
  });
  const pin = document.createElement('button');
  pin.type = 'button';
  pin.className = 'history-pin';
  pin.textContent = chat.pinned ? '◆' : '◇';
  pin.title = chat.pinned ? 'Unpin conversation' : 'Pin conversation';
  pin.setAttribute('aria-label', pin.title);
  pin.addEventListener('click', () => {
    chat.pinned = !chat.pinned;
    saveChatAndRefresh();
    announce(chat.pinned ? 'Conversation pinned' : 'Conversation unpinned');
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
    renderConversation();
    announce('Conversation removed');
  });
  row.append(open, pin, remove);
  return row;
}

function renderHistory() {
  const query = ui.search.value.trim().toLowerCase();
  const visible = chats.filter(chat => chat.title.toLowerCase().includes(query)).sort((a, b) => Number(b.pinned) - Number(a.pinned) || (b.updatedAt || 0) - (a.updatedAt || 0));
  const pinned = visible.filter(chat => chat.pinned);
  const recent = visible.filter(chat => !chat.pinned);
  ui.pinned.replaceChildren();
  ui.history.replaceChildren();
  pinned.forEach(chat => ui.pinned.append(makeHistoryRow(chat)));
  recent.forEach(chat => ui.history.append(makeHistoryRow(chat)));
  document.querySelector('.sidebar-label').classList.toggle('hidden', !pinned.length && !query);
  document.querySelector('.recent-label').classList.toggle('hidden', !recent.length && !query);
  if (!pinned.length && !recent.length) {
    const empty = document.createElement('p');
    empty.className = 'history-empty';
    empty.textContent = query ? 'No matching conversations' : 'Your conversations will appear here';
    ui.history.append(empty);
  }
}

function saveChatAndRefresh() {
  persistChats();
  renderHistory();
}

function changeConnectionStatus(connected) {
  ui.status.classList.toggle('is-connected', connected);
  ui.status.querySelector('span').textContent = connected ? 'Ready to chat' : 'Not connected';
  document.querySelector('#provider-label').textContent = connected ? `${preferences.provider === 'custom' ? 'Custom provider' : preferences.provider} · connected` : 'Connect an AI provider';
}

function showSettings() {
  ui.key.value = sessionStorage.getItem(SECRET_KEY) || '';
  ui.provider.value = preferences.provider;
  ui.endpoint.value = preferences.endpoint || '';
  ui.customModel.value = preferences.customModel || '';
  ui.model.value = preferences.model || 'openai/gpt-4o-mini';
  setProviderFields();
  document.querySelector('#settings-error').textContent = '';
  ui.dialog.showModal();
  if (!ui.key.value) ui.key.focus();
}

function setProviderFields() {
  const custom = ui.provider.value === 'custom';
  ui.customFields.classList.toggle('hidden', !custom);
  ui.model.classList.toggle('hidden', custom);
  document.querySelector('label[for="model-select"]').classList.toggle('hidden', custom);
}

function resizeComposer() {
  ui.input.style.height = 'auto';
  ui.input.style.height = `${Math.min(ui.input.scrollHeight, 180)}px`;
}

async function sendMessage() {
  if (activeRequest) return;
  const text = ui.input.value.trim();
  if (!text) return;
  if (!sessionStorage.getItem(SECRET_KEY)) {
    showSettings();
    document.querySelector('#settings-error').textContent = 'Add an API key to start a conversation.';
    return;
  }
  let chat = currentChat();
  if (!chat) {
    chat = { id: makeId(), title: text.replace(/\s+/g, ' ').slice(0, 42), messages: [], updatedAt: Date.now(), pinned: false };
    chats.unshift(chat);
    activeChatId = chat.id;
  }
  chat.messages.push({ role: 'user', content: text });
  ui.input.value = '';
  resizeComposer();
  await runAssistant(chat, chat.messages.length - 1);
}

async function runAssistant(chat, userIndex) {
  const reply = { role: 'assistant', content: '' };
  chat.messages = chat.messages.slice(0, userIndex + 1).concat(reply);
  chat.updatedAt = Date.now();
  saveChatAndRefresh();
  renderConversation();
  const replyIndex = chat.messages.length - 1;
  const row = ui.list.querySelector(`[data-index="${replyIndex}"]`);
  activeRequest = new AbortController();
  ui.send.classList.add('hidden');
  ui.stop.classList.remove('hidden');
  try {
    await requestCompletion(chat, userIndex, reply, row, activeRequest.signal);
  } catch (error) {
    if (error.name !== 'AbortError') {
      reply.content = error.message || 'That request did not go through. Check the connection and try again.';
      row.querySelector('.message-content').textContent = reply.content;
    }
  } finally {
    activeRequest = null;
    ui.send.classList.remove('hidden');
    ui.stop.classList.add('hidden');
    chat.updatedAt = Date.now();
    saveChatAndRefresh();
  }
}

async function requestCompletion(chat, userIndex, reply, row, signal) {
  const provider = preferences.provider;
  const endpoint = provider === 'openai' ? 'https://api.openai.com/v1/chat/completions'
    : provider === 'custom' ? preferences.endpoint : 'https://openrouter.ai/api/v1/chat/completions';
  const model = provider === 'custom' ? preferences.customModel : preferences.model;
  const style = STYLE_PROMPTS[document.querySelector('#mode-select').value];
  const messages = chat.messages.slice(0, userIndex + 1).map(({ role, content }) => ({ role, content }));
  if (style) messages.unshift({ role: 'system', content: style });
  const response = await fetch(endpoint, {
    method: 'POST', signal,
    headers: {
      Authorization: `Bearer ${sessionStorage.getItem(SECRET_KEY)}`,
      'Content-Type': 'application/json',
      ...(provider === 'openrouter' ? { 'HTTP-Referer': window.location.origin, 'X-Title': 'Orbit AI Workspace' } : {})
    },
    body: JSON.stringify({ model, messages, stream: true, temperature: 0.7 })
  });
  if (!response.ok) {
    const details = await response.json().catch(() => ({}));
    throw new Error(details.error?.message || details.message || `Provider returned ${response.status}`);
  }
  if (!response.body) throw new Error('This browser could not read the streaming response.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  let ended = false;
  while (!ended) {
    const { value, done } = await reader.read();
    if (done) break;
    pending += decoder.decode(value, { stream: true });
    const lines = pending.split(/\r?\n/);
    pending = lines.pop() || '';
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const event = line.slice(5).trim();
      if (event === '[DONE]') { ended = true; break; }
      try {
        const fragment = JSON.parse(event).choices?.[0]?.delta?.content;
        if (typeof fragment === 'string') {
          reply.content += fragment;
          row.querySelector('.message-content').innerHTML = formatMarkdown(reply.content);
          ui.list.scrollTop = ui.list.scrollHeight;
        }
      } catch {
        // A provider can split events over transport chunks; malformed frames aren't useful.
      }
    }
  }
  if (!reply.content && !signal.aborted) throw new Error('The model returned an empty reply. Try another model or send again.');
  if (signal.aborted) announce('Response stopped');
  row.querySelector('.message-actions')?.remove();
  if (reply.content) row.insertAdjacentHTML('beforeend', '<div class="message-actions"><button type="button" data-action="copy-answer">Copy</button><button type="button" data-action="save-note">Save as a field note</button><button type="button" data-action="retry-answer">Try another answer</button></div>');
}

function newConversation() {
  activeChatId = null;
  renderHistory();
  renderConversation();
  ui.input.focus();
  closeMobileMenu();
}

function closeMobileMenu() {
  ui.sidebar.classList.remove('is-open');
  ui.scrim.classList.remove('is-visible');
}

function exportConversation() {
  const chat = currentChat();
  if (!chat || !chat.messages.length) return announce('There is no conversation to export yet');
  const markdown = `# ${chat.title}\n\n${chat.messages.map(message => `**${message.role === 'user' ? 'You' : 'Orbit'}**\n\n${message.content}`).join('\n\n---\n\n')}\n`;
  const file = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${chat.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'orbit-chat'}.md`;
  link.click();
  URL.revokeObjectURL(url);
  announce('Conversation exported as Markdown');
}

function renderNotes() {
  ui.notes.replaceChildren();
  if (!notes.length) {
    const empty = document.createElement('p');
    empty.className = 'notes-empty';
    empty.textContent = 'Nothing saved yet. Use “Save as a field note” beneath an answer to keep it close.';
    ui.notes.append(empty);
    return;
  }
  notes.forEach(note => {
    const card = document.createElement('article');
    card.className = 'note-card';
    const heading = document.createElement('strong');
    heading.textContent = note.title;
    const text = document.createElement('p');
    text.textContent = note.content;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Remove note';
    remove.addEventListener('click', () => {
      notes = notes.filter(item => item.id !== note.id);
      saveObject(NOTE_KEY, notes);
      renderNotes();
      announce('Field note removed');
    });
    card.append(heading, text, remove);
    ui.notes.append(card);
  });
}

ui.send.addEventListener('click', sendMessage);
ui.input.addEventListener('input', resizeComposer);
ui.input.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); sendMessage(); }
});
ui.stop.addEventListener('click', () => activeRequest?.abort());
document.querySelector('#new-chat').addEventListener('click', newConversation);
document.querySelector('#open-settings').addEventListener('click', showSettings);
document.querySelector('#welcome-settings').addEventListener('click', showSettings);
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
  saveObject(PREF_KEY, preferences);
  changeConnectionStatus(true);
  ui.dialog.close();
  announce('Your AI connection is ready');
});
document.querySelector('#forget-key').addEventListener('click', () => {
  sessionStorage.removeItem(SECRET_KEY);
  changeConnectionStatus(false);
  ui.dialog.close();
  announce('AI provider disconnected');
});
ui.provider.addEventListener('change', setProviderFields);
document.querySelector('#reveal-key').addEventListener('click', event => {
  ui.key.type = ui.key.type === 'password' ? 'text' : 'password';
  event.currentTarget.textContent = ui.key.type === 'password' ? 'Show' : 'Hide';
});
ui.search.addEventListener('input', renderHistory);
document.querySelector('#export-chat').addEventListener('click', exportConversation);
document.querySelector('#rename-chat').addEventListener('click', () => {
  const chat = currentChat();
  if (!chat) return;
  const title = window.prompt('Give this conversation a name', chat.title);
  if (title?.trim()) { chat.title = title.trim().slice(0, 72); saveChatAndRefresh(); renderConversation(); }
});
document.querySelector('#starter-grid').addEventListener('click', event => {
  const card = event.target.closest('[data-prompt]');
  if (card) { ui.input.value = card.dataset.prompt; resizeComposer(); ui.input.focus(); }
});
document.querySelector('#message-list').addEventListener('click', async event => {
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (!action) {
    const copyCode = event.target.closest('.copy-code');
    if (!copyCode) return;
    try { await navigator.clipboard.writeText(copyCode.closest('.code-card').querySelector('code').textContent); copyCode.textContent = 'Copied'; setTimeout(() => { copyCode.textContent = 'Copy'; }, 1400); }
    catch { announce('Clipboard access is unavailable in this browser'); }
    return;
  }
  const row = event.target.closest('.message-row');
  const index = Number(row.dataset.index);
  const chat = currentChat();
  const message = chat?.messages[index];
  if (!message) return;
  if (action === 'copy-answer') {
    try { await navigator.clipboard.writeText(message.content); announce('Answer copied'); }
    catch { announce('Clipboard access is unavailable in this browser'); }
  }
  if (action === 'save-note') {
    notes.unshift({ id: makeId(), title: chat.title, content: message.content, createdAt: Date.now() });
    saveObject(NOTE_KEY, notes);
    announce('Saved to your field notes');
  }
  if (action === 'retry-answer') {
    if (activeRequest) return;
    const userIndex = index - 1;
    if (userIndex >= 0 && chat.messages[userIndex]?.role === 'user') await runAssistant(chat, userIndex);
  }
});
document.querySelector('#notes-button').addEventListener('click', () => { renderNotes(); ui.notesDialog.showModal(); });
document.querySelector('#close-notes').addEventListener('click', () => ui.notesDialog.close());
document.querySelector('#theme-toggle').addEventListener('click', () => {
  const light = document.body.classList.toggle('light-theme');
  localStorage.setItem('orbit.light-theme', light ? 'yes' : 'no');
  document.querySelector('#theme-toggle').textContent = light ? '☾' : '☼';
});
document.querySelector('#mobile-menu').addEventListener('click', () => { ui.sidebar.classList.add('is-open'); ui.scrim.classList.add('is-visible'); });
ui.scrim.addEventListener('click', closeMobileMenu);
document.addEventListener('keydown', event => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); newConversation(); }
  if (event.key === 'Escape') closeMobileMenu();
});

if (localStorage.getItem('orbit.light-theme') === 'yes') {
  document.body.classList.add('light-theme');
  document.querySelector('#theme-toggle').textContent = '☾';
}
changeConnectionStatus(Boolean(sessionStorage.getItem(SECRET_KEY)));
renderHistory();
renderConversation();
if (!sessionStorage.getItem(SECRET_KEY)) setTimeout(() => announce('Connect your own API key in Workspace settings to begin.'), 700);
