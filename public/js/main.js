/**
 * main.js — 前端交互逻辑
 *
 * 涵盖：主题切换、导航、认证、文件管理、链接管理、数据管理
 * 零框架依赖，纯原生 JavaScript
 */

/* ============================================================
 * 1. 工具函数
 * ============================================================ */
function $(sel) { return document.querySelector(sel); }
function $$(sel) { return document.querySelectorAll(sel); }

function showToast(msg, type) {
  var c = $('#toastContainer');
  var t = document.createElement('div');
  t.className = 'toast ' + (type || 'success');
  t.textContent = msg;
  c.appendChild(t);
  setTimeout(function () {
    t.classList.add('fade-out');
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 300);
  }, 3000);
}

/** 格式化文件大小 */
function formatSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
  if (bytes < 1073741824) return (bytes / 1048576).toFixed(1) + ' MB';
  return (bytes / 1073741824).toFixed(2) + ' GB';
}

/** 获取文件类型图标 */
function getFileIconClass(filename) {
  var ext = filename.split('.').pop().toLowerCase();
  if (['jpg','jpeg','png','gif','svg','webp','bmp'].includes(ext)) return ['img','🖼'];
  if (['pdf','doc','docx','xls','xlsx','ppt','pptx','txt','md'].includes(ext)) return ['doc','📄'];
  if (['zip','rar','7z','tar','gz'].includes(ext)) return ['zip','📦'];
  if (['mp4','avi','mkv','mov','webm'].includes(ext)) return ['vid','🎬'];
  return ['other','📎'];
}

/** 格式化时间字符串 */
function formatTime(iso) {
  if (!iso) return '-';
  var d = new Date(iso);
  var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
         ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

/** HTML 转义 */
function escapeHTML(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

/** 判断是否为图片文件 */
function isImageFile(fn) {
  return /\.(jpg|jpeg|png|gif|svg|webp|bmp)$/i.test(fn);
}

/* ============================================================
 * 2. 主题切换
 * ============================================================ */
(function () {
  var saved = localStorage.getItem('theme');
  if (saved) {
    document.documentElement.setAttribute('data-theme', saved);
  } else if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
    document.documentElement.setAttribute('data-theme', 'dark');
  }
  updateThemeIcon();

  $('#themeToggle').addEventListener('click', function () {
    var cur = document.documentElement.getAttribute('data-theme');
    var next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('theme', next);
    updateThemeIcon();
  });

  function updateThemeIcon() {
    var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    $('#themeIcon').textContent = isDark ? '☀️' : '🌙';
  }
})();

/* ============================================================
 * 3. 移动端汉堡菜单
 * ============================================================ */
(function () {
  $('#hamburgerBtn').addEventListener('click', function () {
    var links = $('#navLinks');
    links.classList.toggle('show');
    this.setAttribute('aria-expanded', links.classList.contains('show'));
  });
  document.addEventListener('click', function (e) {
    if (!e.target.closest('#hamburgerBtn') && !e.target.closest('#navLinks')) {
      $('#navLinks').classList.remove('show');
      $('#hamburgerBtn').setAttribute('aria-expanded', 'false');
    }
  });
})();

/* ============================================================
 * 4. 认证模块
 * ============================================================ */
var AUTH = {
  getToken: function () { return localStorage.getItem('auth_token'); },
  setToken: function (t) { localStorage.setItem('auth_token', t); },
  clearToken: function () { localStorage.removeItem('auth_token'); },
  getUser: function () {
    try { return JSON.parse(localStorage.getItem('auth_user')); } catch (e) { return null; }
  },
  setUser: function (u) { localStorage.setItem('auth_user', JSON.stringify(u)); },
  clearUser: function () { localStorage.removeItem('auth_user'); },
  isLoggedIn: function () { return !!this.getToken(); },
  /** 为 fetch 添加 Authorization 头 */
  authHeaders: function () {
    var h = { 'Content-Type': 'application/json' };
    var t = this.getToken();
    if (t) h['Authorization'] = 'Bearer ' + t;
    return h;
  },
  /** 发起需要认证的 fetch */
  fetch: function (url, opts) {
    opts = opts || {};
    opts.headers = opts.headers || {};
    var t = this.getToken();
    if (t) opts.headers['Authorization'] = 'Bearer ' + t;
    // 如果是 FormData，删除 Content-Type 让浏览器自动设置
    if (opts.body instanceof FormData) {
      delete opts.headers['Content-Type'];
    } else if (!opts.headers['Content-Type']) {
      opts.headers['Content-Type'] = 'application/json';
    }
    return fetch(url, opts).then(function (r) { return r.json(); });
  },
  /** 渲染导航栏用户区域 */
  renderNav: function () {
    var el = $('#navUser');
    if (!el) return;
    if (this.isLoggedIn()) {
      var user = this.getUser();
      el.innerHTML =
        '<span class="nav-user-name">' + escapeHTML((user && user.username) || '用户') + '</span>' +
        '<button class="btn btn-sm btn-outline" id="logoutBtn">退出</button>';
      $('#logoutBtn').addEventListener('click', function () {
        AUTH.logout();
      });
    } else {
      el.innerHTML = '<a href="/login" class="btn btn-sm btn-primary">登录</a>';
    }
  },
  logout: function () {
    this.clearToken();
    this.clearUser();
    this.renderNav();
    showToast('已退出登录');
    // 如果在管理页面，跳转首页
    if (['/files','/links','/admin'].includes(window.location.pathname)) {
      setTimeout(function () { window.location.href = '/'; }, 500);
    }
  }
};

// 初始化导航栏
AUTH.renderNav();

// 登录页处理
(function () {
  var form = $('#loginForm');
  if (!form) return;
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var errEl = $('#loginError');
    errEl.style.display = 'none';
    var username = $('#loginUsername').value.trim();
    var password = $('#loginPassword').value.trim();
    if (!username || !password) {
      errEl.textContent = '请填写用户名和密码';
      errEl.style.display = 'block';
      return;
    }
    var btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = '登录中...';
    fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: username, password: password })
    }).then(function (r) { return r.json(); })
      .then(function (data) {
        if (data.success) {
          AUTH.setToken(data.data.token);
          AUTH.setUser(data.data.user);
          showToast('登录成功', 'success');
          setTimeout(function () { window.location.href = '/'; }, 500);
        } else {
          errEl.textContent = data.message;
          errEl.style.display = 'block';
        }
      })
      .catch(function () {
        errEl.textContent = '网络错误';
        errEl.style.display = 'block';
      })
      .finally(function () {
        btn.disabled = false;
        btn.textContent = '登 录';
      });
  });
})();

