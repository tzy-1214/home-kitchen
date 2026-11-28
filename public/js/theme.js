try {
  var t = localStorage.getItem('recipe_theme');
  if (t === 'dark' || t === 'light') {
    document.documentElement.dataset.theme = t;
  } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    document.documentElement.dataset.theme = 'dark';
  }
} catch (e) {}
