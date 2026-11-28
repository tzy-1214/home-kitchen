# 灶台边 · 美食菜谱分享社区

> 课程项目 8：一个可以注册、发布菜谱、评论互动、生成采购清单的美食社区。
> 前端原生 HTML5 + CSS3 + JavaScript（DOM / BOM），后端 Node.js + SQLite，零第三方依赖。

---

## 一、项目简介

「灶台边」是一个面向家常菜爱好者的菜谱分享社区。用户可以注册登录、发布带步骤图和食材表的菜谱、按分类和关键词检索、给菜谱评分点赞收藏、评论回复、关注作者、把食材一键加入采购清单。所有新发布的菜谱会先进入后台审核队列，通过后才对外展示。

界面采用暖米色 + 番茄红的设计语言，标题使用宋体，支持深色模式，桌面端与移动端均可正常使用。

---

## 二、功能清单（对应项目要求）

| # | 需求 | 实现位置 | 说明 |
|---|------|----------|------|
| 1 | 用户注册登录与个人主页 | `login.html` `register.html` `profile.html` | scrypt 加密密码、数据库会话 token、资料编辑、头像上传 |
| 2 | 菜谱发布（步骤图、食材表动态增删行） | `publish.html` + `js/publish.js` | 食材行、步骤块可任意增删，每步独立配图，支持编辑已有菜谱 |
| 3 | 菜谱列表（分类、搜索、分页） | `explore.html` + `js/explore.js` | 后端 LIMIT/OFFSET 分页，页码条，分类 chip，关键词搜索 |
| 4 | 菜谱详情（步骤轮播、收藏、点赞） | `recipe.html` + `js/recipe.js` | 步骤左右切换 + 缩略图导航 + 键盘方向键，收藏/点赞即时反馈 |
| 5 | 评论与回复（动态渲染、CRUD） | `recipe.html` 评论区 | 两级评论树，发表、编辑、删除、回复，权限校验 |
| 6 | 关注 / 粉丝系统 | `profile.html` `js/profile.js` | 关注按钮、粉丝/关注列表弹层、计数实时更新 |
| 7 | 食材购物清单生成 | `shopping.html` `js/shopping.js` | 详情页勾选食材加入，按菜谱分组，勾选已买、复制、打印 |
| 8 | 评分与排行榜 | `ranking.html` `js/ranking.js` | 1-5 星评分，评分榜 / 点赞榜 / 收藏榜 |
| 9 | 我的收藏 / 我的发布 | `profile.html` | 两个 Tab，本人可见自己审核中与驳回的菜谱 |
| 10 | 图片懒加载 | `js/common.js` `scanLazy()` | IntersectionObserver + data-src，提前 240px 预加载 |
| 11 | 搜索历史（BOM：localStorage） | `js/common.js` `getHistory()` | 首页展示最近 8 条，可点击复搜、可清空 |
| 12 | 轮播推荐位 | `index.html` `js/index.js` | 自动播放 5.2s，左右箭头、指示点、悬停暂停 |
| 13 | 深色模式 | `js/theme.js` `css/style.css` | CSS 变量切换，localStorage 记忆，跟随系统偏好 |
| 14 | 无限滚动加载 | `js/index.js` | 底部哨兵 + IntersectionObserver，加载更多按钮兜底 |
| 15 | 后台内容审核管理 | `admin.html` `js/admin.js` | 待审/通过/驳回/全部筛选，通过、驳回（填原因）、删除，数据统计 |
| 16 | 完整 CRUD | 全部模块 | 菜谱、评论、收藏、点赞、评分、关注、资料均支持增删改查 |

额外实现：站内搜索、排序（最新/最热/高分/浏览）、同类推荐、分享复制链接、图片上传（base64 落盘）、接口自测脚本（49 项断言）。

---

## 三、技术栈

| 层 | 选型 |
|----|------|
| 结构 | HTML5 语义化标签 |
| 样式 | CSS3：自定义属性、Grid、Flex、`aspect-ratio`、`backdrop-filter`、媒体查询、打印样式 |
| 交互 | 原生 JavaScript（ES6+）、DOM 操作、事件委托、IntersectionObserver |
| 浏览器 API | localStorage、Clipboard、FileReader、History API、matchMedia |
| 后端 | Node.js 原生 `http` 模块，自实现路由、JSON 解析、静态服务、鉴权 |
| 数据库 | SQLite（Node 内置 `node:sqlite`，无需安装数据库服务） |
| 密码 | `crypto.scryptSync` + 随机盐 |

