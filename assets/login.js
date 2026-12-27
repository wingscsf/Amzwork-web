(async function () {
  const { $, db, say, human } = window.APP;
  const { data } = await db.auth.getSession();
  if (data.session) { location.replace('./tool/'); return; }
  document.body.classList.remove('boot');
  let up = false;
  const mode = v => {
    up = v;
    $('tab-in').setAttribute('aria-selected', String(!v)); $('tab-up').setAttribute('aria-selected', String(v));
    $('submit').textContent = v ? '注册' : '登录'; $('pw-hint').hidden = !v;
    $('password').autocomplete = v ? 'new-password' : 'current-password'; say($('msg'), '');
  };
  $('tab-in').onclick = () => mode(false); $('tab-up').onclick = () => mode(true);
  $('form').onsubmit = async ev => {
    ev.preventDefault();
    const email = $('email').value.trim(), password = $('password').value, b = $('submit');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return say($('msg'), '请填写正确的邮箱');
    if (!password) return say($('msg'), '请填写密码');
    if (up && password.length < 6) return say($('msg'), '密码至少 6 位');
    b.disabled = true; b.textContent = up ? '注册中…' : '登录中…'; say($('msg'), '');
    let error, session;
    try { const r = up ? await db.auth.signUp({ email, password }) : await db.auth.signInWithPassword({ email, password }); error = r.error; session = r.data?.session; } catch (e) { error = e; }
    if (session) { location.replace('./tool/'); return; }
    b.disabled = false; b.textContent = up ? '注册' : '登录';
    say($('msg'), error ? human(error) : '注册好了，请到邮箱点确认链接后再登录', error ? '' : 'ok');
  };
})();
