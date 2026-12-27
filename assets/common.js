(function () {
  const A = window.APP;
  A.db = supabase.createClient(A.supabaseUrl, A.supabaseKey);
  A.$ = id => document.getElementById(id);
  A.siteName = { US: '美国', CA: '加拿大', MX: '墨西哥', BR: '巴西', UK: '英国', DE: '德国', FR: '法国', IT: '意大利', ES: '西班牙', JP: '日本' };
  A.say = (el, text, kind) => { el.textContent = text || ''; el.className = 'msg' + (kind ? ' ' + kind : ''); el.hidden = !text; };
  // 把英文错误翻成人话
  A.human = e => {
    const c = e?.code || '', m = String(e?.message || e || '');
    if (c === 'invalid_credentials') return '邮箱或密码不对';
    if (c === 'user_already_exists' || c === 'email_exists') return '这个邮箱已经注册过，请直接登录';
    if (c === 'weak_password') return '密码太简单，至少 6 位';
    if (c === 'email_address_invalid' || c === 'validation_failed') return '邮箱格式不对，或这个邮箱不能用';
    if (c === 'signup_disabled') return '现在不开放注册，请联系管理员';
    if (c === 'email_not_confirmed') return '邮箱还没确认，请先点邮件里的链接';
    if (/rate_limit/.test(c) || e?.status === 429) return '操作太频繁，请过几分钟再试';
    if (/fetch|network|load failed|timeout/i.test(m)) return '网络连不上，请检查网络后再试';
    if (/exceeded the maximum allowed size/i.test(m)) return '文件太大';
    if (c === '42501' || /row-level security|jwt|not authenticated/i.test(m)) return '登录已失效或没有权限，请重新登录';
    return '出错了，请稍后再试（' + (c || m).slice(0, 80) + '）';
  };
  // 没登录就回登录页；登录了才显示页面
  A.guard = async () => {
    const { data } = await A.db.auth.getSession();
    if (!data.session) { location.replace('../'); return null; }
    A.db.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') location.replace('../'); });
    document.body.classList.remove('boot');
    return data.session.user;
  };
})();
