// AI assistant: the user pastes their own API key (OpenRouter or Anthropic) and picks a model.
// The key stays in the main process (encrypted with Windows' safeStorage) and is
// never sent to the page.
const { app, ipcMain, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
// The app must still start if the SDK is missing; then only Anthropic keys stop working
let Anthropic = null;
try { ({ Anthropic } = require('@anthropic-ai/sdk')); } catch {}

const OPENROUTER = 'https://openrouter.ai/api/v1';
const DEFAULT_MODEL = { openrouter: 'anthropic/claude-opus-5.5', anthropic: 'claude-opus-5-5' };
const keyFile = () => path.join(app.getPath('userData'), 'ai-key.bin');
const settingsFile = () => path.join(app.getPath('userData'), 'ai-settings.json');

const providerOf = (key) => (/^sk-or-/.test(key || '') ? 'openrouter' : /^sk-ant-/.test(key || '') ? 'anthropic' : null);

function saveKey(key) {
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  const data = safeStorage.isEncryptionAvailable()
    ? Buffer.concat([Buffer.from('E1'), safeStorage.encryptString(key)])
    : Buffer.from('P1' + key, 'utf8');
  fs.writeFileSync(keyFile(), data);
}

function loadKey() {
  try {
    const data = fs.readFileSync(keyFile());
    const tag = data.subarray(0, 2).toString();
    if (tag === 'E1') return safeStorage.decryptString(data.subarray(2));
    if (tag === 'P1') return data.subarray(2).toString('utf8');
  } catch {}
  return null;
}

function loadSettings() {
  try { return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) || {}; } catch { return {}; }
}
function saveSettings(s) {
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  fs.writeFileSync(settingsFile(), JSON.stringify(s, null, 2));
}
function currentModel(provider) {
  const s = loadSettings();
  return (s.models && s.models[provider]) || DEFAULT_MODEL[provider];
}

const maskKey = (k) => (k ? k.slice(0, 10) + '…' + k.slice(-4) : null);

// The language reference goes into the system prompt (cached, so it is cheap after the first message)
let languageRef = '';
try { languageRef = fs.readFileSync(path.join(__dirname, '..', 'LANGUAGE.md'), 'utf8'); } catch {}

const SYSTEM_INTRO = `You are the AI assistant built into ClayStudio, a 3D modeling app where models are written in the Clay language.
The user describes what they want; you write or change the Clay code for them.

Rules:
- Answer in the language the user writes in. Keep the explanation short (1-3 sentences).
- When you create or change the model, put the COMPLETE new Clay code in exactly one \`\`\`clay code block. Never send only a part of the code: the block replaces everything in the editor.
- If the user only asks a question and no code change is needed, answer without a code block.
- Only use commands from the reference below. The Y axis points up and the ground is at y = 0.
- Make models look good: sensible proportions, colors and materials, named parts, comments in the user's language.
- Prefer define/group/array/repeat to keep code short. For figures use smooth, joint/pose, on "part" + aim out, loft and pipe profile.
- If the current code has an error, fix it.

Clay language reference:
`;
const SYSTEM = () => SYSTEM_INTRO + languageRef;

let current = null; // { abort() } of the running request

class AiError extends Error {}

// ---------------------------------------------------------------------------
// Anthropic (key starts with sk-ant-)
// ---------------------------------------------------------------------------

function anthropicError(err) {
  if (!Anthropic) return String((err && err.message) || err);
  if (err instanceof Anthropic.AuthenticationError) return 'The API key is not valid. Check it and paste it again.';
  if (err instanceof Anthropic.PermissionDeniedError) return 'This API key is not allowed to use this model.';
  if (err instanceof Anthropic.NotFoundError) return 'This model does not exist. Choose another model under ⚙.';
  if (err instanceof Anthropic.RateLimitError) return 'Too many requests right now. Wait a moment and try again.';
  if (err instanceof Anthropic.APIConnectionError) return 'No connection to the Claude API. Check your internet.';
  if (err instanceof Anthropic.APIError) {
    const msg = (err.error && err.error.error && err.error.error.message) || err.message || '';
    if (/credit balance/i.test(msg)) return 'Your API account has no credits left. Add credits under Billing at console.anthropic.com.';
    return `Claude API error ${err.status || ''}: ${msg}`.trim();
  }
  return String((err && err.message) || err);
}

