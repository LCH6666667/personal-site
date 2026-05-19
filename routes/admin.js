/**
 * routes/admin.js — 数据管理路由（多用户版）
 *
 * 所有操作需要登录。
 * admin 角色可查看全部数据、删除任意数据、清除所有文件。
 * 普通用户只能看到自己的统计。
 */

const express = require('express');
const path = require('path');
const fs = require('fs');

const UPLOAD_DIR = path.join(__dirname, '..', 'public', 'uploads');

module.exports = function (authRequired) {
  const router = express.Router();

  function isAdmin(req) {
    return req.user && req.user.role === 'admin';
  }

  function adminRequired(req, res, next) {
    if (!isAdmin(req)) {
      return res.status(403).json({ success: false, message: '需要管理员权限' });
    }
    next();
  }

  // ---- 页面路由 ----
  router.get('/', authRequired, (req, res) => {
    const linksDB = req.app.get('linksDB');
    const filesDB = req.app.get('filesDB');
    const linksData = linksDB.read();
    const filesData = filesDB.read();

    // admin 看全部，普通用户只看自己的
    let myLinks, myFiles;
    if (isAdmin(req)) {
      myLinks = linksData.links || [];
      myFiles = filesData.files || [];
    } else {
      myLinks = (linksData.links || []).filter(l => l.userId === req.user.id);
      myFiles = (filesData.files || []).filter(f => f.userId === req.user.id);
    }

    let totalSize = 0;
    myFiles.forEach(f => {
      const fp = path.join(UPLOAD_DIR, f.filename);
      if (fs.existsSync(fp)) totalSize += fs.statSync(fp).size;
    });

    const formatSize = (bytes) => {
      if (bytes < 1024) return bytes + ' B';
      if (bytes < 1024 ** 2) return (bytes / 1024).toFixed(1) + ' KB';
      if (bytes < 1024 ** 3) return (bytes / (1024 ** 2)).toFixed(1) + ' MB';
      return (bytes / (1024 ** 3)).toFixed(2) + ' GB';
    };

    res.render('admin', {
      title: '数据管理',
      isAdmin: isAdmin(req),
      stats: {
        fileCount: myFiles.length,
        linkCount: myLinks.length,
        totalSize: formatSize(totalSize)
      }
    });
  });

  // ---- API: 获取统计数据 ----
  router.get('/api/admin/stats', authRequired, (req, res) => {
    const linksDB = req.app.get('linksDB');
    const filesDB = req.app.get('filesDB');
    const linksData = linksDB.read();
    const filesData = filesDB.read();

    let myLinks, myFiles;
    if (isAdmin(req)) {
      myLinks = linksData.links || [];
      myFiles = filesData.files || [];
    } else {
      myLinks = (linksData.links || []).filter(l => l.userId === req.user.id);
      myFiles = (filesData.files || []).filter(f => f.userId === req.user.id);
    }
    let totalSize = 0;
    myFiles.forEach(f => {
      const fp = path.join(UPLOAD_DIR, f.filename);
      if (fs.existsSync(fp)) totalSize += fs.statSync(fp).size;
    });
    res.json({ success: true, data: { fileCount: myFiles.length, linkCount: myLinks.length, totalSize } });
  });

  // ---- API: 导出链接 JSON ----
  router.get('/api/admin/export', authRequired, (req, res) => {
    const db = req.app.get('linksDB');
    const data = db.read();
    let links = data.links || [];
    if (!isAdmin(req)) {
      links = links.filter(l => l.userId === req.user.id);
    }
    const json = JSON.stringify(links, null, 2);
    res.setHeader('Content-Disposition', 'attachment; filename=links-export.json');
    res.setHeader('Content-Type', 'application/json');
    res.send(json);
  });

  // ---- API: 导入链接 JSON ----
  const multer = require('multer');
  const importUpload = multer({ storage: multer.memoryStorage() }).single('file');

  router.post('/api/admin/import', authRequired, (req, res, next) => {
    importUpload(req, res, (err) => {
      if (err) return res.json({ success: false, message: '文件上传失败' });
      if (!req.file) return res.json({ success: false, message: '请选择 JSON 文件' });

      try {
        const imported = JSON.parse(req.file.buffer.toString('utf-8'));
        if (!Array.isArray(imported)) {
          return res.json({ success: false, message: 'JSON 格式错误：需要数组' });
        }

        const db = req.app.get('linksDB');
        const data = db.read();
        data.links = data.links || [];
        const existingIds = new Set(data.links.map(l => l.id));
        let added = 0;

        imported.forEach(item => {
          if (!item.id || !existingIds.has(item.id)) {
            if (!item.id) item.id = require('uuid').v4();
            // 导入的链接归属当前用户
            item.userId = req.user.id;
            data.links.push(item);
            added++;
          }
        });
        db.write(data);
        res.json({ success: true, message: `导入完成：新增 ${added} 条，跳过 ${imported.length - added} 条（已存在）` });
      } catch (e) {
        res.json({ success: false, message: 'JSON 解析失败: ' + e.message });
      }
    });
  });

  // ---- API: 清除所有文件（仅 admin） ----
  router.delete('/api/admin/files/clear', authRequired, adminRequired, (req, res) => {
    try {
      const files = fs.readdirSync(UPLOAD_DIR);
      files.forEach(fn => fs.unlinkSync(path.join(UPLOAD_DIR, fn)));
      // 同时清空元数据
      const filesDB = req.app.get('filesDB');
      filesDB.write({ files: [] });
      res.json({ success: true, message: `已清除 ${files.length} 个文件` });
    } catch (err) {
      res.json({ success: false, message: '清除失败: ' + err.message });
    }
  });

  return router;
};