// 注册页处理
(function () {
  var form = $('#registerForm');
  if (!form) return;
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var errEl = $('#regError');
    errEl.style.display = 'none';
    var u = $('#regUsername').value.trim();
    var p1 = $('#regPassword').value.trim();
    var p2 = $('#regPassword2').value.trim();
    if (!u || !p1) { errEl.textContent = '请填写所有字段'; errEl.style.display = 'block'; return; }
    if (p1 !== p2) { errEl.textContent = '两次密码输入不一致'; errEl.style.display = 'block'; return; }
    var btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = '注册中...';
    fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: u, password: p1 })
    }).then(function (r) { return r.json(); })
      .then(function (data) {
        if (data.success) {
          showToast('注册成功，即将跳转到登录页', 'success');
          setTimeout(function () { window.location.href = '/login'; }, 1000);
        } else {
          errEl.textContent = data.message;
          errEl.style.display = 'block';
        }
      })
      .catch(function () {
        errEl.textContent = '网络错误';
        errEl.style.display = 'block';
      })
      .finally(function () {
        btn.disabled = false;
        btn.textContent = '注 册';
      });
  });
})();

/* ============================================================
 * 5. 确认对话框 & 灯箱
 * ============================================================ */
function showConfirm(msg, callback) {
  $('#confirmMsg').textContent = msg;
  $('#confirmModal').classList.add('show');
  function cleanup() {
    $('#confirmModal').classList.remove('show');
    $('#confirmOk').removeEventListener('click', onOk);
    $('#confirmCancel').removeEventListener('click', onCancel);
  }
  function onOk() { cleanup(); callback(true); }
  function onCancel() { cleanup(); callback(false); }
  $('#confirmOk').addEventListener('click', onOk);
  $('#confirmCancel').addEventListener('click', onCancel);
}

// 点击遮罩关闭
$('#confirmModal').addEventListener('click', function (e) {
  if (e.target === this) { this.classList.remove('show'); }
});

