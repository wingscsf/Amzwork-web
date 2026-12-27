(async function () {
  const { $, db, human, guard, reportHosts, siteName } = window.APP;
  const user = await guard(); if (!user) return;
  const state = t => { $('state').textContent = t; $('state').hidden = false; };
  const id = new URLSearchParams(location.search).get('task') || '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return state('网址里没有任务号，请从工具页点"查看报告"进来。');
  try {
    const { data: t, error } = await db.from('tasks').select('asin,country,status,error_message,report_url').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!t) return state('找不到这个任务，或者它不是你的任务。');
    $('info').textContent = `${t.asin} · ${siteName[t.country] || t.country}`;
    if (t.status === '失败') return state('这个任务失败了：' + (t.error_message || '没有记录原因'));
    if (t.status !== '已完成') return state(`任务${t.status}，报告还没好，过几分钟再来看。`);
    if (!t.report_url) return state('这个任务没有报告文件。');
    const u = new URL(t.report_url);
    if (!reportHosts.includes(u.origin)) return state('报告地址不在允许范围内，请联系管理员。');
    const r = await fetch(u, { credentials: 'omit' });
    if (!r.ok) return state(`报告取不回来（${r.status}），请稍后再试。`);
    // 报告放进隔离框里显示，框内不允许运行脚本
    const html = await r.text();
    $('frame').hidden = false; $('state').hidden = true;
    $('frame').srcdoc = html;
    document.title = `${t.asin} 作战总表 · 关键词作战室`;
  } catch (e) { state('报告加载失败：' + human(e)); }
})();
