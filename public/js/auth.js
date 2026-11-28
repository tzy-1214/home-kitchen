/* 登录 / 注册 */
(function () {
  'use strict';

  const { api, toast, param, setUser } = Hana;
  const page = document.body.dataset.page;

  document.addEventListener('DOMContentLoaded', () => {
    Hana.ready.then(init);
  });

  async function init() {
    if (Hana.getUser()) {
      location.replace(safeRedirect());
      return;
    }
    const form = document.getElementById('authForm');
    form.addEventListener('submit', page === 'register' ? register : login);
  }

  function safeRedirect() {
    const r = param('redirect');
    if (r && r.startsWith('/') && !r.startsWith('//')) return r;
    return '/';
  }

  function fail(message) {
    const box = document.getElementById('formMsg');
    box.textContent = message;
    toast(message, 'err');
  }

  async function login(e) {
    e.preventDefault();
    const username = document.getElementById('username').value.trim();
    const password = document.getElementById('password').value;
    if (!username || !password) return fail('请填写用户名和密码');

    const btn = document.getElementById('submitBtn');
    btn.disabled = true;
    btn.textContent = '登录中…';
    try {
      const data = await api('/api/auth/login', { method: 'POST', body: { username, password } });
      localStorage.setItem(Hana.LS.token, data.token);
      setUser(data.user);
      toast('欢迎回来，' + data.user.nickname);
      setTimeout(() => location.replace(safeRedirect()), 400);
    } catch (err) {
      fail(err.message);
      btn.disabled = false;
      btn.textContent = '登录';
    }
  }

  async function register(e) {
    e.preventDefault();
    const username = document.getElementById('username').value.trim();
    const nickname = document.getElementById('nickname').value.trim();
    const password = document.getElementById('password').value;
    const confirm = document.getElementById('confirm').value;

    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) return fail('用户名需为 3-20 位字母、数字或下划线');
    if (password.length < 6) return fail('密码至少 6 位');
    if (password !== confirm) return fail('两次输入的密码不一致');

    const btn = document.getElementById('submitBtn');
    btn.disabled = true;
    btn.textContent = '注册中…';
    try {
      const data = await api('/api/auth/register', { method: 'POST', body: { username, nickname, password } });
      localStorage.setItem(Hana.LS.token, data.token);
      setUser(data.user);
      toast('注册成功，欢迎加入');
      setTimeout(() => location.replace(safeRedirect()), 500);
    } catch (err) {
      fail(err.message);
      btn.disabled = false;
      btn.textContent = '注册并登录';
    }
  }
})();