// 灯箱
var lightboxImages = [];
var lightboxIndex = 0;
function openLightbox(urls, idx) {
  lightboxImages = urls;
  lightboxIndex = idx;
  showLightboxImage();
  $('#lightbox').classList.add('show');
}
function showLightboxImage() {
  $('#lightboxImg').src = lightboxImages[lightboxIndex];
  $('#lightboxPrev').style.display = lightboxIndex > 0 ? 'block' : 'none';
  $('#lightboxNext').style.display = lightboxIndex < lightboxImages.length - 1 ? 'block' : 'none';
}
$('#lightboxClose').addEventListener('click', function () { $('#lightbox').classList.remove('show'); });
$('#lightbox').addEventListener('click', function (e) {
  if (e.target === this) { this.classList.remove('show'); }
});
$('#lightboxPrev').addEventListener('click', function () {
  if (lightboxIndex > 0) { lightboxIndex--; showLightboxImage(); }
});
$('#lightboxNext').addEventListener('click', function () {
  if (lightboxIndex < lightboxImages.length - 1) { lightboxIndex++; showLightboxImage(); }
});
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape') $('#lightbox').classList.remove('show');
  if ($('#lightbox').classList.contains('show')) {
    if (e.key === 'ArrowLeft' && lightboxIndex > 0) { lightboxIndex--; showLightboxImage(); }
    if (e.key === 'ArrowRight' && lightboxIndex < lightboxImages.length - 1) { lightboxIndex++; showLightboxImage(); }
  }
});

/* ============================================================
 * 6. 文件管理页面
 * ============================================================ */
