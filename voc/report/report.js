// 报告壳：按任务表里的"报告文件路径"去文件柜取报告，放进隔离框显示
(async function () {
  const { $, db, human, guard, reportHosts, siteName } = window.APP;
  const user = await guard(); if (!user) return;
  const state = t => { $('state').textContent = t; $('state').hidden = false; };
  const id = new URLSearchParams(location.search).get('task') || '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return state('网址里没有任务号，请从用户洞察页点"打开报告"进来。');
  try {
    const { data: t, error } = await db.from('voc_tasks').select('asins,country,status,error_message,report_path').eq('id', id).maybeSingle();
    if (error) throw error;
    if (!t) return state('找不到这个任务，或者它不是你的任务。');
    const list = t.asins.split('+'), name = list.length > 1 ? `${list[0]} 等 ${list.length} 个` : list[0];
    $('info').textContent = `${name} · ${siteName[t.country] || t.country}站`; $('info').title = list.join(' + ');
    if (t.status === '失败') return state('这个任务失败了：' + (t.error_message || '没有记录原因'));
    if (t.status !== '完成') return state(`任务还在"${t.status}"，报告还没好，过几分钟再来看。`);
    if (!t.report_path) return state('这个任务还没有报告文件。');
    if (!/^voc\/[A-Za-z0-9_-]+\.html$/.test(t.report_path)) return state('报告文件路径不对，请联系管理员。');
    const r = await fetch(`${reportHosts[0]}/${t.report_path}`, { credentials: 'omit' });
    if (!r.ok) return state(`报告取不回来（${r.status}），请稍后再试。`);
    const html = await r.text();
    $('state').hidden = true; $('frame').hidden = false; $('frame').srcdoc = html;
    document.title = `${name} · 用户洞察报告`;
  } catch (e) { state('报告加载失败：' + human(e)); }
})();