> 说明：项目没有使用 Express 等第三方依赖，路由与中间件由 `server/app.js` 自行实现，功能等价，且保证在离线电脑上 `node server/app.js` 即可运行。

---

## 四、快速开始

### 环境要求

- Node.js **22.5 或更高版本**（需要内置 `node:sqlite`，推荐 24 LTS）
- 现代浏览器（Chrome / Edge / Firefox / Safari）

### 启动

```bash
# 在项目根目录
npm start
# 或者
node server/app.js
```

Windows 下也可以直接双击 **`启动.bat`**。

启动后访问 <http://localhost:3000>，首次启动会自动创建 `data/app.db` 并写入 12 道示例菜谱。

### 演示账号

| 角色 | 用户名 | 密码 | 权限 |
|------|--------|------|------|
| 管理员 | `admin` | `admin123` | 审核后台、直接发布 |
| 普通用户 | `xiaoyu` | `123456` | 发布、评论、收藏、关注 |
| 普通用户 | `chenchu` / `sugar` / `green` / `noodle` | `123456` | 同上 |

### 常用脚本

```bash
npm run dev          # 文件变更自动重启（Node 22+ --watch）
npm run gen:images   # 重新生成 SVG 封面与步骤图
npm run reset:db     # 删除数据库，下次启动重新写入示例数据
node scripts/api-test.js   # 服务运行时执行 49 项接口自测
```

---

## 五、目录结构

```
美食菜谱分享社区/
├── server/
│   ├── app.js              # HTTP 服务、路由表、鉴权、REST 接口、静态文件
│   └── db.js               # SQLite 建表、密码哈希、种子数据
├── public/
│   ├── index.html          # 首页：轮播、分类、搜索历史、无限滚动
│   ├── explore.html        # 菜谱大全：分类 / 搜索 / 分页
│   ├── recipe.html         # 菜谱详情：步骤轮播、评分、评论
│   ├── publish.html        # 发布 / 编辑菜谱
│   ├── profile.html        # 个人主页：发布、收藏、关注
│   ├── ranking.html        # 排行榜
│   ├── shopping.html       # 采购清单
│   ├── admin.html          # 后台审核
│   ├── login.html          # 登录
│   ├── register.html       # 注册
│   ├── css/style.css       # 全局样式与深色主题
│   ├── js/
│   │   ├── common.js       # 请求封装、导航、主题、懒加载、Toast
│   │   ├── index.js        # 首页逻辑
│   │   ├── explore.js      # 列表分页
│   │   ├── recipe.js       # 详情页逻辑
│   │   ├── publish.js      # 动态表单与上传
│   │   ├── profile.js      # 个人主页
│   │   ├── ranking.js      # 排行榜
│   │   ├── shopping.js     # 采购清单
│   │   ├── admin.js        # 审核后台
│   │   ├── auth.js         # 登录注册
│   │   └── theme.js        # 首屏主题（防闪烁）
│   ├── img/                # SVG 封面、步骤图、空状态
│   └── uploads/            # 用户上传的图片
├── scripts/
│   ├── gen-images.js       # 生成 SVG 占位素材
│   ├── reset-db.js         # 重置数据库
│   └── api-test.js         # 接口自测
├── data/app.db             # SQLite 数据库（首次启动生成）
├── docs/                   # 项目文档、讲解 PPT
├── 启动.bat
├── package.json
└── README.md
```

---

## 六、数据库设计

共 8 张表，全部使用外键与联合主键保证数据一致性。

| 表 | 主要字段 | 说明 |
|----|----------|------|
| `users` | id, username, password_hash, nickname, avatar, bio, role | role 为 `user` / `admin` |
| `sessions` | token, user_id | 登录态，退出登录即删除 |
| `recipes` | id, author_id, title, description, cover, category, difficulty, minutes, servings, ingredients, steps, status, reject_reason, views | ingredients/steps 存 JSON；status 为 `pending`/`approved`/`rejected` |
| `likes` | user_id + recipe_id（联合主键） | 一人一次 |
| `favorites` | user_id + recipe_id | 同上 |
| `ratings` | user_id + recipe_id, score | UPSERT 更新评分 |
| `comments` | id, recipe_id, user_id, parent_id, content | parent_id 自关联形成评论树 |
| `follows` | follower_id + following_id | 关注关系 |