(function () {
  var dropzone = $('#uploadDropzone');
  if (!dropzone) return;

  var fileInput = $('#fileInput');
  var uploadBtn = $('#uploadBtn');
  var uploadQueue = $('#uploadQueue');
  var progressDiv = $('#uploadProgress');
  var progressFill = $('#progressFill');
  var progressText = $('#progressText');
  var fileSearch = $('#fileSearch');
  var selectAllCheck = $('#selectAllCheck');
  var batchDeleteBtn = $('#batchDeleteBtn');
  var fileTableBody = $('#fileTableBody');
  var fileCountEl = $('#fileCount');
  var queuedFiles = [];

  // ---- 拖拽上传 ----
  dropzone.addEventListener('click', function () { fileInput.click(); });
  dropzone.addEventListener('dragover', function (e) { e.preventDefault(); dropzone.classList.add('drag-over'); });
  dropzone.addEventListener('dragleave', function () { dropzone.classList.remove('drag-over'); });
  dropzone.addEventListener('drop', function (e) {
    e.preventDefault();
    dropzone.classList.remove('drag-over');
    addFiles(e.dataTransfer.files);
  });
  fileInput.addEventListener('change', function () {
    addFiles(fileInput.files);
    fileInput.value = '';
  });

  function addFiles(fileList) {
    for (var i = 0; i < fileList.length; i++) {
      queuedFiles.push(fileList[i]);
    }
    renderQueue();
    uploadBtn.disabled = queuedFiles.length === 0;
  }

  function renderQueue() {
    uploadQueue.innerHTML = '';
    queuedFiles.forEach(function (f, idx) {
      var div = document.createElement('div');
      div.className = 'upload-queue-item';
      div.innerHTML = '<span>' + escapeHTML(f.name) + ' (' + formatSize(f.size) + ')</span>' +
        '<span class="remove-queue" data-idx="' + idx + '">✕</span>';
      uploadQueue.appendChild(div);
    });
    $$('.remove-queue').forEach(function (el) {
      el.addEventListener('click', function () {
        var idx = parseInt(this.getAttribute('data-idx'));
        queuedFiles.splice(idx, 1);
        renderQueue();
        uploadBtn.disabled = queuedFiles.length === 0;
      });
    });
  }

  // ---- 上传（使用 XHR 以显示进度） ----
  uploadBtn.addEventListener('click', function () {
    if (queuedFiles.length === 0) return;
    if (!AUTH.isLoggedIn()) { showToast('请先登录', 'error'); return; }
    uploadNextFile(0);
  });

  function uploadNextFile(idx) {
    if (idx >= queuedFiles.length) {
      queuedFiles = [];
      renderQueue();
      uploadBtn.disabled = true;
      progressDiv.style.display = 'none';
      loadFileList();
      return;
    }
    var file = queuedFiles[idx];
    var fd = new FormData();
    fd.append('file', file);

    progressDiv.style.display = 'flex';
    progressFill.style.width = '0%';
    progressText.textContent = '0%';

    var xhr = new XMLHttpRequest();
    xhr.open('POST', '/files/api/upload');
    xhr.setRequestHeader('Authorization', 'Bearer ' + AUTH.getToken());

    xhr.upload.addEventListener('progress', function (e) {
      if (e.lengthComputable) {
        var pct = Math.round((e.loaded / e.total) * 100);
        progressFill.style.width = pct + '%';
        progressText.textContent = pct + '%';
      }
    });

    xhr.addEventListener('load', function () {
      try {
        var data = JSON.parse(xhr.responseText);
        if (data.success) {
          showToast(file.name + ' 上传成功', 'success');
          uploadNextFile(idx + 1);
        } else {
          showToast(data.message, 'error');
          progressDiv.style.display = 'none';
        }
      } catch (e) {
        showToast('上传失败', 'error');
        progressDiv.style.display = 'none';
      }
    });

    xhr.addEventListener('error', function () {
      showToast('网络错误', 'error');
      progressDiv.style.display = 'none';
    });

    xhr.send(fd);
  }

  // ---- 文件列表 ----
  function loadFileList() {
    AUTH.fetch('/files/api/files').then(function (data) {
      if (!data.success) { showToast(data.message, 'error'); return; }
      var files = data.data;
      fileCountEl.textContent = files.length;
      fileTableBody.innerHTML = '';
      selectAllCheck.checked = false;
      updateBatchBtn();

      if (files.length === 0) {
        fileTableBody.innerHTML = '<tr><td colspan="5" class="table-empty">暂无文件</td></tr>';
        return;
      }

      files.forEach(function (f) {
        var icon = getFileIconClass(f.originalname || f.filename);
        var isImg = isImageFile(f.originalname || f.filename);
        var tr = document.createElement('tr');
        tr.innerHTML =
          '<td><input type="checkbox" class="file-check" data-filename="' + escapeHTML(f.filename) + '"></td>' +
          '<td>' +
            '<span class="file-icon ' + icon[0] + '">' + icon[1] + '</span>' +
            (isImg
              ? '<a href="#" class="file-preview-link" data-filename="' + escapeHTML(f.filename) + '">' + escapeHTML(f.originalname || f.filename) + '</a>'
              : '<span>' + escapeHTML(f.originalname || f.filename) + '</span>') +
          '</td>' +
          '<td>' + formatSize(f.size) + '</td>' +
          '<td>' + formatTime(f.uploadTime) + '</td>' +
          '<td>' +
            '<div class="file-actions">' +
              '<a href="/uploads/' + encodeURIComponent(f.filename) + '" download="' + escapeHTML(f.originalname || f.filename) + '" class="btn btn-sm btn-secondary" title="下载">⬇</a>' +
              '<button class="btn btn-sm btn-outline btn-copy-link" data-url="' + escapeHTML('/uploads/' + f.filename) + '" title="复制直链">📋</button>' +
              '<button class="btn btn-sm btn-danger btn-del-file" data-filename="' + escapeHTML(f.filename) + '" data-name="' + escapeHTML(f.originalname || f.filename) + '" title="删除">🗑</button>' +
            '</div>' +
          '</td>';
        fileTableBody.appendChild(tr);
      });

      // 图片预览
      $$('.file-preview-link').forEach(function (a) {
        a.addEventListener('click', function (e) {
          e.preventDefault();
          var fn = this.getAttribute('data-filename');
          var allImgs = [];
          $$('.file-preview-link').forEach(function (el, i) {
            var f = el.getAttribute('data-filename');
            allImgs.push('/uploads/' + f);
            if (f === fn) lightboxIndex = i;
          });
          openLightbox(allImgs, lightboxIndex);
        });
      });

      // 复制直链
      $$('.btn-copy-link').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var url = window.location.origin + this.getAttribute('data-url');
          navigator.clipboard.writeText(url).then(function () {
            var orig = btn.textContent;
            btn.textContent = '✓';
            btn.classList.add('copied');
            setTimeout(function () { btn.textContent = orig; btn.classList.remove('copied'); }, 1500);
          }).catch(function () {
            showToast('复制失败，请手动复制', 'error');
          });
        });
      });

      // 删除
      $$('.btn-del-file').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var fn = this.getAttribute('data-filename');
          var name = this.getAttribute('data-name');
          showConfirm('确定要删除 "' + name + '" 吗？此操作不可撤销。', function (ok) {
            if (!ok) return;
            AUTH.fetch('/files/api/files/' + encodeURIComponent(fn), { method: 'DELETE' })
              .then(function (d) {
                showToast(d.message, d.success ? 'success' : 'error');
                if (d.success) loadFileList();
              });
          });
        });
      });

      // 复选框
      $$('.file-check').forEach(function (cb) {
        cb.addEventListener('change', updateBatchBtn);
      });
    }).catch(function () {
      showToast('加载文件列表失败', 'error');
    });
  }

  // 全选
  selectAllCheck.addEventListener('change', function () {
    $$('.file-check').forEach(function (cb) { cb.checked = selectAllCheck.checked; });
    updateBatchBtn();
  });

  function updateBatchBtn() {
    var checked = $$('.file-check:checked').length;
    batchDeleteBtn.style.display = checked > 0 ? 'inline-flex' : 'none';
  }

  // 批量删除
  batchDeleteBtn.addEventListener('click', function () {
    var checked = $$('.file-check:checked');
    var names = [];
    checked.forEach(function (cb) { names.push(cb.getAttribute('data-filename')); });
    showConfirm('确定要删除选中的 ' + names.length + ' 个文件吗？此操作不可撤销。', function (ok) {
      if (!ok) return;
      AUTH.fetch('/files/api/files/batch-delete', {
        method: 'POST',
        body: JSON.stringify({ filenames: names })
      }).then(function (d) {
        showToast(d.message, d.success ? 'success' : 'error');
        if (d.success) loadFileList();
      });
    });
  });

  // 搜索
  fileSearch.addEventListener('input', function () {
    var kw = fileSearch.value.toLowerCase();
    $$('#fileTableBody tr').forEach(function (tr) {
      var text = tr.textContent.toLowerCase();
      tr.style.display = text.includes(kw) ? '' : 'none';
    });
  });

  // 初始加载
  loadFileList();
})();

