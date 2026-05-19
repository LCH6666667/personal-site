/**
 * routes/files.js — 文件管理路由（多用户版）
 *
 * 所有 API 需要登录。
 * 普通用户只能看/删自己的文件，admin 可看/删全部。
 *
 * 文件元数据存储在 data/files.json 中，包含 userId 关联。
 * 物理文件存储在 public/uploads/ 中。
 */

const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');

const UPLOAD_DIR = path.join(__dirname, '..', 'public', 'uploads');

module.exports = function (authRequired) {
  const router = express.Router();

  if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  }

  // ---- Multer 配置 ----
  const storage = multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => {
      const ts = Date.now();
      const rand = crypto.randomBytes(4).toString('hex');
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `${ts}_${rand}${ext}`);
    }
  });

  function createUpload(req, res, next) {
    const config = req.app.get('siteConfig');
    const maxSize = (config.site.uploadMaxSizeMB || 50) * 1024 * 1024;
    const allowed = config.site.uploadAllowedTypes || [];

    const upload = multer({
      storage,
      limits: { fileSize: maxSize },
      fileFilter: (_req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase().slice(1);
        if (allowed.includes(ext)) {
          cb(null, true);
        } else {
          cb(new Error(`不支持的文件类型 .${ext}`));
        }
      }
    }).single('file');

    upload(req, res, (err) => {
      if (err) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.json({ success: false, message: `文件超过大小限制（${maxSize / 1024 / 1024}MB）` });
        }
        return res.json({ success: false, message: err.message });
      }
      next();
    });
  }

  /** 判断当前用户是否为 admin */
  function isAdmin(req) {
    return req.user && req.user.role === 'admin';
  }

  /** 判断文件是否属于当前用户 */
  function fileBelongsToUser(file, userId) {
    return file.userId === userId;
  }

  // ---- 页面路由 ----
  router.get('/', (req, res) => {
    const config = req.app.get('siteConfig');
    res.render('files', {
      title: '文件管理',
      uploadAllowedTypes: config.site.uploadAllowedTypes,
      uploadMaxSizeMB: config.site.uploadMaxSizeMB
    });
  });

  // ---- API: 获取文件列表 ----
  router.get('/api/files', authRequired, (req, res) => {
    try {
      const filesDB = req.app.get('filesDB');
      const data = filesDB.read();
      let files = data.files || [];

      // 普通用户只看到自己的文件，admin 看全部
      if (!isAdmin(req)) {
        files = files.filter(f => fileBelongsToUser(f, req.user.id));
      }

      // 补充每个文件的磁盘大小（如果磁盘上还存在）
      files = files.map(f => {
        const fp = path.join(UPLOAD_DIR, f.filename);
        if (fs.existsSync(fp)) {
          f.size = fs.statSync(fp).size;
        }
        return f;
      });

      files.sort((a, b) => new Date(b.uploadTime) - new Date(a.uploadTime));
      res.json({ success: true, data: files });
    } catch (err) {
      res.json({ success: false, message: '读取文件列表失败', data: [] });
    }
  });

  // ---- API: 上传文件 ----
  router.post('/api/upload', authRequired, createUpload, (req, res) => {
    if (!req.file) {
      return res.json({ success: false, message: '请选择要上传的文件' });
    }

    const filesDB = req.app.get('filesDB');
    const data = filesDB.read();
    data.files = data.files || [];

    const meta = {
      filename: req.file.filename,
      originalname: req.file.originalname,
      size: req.file.size,
      uploadTime: new Date().toISOString(),
      userId: req.user.id
    };
    data.files.push(meta);
    filesDB.write(data);

    res.json({ success: true, message: '上传成功', data: meta });
  });

  // ---- API: 删除单个文件 ----
  router.delete('/api/files/:filename', authRequired, (req, res) => {
    const { filename } = req.params;
    const safe = path.basename(filename);
    const filesDB = req.app.get('filesDB');
    const data = filesDB.read();

    const idx = (data.files || []).findIndex(f => f.filename === safe);
    if (idx === -1) {
      return res.json({ success: false, message: '文件不存在' });
    }

    // 检查所有权（admin 可删任意）
    if (!isAdmin(req) && !fileBelongsToUser(data.files[idx], req.user.id)) {
      return res.status(403).json({ success: false, message: '无权删除此文件' });
    }

    // 从元数据中移除
    data.files.splice(idx, 1);
    filesDB.write(data);

    // 从磁盘删除
    const fp = path.join(UPLOAD_DIR, safe);
    if (fs.existsSync(fp)) fs.unlinkSync(fp);

    res.json({ success: true, message: '文件已删除' });
  });

  // ---- API: 批量删除 ----
  router.post('/api/files/batch-delete', authRequired, (req, res) => {
    const { filenames } = req.body;
    if (!Array.isArray(filenames) || filenames.length === 0) {
      return res.json({ success: false, message: '请选择要删除的文件' });
    }

    const filesDB = req.app.get('filesDB');
    const data = filesDB.read();
    let deleted = 0;

    filenames.forEach(fn => {
      const safe = path.basename(fn);
      const idx = (data.files || []).findIndex(f => f.filename === safe);
      if (idx === -1) return;
      // 检查所有权
      if (!isAdmin(req) && !fileBelongsToUser(data.files[idx], req.user.id)) return;

      data.files.splice(idx, 1);
      deleted++;
      const fp = path.join(UPLOAD_DIR, safe);
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
    });

    filesDB.write(data);
    res.json({ success: true, message: `已删除 ${deleted} 个文件` });
  });

  return router;
};
