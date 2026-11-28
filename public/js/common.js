/* ==========================================================================
   公共脚本：认证、请求封装、导航、主题、懒加载、Toast
   ========================================================================== */
(function () {
  'use strict';

  const LS = {
    token: 'recipe_token',
    theme: 'recipe_theme',
    history: 'recipe_search_history',
    shopping: 'recipe_shopping_list'
  };

  /* ---------------- 基础工具 ---------------- */

  function esc(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtNum(n) {
    n = Number(n) || 0;
    if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, '') + 'w';
    if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    return String(n);
  }

  function timeAgo(iso) {
    const t = new Date(iso).getTime();
    if (!t) return '';
    const diff = Date.now() - t;
    const m = 60000;
    if (diff < m) return '刚刚';
    if (diff < 60 * m) return Math.floor(diff / m) + ' 分钟前';
    if (diff < 24 * 60 * m) return Math.floor(diff / (60 * m)) + ' 小时前';
    if (diff < 30 * 24 * 60 * m) return Math.floor(diff / (24 * 60 * m)) + ' 天前';
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function debounce(fn, wait) {
    let timer = null;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), wait);
    };
  }

  function param(name) {
    return new URLSearchParams(location.search).get(name);
  }

  /* ---------------- 请求封装 ---------------- */

  async function api(path, options = {}) {
    const { method = 'GET', body, silent = false } = options;
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const token = localStorage.getItem(LS.token);
    if (token) headers.Authorization = 'Bearer ' + token;

    let res;
    try {
      res = await fetch(path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body)
      });
    } catch {
      throw new Error('网络连接失败，请确认服务已启动');
    }

    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }

    if (!res.ok) {
      if (res.status === 401) {
        localStorage.removeItem(LS.token);
      }
      const err = new Error((data && data.error) || `请求失败 (${res.status})`);
      err.status = res.status;
      if (!silent && res.status === 401) toast('请先登录', 'err');
      throw err;
    }
    return data;
  }

  /* ---------------- Toast ---------------- */

  let toastHost = null;
  function toast(message, type = '') {
    if (!toastHost) {
      toastHost = document.createElement('div');
      toastHost.className = 'toast-host';
      document.body.appendChild(toastHost);
    }
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    el.textContent = message;
    toastHost.appendChild(el);
    setTimeout(() => {
      el.style.transition = 'opacity .25s, transform .25s';
      el.style.opacity = '0';
      el.style.transform = 'translateY(-6px)';
      setTimeout(() => el.remove(), 260);
    }, 2200);
  }

  /* ---------------- 主题 ---------------- */

  function currentTheme() {
    return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  }

  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(LS.theme, theme);
    document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
      btn.textContent = theme === 'dark' ? '☀️' : '🌙';
      btn.title = theme === 'dark' ? '切换到浅色模式' : '切换到深色模式';
    });
  }

  function toggleTheme() {
    applyTheme(currentTheme() === 'dark' ? 'light' : 'dark');
  }

  /* ---------------- 当前用户 ---------------- */

  let currentUser = null;

  async function loadMe() {
    if (!localStorage.getItem(LS.token)) return null;
    try {
      const data = await api('/api/auth/me', { silent: true });
      currentUser = data.user || null;
    } catch {
      currentUser = null;
    }
    return currentUser;
  }

  function avatarHTML(user, extraClass = '') {
    const value = (user && (user.avatar || user.author_avatar)) || '';
    const name = (user && (user.nickname || user.author_name)) || '食客';
    const cls = 'avatar ' + extraClass;
    if (/^(https?:)?\/|^\/uploads\//.test(value)) {
      return `<div class="${cls}"><img src="${esc(value)}" alt="${esc(name)}"></div>`;
    }
    return `<div class="${cls}" title="${esc(name)}">${esc(value || '🧑‍🍳')}</div>`;
  }

  function requireLogin(returnUrl) {
    if (currentUser) return true;
    const target = returnUrl || location.pathname + location.search;
    location.href = '/login.html?redirect=' + encodeURIComponent(target);
    return false;
  }

  function logout() {
    api('/api/auth/logout', { method: 'POST', silent: true }).catch(() => {});
    localStorage.removeItem(LS.token);
    location.href = '/';
  }

  /* ---------------- 搜索历史（localStorage） ---------------- */

  function getHistory() {
    try {
      const arr = JSON.parse(localStorage.getItem(LS.history) || '[]');
      return Array.isArray(arr) ? arr.slice(0, 10) : [];
    } catch {
      return [];
    }
  }

  function addHistory(keyword) {
    const k = String(keyword || '').trim();
    if (!k) return;
    const list = getHistory().filter((x) => x !== k);
    list.unshift(k);
    localStorage.setItem(LS.history, JSON.stringify(list.slice(0, 8)));
  }

  function clearHistory() {
    localStorage.removeItem(LS.history);
  }

  /* ---------------- 懒加载（IntersectionObserver） ---------------- */

  const lazyObserver = 'IntersectionObserver' in window
    ? new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            const img = entry.target;
            const src = img.dataset.src;
            if (src) {
              img.src = src;
              img.onload = () => img.classList.add('loaded');
              img.onerror = () => {
                img.src = '/img/empty.svg';
                img.classList.add('loaded');
              };
              img.removeAttribute('data-src');
            }
            lazyObserver.unobserve(img);
          });
        },
        { rootMargin: '240px 0px' }
      )
    : null;

  function scanLazy(root = document) {
    root.querySelectorAll('img.lazy[data-src]').forEach((img) => {
      if (lazyObserver) lazyObserver.observe(img);
      else {
        img.src = img.dataset.src;
        img.removeAttribute('data-src');
      }
    });
  }

  /* ---------------- 菜谱卡片 ---------------- */

  function recipeCardHTML(recipe) {
    const statusBadge =
      recipe.status === 'pending'
        ? '<span class="badge badge-gold">审核中</span>'
        : recipe.status === 'rejected'
        ? '<span class="badge badge-red">已驳回</span>'
        : '';
    return `
      <a class="recipe-card" href="/recipe.html?id=${recipe.id}">
        <div class="cover-wrap">
          <img class="lazy" data-src="${esc(recipe.cover || '/img/empty.svg')}" alt="${esc(recipe.title)}">
          <span class="cat">${esc(recipe.category)}</span>
          <span class="difficulty">${esc(recipe.difficulty)}</span>
        </div>
        <div class="card-body">
          <h3 class="card-title">${esc(recipe.title)}</h3>
          <p class="card-desc">${esc(recipe.description || '')}</p>
          <div class="meta-row">
            <span class="author">
              ${avatarHTML({ avatar: recipe.author_avatar, nickname: recipe.author_name })}
              <span>${esc(recipe.author_name)}</span>
            </span>
            <span class="stat stars">★ ${recipe.avg_score ? recipe.avg_score.toFixed(1) : '新'}</span>
            <span class="stat">♥ ${fmtNum(recipe.like_count)}</span>
          </div>
          ${statusBadge ? `<div style="margin-top:8px">${statusBadge}</div>` : ''}
        </div>
      </a>`;
  }

  /* ---------------- 顶栏 ---------------- */

  function navHTML(active) {
    const links = [
      ['/', '首页', 'home'],
      ['/explore.html', '菜谱大全', 'explore'],
      ['/ranking.html', '排行榜', 'rank'],
      ['/shopping.html', '采购清单', 'shop']
    ];
    const linkHTML = links
      .map(
        ([href, label, key]) =>
          `<a href="${href}" class="${active === key ? 'active' : ''}">${label}</a>`
      )
      .join('');

    const adminLink = currentUser && currentUser.role === 'admin'
      ? `<a href="/admin.html" class="${active === 'admin' ? 'active' : ''}">审核后台</a>`
      : '';

    const rightSide = currentUser
      ? `
        <div class="user-wrap">
          <button class="user-chip" id="userChip">
            ${avatarHTML(currentUser)}
            <span class="u-name">${esc(currentUser.nickname)}</span>
            <span style="color:var(--muted);font-size:10px">▾</span>
          </button>
          <div class="user-menu" id="userMenu">
            <a href="/profile.html?id=${currentUser.id}">👤 个人主页</a>
            <a href="/profile.html?id=${currentUser.id}#published">🍳 我的发布</a>
            <a href="/profile.html?id=${currentUser.id}#favorites">🔖 我的收藏</a>
            <a href="/shopping.html">🛒 采购清单</a>
            ${currentUser.role === 'admin' ? '<div class="divider"></div><a href="/admin.html">🛡️ 审核后台</a>' : ''}
            <div class="divider"></div>
            <button id="logoutBtn">↩ 退出登录</button>
          </div>
        </div>`
      : `<a class="btn btn-sm" href="/login.html">登录</a>
         <a class="btn btn-primary btn-sm" href="/register.html">加入社区</a>`;

    return `
      <header class="topbar">
        <div class="wrap nav-inner">
          <a class="brand" href="/">
            <span class="brand-mark">🍳</span>
            <span>灶台边<small>HOME KITCHEN</small></span>
          </a>
          <nav class="nav-links">${linkHTML}${adminLink}</nav>
          <div class="nav-spacer"></div>
          <form class="search-box" id="navSearch">
            <span class="s-icon">⌕</span>
            <input type="search" name="q" placeholder="搜菜名、食材…" autocomplete="off">
            <button class="s-go" type="submit" title="搜索">→</button>
          </form>
          <button class="icon-btn" data-theme-toggle title="切换主题"></button>
          <a class="btn btn-primary btn-sm" href="/publish.html">＋ 发布菜谱</a>
          ${rightSide}
        </div>
      </header>`;
  }

  function mountHeader(active) {
    const slot = document.getElementById('topbar-slot');
    if (!slot) return;
    slot.outerHTML = navHTML(active);

    const chip = document.getElementById('userChip');
    const menu = document.getElementById('userMenu');
    if (chip && menu) {
      chip.addEventListener('click', (e) => {
        e.stopPropagation();
        menu.classList.toggle('open');
      });
      document.addEventListener('click', () => menu.classList.remove('open'));
    }
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) logoutBtn.addEventListener('click', logout);

    const searchForm = document.getElementById('navSearch');
    if (searchForm) {
      const input = searchForm.querySelector('input');
      if (param('q')) input.value = param('q');
      searchForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const q = input.value.trim();
        if (!q) return;
        addHistory(q);
        location.href = '/?q=' + encodeURIComponent(q);
      });
    }

    document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
      btn.addEventListener('click', toggleTheme);
    });
    applyTheme(currentTheme());
    scanLazy();
  }

  function mountFooter() {
    const slot = document.getElementById('footer-slot');
    if (!slot) return;
    slot.outerHTML = `
      <footer class="footer">
        <div class="wrap">
          <div>
            <div class="brand" style="margin-bottom:8px"><span class="brand-mark" style="width:26px;height:26px;font-size:14px">🍳</span> 灶台边 · HOME KITCHEN</div>
            <div>把每一顿家常饭，认真记录下来。</div>
          </div>
          <div style="text-align:right;line-height:2">
            <div>课程项目 · 美食菜谱分享社区</div>
            <div>HTML5 / CSS3 / 原生 JavaScript / Node.js / SQLite</div>
          </div>
        </div>
      </footer>`;
  }

  /* ---------------- 初始化 ---------------- */

  const ready = (async function init() {
    applyTheme(currentTheme());
    currentUser = await loadMe();
    return currentUser;
  })();

  window.Hana = {
    LS,
    esc,
    fmtNum,
    timeAgo,
    debounce,
    param,
    api,
    toast,
    ready,
    loadMe,
    getUser: () => currentUser,
    setUser: (u) => (currentUser = u),
    avatarHTML,
    requireLogin,
    logout,
    getHistory,
    addHistory,
    clearHistory,
    scanLazy,
    recipeCardHTML,
    mountHeader,
    mountFooter,
    applyTheme,
    toggleTheme,
    currentTheme
  };

  document.addEventListener('DOMContentLoaded', () => {
    ready.then(() => {
      const active = document.body.dataset.nav || '';
      mountHeader(active);
      mountFooter();
    });
  });
})();