/* ============================================================
 * 7. 链接管理页面
 * ============================================================ */
(function () {
  var addForm = $('#addLinkForm');
  if (!addForm) return;

  var linksGrid = $('#linksGrid');
  var filterType = $('#filterType');
  var searchLinks = $('#searchLinks');
  var formError = $('#linkFormError');

  function loadLinks() {
    var type = filterType ? filterType.value : 'all';
    var search = searchLinks ? searchLinks.value : '';
    var params = '?type=' + encodeURIComponent(type) + '&search=' + encodeURIComponent(search);
    AUTH.fetch('/links/api/links' + params).then(function (data) {
      if (!data.success) { showToast(data.message, 'error'); return; }
      renderLinks(data.data);
    });
  }

  function renderLinks(links) {
    if (links.length === 0) {
      linksGrid.innerHTML = '<p class="links-empty">暂无链接，请添加</p>';
      return;
    }
    linksGrid.innerHTML = '';
    links.forEach(function (l) {
      var card = document.createElement('div');
      card.className = 'link-card';
      card.innerHTML =
        '<div class="link-card-header">' +
          '<span class="link-type-badge">' + escapeHTML(l.type) + '</span>' +
          '<span class="link-time">' + formatTime(l.createdAt) + '</span>' +
        '</div>' +
        '<div class="link-url" title="' + escapeHTML(l.url) + '">' + escapeHTML(l.url) + '</div>' +
        (l.code ? '<div class="link-meta">提取码: <span class="link-code">' + escapeHTML(l.code) + '</span></div>' : '') +
        (l.tags && l.tags.length ? '<div class="link-tags">' + l.tags.map(function (t) { return '<span class="link-tag">' + escapeHTML(t) + '</span>'; }).join('') + '</div>' : '') +
        (l.note ? '<div class="link-note">' + escapeHTML(l.note) + '</div>' : '') +
        '<div class="link-actions">' +
          '<button class="btn btn-sm btn-outline btn-copy-link" data-text="' + escapeHTML(l.url) + '">📋 复制链接</button>' +
          (l.code ? '<button class="btn btn-sm btn-outline btn-copy-code" data-text="' + escapeHTML(l.code) + '">🔑 复制提取码</button>' : '') +
          '<button class="btn btn-sm btn-danger btn-del-link" data-id="' + l.id + '" style="margin-left:auto">🗑</button>' +
        '</div>';

      linksGrid.appendChild(card);
    });

    // 复制按钮
    $$('.btn-copy-link, .btn-copy-code').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var text = this.getAttribute('data-text');
        navigator.clipboard.writeText(text).then(function () {
          var orig = btn.textContent;
          btn.textContent = '✓ 已复制';
          btn.classList.add('copied');
          setTimeout(function () { btn.textContent = orig; btn.classList.remove('copied'); }, 1500);
        });
      });
    });

    // 删除
    $$('.btn-del-link').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = this.getAttribute('data-id');
        showConfirm('确定要删除此链接吗？此操作不可撤销。', function (ok) {
          if (!ok) return;
          AUTH.fetch('/links/api/links/' + encodeURIComponent(id), { method: 'DELETE' })
            .then(function (d) {
              showToast(d.message, d.success ? 'success' : 'error');
              if (d.success) loadLinks();
            });
        });
      });
    });
  }

  // 添加链接
  addForm.addEventListener('submit', function (e) {
    e.preventDefault();
    formError.style.display = 'none';
    if (!AUTH.isLoggedIn()) { showToast('请先登录', 'error'); return; }
    var url = $('#linkUrl').value.trim();
    var type = $('#linkType').value.trim();
    var code = $('#linkCode').value.trim();
    var tagsRaw = $('#linkTags').value.trim();
    var note = $('#linkNote').value.trim();
    if (!url || !type) { formError.textContent = '链接地址和网盘类型为必填项'; formError.style.display = 'block'; return; }
    var tags = tagsRaw ? tagsRaw.split(/[,，]/).map(function (t) { return t.trim(); }).filter(Boolean) : [];
    var btn = addForm.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = '添加中...';
    AUTH.fetch('/links/api/links', {
      method: 'POST',
      body: JSON.stringify({ url: url, type: type, code: code, tags: tags, note: note })
    }).then(function (d) {
      showToast(d.message, d.success ? 'success' : 'error');
      if (d.success) {
        addForm.reset();
        loadLinks();
      }
    }).finally(function () {
      btn.disabled = false;
      btn.textContent = '添加链接';
    });
  });

  // 筛选
  if (filterType) filterType.addEventListener('change', loadLinks);
  if (searchLinks) {
    var searchTimer;
    searchLinks.addEventListener('input', function () {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(loadLinks, 300);
    });
  }

  loadLinks();
})();

