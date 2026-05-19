require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

// ============================================================
// 简易 JSON 文件数据库
// ============================================================
function createDB(filePath, defaults = {}) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, JSON.stringify(defaults, null, 2), 'utf-8');
  }
  return {
    read() {
      try { return JSON.parse(fs.readFileSync(filePath, 'utf-8')); }
      catch { return JSON.parse(JSON.stringify(defaults)); }
    },
    write(data) {
      fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
    }
  };
}

// 初始化数据库
const linksDB  = createDB(path.join(__dirname, 'data', 'links.json'),  { links: [] });
const statsDB  = createDB(path.join(__dirname, 'data', 'stats.json'),  { visits: 0 });
const filesDB  = createDB(path.join(__dirname, 'data', 'files.json'),  { files: [] });
// users.json 由 routes/auth.js 管理

// 加载站点配置
const siteConfig = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'config', 'site.json'), 'utf-8')
);

// ============================================================
// Express 配置
// ============================================================
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// 挂载共享对象到 app
app.set('siteConfig', siteConfig);
app.set('linksDB', linksDB);
app.set('statsDB', statsDB);
app.set('filesDB', filesDB);

// 全局模板变量
app.use((req, res, next) => {
  res.locals.config = siteConfig;
  res.locals.currentPath = req.path;
  res.locals.loggedIn = false;
  res.locals.currentUser = null;
  next();
});

// ============================================================
// 页面路由 & API 路由
// ============================================================

// 首页
app.use('/',             require('./routes/index'));

// 用户认证（含 /login /register 页面）
const authRouter = require('./routes/auth')();
app.use('/', authRouter);

// 将 auth 中间件传给需要保护的路由
const authRequired = authRouter.authRequired;

// 文件管理
app.use('/files',        require('./routes/files')(authRequired));
// 链接管理
app.use('/links',        require('./routes/links')(authRequired));
// 数据管理
app.use('/admin',        require('./routes/admin')(authRequired));

// ============================================================
// 全局错误处理
// ============================================================
app.use((err, req, res, _next) => {
  console.error('[' + new Date().toISOString() + '] Error:', err.message);
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.json({ success: false, message: '文件大小超过限制' });
  }
  res.status(500).json({ success: false, message: '服务器内部错误: ' + err.message });
});

// ============================================================
// 启动
// ============================================================
app.listen(PORT, () => {
  console.log('');
  console.log('╔═══════════════════════════════════════╗');
  console.log('║   🚀  个人站点已启动 (多用户版)        ║');
  console.log('║   📡  http://localhost:' + String(PORT).padEnd(17) + ' ║');
  console.log('║   👤  /login   登录                   ║');
  console.log('║   📝  /register  注册                 ║');
  console.log('║   📁  /files   文件管理               ║');
  console.log('║   🔗  /links   链接管理               ║');
  console.log('║   ⚙️   /admin   数据管理               ║');
  console.log('╚═══════════════════════════════════════╝');
  console.log('');
});
