/* 发布 / 编辑菜谱：食材行与步骤动态增删、图片上传 */
(function () {
  'use strict';

  const { api, esc, toast, param, requireLogin } = Hana;

  const editingId = Number(param('id')) || 0;
  let coverUrl = '';
  let me = null;

  document.addEventListener('DOMContentLoaded', () => {
    Hana.ready.then(init);
  });

  async function init() {
    me = Hana.getUser();
    if (!me && !requireLogin('/publish.html' + (editingId ? '?id=' + editingId : ''))) return;

    bindStatic();
    addIngRow({ name: '', amount: '' });
    addIngRow({ name: '', amount: '' });
    addIngRow({ name: '', amount: '' });
    addStepItem({ text: '', image: '' });

    if (editingId) await loadForEdit();
  }

  function bindStatic() {
    const coverBox = document.getElementById('coverBox');
    const coverInput = document.getElementById('coverInput');
    coverBox.addEventListener('click', () => coverInput.click());
    coverInput.addEventListener('change', async () => {
      const file = coverInput.files[0];
      if (!file) return;
      try {
        coverBox.style.opacity = '0.6';
        const url = await uploadImage(file);
        coverUrl = url;
        const img = document.getElementById('coverPreview');
        img.src = url;
        img.style.display = 'block';
        document.getElementById('coverPlaceholder').style.display = 'none';
        toast('封面已上传');
      } catch (err) {
        toast(err.message, 'err');
      } finally {
        coverBox.style.opacity = '';
        coverInput.value = '';
      }
    });

    document.getElementById('addIng').addEventListener('click', () => addIngRow({ name: '', amount: '' }));
    document.getElementById('ingBody').addEventListener('click', (e) => {
      if (!e.target.closest('.del')) return;
      const rows = document.querySelectorAll('#ingBody .dyn-row');
      if (rows.length <= 1) return toast('至少保留一行食材', 'err');
      e.target.closest('.dyn-row').remove();
      renumberIng();
    });

    document.getElementById('addStep').addEventListener('click', () => {
      addStepItem({ text: '', image: '' });
      document.getElementById('stepList').lastElementChild.querySelector('textarea').focus();
    });

    document.getElementById('recipeForm').addEventListener('submit', onSubmit);
  }

  /* ---------------- 食材动态行 ---------------- */

  function addIngRow(data) {
    const body = document.getElementById('ingBody');
    const row = document.createElement('div');
    row.className = 'dyn-row';
    row.innerHTML = `
      <span class="idx"></span>
      <input data-f="name" maxlength="40" placeholder="例如：番茄" value="${esc(data.name || '')}">
      <input data-f="amount" maxlength="40" placeholder="例如：2 个" value="${esc(data.amount || '')}">
      <button type="button" class="del" title="删除这一行">✕</button>`;
    body.appendChild(row);
    renumberIng();
    return row;
  }

  function renumberIng() {
    document.querySelectorAll('#ingBody .dyn-row .idx').forEach((el, i) => (el.textContent = i + 1));
  }

  function collectIngredients() {
    return [...document.querySelectorAll('#ingBody .dyn-row')]
      .map((row) => ({
        name: row.querySelector('[data-f="name"]').value.trim(),
        amount: row.querySelector('[data-f="amount"]').value.trim()
      }))
      .filter((it) => it.name);
  }

  /* ---------------- 步骤动态编辑器 ---------------- */

  function addStepItem(data) {
    const list = document.getElementById('stepList');
    const item = document.createElement('div');
    item.className = 'step-item';
    item.dataset.url = data.image || '';
    item.innerHTML = `
      <div class="thumb" data-role="pick">
        ${data.image ? `<img src="${esc(data.image)}" alt="">` : '<span>＋<br>上传步骤图</span>'}
        <input type="file" accept="image/*" hidden>
      </div>
      <div class="step-fields">
        <div class="step-top">
          <span class="no"></span>
          <span>步骤</span>
          <button type="button" class="btn btn-sm btn-ghost" data-role="del" style="margin-left:auto;height:26px;padding:0 8px;color:var(--muted)">删除</button>
        </div>
        <textarea class="textarea" maxlength="1000" placeholder="这一步具体怎么做？火候、时间、状态写清楚。">${esc(data.text || '')}</textarea>
      </div>`;
    list.appendChild(item);
    renumberSteps();
    bindStepItem(item);
    return item;
  }

  function bindStepItem(item) {
    const thumb = item.querySelector('[data-role="pick"]');
    const input = thumb.querySelector('input[type=file]');
    thumb.addEventListener('click', (e) => {
      if (e.target.tagName !== 'INPUT') input.click();
    });
    input.addEventListener('change', async () => {
      const file = input.files[0];
      if (!file) return;
      try {
        thumb.style.opacity = '0.5';
        const url = await uploadImage(file);
        item.dataset.url = url;
        thumb.innerHTML = `<img src="${url}" alt="">`;
        thumb.appendChild(input);
        input.value = '';
        toast('步骤图已上传');
      } catch (err) {
        toast(err.message, 'err');
      } finally {
        thumb.style.opacity = '';
      }
    });

    item.querySelector('[data-role="del"]').addEventListener('click', () => {
      if (document.querySelectorAll('#stepList .step-item').length <= 1) {
        return toast('至少保留一个步骤', 'err');
      }
      item.remove();
      renumberSteps();
    });
  }

  function renumberSteps() {
    document.querySelectorAll('#stepList .step-item').forEach((el, i) => {
      el.querySelector('.no').textContent = i + 1;
      el.querySelector('.step-top span:nth-child(2)').textContent = '步骤 ' + (i + 1);
    });
  }

  function collectSteps() {
    return [...document.querySelectorAll('#stepList .step-item')]
      .map((item) => ({
        text: item.querySelector('textarea').value.trim(),
        image: item.dataset.url || ''
      }))
      .filter((s) => s.text);
  }

  /* ---------------- 上传 ---------------- */

  function readFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('读取图片失败'));
      reader.readAsDataURL(file);
    });
  }

  async function uploadImage(file) {
    if (!/^image\/(png|jpe?g|webp|gif)$/.test(file.type)) throw new Error('只支持 JPG / PNG / WebP / GIF');
    if (file.size > 6 * 1024 * 1024) throw new Error('图片不能超过 6MB');
    const dataUrl = await readFile(file);
    const data = await api('/api/upload', { method: 'POST', body: { dataUrl } });
    return data.url;
  }

  /* ---------------- 编辑模式 ---------------- */

  async function loadForEdit() {
    try {
      const data = await api('/api/recipes/' + editingId);
      const r = data.recipe;
      if (!me || (me.id !== r.author_id && me.role !== 'admin')) {
        toast('只能编辑自己的菜谱', 'err');
        setTimeout(() => (location.href = '/recipe.html?id=' + editingId), 800);
        return;
      }
      document.getElementById('pageTitle').textContent = '编辑菜谱';
      document.getElementById('pageSub').textContent = '保存后会重新进入审核队列（管理员除外）。';
      document.getElementById('submitBtn').textContent = '保存修改';

      document.getElementById('title').value = r.title;
      document.getElementById('desc').value = r.description || '';
      document.getElementById('category').value = r.category;
      document.getElementById('difficulty').value = r.difficulty;
      document.getElementById('minutes').value = r.minutes;
      document.getElementById('servings').value = r.servings;

      if (r.cover) {
        coverUrl = r.cover;
        const img = document.getElementById('coverPreview');
        img.src = r.cover;
        img.style.display = 'block';
        document.getElementById('coverPlaceholder').style.display = 'none';
      }

      document.getElementById('ingBody').innerHTML = '';
      (r.ingredients.length ? r.ingredients : [{ name: '', amount: '' }]).forEach(addIngRow);

      document.getElementById('stepList').innerHTML = '';
      (r.steps.length ? r.steps : [{ text: '', image: '' }]).forEach(addStepItem);
    } catch (err) {
      toast(err.message, 'err');
    }
  }

  /* ---------------- 提交 ---------------- */

  async function onSubmit(e) {
    e.preventDefault();
    const title = document.getElementById('title').value.trim();
    const ingredients = collectIngredients();
    const steps = collectSteps();

    if (title.length < 2) return toast('请填写菜谱标题', 'err');
    if (!ingredients.length) return toast('至少填写一种食材', 'err');
    if (!steps.length) return toast('至少填写一个步骤', 'err');

    const payload = {
      title,
      description: document.getElementById('desc').value.trim(),
      category: document.getElementById('category').value,
      difficulty: document.getElementById('difficulty').value,
      minutes: Number(document.getElementById('minutes').value) || 30,
      servings: Number(document.getElementById('servings').value) || 2,
      cover: coverUrl || steps.find((s) => s.image)?.image || '',
      ingredients,
      steps
    };

    const btn = document.getElementById('submitBtn');
    btn.disabled = true;
    btn.textContent = '提交中…';
    try {
      const res = editingId
        ? await api('/api/recipes/' + editingId, { method: 'PUT', body: payload })
        : await api('/api/recipes', { method: 'POST', body: payload });
      const rid = editingId || res.id;
      const pending = res.status === 'pending';
      toast(pending ? '已提交，等待管理员审核' : '发布成功');
      setTimeout(() => {
        location.href = pending ? '/profile.html?id=' + me.id + '#published' : '/recipe.html?id=' + rid;
      }, 700);
    } catch (err) {
      toast(err.message, 'err');
      btn.disabled = false;
      btn.textContent = editingId ? '保存修改' : '提交审核';
    }
  }
})();
