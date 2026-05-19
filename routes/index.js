/**
 * routes/index.js — 首页路由
 *
 * - 访问计数 +1
 * - 如果用户已登录，显示用户自定义资料
 * - 如果未登录，显示 config/site.json 的默认资料
 */

const express = require('express');
const jwt = require('jsonwebtoken');
const path = require('path');
const fs = require('fs');

const USERS_FILE = path.join(__dirname, '..', 'data', 'users.json');
const router = express.Router();

router.get('/', (req, res) => {
  const statsDB = req.app.get('statsDB');
  const config = req.app.get('siteConfig');
  const stats = statsDB.read();

  // 访问计数
  stats.visits = (stats.visits || 0) + 1;
  stats.lastVisit = new Date().toISOString();
  statsDB.write(stats);

  // 运行天数
  const founded = new Date(config.site.foundedDate);
  const runDays = Math.floor((Date.now() - founded.getTime()) / (1000 * 60 * 60 * 24));

  // 检测登录状态：从 Authorization 头或 cookie 中获取 JWT
  let currentUser = null;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    try {
      const token = authHeader.split(' ')[1];
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      // 读取用户完整信息
      try {
        const userData = JSON.parse(fs.readFileSync(USERS_FILE, 'utf-8'));
        const u = (userData.users || []).find(u => u.id === decoded.id);
        if (u) {
          currentUser = { id: u.id, username: u.username, role: u.role, profile: u.profile };
        }
      } catch {}
    } catch {}
  }

  // 如果用户登录且有自定义资料 → 用用户的；否则用默认
  const displayProfile = (currentUser && currentUser.profile && currentUser.profile.name)
    ? currentUser.profile
    : config.profile;

  res.render('index', {
    title: config.site.title,
    profile: displayProfile,
    visits: stats.visits,
    runDays: runDays,
    loggedIn: !!currentUser,
    currentUser: currentUser
  });
});

module.exports = router;
