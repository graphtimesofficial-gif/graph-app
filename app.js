(() => {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const G = window.gsap;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches || !G;
  const fa = (n) => String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const titles = { dash: 'داشبورد', reports: 'پیام‌های کانال', inbox: 'پیام‌های دریافتی', pinned: 'سند پین‌شده', send: 'ارسال پیام', conn: 'اتصال‌ها', settings: 'تنظیمات' };
  const state = { bots: [], active: null, view: 'dash', data: {} };
  let timer = null, started = false;

  const cur = () => state.bots.find((b) => b.id === state.active);
  const D = () => (state.data[state.active] ||= { posts: [], inbox: [], pinned: null, status: null });

  function toast(msg) {
    const t = $('#toast'); t.textContent = msg;
    if (reduce) { t.style.transform = 'translateX(-50%) translateY(0)'; setTimeout(() => (t.style.transform = ''), 2500); return; }
    G.timeline().to(t, { y: -140, duration: .4, ease: 'back.out(1.7)' }).to(t, { y: 0, duration: .3, delay: 2.2 });
  }
  const fmtDate = (v) => { if (!v) return ''; try { return new Date(v).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran', dateStyle: 'medium', timeStyle: 'short' }); } catch { return ''; } };
  function countUp(el, to) {
    if (reduce) { el.textContent = fa(to); return; }
    const o = { v: 0 }; G.to(o, { v: to, duration: 1.1, ease: 'power2.out', onUpdate: () => (el.textContent = fa(Math.round(o.v))) });
  }
  function pressFx() {
    if (reduce) return;
    $$('.btn,.nav,.bot').forEach((b) => {
      if (b._fx) return; b._fx = 1;
      b.addEventListener('mouseenter', () => G.to(b, { scale: 1.03, duration: .2 }));
      b.addEventListener('mouseleave', () => G.to(b, { scale: 1, duration: .2 }));
      b.addEventListener('mousedown', () => G.to(b, { scale: .95, duration: .1 }));
      b.addEventListener('mouseup', () => G.to(b, { scale: 1.03, duration: .15 }));
    });
  }
  let ambientOn = false;
  function ambient() {
    if (reduce || ambientOn) return; ambientOn = true;
    G.to('.g1', { x: 60, y: 40, opacity: .45, duration: 6, yoyo: true, repeat: -1, ease: 'sine.inOut' });
    G.to('.g2', { x: -50, y: -30, opacity: .28, duration: 7, yoyo: true, repeat: -1, ease: 'sine.inOut' });
    G.to('.g3', { scale: 1.3, duration: 5, yoyo: true, repeat: -1, ease: 'sine.inOut' });
    G.to('.dot', { boxShadow: '0 0 0 8px rgba(255,107,0,0)', duration: 1.4, repeat: -1, ease: 'power1.out' });
  }
  function animateView(id) {
    if (reduce) return;
    const items = $$(`#view-${id} > *, #view-${id} .stat, #view-${id} .post, #view-${id} .conn, #view-${id} .timeline li`);
    G.fromTo(items, { y: 22, opacity: 0 }, { y: 0, opacity: 1, duration: .5, stagger: .05, ease: 'power3.out', overwrite: true });
  }

  function parseWorklog(md) {
    const status = (md.match(/##\s*وضعیت فعلی\s*\n+([^\n#]+)/) || [])[1];
    const updated = (md.match(/آخرین به‌روزرسانی:\s*([^\n]+)/) || [])[1] || '';
    const heads = [...md.matchAll(/^#{2,3}\s*([^\n]+)/gm)].map((m) => m[1].trim());
    const items = [...md.matchAll(/^###\s*([^\n]+)/gm)].map((m) => m[1].trim());
    return { status: status && status.trim(), updated: updated.trim(), items: items.length ? items : heads, done: items.filter((t) => t.includes('✅')).length, active: items.filter((t) => t.includes('⏳')).length };
  }
  function safeHtml(html) {
    const d = document.createElement('div'); d.innerHTML = html;
    d.querySelectorAll('script,iframe,object,embed,style,link,img').forEach((n) => n.remove());
    d.querySelectorAll('*').forEach((n) => [...n.attributes].forEach((a) => { if (/^on/i.test(a.name) || /javascript:/i.test(a.value)) n.removeAttribute(a.name); }));
    d.querySelectorAll('a').forEach((a) => { const u = a.getAttribute('href'); a.removeAttribute('href'); if (u && /^https:\/\//.test(u)) a.dataset.open = u; });
    return d.innerHTML;
  }

  // ---------- render ----------
  function renderBots() {
    $('#botList').innerHTML = state.bots.map((b) => `
      <button class="bot ${b.id === state.active ? 'active' : ''}" data-bot="${esc(b.id)}">
        <span class="bav">${esc((b.name || b.username || '?').trim().charAt(0))}</span>
        <span><div class="bn">${esc(b.name || b.username)}</div><div class="bu">@${esc(b.username)}</div></span>
      </button>`).join('');
    pressFx();
  }
  function renderHeader() {
    const b = cur(); if (!b) return;
    $('#botSubtitle').textContent = `${b.name || ''} · @${b.username}${b.target ? ' · ' + b.target : ''}`;
    $('#sendTitle').textContent = b.target ? `ارسال پیام به ${b.target}` : 'برای ارسال، اول توی تنظیمات کانال این ربات رو مشخص کن';
    $('#sendBtn').disabled = !b.target;
    $('#targetEdit').value = b.target || '';
    $('#openTarget').classList.toggle('hidden', !(b.target && b.target.startsWith('@')));
  }
  function renderDash() {
    const d = D(), b = cur();
    const md = d.pinned && d.pinned.markdown;
    const w = md ? parseWorklog(md) : null;
    const st = d.status;
    $('#heroLabel').textContent = w && w.status ? 'وضعیت فعلی' : 'وضعیت ربات';
    $('#heroStatus').textContent = w && w.status ? w.status : st ? (st.ok ? 'ربات آنلاین و آماده‌ست' : st.kind === 'NETWORK' ? 'اتصال به تلگرام برقرار نیست' : 'توکن نامعتبره') : 'در حال بارگذاری…';
    $('#heroUpdated').textContent = w && w.updated ? 'آخرین به‌روزرسانی: ' + w.updated : (st && st.channel ? 'کانال: ' + st.channel.title : '');
    countUp($('#statPosts'), d.posts.length); countUp($('#statInbox'), d.inbox.length);
    if (w) { $('#statALabel').textContent = 'پروژه‌های انجام‌شده'; $('#statBLabel').textContent = 'پروژه‌های فعال'; countUp($('#statA'), w.done); countUp($('#statB'), w.active); }
    else { $('#statALabel').textContent = 'پیام‌های پین‌شده'; $('#statBLabel').textContent = 'ادمین کانال'; countUp($('#statA'), d.pinned && d.pinned.ok ? 1 : 0); $('#statB').textContent = st && st.botStatus === 'administrator' ? '✓' : '—'; }
    const last = d.posts.find((p) => p.text && p.text.includes('گزارش')) || d.posts[0];
    $('#lastReport').textContent = last ? last.text : (b && b.target ? (b.target.startsWith('@') ? 'پیامی پیدا نشد' : 'برای کانال خصوصی پیش‌نمایش در دسترس نیست') : 'کانالی برای این ربات تنظیم نشده');
    $('#sideTitle').textContent = w ? 'دفترچه کار' : 'سند پین‌شده';
    const lines = w ? w.items : d.pinned && d.pinned.text ? d.pinned.text.split('\n').filter(Boolean) : [];
    $('#miniTimeline').innerHTML = lines.length ? lines.slice(0, 6).map((t) => `<li>${esc(t)}</li>`).join('') : '<li class="muted">چیزی پین نشده</li>';
  }
  function renderPosts() {
    const d = D();
    $('#postsList').innerHTML = d.posts.length ? d.posts.map((p) => `
      <div class="post card"><div class="meta"><span>#${fa(p.id)}</span><span>${esc(fmtDate(p.date))}</span></div>
      ${p.doc ? `<div class="doc">📎 ${esc(p.doc)}</div>` : ''}${p.text ? `<div class="post-text">${esc(p.text)}</div>` : ''}</div>`).join('')
      : `<div class="card muted empty">${d.postsErr === 'NO_TARGET' ? 'برای این ربات کانالی تنظیم نشده.' : 'پیامی پیدا نشد. پیام‌های ۲۴ ساعت اخیر کانال و پیام‌هایی که از همین اپ می‌فرستی اینجا میان.'}</div>`;
  }
  function renderInbox() {
    const d = D();
    $('#inboxList').innerHTML = d.inbox.length ? d.inbox.map((m) => `
      <div class="post card"><div class="meta"><span>${esc(m.from)}</span><span>${esc(fmtDate(m.date))}</span></div>
      <div class="post-text">${esc(m.text)}</div></div>`).join('')
      : `<div class="card muted empty">${d.inboxErr ? (/webhook/i.test(d.inboxErr) ? 'این ربات وبهوک داره، پیام‌های دریافتی از اینجا خونده نمیشن.' : /conflict/i.test(d.inboxErr) ? 'یه برنامه دیگه همزمان پیام‌های این ربات رو می‌خونه.' : 'خطا: ' + esc(d.inboxErr)) : 'پیام تازه‌ای نیومده (تلگرام فقط پیام‌های ۲۴ ساعت اخیر رو نگه می‌داره).'}</div>`;
  }
  function renderPinned() {
    const p = D().pinned;
    $('#pinnedBody').innerHTML = p && p.ok ? (p.markdown ? safeHtml(window.marked.parse(p.markdown)) : `<div class="post-text">${esc(p.text || (p.name ? '📎 ' + p.name : '—'))}</div>`) : '<span class="muted">پیام پین‌شده‌ای پیدا نشد.</span>';
  }
  function renderConn() {
    const s = D().status || {}, b = cur() || {};
    const row = (ico, name, sub, chip, cls = '') => `<div class="conn card"><div class="ico">${ico}</div><div class="info"><div class="name">${esc(name)}</div><div class="sub">${esc(sub)}</div></div><span class="chip ${cls}">${esc(chip)}</span></div>`;
    const rows = [
      row('🤖', '@' + (s.bot ? s.bot.username : b.username), s.bot ? s.bot.first_name : (s.kind === 'NETWORK' ? 'اتصال به تلگرام برقرار نیست' : s.error || ''), s.ok ? 'فعال' : 'قطع', s.ok ? '' : 'bad'),
      b.target ? row('📢', s.channel ? s.channel.title : b.target, b.target, s.botStatus === 'administrator' || s.botStatus === 'creator' ? (s.canPost ? 'ادمین · اجازه ارسال' : 'ادمین بدون اجازه ارسال') : s.chatError ? 'دسترسی نداره' : (s.botStatus || 'نامشخص'), s.canPost ? '' : 'warn')
               : row('📢', 'کانال', 'تنظیم نشده', 'تنظیم نشده', 'warn'),
      row('🔗', 'وبهوک', s.webhook ? s.webhook : 'بدون وبهوک', s.webhook ? 'فعال' : 'خاموش', s.webhook ? 'warn' : '')
    ];
    if (b.graph) {
      rows.push(row('📁', 'گوگل درایو', 'graphtimesofficial@gmail.com · graph-worklog.md', 'وصل'));
      rows.push(row('⏱', 'گزارش ساعتی', 'هر ۱ ساعت با عنوان «📊 گزارش گراف»', 'فعال'));
      rows.push(row('🔒', 'حالت خصوصی', 'فقط مالک · پاسخ «این ربات خصوصیه» به بقیه', 'فعال'));
    }
    $('#connList').innerHTML = rows.join('');
  }
  function renderOnline() {
    const ok = D().status && D().status.ok;
    $('.dot').classList.toggle('off', !ok);
    $('#onlineText').textContent = ok ? 'آنلاین · ' + fa(state.bots.length) + ' ربات' : 'آفلاین';
  }
  function renderAll() { renderBots(); renderHeader(); renderDash(); renderPosts(); renderInbox(); renderPinned(); renderConn(); renderOnline(); pressFx(); }

  async function refresh(silent) {
    const id = state.active; if (!id) return;
    const btn = $('#refreshBtn'); btn.disabled = true;
    if (!reduce) G.to(btn, { rotate: 360, duration: .8, ease: 'power2.inOut', onComplete: () => G.set(btn, { rotate: 0 }) });
    const [st, ps, pn, ib] = await Promise.all([window.graph.status(id), window.graph.posts(id), window.graph.pinned(id), window.graph.inbox(id)]);
    const d = (state.data[id] ||= {});
    d.status = st;
    d.posts = ps.ok ? ps.posts : []; d.postsErr = ps.ok ? null : ps.description;
    d.pinned = pn;
    d.inbox = ib.ok ? ib.items : []; d.inboxErr = ib.ok ? null : ib.description;
    const l = await window.graph.listBots(); state.bots = l.bots;
    if (id === state.active) renderAll();
    $('#lastSync').textContent = 'آخرین همگام‌سازی: ' + new Date().toLocaleTimeString('fa-IR', { timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit' });
    btn.disabled = false;
    if (!silent && !st.ok) toast(st.kind === 'NETWORK' ? 'به تلگرام وصل نشد، فیلترشکن رو چک کن' : 'بخشی از اطلاعات دریافت نشد');
  }

  function show(view) {
    state.view = view;
    $$('.nav').forEach((n) => n.classList.toggle('active', n.dataset.view === view));
    $$('.view').forEach((v) => v.classList.toggle('hidden', v.id !== 'view-' + view));
    $('#viewTitle').textContent = titles[view];
    animateView(view);
  }

  async function selectBot(id) {
    state.active = id; await window.graph.selectBot(id);
    renderAll();
    if (!reduce) G.fromTo('main', { opacity: .3, x: -20 }, { opacity: 1, x: 0, duration: .45, ease: 'power3.out' });
    show('dash');
    refresh(true);
  }

  function intro() {
    if (reduce) return;
    G.timeline()
      .from(matchMedia('(max-width: 820px)').matches ? [] : '.sidebar', { x: 60, opacity: 0, duration: .6, ease: 'power3.out', clearProps: 'transform,opacity' })
      .from('.bot, .nav', { x: 30, opacity: 0, stagger: .04, duration: .35, clearProps: 'transform,opacity' }, '-=.3')
      .from('.topbar', { y: -30, opacity: 0, duration: .5 }, '-=.4')
      .from('.hero', { scale: .94, opacity: 0, duration: .6, ease: 'back.out(1.4)' }, '-=.3')
      .from('.stat', { y: 30, opacity: 0, scale: .9, stagger: .08, duration: .5, ease: 'back.out(1.7)' }, '-=.3')
      .from('.grid2 .card', { y: 30, opacity: 0, stagger: .1, duration: .5 }, '-=.2');
  }

  async function startApp() {
    const l = await window.graph.listBots();
    state.bots = l.bots; state.active = l.active || (l.bots[0] && l.bots[0].id);
    if (!state.bots.length) return openSetup(true);
    closeSetup();
    $('#app').classList.remove('hidden');
    const m = await window.graph.meta();
    $('#aboutText').textContent = `داشبورد گراف · نسخه ${fa(m.version)}`;
    renderAll();
    if (!started) { started = true; intro(); ambient(); }
    refresh(true);
    clearInterval(timer); timer = setInterval(() => refresh(true), 60000);
  }

  function openSetup(first) {
    const s = $('#setup');
    s.classList.remove('hidden');
    s.classList.toggle('modal', !first);
    $('#setupClose').classList.toggle('hidden', !!first);
    $('#setupTitle').textContent = first ? 'به داشبورد گراف خوش اومدی' : 'افزودن ربات جدید';
    $('#tokenMsg').textContent = ''; $('#tokenInput').value = ''; $('#targetInput').value = '';
    if (first) $('#app').classList.add('hidden');
    if (!reduce) G.fromTo('.setup-card', { y: 40, opacity: 0, scale: .96 }, { y: 0, opacity: 1, scale: 1, duration: .6, ease: 'power3.out' });
    ambient(); pressFx();
    setTimeout(() => $('#tokenInput').focus(), 100);
  }
  function closeSetup() { $('#setup').classList.add('hidden'); }

  async function saveProxy(inp, out) {
    const r = await window.graph.setProxy($(inp).value);
    if (out) { $(out).className = 'msg ' + (r.ok ? 'ok' : 'err'); $(out).textContent = r.ok ? 'پروکسی ذخیره شد. حالا دوباره اتصال رو بزن.' : 'فرمت پروکسی درست نیست.'; }
    else { toast(r.ok ? 'پروکسی ذخیره شد' : 'فرمت پروکسی درست نیست'); if (r.ok) refresh(true); }
  }

  // ---------- events ----------
  document.addEventListener('click', (e) => {
    const n = e.target.closest('.nav'); if (n) show(n.dataset.view);
    const b = e.target.closest('.bot'); if (b && b.dataset.bot !== state.active) selectBot(b.dataset.bot);
    const o = e.target.closest('[data-open]'); if (o) window.graph.open(o.dataset.open);
  });
  $('#addBotBtn').addEventListener('click', () => openSetup(false));
  $('#setupClose').addEventListener('click', closeSetup);
  $('#openTarget').addEventListener('click', () => { const b = cur(); if (b && b.target.startsWith('@')) window.graph.open('https://t.me/' + b.target.slice(1)); });
  $('#refreshBtn').addEventListener('click', () => refresh(false));
  $('#tokenSave').addEventListener('click', async () => {
    const msg = $('#tokenMsg'); msg.className = 'msg'; msg.textContent = 'در حال بررسی…';
    const r = await window.graph.addBot($('#tokenInput').value, $('#targetInput').value);
    if (r.ok) {
      $('#tokenInput').value = '';
      msg.className = 'msg ok'; msg.textContent = 'وصل شد: @' + r.result.username;
      setTimeout(async () => { await startApp(); await selectBot(r.active); toast('ربات @' + r.result.username + ' اضافه شد'); }, 500);
    } else {
      msg.className = 'msg err';
      msg.textContent = r.description === 'BAD_FORMAT' ? 'فرمت توکن درست نیست.' : r.kind === 'NETWORK' ? 'به تلگرام وصل نشد. فیلترشکن گوشی رو روشن کن و دوباره بزن.' : r.kind === 'AUTH' ? 'تلگرام این توکن رو رد کرد. توکن جدید از BotFather بگیر.' : 'خطا: ' + (r.description || 'نامشخص');
      if (!reduce) G.fromTo('.setup-card', { x: -10 }, { x: 0, duration: .4, ease: 'elastic.out(1,0.3)' });
    }
  });
  $('#tokenInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#tokenSave').click(); });
  $('#sendText').addEventListener('input', (e) => { $('#charCount').textContent = fa(e.target.value.length) + ' / ۴۰۰۰'; });
  $('#sendBtn').addEventListener('click', async () => {
    const text = $('#sendText').value.trim(); const msg = $('#sendMsg');
    if (!text) { msg.className = 'msg err'; msg.textContent = 'پیام خالیه.'; return; }
    $('#sendBtn').disabled = true; msg.className = 'msg'; msg.textContent = 'در حال ارسال…';
    const r = await window.graph.send(state.active, text);
    $('#sendBtn').disabled = false;
    if (r.ok) { msg.className = 'msg ok'; msg.textContent = 'ارسال شد ✓'; $('#sendText').value = ''; $('#charCount').textContent = '۰ / ۴۰۰۰'; toast('پیام منتشر شد'); setTimeout(() => refresh(true), 2500); }
    else { msg.className = 'msg err'; msg.textContent = 'ارسال نشد: ' + (r.description || 'خطا'); }
  });
  $('#targetSave').addEventListener('click', async () => {
    const r = await window.graph.setTarget(state.active, $('#targetEdit').value);
    $('#targetMsg').textContent = r.ok ? 'ذخیره شد' : 'خطا';
    const l = await window.graph.listBots(); state.bots = l.bots; renderHeader(); refresh(true);
  });
  $('#removeBot').addEventListener('click', async () => {
    const b = cur(); if (!b) return;
    if (!confirm(`ربات @${b.username} از اپ حذف بشه؟`)) return;
    const r = await window.graph.removeBot(b.id);
    delete state.data[b.id];
    toast('ربات حذف شد');
    if (r.active) { await startApp(); selectBot(r.active); } else openSetup(true);
  });
  // mobile drawer
  const drawer = (open) => { const sb = $('.sidebar'); sb.style.transform = ''; sb.style.opacity = ''; document.body.classList.toggle('drawer-open', open); };
  $('#menuBtn').addEventListener('click', () => drawer(!document.body.classList.contains('drawer-open')));
  $('#scrim').addEventListener('click', () => drawer(false));
  document.addEventListener('click', (e) => { if (e.target.closest('.nav, .bot, #addBotBtn')) drawer(false); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && state.active) refresh(true); });

  startApp();
})();
