/* Leonote 原型演示脚本：仅用于静态原型交互演示，非产品代码 */
(function () {
  'use strict';

  // ---------- 主题 ----------
  var root = document.documentElement;
  function applyTheme(t) {
    root.setAttribute('data-theme', t);
    try { localStorage.setItem('leonote-theme', t); } catch (e) {}
    document.querySelectorAll('[data-theme-set]').forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-theme-set') === t);
    });
  }
  var saved = 'light';
  try { saved = localStorage.getItem('leonote-theme') || 'light'; } catch (e) {}
  applyTheme(saved);
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-theme-set]');
    if (btn) applyTheme(btn.getAttribute('data-theme-set'));
  });

  // ---------- 通用：data-tab 切换（按钮组 + 视图） ----------
  document.addEventListener('click', function (e) {
    var tab = e.target.closest('[data-tab]');
    if (!tab) return;
    var group = tab.getAttribute('data-tab-group');
    var target = tab.getAttribute('data-tab');
    document.querySelectorAll('[data-tab-group="' + group + '"]').forEach(function (t) {
      t.classList.toggle('is-active', t === tab);
    });
    document.querySelectorAll('[data-view-group="' + group + '"]').forEach(function (v) {
      v.classList.toggle('is-active', v.getAttribute('data-view') === target);
    });
  });

  // ---------- 弹窗 ----------
  function setModal(id, open) {
    var m = document.getElementById(id);
    if (m) m.classList.toggle('is-open', open);
  }
  document.addEventListener('click', function (e) {
    var opener = e.target.closest('[data-modal-open]');
    if (opener) { setModal(opener.getAttribute('data-modal-open'), true); return; }
    var closer = e.target.closest('[data-modal-close]');
    if (closer) { setModal(closer.getAttribute('data-modal-close'), false); return; }
    if (e.target.classList && e.target.classList.contains('modal-mask')) {
      e.target.classList.remove('is-open');
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-mask.is-open').forEach(function (m) {
        m.classList.remove('is-open');
      });
    }
  });

  // ---------- 下拉菜单 ----------
  document.addEventListener('click', function (e) {
    var dd = e.target.closest('.dropdown');
    document.querySelectorAll('.dropdown.is-open').forEach(function (d) {
      if (d !== dd) d.classList.remove('is-open');
    });
    if (dd && e.target.closest('.icon-btn')) dd.classList.toggle('is-open');
  });

  // ---------- 工作台：列表选中 ----------
  document.addEventListener('click', function (e) {
    var card = e.target.closest('.note-card');
    if (!card) return;
    document.querySelectorAll('.note-card.is-active').forEach(function (c) { c.classList.remove('is-active'); });
    card.classList.add('is-active');
  });
  document.addEventListener('click', function (e) {
    var item = e.target.closest('.tree-item[data-selectable]');
    if (!item) return;
    var box = item.closest('.tree-body');
    box.querySelectorAll('.tree-item.is-active').forEach(function (i) { i.classList.remove('is-active'); });
    item.classList.add('is-active');
  });

  // ---------- 单选卡片 ----------
  document.addEventListener('change', function (e) {
    if (e.target.matches('.radio-card input')) {
      var name = e.target.name;
      document.querySelectorAll('.radio-card input[name="' + name + '"]').forEach(function (r) {
        r.closest('.radio-card').classList.toggle('is-checked', r.checked);
      });
    }
  });
  document.querySelectorAll('.radio-card input:checked').forEach(function (r) {
    r.closest('.radio-card').classList.add('is-checked');
  });

  // ---------- Toast ----------
  function toast(msg, type) {
    var wrap = document.querySelector('.toast-wrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.className = 'toast-wrap';
      document.body.appendChild(wrap);
    }
    var el = document.createElement('div');
    el.className = 'toast';
    if (type === 'success') el.style.background = 'var(--c-success)';
    if (type === 'danger') el.style.background = 'var(--c-danger)';
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(function () { el.remove(); }, 2600);
  }
  window.__toast = toast;

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-toast]');
    if (t) toast(t.getAttribute('data-toast') || '操作成功');
    var st = e.target.closest('[data-smtp-test]');
    if (st) {
      var btn = st;
      btn.disabled = true;
      btn.textContent = '发送中…';
      setTimeout(function () {
        btn.disabled = false;
        btn.textContent = '发送测试邮件';
        toast('测试邮件已发送，请查收', 'success');
      }, 900);
    }
  });

  // ---------- 分享页状态切换（演示用） ----------
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-share-state]');
    if (!b) return;
    var state = b.getAttribute('data-share-state');
    document.querySelectorAll('[data-share-view]').forEach(function (v) {
      v.style.display = v.getAttribute('data-share-view') === state ? '' : 'none';
    });
  });

  // ---------- 保存状态演示 ----------
  var saveText = document.querySelector('[data-save-status]');
  var editorSurface = document.querySelector('.editor-surface, .md-editor');
  if (saveText && editorSurface) {
    editorSurface.addEventListener('input', function () {
      saveText.innerHTML = '<span class="dot" style="background:var(--c-warning)"></span>保存中…';
      clearTimeout(window.__saveTimer);
      window.__saveTimer = setTimeout(function () {
        saveText.innerHTML = '<span class="dot"></span>已保存 ' + new Date().toTimeString().slice(0, 5);
      }, 1200);
    });
  }
  // ---------- 工作台三栏拖拽调宽 ----------
  var workspace = document.querySelector('.workspace');
  var resizers = document.querySelectorAll('.pane-resizer');
  if (workspace && resizers.length) {
    // 各栏宽度上下限（px），变量名 tree/list 对应 --tree-w / --list-w
    var LIMITS = { tree: [180, 360], list: [240, 480] };
    var DEFAULTS = { tree: 248, list: 320 };
    var STORE_KEY = 'leonote-pane-widths';

    function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }
    function varName(which) { return '--' + which + '-w'; }
    function getWidth(which) {
      var raw = parseInt(getComputedStyle(workspace).getPropertyValue(varName(which)), 10);
      return clamp(isNaN(raw) ? DEFAULTS[which] : raw, LIMITS[which][0], LIMITS[which][1]);
    }
    function setWidth(which, px, handle) {
      workspace.style.setProperty(varName(which), px + 'px');
      if (handle) handle.setAttribute('aria-valuenow', String(px));
    }
    function persist() {
      var data = {};
      Object.keys(LIMITS).forEach(function (k) { data[k] = getWidth(k); });
      try { localStorage.setItem(STORE_KEY, JSON.stringify(data)); } catch (e) {}
    }

    // 恢复上次宽度
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) {}
    if (saved) {
      Object.keys(LIMITS).forEach(function (k) {
        if (typeof saved[k] === 'number') setWidth(k, clamp(saved[k], LIMITS[k][0], LIMITS[k][1]));
      });
    }

    resizers.forEach(function (handle) {
      var which = handle.getAttribute('data-resize');
      setWidth(which, getWidth(which), handle);

      handle.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        var startX = e.clientX;
        var startW = getWidth(which);
        document.body.classList.add('is-pane-resizing');
        handle.classList.add('is-dragging');

        function onMove(ev) {
          setWidth(which, clamp(Math.round(startW + ev.clientX - startX),
                                LIMITS[which][0], LIMITS[which][1]), handle);
        }
        function onUp() {
          document.body.classList.remove('is-pane-resizing');
          handle.classList.remove('is-dragging');
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          persist();
        }
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });

      // 键盘可达：左右方向键每次 16px
      handle.addEventListener('keydown', function (e) {
        var step = e.shiftKey ? 48 : 16;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          var next = getWidth(which) + (e.key === 'ArrowRight' ? step : -step);
          setWidth(which, clamp(next, LIMITS[which][0], LIMITS[which][1]), handle);
          persist();
        }
      });
    });
  }
})();