/* ============================================================
 * 8. 数据管理页面
 * ============================================================ */
(function () {
  var importBtn = $('#importBtn');
  var clearBtn = $('#clearFilesBtn');

  // 导入
  if (importBtn) {
    importBtn.addEventListener('click', function () {
      if (!AUTH.isLoggedIn()) { showToast('请先登录', 'error'); return; }
      var fileInput = $('#importFileInput');
      var file = fileInput.files[0];
      if (!file) { showToast('请选择 JSON 文件', 'error'); return; }
      var fd = new FormData();
      fd.append('file', file);
      importBtn.disabled = true;
      importBtn.textContent = '导入中...';
      AUTH.fetch('/admin/api/admin/import', { method: 'POST', body: fd })
        .then(function (d) {
          showToast(d.message, d.success ? 'success' : 'error');
        })
        .finally(function () {
          importBtn.disabled = false;
          importBtn.textContent = '📤 导入';
          fileInput.value = '';
        });
    });
  }

  // 清除所有文件（二次确认）
  if (clearBtn) {
    clearBtn.addEventListener('click', function () {
      showConfirm('确定要清除所有上传文件吗？此操作不可撤销！', function (ok) {
        if (!ok) return;
        showConfirm('再次确认：真的要删除 public/uploads/ 下的所有文件吗？', function (ok2) {
          if (!ok2) return;
          AUTH.fetch('/admin/api/admin/files/clear', { method: 'DELETE' })
            .then(function (d) {
              showToast(d.message, d.success ? 'success' : 'error');
            });
        });
      });
    });
  }
})();

/* ============================================================
 * 9. 全局：未登录访问管理页时跳转
 * ============================================================ */
(function () {
  var path = window.location.pathname;
  var protectedPaths = ['/files', '/links', '/admin'];
  if (protectedPaths.includes(path) && !AUTH.isLoggedIn()) {
    showToast('请先登录后再访问管理页面', 'error');
    setTimeout(function () { window.location.href = '/login'; }, 1000);
  }
})();
