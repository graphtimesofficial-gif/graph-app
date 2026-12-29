// Browser implementation of the same `window.graph` API the desktop app uses.
// Tokens stay on this phone (localStorage). Requests go straight to Telegram.
(() => {
  const KEY = 'graph.cfg.v2';
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || { bots: [] }; } catch { return { bots: [] }; } };
  const write = (c) => localStorage.setItem(KEY, JSON.stringify(c));
  const bots = () => read().bots || [];
  const findBot = (id) => bots().find((b) => b.id === id);
  const pub = (b) => ({ id: b.id, username: b.username, name: b.name, target: b.target || '', graph: !!b.graph, botId: b.botId || null });
  const rid = () => 'b' + Math.random().toString(16).slice(2, 14);

  const cleanToken = (t) => String(t || '').replace(/[\s\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '').replace(/^bot/i, '');
  function cleanTarget(t) {
    t = String(t || '').trim().replace(/^https?:\/\/t\.me\//i, '').replace(/\/$/, '');
    if (!t) return '';
    if (/^-?\d+$/.test(t)) return t;
    return '@' + t.replace(/^@/, '');
  }

  async function tgRaw(token, method, params = {}) {
    try {
      // form-encoded body keeps this a "simple" request (no CORS preflight)
      const body = new URLSearchParams();
      for (const [k, v] of Object.entries(params)) body.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
      const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', body });
      const j = await r.json();
      if (!j.ok && (j.error_code === 401 || j.error_code === 404)) j.kind = 'AUTH';
      return j;
    } catch (e) { return { ok: false, kind: 'NETWORK', description: String(e.message || e) }; }
  }
  async function tg(id, method, params) {
    const b = findBot(id); if (!b) return { ok: false, description: 'NO_BOT' };
    return tgRaw(b.token, method, params);
  }

  function decode(s) {
    const d = document.createElement('textarea');
    d.innerHTML = s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '');
    return d.value.trim();
  }

  async function posts(id) {
    const b = findBot(id);
    if (!b || !b.target) return { ok: false, description: 'NO_TARGET' };
    // 1) public web preview (works only if the browser allows it)
    if (b.target.startsWith('@')) {
      try {
        const html = await (await fetch('https://t.me/s/' + b.target.slice(1))).text();
        const out = [];
        for (const blk of html.split('tgme_widget_message_wrap').slice(1)) {
          const pid = (blk.match(/data-post="[^"\/]+\/(\d+)"/) || [])[1];
          if (!pid || blk.includes('service_message')) continue;
          const tm = (blk.match(/<time[^>]*datetime="([^"]+)"/) || [])[1];
          const txt = (blk.match(/tgme_widget_message_text[^>]*>([\s\S]*?)<\/div>/) || [])[1];
          const doc = (blk.match(/tgme_widget_message_document_title[^>]*>([\s\S]*?)<\/div>/) || [])[1];
          const text = txt ? decode(txt) : '';
          if (!text && !doc) continue;
          out.push({ id: +pid, date: tm || null, text, doc: doc ? decode(doc) : null });
        }
        if (out.length) return { ok: true, posts: out.reverse() };
      } catch { /* blocked by CORS, fall back */ }
    }
    // 2) fallback: channel posts the bot has seen in the last 24h + posts sent from this app
    const r = await tg(id, 'getUpdates', { limit: 100, timeout: 0, allowed_updates: ['channel_post', 'message'] });
    const seen = new Map();
    (read().sent?.[id] || []).forEach((p) => seen.set(p.id, p));
    if (r.ok) for (const u of r.result) {
      const m = u.channel_post; if (!m) continue;
      seen.set(m.message_id, { id: m.message_id, date: m.date * 1000, text: m.text || m.caption || '', doc: m.document ? m.document.file_name : null });
    }
    const list = [...seen.values()].sort((a, b) => b.id - a.id);
    return list.length ? { ok: true, posts: list } : { ok: false, description: r.ok ? 'EMPTY' : r.description };
  }

  async function pinned(id) {
    const b = findBot(id);
    if (!b || !b.target) return { ok: false, description: 'NO_TARGET' };
    const chat = await tg(id, 'getChat', { chat_id: b.target });
    if (!chat.ok) return chat;
    const pm = chat.result.pinned_message;
    if (!pm) return { ok: false, description: 'NO_PINNED' };
    if (pm.document && /\.(md|txt)$/i.test(pm.document.file_name || '') && pm.document.file_size < 2e6) {
      const f = await tg(id, 'getFile', { file_id: pm.document.file_id });
      if (!f.ok) return f;
      try {
        const r = await fetch(`https://api.telegram.org/file/bot${b.token}/${f.result.file_path}`);
        return { ok: true, markdown: await r.text(), name: pm.document.file_name };
      } catch {
        return { ok: true, text: pm.caption || ('📎 ' + pm.document.file_name), name: pm.document.file_name };
      }
    }
    return { ok: true, text: pm.text || pm.caption || '', name: pm.document ? pm.document.file_name : null };
  }

  // Peek only: no offset is sent, so nothing is acknowledged or consumed.
  async function inbox(id) {
    const r = await tg(id, 'getUpdates', { limit: 50, timeout: 0 });
    if (!r.ok) return r;
    const items = [];
    for (const u of r.result) {
      const m = u.message || u.edited_message; if (!m) continue;
      const from = m.from ? [m.from.first_name, m.from.last_name].filter(Boolean).join(' ') + (m.from.username ? ' @' + m.from.username : '') : (m.chat.title || '');
      items.push({ id: u.update_id, date: m.date * 1000, from, text: m.text || m.caption || (m.document ? '📎 ' + m.document.file_name : m.photo ? '🖼 عکس' : m.sticker ? 'استیکر ' + (m.sticker.emoji || '') : '[پیام]') });
    }
    return { ok: true, items: items.reverse() };
  }

  async function status(id) {
    const b = findBot(id);
    const me = await tg(id, 'getMe');
    let member = null, chat = null, hook = null;
    if (me.ok) {
      hook = await tg(id, 'getWebhookInfo');
      if (b.target) {
        member = await tg(id, 'getChatMember', { chat_id: b.target, user_id: me.result.id });
        chat = await tg(id, 'getChat', { chat_id: b.target });
      }
      const c = read(); const x = c.bots.find((y) => y.id === id);
      if (x) { x.username = me.result.username; x.name = me.result.first_name; write(c); }
    }
    return {
      ok: me.ok, kind: me.kind, bot: me.ok ? me.result : null, error: me.ok ? null : me.description,
      target: b ? b.target : '',
      channel: chat && chat.ok ? { title: chat.result.title || chat.result.first_name, username: chat.result.username, type: chat.result.type } : null,
      chatError: chat && !chat.ok ? chat.description : null,
      botStatus: member && member.ok ? member.result.status : null,
      canPost: member && member.ok ? !!(member.result.can_post_messages || member.result.status === 'creator' || (chat && chat.ok && chat.result.type !== 'channel')) : false,
      webhook: hook && hook.ok ? hook.result.url || '' : ''
    };
  }

  window.graph = {
    listBots: async () => { const c = read(); return { bots: (c.bots || []).map(pub), active: c.active || null }; },
    addBot: async (token, target) => {
      token = cleanToken(token);
      if (!/^\d+:[\w-]{30,}$/.test(token)) return { ok: false, description: 'BAD_FORMAT' };
      const me = await tgRaw(token, 'getMe');
      if (!me.ok) return me;
      const c = read(); c.bots = c.bots || [];
      const ex = c.bots.find((b) => b.botId === me.result.id);
      if (ex) { Object.assign(ex, { token, name: me.result.first_name, username: me.result.username }); if (target) ex.target = cleanTarget(target); c.active = ex.id; }
      else {
        const b = { id: rid(), botId: me.result.id, username: me.result.username, name: me.result.first_name, target: cleanTarget(target), token, graph: me.result.username === 'graph1726_bot' };
        c.bots.push(b); c.active = b.id;
      }
      write(c);
      return { ok: true, result: me.result, active: c.active };
    },
    removeBot: async (id) => {
      const c = read(); c.bots = (c.bots || []).filter((b) => b.id !== id);
      if (c.sent) delete c.sent[id];
      if (c.active === id) c.active = c.bots[0] ? c.bots[0].id : null;
      write(c); return { ok: true, active: c.active };
    },
    selectBot: async (id) => { const c = read(); c.active = id; write(c); return true; },
    setTarget: async (id, t) => { const c = read(); const b = c.bots.find((x) => x.id === id); if (!b) return { ok: false }; b.target = cleanTarget(t); write(c); return { ok: true, target: b.target }; },
    status, posts, pinned, inbox,
    send: async (id, text) => {
      const b = findBot(id); if (!b || !b.target) return { ok: false, description: 'NO_TARGET' };
      text = String(text || '').trim();
      if (!text) return { ok: false, description: 'EMPTY' };
      if (text.length > 4000) return { ok: false, description: 'TOO_LONG' };
      const r = await tg(id, 'sendMessage', { chat_id: b.target, text });
      if (r.ok) {
        const c = read(); c.sent = c.sent || {}; const l = (c.sent[id] = c.sent[id] || []);
        l.unshift({ id: r.result.message_id, date: r.result.date * 1000, text }); c.sent[id] = l.slice(0, 30); write(c);
      }
      return r;
    },
    getProxy: async () => '',
    setProxy: async () => ({ ok: true }),
    open: async (url) => { if (/^https:\/\/(t\.me|drive\.google\.com)\//.test(url)) window.open(url, '_blank', 'noopener'); },
    meta: async () => ({ version: '2.0 iOS' })
  };
})();
