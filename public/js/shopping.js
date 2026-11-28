/* 采购清单：分组展示、勾选、复制、打印 */
(function () {
  'use strict';

  const { toast, esc } = Hana;
  const KEY = Hana.LS.shopping;
  let groups = [];

  document.addEventListener('DOMContentLoaded', () => {
    Hana.ready.then(init);
  });

  function init() {
    load();
    render();

    document.getElementById('groups').addEventListener('click', (e) => {
      const item = e.target.closest('.shop-item');
      if (item && !e.target.closest('.del-group')) {
        toggleItem(item);
        return;
      }
      const del = e.target.closest('.del-group');
      if (del) removeGroup(Number(del.dataset.id));
    });

    document.getElementById('copyBtn').addEventListener('click', copyList);
    document.getElementById('printBtn').addEventListener('click', () => window.print());
    document.getElementById('clearBtn').addEventListener('click', () => {
      if (!groups.length) return;
      if (!confirm('清空整个采购清单？')) return;
      groups = [];
      save();
      render();
      toast('清单已清空');
    });
  }

  function load() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || '[]');
      groups = Array.isArray(raw) ? raw : [];
    } catch {
      groups = [];
    }
  }

  function save() {
    localStorage.setItem(KEY, JSON.stringify(groups));
  }

  function render() {
    const box = document.getElementById('groups');
    if (!groups.length) {
      box.innerHTML = `
        <div class="card empty" style="padding:60px 20px">
          <img src="/img/empty.svg" alt="">
          <p>清单还是空的</p>
          <a class="btn btn-primary" href="/explore.html">去挑几道菜</a>
        </div>`;
      updateProgress();
      return;
    }

    box.innerHTML = groups
      .map(
        (g) => `
        <div class="card shop-card" data-gid="${g.recipeId}">
          <div class="spread" style="margin-bottom:10px">
            <a href="/recipe.html?id=${g.recipeId}" style="font-family:var(--serif);font-size:18px;font-weight:700">
              ${esc(g.recipeTitle)}
            </a>
            <div class="row" style="gap:8px">
              <span class="badge">${g.items.length} 项</span>
              <button class="btn btn-sm btn-ghost del-group" data-id="${g.recipeId}" title="移除这道菜">移除</button>
            </div>
          </div>
          ${g.items
            .map(
              (it, i) => `
            <div class="shop-item ${it.done ? 'done' : ''}" data-i="${i}">
              <span class="box">✓</span>
              <span class="n">${esc(it.name)}</span>
              <span class="a">${esc(it.amount)}</span>
            </div>`
            )
            .join('')}
        </div>`
      )
      .join('');

    updateProgress();
  }

  function toggleItem(item) {
    const gid = Number(item.closest('.shop-card').dataset.gid);
    const idx = Number(item.dataset.i);
    const group = groups.find((g) => g.recipeId === gid);
    if (!group || !group.items[idx]) return;
    group.items[idx].done = !group.items[idx].done;
    item.classList.toggle('done', group.items[idx].done);
    save();
    updateProgress();
  }

  function removeGroup(gid) {
    groups = groups.filter((g) => g.recipeId !== gid);
    save();
    render();
    toast('已从清单移除');
  }

  function updateProgress() {
    const all = groups.reduce((s, g) => s + g.items.length, 0);
    const done = groups.reduce((s, g) => s + g.items.filter((i) => i.done).length, 0);
    document.getElementById('progress').textContent = `${done} / ${all} 已买`;
  }

  async function copyList() {
    if (!groups.length) return toast('清单是空的', 'err');
    const lines = ['【采购清单 · 灶台边】'];
    for (const g of groups) {
      lines.push('', '· ' + g.recipeTitle);
      for (const it of g.items) {
        lines.push(`  [${it.done ? 'x' : ' '}] ${it.name} ${it.amount || ''}`.trimEnd());
      }
    }
    const text = lines.join('\n');
    try {
      await navigator.clipboard.writeText(text);
      toast('清单已复制到剪贴板');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      toast('清单已复制');
    }
  }
})();
