/* 个人主页：资料、关注/粉丝、我的发布与收藏 */
(function () {
  'use strict';

  const { api, esc, fmtNum, avatarHTML, toast, param, requireLogin, recipeCardHTML, scanLazy } = Hana;

  let profile = null;
  let me = null;
  let currentTab = 'published';
  let cache = { published: null, favorites: null };

  document.addEventListener('DOMContentLoaded', () => {
    Hana.ready.then(init);
  });

  async function init() {
    me = Hana.getUser();
    let id = Number(param('id'));
    if (!id) {
      if (!me) return (location.href = '/login.html?redirect=' + encodeURIComponent('/profile.html'));
      id = me.id;
    }
    currentTab = location.hash === '#favorites' ? 'favorites' : 'published';

    try {
      const data = await api(`/api/users/${id}`);
      profile = data.user;
      document.title = profile.nickname + ' 的主页 · 灶台边';
      renderHead();
      renderTabs();
      await switchTab(currentTab);
    } catch (err) {
      document.getElementById('profileHead').innerHTML = `
        <div class="empty" style="padding-top:80px">
          <img src="/img/empty.svg" alt=""><p>${esc(err.message)}</p>
          <a class="btn btn-primary" href="/">回到首页</a>
        </div>`;
    }

    document.getElementById('tabs').addEventListener('click', (e) => {
      const tab = e.target.closest('.tab');
      if (!tab) return;
      switchTab(tab.dataset.tab);
    });

    document.getElementById('modalClose').addEventListener('click', closeModal);
    document.getElementById('modal').addEventListener('click', (e) => {
      if (e.target.id === 'modal') closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeModal();
    });

    window.addEventListener('hashchange', () => {
      const t = location.hash === '#favorites' ? 'favorites' : 'published';
      if (t !== currentTab) switchTab(t);
    });
  }

  /* ---------------- 头部 ---------------- */

  function renderHead() {
    const isSelf = me && me.id === profile.id;
    const actions = isSelf
      ? `<button class="btn btn-sm" id="editProfileBtn">✎ 编辑资料</button>`
      : me
      ? `<button class="btn btn-sm ${profile.is_following ? '' : 'btn-primary'}" id="followBtn">
           ${profile.is_following ? '已关注' : '＋ 关注'}
         </button>`
      : `<a class="btn btn-sm btn-primary" href="/login.html?redirect=${encodeURIComponent(location.pathname + location.search)}">＋ 关注</a>`;

    document.getElementById('profileHead').innerHTML = `
      <div class="profile-head">
        <div class="profile-banner"></div>
        <div class="profile-body">
          ${avatarHTML({ avatar: profile.avatar, nickname: profile.nickname }, 'avatar-lg')}
          <div class="profile-main">
            <h1>${esc(profile.nickname)}</h1>
            <div class="username">@${esc(profile.username)} ${profile.role === 'admin' ? '· 社区管理员' : ''}</div>
          </div>
          ${actions}
        </div>
        <div class="profile-bio">${esc(profile.bio || '这个人很懒，还没有写简介。')}</div>
        <div class="profile-stats">
          <div><span class="n" id="statRecipes">${profile.recipe_count}</span><span class="l">菜谱</span></div>
          <div role="button" tabindex="0" id="statFollowers" style="cursor:pointer"><span class="n">${profile.follower_count}</span><span class="l">粉丝</span></div>
          <div role="button" tabindex="0" id="statFollowing" style="cursor:pointer"><span class="n">${profile.following_count}</span><span class="l">关注</span></div>
          <div><span class="n">${fmtNum(profile.like_received)}</span><span class="l">获赞</span></div>
        </div>
      </div>`;

    const editBtn = document.getElementById('editProfileBtn');
    if (editBtn) editBtn.addEventListener('click', openEditModal);

    const followBtn = document.getElementById('followBtn');
    if (followBtn) {
      followBtn.addEventListener('click', async () => {
        if (!requireLogin()) return;
        try {
          const r = await api(`/api/users/${profile.id}/follow`, {
            method: profile.is_following ? 'DELETE' : 'POST'
          });
          profile.is_following = r.following;
          profile.follower_count = r.follower_count;
          followBtn.textContent = r.following ? '已关注' : '＋ 关注';
          followBtn.classList.toggle('btn-primary', !r.following);
          document.querySelector('#statFollowers .n').textContent = r.follower_count;
          toast(r.following ? '关注成功' : '已取消关注');
        } catch (err) {
          toast(err.message, 'err');
        }
      });
    }

    document.getElementById('statFollowers').addEventListener('click', () => openPeopleModal('followers'));
    document.getElementById('statFollowing').addEventListener('click', () => openPeopleModal('following'));
  }

  function renderTabs() {
    const wrap = document.getElementById('tabs');
    wrap.style.display = 'flex';
    document.getElementById('tabRecipeNum').textContent = `(${profile.recipe_count})`;
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === currentTab));
    if (!me || me.id !== profile.id) {
      const favTab = document.querySelector('.tab[data-tab="favorites"]');
      if (favTab) favTab.textContent = '收藏';
    }
  }

  /* ---------------- 列表 ---------------- */

  async function switchTab(tab) {
    currentTab = tab;
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tab));
    if (location.hash !== '#' + tab) history.replaceState(null, '', '#' + tab);

    const content = document.getElementById('content');
    content.innerHTML = '<div class="skeleton skeleton-card"></div><div class="skeleton skeleton-card"></div><div class="skeleton skeleton-card"></div><div class="skeleton skeleton-card"></div>';

    try {
      let items;
      if (tab === 'favorites') {
        if (!cache.favorites) {
          const data = await api(`/api/users/${profile.id}/favorites`);
          cache.favorites = data.items;
        }
        items = cache.favorites;
      } else {
        if (!cache.published) {
          const data = await api(`/api/users/${profile.id}/recipes?status=all`);
          cache.published = data.items;
        }
        items = cache.published;
      }
      document.getElementById('tabFavNum').textContent = cache.favorites ? `(${cache.favorites.length})` : '';

      if (!items.length) {
        content.innerHTML = `
          <div class="empty" style="grid-column:1/-1">
            <img src="/img/empty.svg" alt="">
            <p>${tab === 'favorites' ? '还没有收藏任何菜谱' : '还没有发布过菜谱'}</p>
            <a class="btn btn-primary" href="${tab === 'favorites' ? '/' : '/publish.html'}">
              ${tab === 'favorites' ? '去逛逛' : '发布第一道菜'}
            </a>
          </div>`;
        return;
      }

      content.innerHTML = items.map(recipeCardHTML).join('');
      scanLazy(content);
    } catch (err) {
      content.innerHTML = `<div class="empty" style="grid-column:1/-1"><p>${esc(err.message)}</p></div>`;
    }
  }

  /* ---------------- 弹层 ---------------- */

  function openModal(title, html) {
    document.getElementById('modalTitle').textContent = title;
    document.getElementById('modalBody').innerHTML = html;
    document.getElementById('modal').classList.add('open');
  }

  function closeModal() {
    document.getElementById('modal').classList.remove('open');
  }

  async function openPeopleModal(type) {
    openModal(type === 'followers' ? '粉丝' : '关注的人', '<div class="empty"><p>加载中…</p></div>');
    try {
      const data = await api(`/api/users/${profile.id}/${type}`);
      if (!data.items.length) {
        document.getElementById('modalBody').innerHTML =
          `<div class="empty"><p>${type === 'followers' ? '还没有粉丝' : '还没有关注任何人'}</p></div>`;
        return;
      }
      document.getElementById('modalBody').innerHTML = data.items
        .map(
          (u) => `
          <a class="follow-item" href="/profile.html?id=${u.id}">
            ${avatarHTML(u)}
            <div class="info">
              <b>${esc(u.nickname)}</b>
              <span>${esc(u.bio || '这个人很懒，还没有写简介。')}</span>
            </div>
          </a>`
        )
        .join('');
    } catch (err) {
      document.getElementById('modalBody').innerHTML = `<div class="empty"><p>${esc(err.message)}</p></div>`;
    }
  }

  /* ---------------- 编辑资料 ---------------- */

  function openEditModal() {
    openModal(
      '编辑资料',
      `<div class="stack">
        <div class="row" style="gap:14px">
          <div id="avatarPreview">${avatarHTML({ avatar: profile.avatar, nickname: profile.nickname }, 'avatar-lg')}</div>
          <div>
            <button class="btn btn-sm" id="avatarPick">上传头像</button>
            <input type="file" id="avatarFile" accept="image/*" hidden>
            <div class="tiny muted" style="margin-top:6px">支持 JPG / PNG / WebP，6MB 以内</div>
          </div>
        </div>
        <div class="field" style="margin:0">
          <label>昵称</label>
          <input class="input" id="editNickname" maxlength="30" value="${esc(profile.nickname)}">
        </div>
        <div class="field" style="margin:0">
          <label>简介</label>
          <textarea class="textarea" id="editBio" maxlength="200" placeholder="介绍一下你的口味和擅长">${esc(profile.bio || '')}</textarea>
        </div>
        <div class="row" style="justify-content:flex-end">
          <button class="btn btn-ghost btn-sm" id="cancelEdit">取消</button>
          <button class="btn btn-primary btn-sm" id="saveEdit">保存</button>
        </div>
      </div>`
    );

    let newAvatar = profile.avatar || '';
    document.getElementById('avatarPick').addEventListener('click', () => document.getElementById('avatarFile').click());
    document.getElementById('avatarFile').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      if (file.size > 6 * 1024 * 1024) return toast('图片不能超过 6MB', 'err');
      try {
        const dataUrl = await new Promise((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(r.result);
          r.onerror = reject;
          r.readAsDataURL(file);
        });
        const res = await api('/api/upload', { method: 'POST', body: { dataUrl } });
        newAvatar = res.url;
        document.getElementById('avatarPreview').innerHTML = avatarHTML({ avatar: newAvatar }, 'avatar-lg');
      } catch (err) {
        toast(err.message, 'err');
      }
    });

    document.getElementById('cancelEdit').addEventListener('click', closeModal);
    document.getElementById('saveEdit').addEventListener('click', async () => {
      const nickname = document.getElementById('editNickname').value.trim();
      if (!nickname) return toast('昵称不能为空', 'err');
      try {
        const res = await api('/api/users/me', {
          method: 'PUT',
          body: { nickname, bio: document.getElementById('editBio').value.trim(), avatar: newAvatar }
        });
        profile.nickname = res.user.nickname;
        profile.bio = res.user.bio;
        profile.avatar = res.user.avatar;
        Hana.setUser(res.user);
        closeModal();
        renderHead();
        toast('资料已更新');
      } catch (err) {
        toast(err.message, 'err');
      }
    });
  }
})();
