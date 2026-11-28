'use strict';

/* 生成封面与步骤占位图（纯 SVG，无需外网资源） */
const fs = require('node:fs');
const path = require('node:path');

const OUT = path.join(__dirname, '..', 'public', 'img');
fs.mkdirSync(OUT, { recursive: true });

const palettes = [
  ['#f97316', '#dc2626', '🍅'],
  ['#ef4444', '#7f1d1d', '🌶️'],
  ['#f59e0b', '#b45309', '🍗'],
  ['#a16207', '#78350f', '🍰'],
  ['#22c55e', '#14532d', '🥑'],
  ['#0ea5e9', '#1e3a8a', '🍚'],
  ['#fb7185', '#9f1239', '🦐'],
  ['#eab308', '#a16207', '🥔'],
  ['#84cc16', '#365314', '🍵'],
  ['#14b8a6', '#134e4a', '🍲'],
  ['#f472b6', '#831843', '🧀'],
  ['#fbbf24', '#92400e', '🥧']
];

const titles = [
  '番茄炒蛋',
  '麻婆豆腐',
  '可乐鸡翅',
  '提拉米苏',
  '三文鱼沙拉',
  '香菇滑鸡煲仔饭',
  '蒜蓉粉丝蒸虾',
  '酸辣土豆丝',
  '抹茶千层',
  '冬阴功汤',
  '芝士焗意面',
  '葡式蛋挞'
];

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function cover(i) {
  const [c1, c2, emoji] = palettes[i % palettes.length];
  const title = titles[i % titles.length];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${c1}"/>
      <stop offset="1" stop-color="${c2}"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.42" r="0.6">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.28"/>
      <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="800" fill="url(#g)"/>
  <circle cx="980" cy="140" r="260" fill="#ffffff" opacity="0.07"/>
  <circle cx="160" cy="700" r="220" fill="#000000" opacity="0.10"/>
  <circle cx="1090" cy="700" r="90" fill="#ffffff" opacity="0.08"/>
  <rect width="1200" height="800" fill="url(#glow)"/>
  <text x="600" y="430" font-size="300" text-anchor="middle" dominant-baseline="middle" font-family="Segoe UI Emoji, Apple Color Emoji, Noto Color Emoji, sans-serif">${emoji}</text>
  <text x="600" y="690" font-size="58" text-anchor="middle" fill="#ffffff" opacity="0.96"
        font-family="'Noto Serif SC', 'Source Han Serif SC', 'Songti SC', SimSun, serif" letter-spacing="6">${esc(title)}</text>
  <text x="600" y="740" font-size="22" text-anchor="middle" fill="#ffffff" opacity="0.55"
        font-family="system-ui, sans-serif" letter-spacing="10">HOME  KITCHEN</text>
</svg>`;
}

function stepImg(recipeIndex, stepIndex) {
  const [c1, c2, emoji] = palettes[recipeIndex % palettes.length];
  const n = stepIndex + 1;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
  <defs>
    <linearGradient id="s" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${c1}" stop-opacity="0.22"/>
      <stop offset="1" stop-color="${c2}" stop-opacity="0.30"/>
    </linearGradient>
  </defs>
  <rect width="800" height="600" fill="#fbf6ef"/>
  <rect width="800" height="600" fill="url(#s)"/>
  <circle cx="400" cy="270" r="150" fill="#ffffff" opacity="0.55"/>
  <circle cx="400" cy="270" r="150" fill="none" stroke="${c2}" stroke-opacity="0.18" stroke-width="3" stroke-dasharray="10 12"/>
  <text x="400" y="288" font-size="140" text-anchor="middle" dominant-baseline="middle"
        font-family="Segoe UI Emoji, Apple Color Emoji, Noto Color Emoji, sans-serif">${emoji}</text>
  <text x="400" y="520" font-size="30" text-anchor="middle" fill="${c2}" opacity="0.65"
        font-family="system-ui, sans-serif" letter-spacing="4">STEP ${String(n).padStart(2, '0')}</text>
</svg>`;
}

const stepsPerRecipe = [5, 6, 5, 5, 5, 6, 5, 5, 6, 5, 5, 5];

for (let i = 0; i < 12; i++) {
  fs.writeFileSync(path.join(OUT, `cover-${i + 1}.svg`), cover(i), 'utf8');
  for (let s = 0; s < stepsPerRecipe[i]; s++) {
    fs.writeFileSync(path.join(OUT, `step-${i + 1}-${s + 1}.svg`), stepImg(i, s), 'utf8');
  }
}

/* 默认头像与空状态图 */
fs.writeFileSync(
  path.join(OUT, 'avatar-default.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">
  <rect width="200" height="200" rx="100" fill="#f3e7d9"/>
  <text x="100" y="112" font-size="96" text-anchor="middle" dominant-baseline="middle"
    font-family="Segoe UI Emoji, Apple Color Emoji, sans-serif">🧑‍🍳</text>
</svg>`,
  'utf8'
);

fs.writeFileSync(
  path.join(OUT, 'empty.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">
  <ellipse cx="200" cy="255" rx="120" ry="16" fill="#e9ded1" opacity="0.6"/>
  <text x="200" y="150" font-size="110" text-anchor="middle" dominant-baseline="middle"
    font-family="Segoe UI Emoji, Apple Color Emoji, sans-serif">🍽️</text>
  <text x="200" y="235" font-size="18" text-anchor="middle" fill="#a99c8c"
    font-family="system-ui, sans-serif">还没有内容</text>
</svg>`,
  'utf8'
);

console.log('图片生成完成:', fs.readdirSync(OUT).length, '个文件');