async function anthropicAsk(key, model, msgs, onText) {
  if (!Anthropic) throw new AiError('Anthropic keys are not supported in this build. Use an OpenRouter key.');
  const client = new Anthropic({ apiKey: key });
  const params = {
    model,
    max_tokens: 32000,
    system: [{ type: 'text', text: SYSTEM(), cache_control: { type: 'ephemeral' } }],
    messages: msgs,
  };
  // Settings only the newest Claude models accept
  if (/^claude-opus-5-5/.test(model)) {
    Object.assign(params, { thinking: { type: 'adaptive' }, output_config: { effort: 'medium' }, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
  }
  const stream = client.beta.messages.stream(params);
  current = stream;
  stream.on('text', onText);
  try {
    const final = await stream.finalMessage();
    if (final.stop_reason === 'refusal') throw new AiError('Claude declined this request. Try describing it differently.');
    const text = final.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    return { text, truncated: final.stop_reason === 'max_tokens' };
  } catch (err) {
    if (err instanceof Anthropic.APIUserAbortError) throw Object.assign(new AiError('stopped'), { stopped: true });
    if (err instanceof AiError) throw err;
    throw new AiError(anthropicError(err));
  }
}

async function anthropicModels(key) {
  if (!Anthropic) throw new Error('Anthropic keys are not supported in this build.');
  const out = [];
  for await (const m of new Anthropic({ apiKey: key }).models.list({ limit: 100 })) out.push({ id: m.id, name: m.display_name || m.id });
  return out;
}

// ---------------------------------------------------------------------------
// OpenRouter (key starts with sk-or-): one key for models from many companies
// ---------------------------------------------------------------------------

const orHeaders = (key) => ({
  Authorization: `Bearer ${key}`,
  'Content-Type': 'application/json',
  'HTTP-Referer': 'https://github.com/KingTomate/ClayStudio',
  'X-Title': 'ClayStudio',
});

function openrouterError(status, body) {
  const msg = (body && body.error && (body.error.message || body.error.code)) || '';
  if (status === 401) return 'The OpenRouter key is not valid. Check it and paste it again.';
  if (status === 402) return 'Your OpenRouter account has no credits left. Add credits at openrouter.ai/settings/credits.';
  if (/image/i.test(msg)) return 'This model cannot look at pictures. For the self-check choose a model with vision under ⚙ (e.g. anthropic/claude-opus-5.5).';
  if (status === 404 || /not a valid model|no endpoints found/i.test(msg)) return 'OpenRouter does not know this model. Choose another model under ⚙.';
  if (status === 429) return 'Too many requests right now. Wait a moment and try again.';
  return `OpenRouter error ${status || ''}: ${msg || 'unknown error'}`.trim();
}

async function openrouterAsk(key, model, msgs, onText) {
  const ctrl = new AbortController();
  current = { abort: () => ctrl.abort() };
  let res;
  try {
    res = await fetch(`${OPENROUTER}/chat/completions`, {
      method: 'POST',
      headers: orHeaders(key),
      signal: ctrl.signal,
      body: JSON.stringify({ model, stream: true, max_tokens: 32000, messages: [{ role: 'system', content: SYSTEM() }, ...msgs] }),
    });
  } catch (err) {
    if (err.name === 'AbortError') throw Object.assign(new AiError('stopped'), { stopped: true });
    throw new AiError('No connection to OpenRouter. Check your internet.');
  }
  if (!res.ok) {
    let body = null;
    try { body = await res.json(); } catch {}
    throw new AiError(openrouterError(res.status, body));
  }
  // Server-sent events: "data: {json}" lines, ": comment" lines, "data: [DONE]" at the end
  let text = '';
  let finish = null;
  let buf = '';
  const decoder = new TextDecoder();
  try {
    for await (const chunk of res.body) {
      buf += decoder.decode(chunk, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') continue;
        let ev;
        try { ev = JSON.parse(data); } catch { continue; }
        if (ev.error) throw new AiError(openrouterError(ev.error.code, ev));
        const choice = ev.choices && ev.choices[0];
        if (!choice) continue;
        const piece = choice.delta && choice.delta.content;
        if (piece) { text += piece; onText(piece); }
        if (choice.finish_reason) finish = choice.finish_reason;
      }
    }
  } catch (err) {
    if (err.name === 'AbortError') throw Object.assign(new AiError('stopped'), { stopped: true });
    if (err instanceof AiError) throw err;
    throw new AiError('The connection to OpenRouter was interrupted. Try again.');
  }
  if (!text && finish === 'content_filter') throw new AiError('The model declined this request. Try describing it differently.');
  return { text, truncated: finish === 'length' };
}

async function openrouterModels() {
  const res = await fetch(`${OPENROUTER}/models`);
  if (!res.ok) throw new Error('Could not load the model list.');
  const { data } = await res.json();
  return data
    .filter((m) => !/:batch$/.test(m.id) && (!m.architecture || (m.architecture.output_modalities || ['text']).includes('text')))
    .sort((a, b) => (b.created || 0) - (a.created || 0))
    .map((m) => ({ id: m.id, name: m.name || m.id }));
}

// ---------------------------------------------------------------------------

function setupAi() {
  ipcMain.handle('ai-key-info', () => {
    const key = loadKey();
    const provider = providerOf(key);
    return { hasKey: !!key, masked: maskKey(key), provider, model: provider ? currentModel(provider) : null };
  });

  ipcMain.handle('ai-set-key', async (_e, raw) => {
    const key = String(raw || '').trim();
    const provider = providerOf(key);
    if (!provider || key.length < 24) return { ok: false, error: 'Paste an OpenRouter key (sk-or-…) or an Anthropic key (sk-ant-…).' };
    try {
      // Free check that the key works
      if (provider === 'anthropic' && !Anthropic) return { ok: false, error: 'Anthropic keys are not supported in this build. Use an OpenRouter key.' };
      if (provider === 'anthropic') await new Anthropic({ apiKey: key }).models.list({ limit: 1 });
      else {
        const res = await fetch(`${OPENROUTER}/key`, { headers: orHeaders(key) });
        if (!res.ok) { let b = null; try { b = await res.json(); } catch {} return { ok: false, error: openrouterError(res.status, b) }; }
      }
    } catch (err) {
      return { ok: false, error: provider === 'anthropic' ? anthropicError(err) : 'No connection to OpenRouter. Check your internet.' };
    }
    saveKey(key);
    return { ok: true, masked: maskKey(key), provider, model: currentModel(provider) };
  });

  ipcMain.handle('ai-clear-key', () => {
    try { fs.unlinkSync(keyFile()); } catch {}
    return { ok: true };
  });

  ipcMain.handle('ai-models', async () => {
    const key = loadKey();
    const provider = providerOf(key);
    if (!provider) return { ok: false, error: 'Paste your API key first.' };
    try {
      const models = provider === 'openrouter' ? await openrouterModels() : await anthropicModels(key);
      return { ok: true, models, model: currentModel(provider) };
    } catch (err) {
      return { ok: false, error: provider === 'anthropic' ? anthropicError(err) : String(err.message || err) };
    }
  });

  ipcMain.handle('ai-set-model', (_e, model) => {
    const provider = providerOf(loadKey());
    const id = String(model || '').trim();
    if (!provider) return { ok: false, error: 'Paste your API key first.' };
    if (!/^[\w.:/~@-]{2,120}$/.test(id)) return { ok: false, error: 'That is not a valid model name.' };
    const s = loadSettings();
    s.models = { ...(s.models || {}), [provider]: id };
    saveSettings(s);
    return { ok: true, model: id };
  });

  ipcMain.on('ai-stop', () => { if (current) current.abort(); });

  // history: [{ role: 'user'|'assistant', content: string }], code: current editor text, error: current error or null,
  // images: PNG screenshots (base64) for the last message, variants: ask for several versions
  ipcMain.handle('ai-ask', async (e, { history, code, error, images, variants }) => {
    const key = loadKey();
    const provider = providerOf(key);
    if (!provider) return { ok: false, error: 'Paste your API key first.' };
    if (current) current.abort();

    const msgs = (history || []).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content) }));
    const last = msgs[msgs.length - 1];
    if (!last || last.role !== 'user') return { ok: false, error: 'Nothing to send.' };
    last.content = `Current code in the editor:\n\`\`\`clay\n${code || ''}\n\`\`\`\n` +
      (error ? `Current error: ${error}\n` : '') +
      `\nRequest: ${last.content}` +
      (variants ? `\n\nFor this request only: give ${Number(variants) || 3} clearly different variants instead of one. Before each one write a line "### Variant N: short title", then its COMPLETE code in its own \`\`\`clay block.` : '');
    const pics = (Array.isArray(images) ? images : []).filter((x) => typeof x === 'string' && x.length < 8e6).slice(0, 4);
    if (pics.length) {
      last.content = provider === 'openrouter'
        ? [{ type: 'text', text: last.content }, ...pics.map((p) => ({ type: 'image_url', image_url: { url: 'data:image/png;base64,' + p } }))]
        : [...pics.map((p) => ({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: p } })), { type: 'text', text: last.content }];
    }

    const model = currentModel(provider);
    const onText = (t) => { if (!e.sender.isDestroyed()) e.sender.send('ai-chunk', t); };
    try {
      const r = provider === 'openrouter' ? await openrouterAsk(key, model, msgs, onText) : await anthropicAsk(key, model, msgs, onText);
      return { ok: true, ...r, model };
    } catch (err) {
      if (err.stopped) return { ok: false, stopped: true };
      return { ok: false, error: err instanceof AiError ? err.message : String(err.message || err) };
    } finally {
      current = null;
    }
  });
}

module.exports = { setupAi, _test: { openrouterAsk, openrouterModels, providerOf } };
