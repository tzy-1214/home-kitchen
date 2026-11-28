'use strict';

/* 重置数据库：删除 data 下的 sqlite 文件，下次启动自动建表并写入示例数据 */
const fs = require('node:fs');
const path = require('node:path');

const dir = path.join(__dirname, '..', 'data');
let removed = 0;
for (const name of ['app.db', 'app.db-wal', 'app.db-shm']) {
  const file = path.join(dir, name);
  try {
    fs.unlinkSync(file);
    removed++;
    console.log('已删除', file);
  } catch {
    /* 文件不存在 */
  }
}
console.log(removed ? '数据库已重置。' : '没有找到数据库文件，无需重置。');
console.log('重新启动服务即可自动建表并写入示例数据。');
