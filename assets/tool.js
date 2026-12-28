(async function () {
  const { $, db, say, human, guard, bucket, maxFileMB, siteName } = window.APP;
  const user = await guard(); if (!user) return;
  $('who').textContent = user.email; $('max').textContent = maxFileMB;
  $('logout').onclick = async () => { await db.auth.signOut({ scope: 'local' }); location.replace('../'); };

  // ---- 提交 ----
  const asin = $('asin'), country = $('country'), be = $('breakeven'), file = $('file'), btn = $('submit'), msg = $('msg');
  const bad = (el, text) => { el.setAttribute('aria-invalid', 'true'); say(msg, text); el.focus(); return false; };
  const asinError = v => /^B0[A-Z0-9]{8}$/.test(v) ? '' : 'ASIN 要 10 位、以 B0 开头，只有字母和数字';
  const beError = v => /^\d{1,3}(\.\d)?$/.test(v) && Number(v) > 0 && Number(v) <= 100 ? '' : '保本 ACOS 填 0.1 到 100 之间的数字，最多一位小数，例如 30';
  const fileError = f => {
    if (!f) return '请选择搜索词报告';
    if (!/\.(xlsx|csv)$/i.test(f.name)) return '只支持 .xlsx 或 .csv 文件';
    if (!f.size) return '这个文件是空的';
    return f.size > maxFileMB * 1048576 ? `文件超过 ${maxFileMB}MB，请缩短报表的日期范围再导出` : '';
  };
  asin.oninput = () => { asin.value = asin.value.toUpperCase().replace(/\s/g, ''); asin.removeAttribute('aria-invalid'); if (asin.value.length >= 10) { const e = asinError(asin.value); if (e) asin.setAttribute('aria-invalid', 'true'); say(msg, e); } else say(msg, ''); };
  country.onchange = () => { country.removeAttribute('aria-invalid'); say(msg, ''); };
  be.oninput = () => { be.value = be.value.replace(/[%％\s]/g, '').replace('。', '.'); be.removeAttribute('aria-invalid'); say(msg, ''); };
  file.onchange = () => { const e = file.files[0] ? fileError(file.files[0]) : ''; e ? file.setAttribute('aria-invalid', 'true') : file.removeAttribute('aria-invalid'); say(msg, e); };
  let busy = false;
  $('form').onsubmit = async ev => {
    ev.preventDefault(); if (busy) return;
    const a = asin.value.trim().toUpperCase(), f = file.files[0];
    if (asinError(a)) return bad(asin, asinError(a));
    if (!country.value) return bad(country, '请选择站点');
    if (beError(be.value)) return bad(be, beError(be.value));
    if (fileError(f)) return bad(file, fileError(f));
    busy = true; btn.disabled = true; btn.textContent = '上传中…'; say(msg, '正在上传报表，请不要关闭页面', 'info');
    try {
      // 顺序不能换：先传文件，传成功再登记任务。登记失败只留下一个没人处理的文件，无害
      const id = crypto.randomUUID(), ext = f.name.split('.').pop().toLowerCase(), path = `${user.id}/${id}.${ext}`;
      const up = await db.storage.from(bucket).upload(path, f, { upsert: false, contentType: ext === 'csv' ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      if (up.error) throw up.error;
      const ins = await db.from('tasks').insert({ id, user_id: user.id, asin: a, country: country.value, breakeven_acos: Number(be.value), report_file_path: path, status: '待处理' });
      if (ins.error) throw ins.error;
      $('form').reset();
      say(msg, `提交成功：${a}。200 个词一般 10 分钟左右出报告，可以关掉页面，回来再看。`, 'ok');
      await load();
    } catch (e) { say(msg, '没有提交成功：' + human(e)); }
    busy = false; btn.disabled = false; btn.textContent = '提交';
  };

  // ---- 任务列表 ----
  const PAGE = 10; let shown = PAGE, loading = false;
  const el = (tag, text, cls) => { const x = document.createElement(tag); if (text !== undefined) x.textContent = text; if (cls) x.className = cls; return x; };
  const time = s => { const d = new Date(s), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; };
  const chip = { 待处理: '', 进行中: 'run', 已完成: 'done', 失败: 'fail' };
  async function load() {
    if (loading) return; loading = true; $('refresh').disabled = true;
    try {
      const { data, error } = await db.from('tasks').select('id,asin,country,status,error_message,created_at').order('created_at', { ascending: false }).range(0, shown);
      if (error) throw error;
      const rows = data.slice(0, shown).map(t => {
        const tr = el('tr'), st = el('td'), rp = el('td');
        st.append(el('span', t.status, 'chip ' + (chip[t.status] || '')));
        if (t.status === '失败') st.append(el('div', t.error_message || '没有记录原因', 'why'));
        if (t.status === '已完成') { const l = el('a', '查看报告', 'btn'); l.href = '../report/?task=' + encodeURIComponent(t.id); rp.append(l); } else rp.append(el('span', '—', 'muted'));
        tr.append(el('td', time(t.created_at)), el('td', t.asin), el('td', siteName[t.country] || t.country), st, rp);
        return tr;
      });
      $('list').replaceChildren(...rows); $('empty').hidden = rows.length > 0; $('more').hidden = data.length <= shown;
      $('updated').textContent = '更新于 ' + new Date().toTimeString().slice(0, 8); $('updated').title = '每 30 秒自动刷新';
    } catch (e) { $('updated').textContent = '刷新失败：' + human(e); }
    loading = false; $('refresh').disabled = false;
  }
  $('refresh').onclick = load; $('more').onclick = () => { shown += PAGE; load(); };
  setInterval(() => { if (!document.hidden) load(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
  load();
})();
