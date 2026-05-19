/**
 * routes/links.js — 网盘链接管理路由（多用户版）
 *
 * 所有 API 需要登录。
 * 普通用户只能看/操作自己的链接，admin 可看/操作全部。
 */

const express = require('express');
const { v4: uuidv4 } = require('uuid');

module.exports = function (authRequired) {
  const router = express.Router();

  function isAdmin(req) {
    return req.user && req.user.role === 'admin';
  }

  // ---- 页面路由 ----
  router.get('/', (req, res) => {
    res.render('links', { title: '网盘链接管理' });
  });

  // ---- API: 获取链接列表 ----
  router.get('/api/links', authRequired, (req, res) => {
    const db = req.app.get('linksDB');
    const data = db.read();
    let links = data.links || [];

    // 普通用户只看自己的
    if (!isAdmin(req)) {
      links = links.filter(l => l.userId === req.user.id);
    }

    // 筛选：按网盘类型
    if (req.query.type && req.query.type !== 'all') {
      links = links.filter(l => l.type === req.query.type);
    }
    // 搜索
    if (req.query.search) {
      const kw = req.query.search.toLowerCase();
      links = links.filter(l =>
        (l.url && l.url.toLowerCase().includes(kw)) ||
        (l.note && l.note.toLowerCase().includes(kw)) ||
        (l.tags && l.tags.some(t => t.toLowerCase().includes(kw))) ||
        (l.code && l.code.toLowerCase().includes(kw))
      );
    }
    links.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.json({ success: true, data: links });
  });

  // ---- API: 添加链接 ----
  router.post('/api/links', authRequired, (req, res) => {
    const { url, type, code, tags, note } = req.body;
    if (!url || !type) {
      return res.json({ success: false, message: '链接地址和网盘类型为必填项' });
    }

    const escape = (s) => String(s || '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

    const link = {
      id: uuidv4(),
      url: escape(url),
      type: escape(type),
      code: escape(code || ''),
      tags: Array.isArray(tags) ? tags.map(t => escape(t)) : [],
      note: escape(note || ''),
      userId: req.user.id,
      createdAt: new Date().toISOString()
    };

    const db = req.app.get('linksDB');
    const data = db.read();
    data.links = data.links || [];
    data.links.push(link);
    db.write(data);

    res.json({ success: true, message: '链接已添加', data: link });
  });

  // ---- API: 删除链接 ----
  router.delete('/api/links/:id', authRequired, (req, res) => {
    const { id } = req.params;
    const db = req.app.get('linksDB');
    const data = db.read();
    const idx = (data.links || []).findIndex(l => l.id === id);

    if (idx === -1) {
      return res.json({ success: false, message: '链接不存在' });
    }
    if (!isAdmin(req) && data.links[idx].userId !== req.user.id) {
      return res.status(403).json({ success: false, message: '无权删除此链接' });
    }

    data.links.splice(idx, 1);
    db.write(data);
    res.json({ success: true, message: '链接已删除' });
  });

  return router;
};
