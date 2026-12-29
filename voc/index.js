(async function () {
  const { $, db, human, guard, siteName } = window.APP;
  const user = await guard(); if (!user) return;
  $('who').textContent = user.email;
  $('logout').onclick = async () => { await db.auth.signOut({ scope: 'local' }); location.replace('../'); };

  const el = (tag, text, cls) => { const x = document.createElement(tag); if (text !== undefined) x.textContent = text; if (cls) x.className = cls; return x; };
  const say = (text, kind) => { const m = $('msg'); m.textContent = text || ''; m.className = 'msg' + (kind ? ' ' + kind : ''); m.hidden = !text; };

  // ---- ASIN 输入：空格、回车、粘贴多个都会拆成标签 ----
  const MAX = 10, input = $('asin'), tags = $('tags'), bar = $('bar'), btn = $('submit'); let asins = [], busy = false;
  const picked = name => document.querySelector(`input[name=${name}]:checked`).value;
  function draw() {
    tags.querySelectorAll('.tag').forEach(x => x.remove());
    asins.forEach(a => {
      const t = el('span', a, 'tag'), x = el('button', '×'); x.type = 'button'; x.setAttribute('aria-label', '移除 ' + a);
      x.onclick = () => { asins = asins.filter(v => v !== a); draw(); say(''); input.focus(); };
      t.append(x); tags.insertBefore(t, input);
    });
    input.placeholder = asins.length ? '' : '输入 ASIN，按空格或回车添加';
    $('count').textContent = `${asins.length}/${MAX}`;
    const n = Number(picked('target'));
    $('total').textContent = asins.length ? `最多分析 ${n * asins.length} 条评论` : `每个 ASIN 最多分析 ${n} 条评论`;
  }
  // 把文字拆开加进去；加不了的留在框里并说明原因。全部加成功返回 true
  function commit(text) {
    const left = [], why = new Set();
    for (const v of text.normalize('NFKC').toUpperCase().split(/[\s,;+、]+/).filter(Boolean)) {
      if (!/^B0[A-Z0-9]{8}$/.test(v)) { left.push(v); why.add(`${v.slice(0, 20)} 不是 ASIN：要 10 位、以 B0 开头，只有字母和数字`); }
      else if (asins.includes(v)) why.add(`${v} 已经加过了，没有重复添加`);
      else if (asins.length >= MAX) { left.push(v); why.add(`最多 ${MAX} 个 ASIN，多出来的没有添加`); }
      else asins.push(v);
    }
    input.value = left.join(' '); bar.classList.toggle('bad', left.length > 0); draw(); say([...why].join('；'));
    return !why.size;
  }
  input.oninput = ev => { if (ev.isComposing) return; bar.classList.remove('bad'); if (/[\s,，;；+、]/.test(input.value.trimStart())) commit(input.value); else { input.value = input.value.trimStart(); say(''); } };
  input.addEventListener('compositionend', () => { if (/[\s,，;；+、]/.test(input.value)) commit(input.value); });
  // 单行输入框会吃掉换行，从表格复制的一整列要在这里拆
  input.onpaste = ev => { const t = (ev.clipboardData?.getData('text') || '').trim(); if (/[\s,，;；+、]/.test(t)) { ev.preventDefault(); commit(input.value + ' ' + t); } };
  input.onkeydown = ev => {
    if (ev.isComposing) return;
    if (ev.key === 'Enter') { ev.preventDefault(); if (input.value.trim()) commit(input.value); }
    if (ev.key === 'Backspace' && !input.value && asins.length) { asins.pop(); draw(); say(''); }
  };
  tags.onclick = ev => { if (ev.target === tags) input.focus(); };
  document.querySelectorAll('.opts input').forEach(x => { x.onchange = draw; });

  $('form').onsubmit = async ev => {
    ev.preventDefault(); if (busy) return;
    if (input.value.trim() && !commit(input.value)) return input.focus();
    if (!asins.length) { bar.classList.add('bad'); say('请先添加至少 1 个 ASIN'); return input.focus(); }
    busy = true; btn.disabled = true; btn.textContent = '提交中…'; say('');
    try {
      const { error } = await db.from('voc_tasks').insert({ id: crypto.randomUUID(), user_id: user.id, asins: asins.join('+'), country: $('country').value, review_target: Number(picked('target')), review_scope: picked('scope'), status: '排队中' });
      if (error) throw error;
      asins = []; draw(); say('任务已提交，状态会自动更新。', 'ok'); await load();
    } catch (e) { say('没有提交成功：' + human(e)); }
    busy = false; btn.disabled = false; btn.textContent = '分析';
  };

  // ---- 任务卡片 ----
  const PAGE = 12; let shown = PAGE, loading = false, last = '', active = false;
  const chip = { 排队中: '', 抓评论: 'run', 标注中: 'run', 生成报告: 'run', 完成: 'done', 失败: 'fail' };
  const time = s => { const d = new Date(s), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
  function card(t) {
    const list = t.asins.split('+'), total = list.length * t.review_target, box = el('article', undefined, 'card'), top = el('div', undefined, 'card-top');
    const name = el('h3', list.length > 2 ? `${list[0]} 等 ${list.length} 个` : list.join(' + ')); name.title = list.join(' + ');
    top.append(name, el('span', t.status, 'chip ' + chip[t.status])); box.append(top);
    const dl = el('dl');
    for (const [k, v] of [['站点', `${siteName[t.country] || t.country}站 · ${t.review_scope === '含变体' ? '含变体' : '仅本 ASIN'}`], ['目标', `${t.review_target} 条/ASIN`], ['已标注', `${t.labeled_count} / ${total}`], ['提交', time(t.created_at)]]) dl.append(el('dt', k), el('dd', v));
    box.append(dl);
    if (t.status === '失败') box.append(el('p', '失败原因：' + (t.error_message || '没有记录原因'), 'why'));
    if (t.status === '完成') { const a = el('a', '打开报告 →', 'link'); a.href = 'report/?task=' + encodeURIComponent(t.id); box.append(a); }
    if (chip[t.status] === 'run') { const p = el('progress'); p.max = 100; p.value = t.status === '抓评论' ? 15 : t.status === '标注中' ? 25 + 50 * Math.min(1, t.labeled_count / total) : 85; p.setAttribute('aria-label', '任务进度'); box.append(p); }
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