索引：`recipes(status)`、`recipes(author_id)`、`comments(recipe_id)`。

食材与步骤使用 JSON 存储的原因：它们始终随菜谱整体读写，不需要单独检索，避免三张表联查；搜索时对 `ingredients` 文本做 LIKE 即可命中食材名。

---

## 七、接口文档

统一前缀 `/api`，请求与响应均为 JSON。需要登录的接口通过 `Authorization: Bearer <token>` 传递。

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/auth/register` | 注册并返回 token |
| POST | `/auth/login` | 登录 |
| POST | `/auth/logout` | 退出登录 |
| GET | `/auth/me` | 当前用户 |
| GET | `/recipes` | 列表，支持 `page` `pageSize` `category` `q` `sort` `author` |
| GET | `/recipes/:id` | 详情（浏览量 +1，含作者、相关推荐、我的互动状态） |
| POST | `/recipes` | 发布（普通用户进入待审核） |
| PUT | `/recipes/:id` | 编辑（重新进入审核） |
| DELETE | `/recipes/:id` | 删除 |
| POST / DELETE | `/recipes/:id/like` | 点赞 / 取消 |
| POST / DELETE | `/recipes/:id/favorite` | 收藏 / 取消 |
| POST | `/recipes/:id/rate` | 评分 1-5 |
| GET | `/recipes/:id/comments` | 评论树 |
| POST | `/recipes/:id/comments` | 发表评论或回复 |
| PUT / DELETE | `/comments/:id` | 编辑 / 删除评论 |
| GET | `/users/:id` | 用户资料与统计 |
| GET | `/users/:id/recipes` | 用户的菜谱（本人含待审核） |
| GET | `/users/:id/favorites` | 用户的收藏 |
| POST / DELETE | `/users/:id/follow` | 关注 / 取关 |
| GET | `/users/:id/followers` `/following` | 粉丝 / 关注列表 |
| PUT | `/users/me` | 修改昵称、简介、头像 |
| GET | `/ranking?type=rating|likes|favorites` | 排行榜 |
| GET | `/recommend` | 轮播推荐位 |
| GET | `/categories` | 分类及数量 |
| GET | `/admin/stats` | 后台统计（管理员） |
| GET | `/admin/recipes?status=` | 后台列表（管理员） |
| POST | `/admin/recipes/:id/review` | 通过 / 驳回（管理员） |
| POST | `/upload` | base64 图片落盘，返回 URL |

错误统一返回 `{ "error": "提示信息" }`，HTTP 状态码区分 400 / 401 / 403 / 404 / 409 / 413。

---

## 八、技术难点与实现思路

### 1. 图片懒加载

卡片图片不写 `src`，只写 `data-src`，由 `IntersectionObserver` 在距离视口 240px 时替换并淡入。相比监听 `scroll`，Observer 不阻塞主线程，也不需要节流。

```js
const io = new IntersectionObserver((entries) => {
  entries.forEach((e) => {
    if (!e.isIntersecting) return;
    e.target.src = e.target.dataset.src;
    io.unobserve(e.target);
  });
}, { rootMargin: '240px 0px' });
```

### 2. 无限滚动与分页共存

首页使用底部哨兵触发加载，任何时刻只有一个请求（`state.loading` 锁）。列表页则保留传统页码，两种交互共用同一套后端分页参数，方便对比与答辩演示。当屏幕很高、哨兵一开始就在视口内时，锁与 `hasMore` 判断可以避免请求风暴。

### 3. 评论树

一次查询取出该菜谱全部评论，在前端用 Map 组装父子关系，避免递归 SQL。删除父评论时数据库外键级联删除回复，前端重新拉取即可保持一致。

### 4. 动态表单与索引重排

食材行、步骤块都是运行时创建的 DOM 节点。删除后统一遍历 `.idx` / `.no` 重新编号，提交时按 DOM 顺序收集，保证顺序与界面一致。

### 5. 审核状态机

`pending → approved` 或 `pending → rejected`，作者编辑后回到 `pending`。详情接口对非作者、非管理员隐藏未通过菜谱，返回 403，避免通过 URL 猜 id 提前看到内容。

### 6. 步骤轮播

所有步骤横向排列在 `track` 中，通过 `transform: translateX(-index * 100%)` 切换，配合缩略图与键盘方向键。相比 `display` 切换，transform 可以用 GPU 合成，过渡更顺滑。

### 7. 深色模式

所有颜色收敛为 CSS 变量，`[data-theme="dark"]` 只覆盖变量。`theme.js` 在 `<head>` 中同步执行，避免首屏白闪。

### 8. 安全处理

- 密码：`scrypt` + 16 字节随机盐，`timingSafeEqual` 比较
- SQL：全部预编译参数绑定，排序字段走白名单
- XSS：所有用户内容经 `esc()` 转义后再插入 DOM
- 上传：只接受 png/jpg/webp/gif 的 base64，大小限制 6MB，随机文件名
- 静态文件：`path.normalize` 后校验前缀，阻断 `../` 路径穿越

---

## 九、分支规范与提交记录

建议采用 Git Flow 简化版：

| 分支 | 用途 |
|------|------|
| `main` | 可演示的稳定版本 |
| `dev` | 日常集成分支 |
| `feature/xxx` | 单个功能，如 `feature/comment-tree` |
| `fix/xxx` | 缺陷修复 |
| `docs/xxx` | 文档与 PPT |

提交信息格式：`feat: 新增评论回复`、`fix: 修复分页重复数据`、`style: 调整深色模式配色`、`docs: 补充接口文档`。

建议的提交序列（可按实际开发过程整理）：

```
chore: 初始化项目结构与 README
feat: 搭建 SQLite 数据层与种子数据
feat: 实现注册登录与会话鉴权
feat: 完成菜谱 CRUD 与图片上传
feat: 首页轮播与无限滚动列表
feat: 菜谱详情步骤轮播与评分
feat: 评论树与关注系统
feat: 发布页动态食材表与步骤编辑器
feat: 个人主页与我的收藏
feat: 采购清单与排行榜
feat: 后台审核管理
style: 深色模式与移动端适配
test: 补充 49 项接口自测
docs: 完成讲解 PPT 与部署说明
```

---

## 十、部署说明

项目是「静态页面 + Node 服务 + SQLite」的一体结构，推荐部署到支持持久磁盘的 Node 平台。

**Render / Railway / 阿里云轻量服务器**

1. 上传代码到 GitHub；
2. 新建 Web Service，构建命令留空，启动命令 `node server/app.js`；
3. 环境变量 `PORT` 由平台注入，程序已读取 `process.env.PORT`；
4. 挂载持久磁盘到 `/data`，并把数据库路径改为该目录（或直接保留项目内 `data/`，需确保平台不做只读部署）；
5. 绑定域名后即可访问。

**本机演示**

`npm start` 后局域网内其他设备可通过 `http://本机IP:3000` 访问，适合课堂展示。

