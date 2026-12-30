(async function () {
  const { $, db, human, guard, siteName } = window.APP;
  const user = await guard(); if (!user) return;
  $('who').textContent = $('who-full').textContent = user.email; $('avatar').textContent = (user.email || '?')[0].toUpperCase();
  document.addEventListener('click', ev => { if (!$('acct').contains(ev.target)) $('acct').open = false; });
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape') $('acct').open = false; });
  $('logout').onclick = async () => { await db.auth.signOut({ scope: 'local' }); location.replace('../'); };

  const el = (tag, text, cls) => { const x = document.createElement(tag); if (text !== undefined) x.textContent = text; if (cls) x.className = cls; return x; };
  const say = (text, kind, id = 'msg') => { const m = $(id); m.textContent = text || ''; m.className = 'msg' + (kind ? ' ' + kind : ''); m.hidden = !text; };

  // ---- ASIN 输入：空格、回车、粘贴多个都会拆成标签 ----
  const MAX = 10, input = $('asin'), tags = $('tags'), bar = $('bar'); let asins = [], busy = false;
  const picked = name => document.querySelector(`input[name=${name}]:checked`).value;
  function draw() {
    tags.querySelectorAll('.tag').forEach(x => x.remove());
    asins.forEach(a => {
      const t = el('span', a, 'tag'), x = el('button', '×'); x.type = 'button'; x.setAttribute('aria-label', '移除 ' + a);
      x.onclick = () => { asins = asins.filter(v => v !== a); draw(); say(''); input.focus(); };
      t.append(x); tags.insertBefore(t, input);
    });
    $('count').textContent = `${asins.length}/${MAX}`;
  }
  // 分隔符含看不见的零宽字符；几个 ASIN 粘在一起、中间没有分隔时，按 10 位一个切开
  const SEP = /[\s,，;；+、\u200b-\u200d\u2060\ufeff]+/, ONE = /^B0[A-Z0-9]{8}$/;
  const clean = v => v.normalize('NFKC').toUpperCase();
  const cut = v => { const c = v.length % 10 ? null : v.match(/.{10}/g); return c && c.every(x => ONE.test(x)) ? c : [v]; };
  // 把文字拆开加进去；加不了的留在框里并说明原因。全部加成功返回 true
  function commit(text) {
    const left = [], why = new Set();
    for (const v of clean(text).split(SEP).filter(Boolean).flatMap(cut)) {
      if (!ONE.test(v)) { left.push(v); why.add(`${v.slice(0, 20)} 不是 ASIN：要 10 位、以 B0 开头，只有字母和数字`); }
      else if (asins.includes(v)) why.add(`${v} 已经加过了，没有重复添加`);
      else if (asins.length >= MAX) { left.push(v); why.add(`最多 ${MAX} 个 ASIN，多出来的没有添加`); }
      else asins.push(v);
    }
    input.value = left.join(' '); bar.classList.toggle('bad', left.length > 0); draw(); say([...why].join('；'));
    return !why.size;
  }
  // 有分隔符、或者已经凑满完整的 ASIN，就立刻变成标签
  const typed = () => {
    const v = input.value.trimStart(); bar.classList.remove('bad');
    if (SEP.test(v) || ONE.test(cut(clean(v))[0])) commit(v); else { input.value = v; say(''); }
  };
  input.oninput = ev => { if (!ev.isComposing) typed(); };
  input.addEventListener('compositionend', typed);
  // 单行输入框会吃掉换行，从表格复制的一整列要在这里拆
  input.onpaste = ev => { const t = (ev.clipboardData?.getData('text') || '').trim(); if (SEP.test(t)) { ev.preventDefault(); commit(input.value + ' ' + t); } };
  input.onkeydown = ev => {
    if (ev.isComposing) return;
    if (ev.key === 'Enter') { ev.preventDefault(); if (input.value.trim()) commit(input.value); }
    if (ev.key === 'Backspace' && !input.value && asins.length) { asins.pop(); draw(); say(''); }
  };
  tags.onclick = ev => { if (ev.target === tags) input.focus(); };

  // ---- 商品信息：网页只登记"要查哪个"，由服务器上的工人去查，7 天内查过的直接用 ----
  const WEEK = 7 * 864e5, info = new Map(), pics = new Map(), keyOf = (c, a) => c + '_' + a, nap = ms => new Promise(r => setTimeout(r, ms));
  const MONEY = { US: 'USD', CA: 'CAD', MX: 'MXN', BR: 'BRL', UK: 'GBP', DE: 'EUR', FR: 'EUR', IT: 'EUR', ES: 'EUR', JP: 'JPY' };
  const money = (n, c, whole) => new Intl.NumberFormat('en-US', { style: 'currency', currency: MONEY[c], ...(whole || c === 'JP' ? { maximumFractionDigits: 0 } : {}) }).format(n);
  const learn = (c, a, data) => { info.set(keyOf(c, a), { state: 'ok', data }); if (data.image) pics.set(keyOf(c, a), data.image); };
  // 查一批；每有结果就叫一次 show。出错只影响显示，不影响提交
  async function lookup(country, list, show) {
    const set = (a, state, text) => info.set(keyOf(country, a), { state, text }), miss = list.filter(a => info.get(keyOf(country, a))?.state !== 'ok');
    miss.forEach(a => set(a, 'load')); show();
    try {
      if (!miss.length) return;
      const old = await db.from('voc_products').select('asin,data').eq('country', country).eq('status', '完成').in('asin', miss).gte('created_at', new Date(Date.now() - WEEK).toISOString()).order('created_at', { ascending: true });
      if (old.error) throw old.error;
      old.data.forEach(r => learn(country, r.asin, r.data)); show();
      const ask = miss.filter(a => info.get(keyOf(country, a)).state !== 'ok').map(asin => ({ id: crypto.randomUUID(), user_id: user.id, asin, country, status: '待查' }));
      if (!ask.length) return;
      const ins = await db.from('voc_products').insert(ask); if (ins.error) throw ins.error;
      let wait = ask.map(r => r.id);
      for (const end = Date.now() + 60000; wait.length && Date.now() < end;) {
        await nap(1000);
        const { data, error } = await db.from('voc_products').select('id,asin,status,data,error_message').in('id', wait);
        if (error) continue;
        for (const r of data) {
          if (r.status === '待查' || r.status === '查询中') continue;
          wait = wait.filter(x => x !== r.id);
          if (r.status === '完成') learn(country, r.asin, r.data); else set(r.asin, r.status === '查不到' ? 'none' : 'fail', r.error_message);
        }
        show();
      }
    } catch (e) { console.warn(e); } finally {
      miss.forEach(a => { if (info.get(keyOf(country, a)).state === 'load') set(a, 'fail', '商品信息暂时查不到'); }); show(true);
    }
  }
  // 弹窗里一张商品卡的内容
  function goods(country, a) {
    const { state, data: d, text } = info.get(keyOf(country, a)) || { state: 'load' }, out = [], pic = el('span', undefined, 'pic');
    if (state === 'ok' && d.image) { const i = el('img'); i.alt = ''; i.onerror = () => i.remove(); i.src = d.image; pic.append(i); }
    out.push(pic);
    if (state === 'ok') {
      const t = el('span', d.title, 'name'); t.title = d.title; out.push(t, el('b', d.price ? money(d.price, country) : '价格 —'));
      const rows = [['星级', d.rating], ['评论数', d.ratings], ['品牌', d.brand], ['上架', d.listed], ['月销量', d.sales && d.sales + '+'], ['月销额', d.sales && d.price && money(d.sales * d.price, country, true) + '+']];
      out.push(...rows.map(([k, v]) => el('small', `${k}: ${v || '—'}`)));
    } else out.push(el('small', state === 'load' ? '正在查商品信息…' : text + (state === 'fail' && !/提交/.test(text) ? '，不影响提交分析' : ''), state === 'none' ? 'why' : ''));
    out.push(el('code', a)); return out;
  }

  // ---- 点"分析"先弹窗确认：勾商品、选条数和来源，点"开始分析"才提交 ----
  const PER_PAGE = 25;        // sorftime 抓评论一页 100 条，实测扣 25 次；仅本 ASIN 最多翻三倍页数去凑
  const most = n => n * Math.ceil(Number(picked('target')) / 100) * (picked('scope') === '仅本ASIN' ? 3 : 1) * PER_PAGE;
  const dlg = $('dlg'), go = $('go'); let chosen = new Set(), round = 0;
  function drawDlg() {
    const n = chosen.size, target = Number(picked('target'));
    $('picked').textContent = `${n}/${asins.length} 已选择`;
    $('all').checked = n === asins.length; $('all').indeterminate = n > 0 && n < asins.length;
    $('goods').querySelectorAll('input').forEach(x => { x.checked = chosen.has(x.value); });
    $('hint').textContent = `（建议 200 条，太旧的评论参考价值有限；已选 ${n} 个，最多 ${n * target} 条）`;
    $('cost').textContent = n ? `本次最多分析 ${n * target} 条评论（${n} 个 ASIN × ${target} 条），最多扣 sorftime ${most(n)} 次；7 天内抓过的不重复扣` : '请至少选 1 个商品';
    go.disabled = busy || !n; go.textContent = busy ? '提交中…' : '开始分析'; $('cancel').disabled = $('dlg-x').disabled = busy;
  }
  $('form').onsubmit = ev => {
    ev.preventDefault(); if (dlg.open) return;
    if (input.value.trim() && !commit(input.value)) return input.focus();
    if (!asins.length) { bar.classList.add('bad'); say('请先添加至少 1 个 ASIN'); return input.focus(); }
    say(''); say('', '', 'dlg-msg'); chosen = new Set(asins); const country = $('country').value, touched = new Set(), boxes = new Map(), mine = ++round;
    $('dlg-title').textContent = `包含 ${asins.length} 个商品`; $('dlg-site').textContent = $('country').selectedOptions[0].textContent + ' · 按月销量从高到低排';
    $('goods').replaceChildren(...asins.map(a => {
      const l = el('label', undefined, 'good'), c = el('input'); c.type = 'checkbox'; c.value = a;
      c.setAttribute('aria-label', a); c.onchange = () => { touched.add(a); c.checked ? chosen.add(a) : chosen.delete(a); drawDlg(); };
      const body = el('span', undefined, 'good-body'); boxes.set(a, { l, body, was: '' }); l.append(c, body); return l;
    }));
    drawDlg(); dlg.showModal(); go.focus();
    lookup(country, [...asins], end => {
      if (mine !== round || !dlg.open) return;
      for (const [a, b] of boxes) {
        const i = info.get(keyOf(country, a)), now = JSON.stringify(i || ''); if (now === b.was) continue; b.was = now;
        b.body.replaceChildren(...goods(country, a)); if (i?.state === 'none' && !touched.has(a)) chosen.delete(a);
      }
      if (end) { const n = a => info.get(keyOf(country, a))?.data?.sales || 0; $('goods').append(...[...boxes].sort((x, y) => n(y[0]) - n(x[0])).map(x => x[1].l)); }
      drawDlg();
    });
  };
  $('all').onchange = () => { chosen = new Set($('all').checked ? asins : []); drawDlg(); };
  $('none').onclick = () => { chosen.clear(); drawDlg(); };
  dlg.querySelectorAll('input[type=radio]').forEach(x => { x.onchange = drawDlg; });
  $('cancel').onclick = $('dlg-x').onclick = () => dlg.close();
  dlg.oncancel = ev => { if (busy) ev.preventDefault(); };
  go.onclick = async () => {
    const list = asins.filter(a => chosen.has(a)); if (busy || !list.length) return;
    busy = true; drawDlg(); say('', '', 'dlg-msg');
    try {
      const { error } = await db.from('voc_tasks').insert({ id: crypto.randomUUID(), user_id: user.id, asins: list.join('+'), country: $('country').value, review_target: Number(picked('target')), review_scope: picked('scope'), status: '排队中' });
      if (error) throw error;
      busy = false; dlg.close(); say('任务已提交，状态会自动更新。', 'ok'); await load();
    } catch (e) { say('没有提交成功：' + human(e), '', 'dlg-msg'); }
    busy = false; drawDlg();
  };

  // ---- 任务卡片 ----
  const PAGE = 12; let shown = PAGE, loading = false, last = '', active = false;
  const chip = { 排队中: '', 抓评论: 'run', 标注中: 'run', 生成报告: 'run', 完成: 'done', 失败: 'fail' };
  const p2 = n => String(n).padStart(2, '0');
  const time = s => { const d = new Date(s); return `${d.getFullYear() === new Date().getFullYear() ? '' : d.getFullYear() + '/'}${d.getMonth() + 1}/${d.getDate()} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  function card(t) {
    const list = t.asins.split('+'), total = t.review_count ?? list.length * t.review_target, art = el('article', undefined, 'card task'), pic = el('span', undefined, 'pic'), box = el('div', undefined, 'task-body'), src = pics.get(keyOf(t.country, list[0])), top = el('div', undefined, 'card-top');
    const name = el('h3', list[0]); name.title = list.join(' + '); if (list.length > 1) name.append(el('small', `+${list.length - 1} 个`));
    if (src) { const i = el('img'); i.alt = ''; i.onerror = () => i.remove(); i.src = src; pic.append(i); }
    art.append(pic, box); top.append(name, el('span', t.status, 'chip ' + chip[t.status])); box.append(top);
    const dl = el('dl');
    for (const [k, v] of [['商品', `${list.length} 个`], ['站点', `${siteName[t.country] || t.country}站 · ${t.review_scope === '含变体' ? '含变体' : '仅本 ASIN'}`], ['目标', `${t.review_target} 条/ASIN`], ['已标注', `${t.labeled_count} / ${total}`], ['提交', time(t.created_at)]]) dl.append(el('dt', k), el('dd', v));
    box.append(dl);
    if (t.status === '失败') box.append(el('p', '失败原因：' + (t.error_message || '没有记录原因'), 'why'));
    if (t.status === '完成') { const a = el('a', '打开报告 →', 'link'); a.href = 'report/?task=' + encodeURIComponent(t.id); box.append(a); }
    const pct = { 排队中: 0, 抓评论: 15, 标注中: 25 + 50 * Math.min(1, t.labeled_count / (total || 1)), 生成报告: 85 }[t.status];
    if (pct !== undefined) { const p = el('progress'); p.max = 100; p.value = pct; p.setAttribute('aria-label', '任务进度'); box.append(p); }
    return art;
  }
  // 任务卡片的主图：用查过的商品信息，没查过的留空，不为它花钱
  const asked = new Set();
  async function loadPics(tasks) {
    const want = tasks.map(t => [t.country, t.asins.split('+')[0]]).filter(([c, a]) => !pics.has(keyOf(c, a)) && !asked.has(keyOf(c, a))); if (!want.length) return;
    const { data, error } = await db.from('voc_products').select('asin,country,data').eq('status', '完成').in('asin', [...new Set(want.map(x => x[1]))]).order('created_at', { ascending: true });
    if (error) return; want.forEach(([c, a]) => asked.add(keyOf(c, a))); data.forEach(r => { if (r.data?.image) pics.set(keyOf(r.country, r.asin), r.data.image); });
  }
  async function load() {
    if (loading) return; loading = true;
    try {
      const { data, error } = await db.from('voc_tasks').select('*').order('created_at', { ascending: false }).range(0, shown);
      if (error) throw error;
      try { await loadPics(data); } catch { /* 图拿不到不影响列表 */ }
      const now = JSON.stringify([shown, data, data.map(t => pics.get(keyOf(t.country, t.asins.split('+')[0])))]);
      if (now !== last) { last = now; $('list').replaceChildren(...data.slice(0, shown).map(card)); $('empty').hidden = data.length > 0; $('more').hidden = data.length <= shown; }
      active = data.some(t => t.status !== '完成' && t.status !== '失败');
      $('updated').textContent = '更新于 ' + new Date().toTimeString().slice(0, 8);
    } catch (e) { $('updated').textContent = '刷新失败：' + human(e); }
    loading = false;
  }
  $('refresh').onclick = load; $('more').onclick = () => { shown += PAGE; load(); };
  // 有任务在跑时每 5 秒刷新，都结束了就每 30 秒
  let tick = 0; setInterval(() => { tick++; if (!document.hidden && (active || tick % 6 === 0)) load(); }, 5000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
  draw(); load();
})();
