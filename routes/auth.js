/**
 * routes/auth.js — 用户认证路由
 *
 * POST /api/auth/register  注册新用户
 * POST /api/auth/login     用户登录
 * POST /api/auth/logout    退出登录
 * GET  /api/auth/me        获取当前用户信息
 *
 * 认证方式：JWT（JSON Web Token）
 * 客户端登录后获得 token，存储在 localStorage，
 * 后续请求在 Authorization 头中携带 "Bearer <token>"
 */

const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const path = require('path');
const fs = require('fs');

const USERS_FILE = path.join(__dirname, '..', 'data', 'users.json');
const SALT_ROUNDS = 10;

/** 简易用户数据库读写 */
function readUsers() {
  try {
    return JSON.parse(fs.readFileSync(USERS_FILE, 'utf-8'));
  } catch {
    return { users: [] };
  }
}
function writeUsers(data) {
  const dir = path.dirname(USERS_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(USERS_FILE, JSON.stringify(data, null, 2), 'utf-8');
}

/**
 * 初始化：确保至少有一个 admin 用户
 */
function ensureAdmin() {
  const data = readUsers();
  const hasAdmin = (data.users || []).some(u => u.role === 'admin');
  if (!hasAdmin) {
    const hash = bcrypt.hashSync(process.env.ADMIN_DEFAULT_PASSWORD || 'admin123', SALT_ROUNDS);
    data.users = data.users || [];
    data.users.push({
      id: uuidv4(),
      username: 'admin',
      password: hash,
      role: 'admin',
      profile: {
        name: '管理员',
        bio: '站点管理员',
        skills: [],
        social: {}
      },
      createdAt: new Date().toISOString()
    });
    writeUsers(data);
    console.log('  🔑 已创建默认管理员: admin / admin123');
  }
}

module.exports = function () {
  // 启动时确保 admin 存在
  ensureAdmin();

  const router = express.Router();

  // ---- JWT 验证中间件 ----
  function authRequired(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ success: false, message: '请先登录' });
    }
    try {
      const token = authHeader.split(' ')[1];
      req.user = jwt.verify(token, process.env.JWT_SECRET);
      next();
    } catch {
      return res.status(401).json({ success: false, message: '登录已过期，请重新登录' });
    }
  }

  // ---- POST /api/auth/register ----
  router.post('/api/auth/register', (req, res) => {
    try {
      const { username, password } = req.body;

      // 验证
      if (!username || !password) {
        return res.json({ success: false, message: '用户名和密码不能为空' });
      }
      if (username.length < 2 || username.length > 20) {
        return res.json({ success: false, message: '用户名长度 2~20 个字符' });
      }
      if (password.length < 4) {
        return res.json({ success: false, message: '密码至少 4 位' });
      }
      // 只允许字母数字和中文
      if (!/^[\w一-鿿]+$/.test(username)) {
        return res.json({ success: false, message: '用户名只能包含字母、数字、下划线、中文' });
      }

      const data = readUsers();
      if ((data.users || []).some(u => u.username === username)) {
        return res.json({ success: false, message: '用户名已存在' });
      }

      const hash = bcrypt.hashSync(password, SALT_ROUNDS);
      const newUser = {
        id: uuidv4(),
        username,
        password: hash,
        role: 'user',
        profile: {
          name: username,
          bio: '',
          skills: [],
          social: {}
        },
        createdAt: new Date().toISOString()
      };

      data.users.push(newUser);
      writeUsers(data);

      res.json({ success: true, message: '注册成功，请登录' });
    } catch (err) {
      res.status(500).json({ success: false, message: '注册失败: ' + err.message });
    }
  });

  // ---- POST /api/auth/login ----
  router.post('/api/auth/login', (req, res) => {
    try {
      const { username, password } = req.body;
      if (!username || !password) {
        return res.json({ success: false, message: '请输入用户名和密码' });
      }

      const data = readUsers();
      const user = (data.users || []).find(u => u.username === username);
      if (!user) {
        return res.json({ success: false, message: '用户名或密码错误' });
      }

      const ok = bcrypt.compareSync(password, user.password);
      if (!ok) {
        return res.json({ success: false, message: '用户名或密码错误' });
      }

      // 签发 JWT，有效期 7 天
      const token = jwt.sign(
        { id: user.id, username: user.username, role: user.role },
        process.env.JWT_SECRET,
        { expiresIn: '7d' }
      );

      res.json({
        success: true,
        message: '登录成功',
        data: {
          token,
          user: {
            id: user.id,
            username: user.username,
            role: user.role,
            profile: user.profile
          }
        }
      });
    } catch (err) {
      res.status(500).json({ success: false, message: '登录失败: ' + err.message });
    }
  });

  // ---- GET /api/auth/me ----
  router.get('/api/auth/me', authRequired, (req, res) => {
    try {
      const data = readUsers();
      const user = (data.users || []).find(u => u.id === req.user.id);
      if (!user) {
        return res.json({ success: false, message: '用户不存在' });
      }
      res.json({
        success: true,
        data: {
          id: user.id,
          username: user.username,
          role: user.role,
          profile: user.profile
        }
      });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  });

  // ---- POST /api/auth/logout ----
  // JWT 是无状态的，服务端不需要做任何事。
  // 客户端删除 token 即可。此处作为占位。
  router.post('/api/auth/logout', (req, res) => {
    res.json({ success: true, message: '已退出登录' });
  });

  // 导出中间件供其他路由使用
  router.authRequired = authRequired;

  // ---- 页面路由 ----
  router.get('/login', (req, res) => {
    res.render('login', { title: '登录', error: null });
  });

  router.get('/register', (req, res) => {
    res.render('register', { title: '注册', error: null });
  });

  return router;
};
