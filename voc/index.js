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

  // ---- 点"分析"先弹窗确认：勾商品、选条数和来源，点"开始分析"才提交 ----
  const dlg = $('dlg'), go = $('go'); let chosen = new Set();
  function drawDlg() {
    const n = chosen.size, target = Number(picked('target'));
    $('picked').textContent = `${n}/${asins.length} 已选择`;
    $('all').checked = n === asins.length; $('all').indeterminate = n > 0 && n < asins.length;
    $('goods').querySelectorAll('input').forEach(x => { x.checked = chosen.has(x.value); });
    $('hint').textContent = `（建议 200 条，太旧的评论参考价值有限；已选 ${n} 个，最多 ${n * target} 条）`;
    $('cost').textContent = n ? `本次最多分析 ${n * target} 条评论（${n} 个 ASIN × ${target} 条）` : '请至少选 1 个商品';
    go.disabled = busy || !n; go.textContent = busy ? '提交中…' : '开始分析'; $('cancel').disabled = $('dlg-x').disabled = busy;
  }
  $('form').onsubmit = ev => {
    ev.preventDefault(); if (dlg.open) return;
    if (input.value.trim() && !commit(input.value)) return input.focus();
    if (!asins.length) { bar.classList.add('bad'); say('请先添加至少 1 个 ASIN'); return input.focus(); }
    say(''); say('', '', 'dlg-msg'); chosen = new Set(asins);
    $('dlg-title').textContent = `包含 ${asins.length} 个商品`; $('dlg-site').textContent = $('country').selectedOptions[0].textContent;
    $('goods').replaceChildren(...asins.map(a => {
      const l = el('label', undefined, 'good'), c = el('input'); c.type = 'checkbox'; c.value = a;
      c.onchange = () => { c.checked ? chosen.add(a) : chosen.delete(a); drawDlg(); };
      l.append(c, el('span', a)); return l;
    }));
    drawDlg(); dlg.showModal(); go.focus();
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
    const list = t.asins.split('+'), total = list.length * t.review_target, box = el('article', undefined, 'card task'), top = el('div', undefined, 'card-top');
    const name = el('h3', list[0]); name.title = list.join(' + '); if (list.length > 1) name.append(el('small', `+${list.length - 1} 个`));
    top.append(name, el('span', t.status, 'chip ' + chip[t.status])); box.append(top);
    const dl = el('dl');
    for (const [k, v] of [['商品', `${list.length} 个`], ['站点', `${siteName[t.country] || t.country}站 · ${t.review_scope === '含变体' ? '含变体' : '仅本 ASIN'}`], ['目标', `${t.review_target} 条/ASIN`], ['已标注', `${t.labeled_count} / ${total}`], ['提交', time(t.created_at)]]) dl.append(el('dt', k), el('dd', v));
    box.append(dl);
    if (t.status === '失败') box.append(el('p', '失败原因：' + (t.error_message || '没有记录原因'), 'why'));
    if (t.status === '完成') { const a = el('a', '打开报告 →', 'link'); a.href = 'report/?task=' + encodeURIComponent(t.id); box.append(a); }
    const pct = { 排队中: 0, 抓评论: 15, 标注中: 25 + 50 * Math.min(1, t.labeled_count / total), 生成报告: 85 }[t.status];
    if (pct !== undefined) { const p = el('progress'); p.max = 100; p.value = pct; p.setAttribute('aria-label', '任务进度'); box.append(p); }
    return box;
  }
  async function load() {
    if (loading) return; loading = true;
    try {
      const { data, error } = await db.from('voc_tasks').select('id,asins,country,review_target,review_scope,status,labeled_count,error_message,created_at').order('created_at', { ascending: false }).range(0, shown);
      if (error) throw error;
      const now = JSON.stringify([shown, data]);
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