> 注意：GitHub Pages 只能托管静态文件，无法运行 Node 与 SQLite，所以本项目不能只靠 Pages 上线。若要静态托管，需要把后端换成云数据库与 Serverless 接口。

---

## 十一、分工建议（3 人）

| 成员 | 负责模块 |
|------|----------|
| A | 数据层、认证、菜谱 CRUD、审核流程、部署 |
| B | 首页与列表（轮播、搜索、分页、无限滚动、懒加载）、排行榜 |
| C | 详情页（步骤轮播、评论树）、发布页动态表单、个人主页、采购清单、视觉与 PPT |

实际答辩时按模块讲，每人 3 到 4 分钟。

---

## 十二、演示动线（5 分钟）

1. 首页：轮播自动播放，切换深色模式，点分类，滚动触发无限加载；
2. 搜索「番茄」，展示搜索历史与结果；
3. 打开菜谱详情：切步骤、评分、点赞、收藏、勾选食材加入采购清单；
4. 评论：发表、回复、编辑、删除；
5. 发布一道新菜：动态增删食材行与步骤、上传图片，提交后提示审核中；
6. 切换管理员账号进入后台，通过该菜谱，回到首页看到它已公开；
7. 个人主页查看「我的发布 / 我的收藏」，打开采购清单复制文本。

---

## 十三、已知限制

- 未做邮箱验证与找回密码；
- 图片以文件形式存放在 `public/uploads`，未接入对象存储；
- 审核只有通过/驳回，没有敏感词自动过滤；
- 排行榜按实时聚合计算，数据量大时应改为定时任务写入统计表。

这些都在 README 中如实说明，答辩时可以作为「后续优化方向」展开。
