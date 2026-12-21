/*!
 * MineSpace - 矿山安全空间态势组件（编辑器 + 预览）
 * 依赖: iso.js, shapes.js（同目录）
 * 用法: var ms = MineSpace.create('#el', { mode, layout, alarms, onChange, onSelectZone, onAlarmClick, onAlarmClear })
 */
(function () {
  'use strict';
  var MS = window.MineSpace, iso = MS.iso, SH = MS.shapes;
  var T = iso.T;

  var RISK = [
    { lv: 0, name: '正常', short: '正常', warn: '正常', color: '#22d3ee' },
    { lv: 1, name: '重大风险', short: '红', warn: '重大预警', color: '#ef4444' },
    { lv: 2, name: '较大风险', short: '橙', warn: '较大预警', color: '#f97316' },
    { lv: 3, name: '一般风险', short: '黄', warn: '一般预警', color: '#eab308' },
    { lv: 4, name: '低风险', short: '蓝', warn: '低风险预警', color: '#3b82f6' }
  ];
  var ALIAS = { critical: 1, major: 1, red: 1, high: 2, orange: 2, medium: 3, yellow: 3, normal: 3, low: 4, blue: 4, info: 4 };
  var ALARM_TYPES = ['瓦斯浓度超限', '一氧化碳超限', '温度异常/自燃预警', '边坡位移超限', '人员违规闯入', '设备故障停机', '烟雾/火灾告警', '水位超限', '粉尘浓度超限', 'AI识别:未戴安全帽'];
  var DEFAULT_CANVAS = { cols: 64, rows: 64, theme: 'sketch', snap: 0.5, showLabels: true, showHidden: false, showBaseRisk: true, glow: 1, yaw: 0, title: '矿山安全空间态势' };
  var IDXF = { x: 0, y: 0, w: 1, d: 1, rot: 0 };

  /* ---------------- 通用工具 ---------------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var _uid = 0;
  function uid(p) { return (p || 'it') + '_' + Date.now().toString(36) + (++_uid).toString(36) + Math.random().toString(36).slice(2, 5); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function fx(v) { return Math.round(v * 10) / 10; }
  function num(v, d) { v = parseFloat(v); return isFinite(v) ? v : d; }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function fmtTime(t) { var d = new Date(t); if (isNaN(d)) return String(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()); }
  function fmtDate(t) { var d = new Date(t); if (isNaN(d)) return String(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + fmtTime(t); }
  function ovl(a, b) { return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1; }
  function textW(s) { var w = 0; for (var i = 0; i < s.length; i++) w += s.charCodeAt(i) > 255 ? 11 : 6.6; return w; }
  function normLevel(l) {
    if (typeof l === 'number') return clamp(Math.round(l), 1, 4);
    var s = String(l || '').toLowerCase();
    if (ALIAS[s]) return ALIAS[s];
    var n = parseInt(s, 10);
    return isFinite(n) ? clamp(n, 1, 4) : 3;
  }
  function normAlarm(a) {
    return {
      id: a.id != null ? String(a.id) : uid('al'),
      spaceId: a.spaceId != null ? String(a.spaceId) : '',
      zoneId: a.zoneId != null ? String(a.zoneId) : '',
      level: normLevel(a.level),
      type: a.type || '报警',
      message: a.message || '',
      time: a.time || Date.now(),
      raw: a
    };
  }
  function isPath(it) { return it && it.kind === 'path'; }
  function fpOf(it) {
    var odd = ((Math.round((it.rot || 0) / 90) % 2) + 2) % 2 === 1;
    var fw = odd ? it.d : it.w, fd = odd ? it.w : it.d;
    return { x0: it.x, y0: it.y, x1: it.x + fw, y1: it.y + fd, fw: fw, fd: fd };
  }
  function pathBox(pts, m) {
    var b = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
    pts.forEach(function (p) {
      b.x0 = Math.min(b.x0, p[0] - m); b.y0 = Math.min(b.y0, p[1] - m);
      b.x1 = Math.max(b.x1, p[0] + m); b.y1 = Math.max(b.y1, p[1] + m);
    });
    return b;
  }
  function unionB(a, b) {
    if (!a) return { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 };
    return { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
  }

  /* ---------------- 折线几何 ---------------- */
  function segNormal(a, b) {
    var dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    return [-dy / l, dx / l];
  }
  function offsetPts(pts, off, closed) {
    var n = pts.length, out = [];
    for (var i = 0; i < n; i++) {
      var p = pts[i];
      var prev = i > 0 ? pts[i - 1] : closed ? pts[n - 1] : null;
      var next = i < n - 1 ? pts[i + 1] : closed ? pts[0] : null;
      var n1 = prev ? segNormal(prev, p) : null, n2 = next ? segNormal(p, next) : null;
      var nx, ny, sc = 1;
      if (n1 && n2) {
        nx = n1[0] + n2[0]; ny = n1[1] + n2[1];
        var l = Math.hypot(nx, ny);
        if (l < 1e-6) { nx = n1[0]; ny = n1[1]; } else {
          nx /= l; ny /= l;
          sc = 1 / Math.max(nx * n1[0] + ny * n1[1], 0.35);
        }
      } else { var nn = n1 || n2; nx = nn[0]; ny = nn[1]; }
      out.push([p[0] + nx * off * sc, p[1] + ny * off * sc]);
    }
    return out;
  }
  function polyLen(pts) {
    var L = 0;
    for (var i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    return L;
  }
  function along(pts, step, cb) {
    var acc = step / 2;
    for (var i = 1; i < pts.length; i++) {
      var a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 1e-6) continue;
      var ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
      while (acc <= L) { cb(a[0] + ux * acc, a[1] + uy * acc, ux, uy); acc += step; }
      acc -= L;
    }
  }
  function midOf(pts) {
    var L = polyLen(pts) / 2;
    for (var i = 1; i < pts.length; i++) {
      var a = pts[i - 1], b = pts[i], s = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L <= s) { var t = s ? L / s : 0; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
      L -= s;
    }
    return pts[0];
  }
  function z0(p) { return [p[0], p[1], 0]; }
  function hitPath(pts3, cam) {
    var d = '';
    pts3.forEach(function (p, i) { var s = iso.proj(p[0], p[1], p[2], cam); d += (i ? 'L' : 'M') + fx(s[0]) + ' ' + fx(s[1]); });
    return '<path class="ms-hit" d="' + d + '"/>';
  }

  /* ---------------- 组件 → 绘制片段 ---------------- */
  function shapePieces(it, cam) {
    var def = SH.map[it.type];
    if (!def) return [];
    cam = cam || iso.DEFAULT_CAM;
    var r = iso.renderShape(def.build, it, { cam: cam });
    var f = fpOf(it), mx = (f.x0 + f.x1) / 2, my = (f.y0 + f.y1) / 2;
    return [{
      id: it.id, html: r.html, bounds: r.bounds, fp: f, layer: def.layer,
      sub: def.sub != null ? def.sub : (it.type === 'zone' ? 0 : it.type === 'parking' ? 3 : 1),
      depth: mx * cam.vx + my * cam.vy
    }];
  }

  function pathPieces(it, cam) {
    var P = SH.pathMap[it.ptype], pts = it.pts;
    if (!P || !pts || pts.length < 2) return [];
    cam = cam || iso.DEFAULT_CAM;
    var w = num(it.width, P.width), h = num(it.h, P.h), out = [];
    function piece(build, fp, layer, sub, extra) {
      var r = iso.renderShape(build, IDXF, { cam: cam });
      var mx = (fp.x0 + fp.x1) / 2, my = (fp.y0 + fp.y1) / 2;
      out.push({ id: it.id, html: r.html + (extra || ''), bounds: r.bounds, fp: fp, layer: layer, sub: sub, depth: mx * cam.vx + my * cam.vy });
    }
    var t = it.ptype;
    if (t === 'road') {
      var L = offsetPts(pts, w / 2), R = offsetPts(pts, -w / 2);
      piece(function (b) {
        b.flat(L.concat(R.slice().reverse()).map(z0), { cls: 'road-surf' });
        b.line(L.map(z0), { cls: 'road-edge' });
        b.line(R.map(z0), { cls: 'road-edge' });
        if (w >= 2) b.line(pts.map(z0), { cls: 'road-mid', thin: true });
      }, pathBox(pts, w / 2), 0, 1, hitPath(pts.map(z0), cam));
    } else if (t === 'rail') {
      var g = w * 0.28, RL = offsetPts(pts, g), RR = offsetPts(pts, -g);
      piece(function (b) {
        along(pts, 0.7, function (x, y, ux, uy) {
          var nx = -uy, ny = ux, s = w * 0.5;
          b.line([[x + nx * s, y + ny * s, 0], [x - nx * s, y - ny * s, 0]], { thin: true });
        });
        b.line(RL.map(z0), { cls: 'road-edge' });
        b.line(RR.map(z0), { cls: 'road-edge' });
      }, pathBox(pts, w / 2), 0, 2, hitPath(pts.map(z0), cam));
    } else if (t === 'area') {
      piece(function (b) {
        b.flat(pts.map(z0), { cls: 'area-fill' });
        if (it.fenced !== false) {
          var fh = 0.95, n = pts.length;
          for (var i = 0; i < n; i++) {
            var a = pts[i], c = pts[(i + 1) % n], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
            var steps = Math.max(1, Math.round(L / 2.2));
            for (var k = 0; k < steps; k++) {
              var tt = k / steps;
              b.pole(a[0] + (c[0] - a[0]) * tt, a[1] + (c[1] - a[1]) * tt, 0, fh, { thin: true, cls: 'zfence' });
            }
            b.line([[a[0], a[1], fh], [c[0], c[1], fh]], { thin: true, cls: 'zfence' });
            b.line([[a[0], a[1], fh * 0.5], [c[0], c[1], fh * 0.5]], { thin: true, cls: 'zfence' });
          }
        }
      }, pathBox(pts, 0), 0, 0);
    } else {
      var total = polyLen(pts) || 1, acc = 0, h2 = num(it.h2, h);
      for (var i = 0; i < pts.length - 1; i++) {
        (function (i) {
          var A = pts[i], B = pts[i + 1], SL = Math.hypot(B[0] - A[0], B[1] - A[1]);
          if (SL < 1e-6) return;
          var n = segNormal(A, B), hw = w / 2;
          var zA = t === 'belt' ? h + ((h2 - h) * acc) / total : h;
          var zB = t === 'belt' ? h + ((h2 - h) * (acc + SL)) / total : h;
          acc += SL;
          var fp = pathBox([A, B], Math.max(hw, 0.3));
          var at = function (tt) { return [A[0] + (B[0] - A[0]) * tt, A[1] + (B[1] - A[1]) * tt, zA + (zB - zA) * tt]; };
          if (t === 'roadway') {
            piece(function (b) {
              var wh = h * 0.55, ah = h - wh;
              var fl = [[A[0] - n[0] * hw, A[1] - n[1] * hw, 0], [B[0] - n[0] * hw, B[1] - n[1] * hw, 0], [B[0] + n[0] * hw, B[1] + n[1] * hw, 0], [A[0] + n[0] * hw, A[1] + n[1] * hw, 0]];
              b.flat(fl, { cls: 'roadway-floor' });
              // 3D拱形巷道断面（左帮、拱顶、右帮）
              function archSec(P0) {
                var sec = [[P0[0] - n[0] * hw, P0[1] - n[1] * hw, 0], [P0[0] + n[0] * hw, P0[1] + n[1] * hw, 0], [P0[0] + n[0] * hw, P0[1] + n[1] * hw, wh]];
                for (var s = 1; s < 6; s++) {
                  var ang = (s / 6) * Math.PI, c = Math.cos(ang) * hw, sn = Math.sin(ang) * ah;
                  sec.push([P0[0] + n[0] * c, P0[1] + n[1] * c, wh + sn]);
                }
                sec.push([P0[0] - n[0] * hw, P0[1] - n[1] * hw, wh]);
                return sec;
              }
              b.loft(archSec(A), archSec(B), { cls: 'roadway-arch', noHidden: true });
              // U型钢支护拱架肋线
              var cnt = Math.max(1, Math.round(SL / 2.2));
              for (var k = i === 0 ? 0 : 1; k <= cnt; k++) {
                var q = at(k / cnt), rib = [[q[0] - n[0] * hw, q[1] - n[1] * hw, 0], [q[0] - n[0] * hw, q[1] - n[1] * hw, wh]];
                for (var s2 = 5; s2 >= 1; s2--) {
                  var ang2 = (s2 / 6) * Math.PI;
                  rib.push([q[0] + n[0] * Math.cos(ang2) * hw, q[1] + n[1] * Math.cos(ang2) * hw, wh + Math.sin(ang2) * ah]);
                }
                rib.push([q[0] + n[0] * hw, q[1] + n[1] * hw, wh], [q[0] + n[0] * hw, q[1] + n[1] * hw, 0]);
                b.line(rib, { top: true, thin: true, cls: 'roadway-rib' });
              }
              // 巷道中心风流/轨枕导向虚线
              b.line([[A[0], A[1], 0.08], [B[0], B[1], 0.08]], { top: true, thin: true, cls: 'roadway-flow' });
            }, fp, 1, 1, hitPath([[A[0], A[1], h * 0.5], [B[0], B[1], h * 0.5]], cam));
          } else if (t === 'belt') {
            piece(function (b) {
              var cnt = Math.max(1, Math.round(SL / 4));
              for (var k = i === 0 ? 0 : 1; k <= cnt; k++) {
                var q = at(k / cnt), ox = n[0] * hw * 0.8, oy = n[1] * hw * 0.8;
                if (q[2] < 0.3) continue;
                b.pole(q[0] + ox, q[1] + oy, 0, q[2], { thin: true });
                b.pole(q[0] - ox, q[1] - oy, 0, q[2], { thin: true });
                b.line([[q[0] + ox, q[1] + oy, q[2] * 0.55], [q[0] - ox, q[1] - oy, q[2] * 0.55]], { thin: true });
              }
              var bot = [[A[0] - n[0] * hw, A[1] - n[1] * hw, zA], [B[0] - n[0] * hw, B[1] - n[1] * hw, zB], [B[0] + n[0] * hw, B[1] + n[1] * hw, zB], [A[0] + n[0] * hw, A[1] + n[1] * hw, zA]];
              var top = bot.map(function (p) { return [p[0], p[1], p[2] + 1]; });
              b.loft(bot, top);
            }, fp, 1, 1, hitPath([[A[0], A[1], zA + 0.5], [B[0], B[1], zB + 0.5]], cam));
          } else if (t === 'fence') {
            piece(function (b) {
              var cnt = Math.max(1, Math.round(SL / 1.6));
              for (var k = i === 0 ? 0 : 1; k <= cnt; k++) { var q = at(k / cnt); b.pole(q[0], q[1], 0, h, {}); }
              b.line([[A[0], A[1], h], [B[0], B[1], h]], {});
              b.line([[A[0], A[1], h * 0.5], [B[0], B[1], h * 0.5]], { thin: true, dash: true });
            }, fp, 1, 1, hitPath([[A[0], A[1], h * 0.7], [B[0], B[1], h * 0.7]], cam));
          } else if (t === 'pipe') {
            piece(function (b) {
              var cnt = Math.max(1, Math.round(SL / 4));
              for (var k = i === 0 ? 0 : 1; k <= cnt; k++) {
                var q = at(k / cnt), ox = n[0] * 0.5, oy = n[1] * 0.5;
                b.pole(q[0], q[1], 0, h, { thin: true });
                b.line([[q[0] + ox, q[1] + oy, h - 0.15], [q[0] - ox, q[1] - oy, h - 0.15]], { thin: true });
              }
              b.line([[A[0], A[1], h], [B[0], B[1], h]], { cls: 'pipe-ln' });
            }, fp, 1, 1, hitPath([[A[0], A[1], h], [B[0], B[1], h]], cam));
          }
        })(i);
      }
    }
    return out;
  }

  function behind(a, b, cam) {
    cam = cam || iso.DEFAULT_CAM;
    if (cam.vx > 1e-4) {
      if (a.fp.x1 <= b.fp.x0 + 1e-6) return true;
      if (b.fp.x1 <= a.fp.x0 + 1e-6) return false;
    } else if (cam.vx < -1e-4) {
      if (a.fp.x0 >= b.fp.x1 - 1e-6) return true;
      if (b.fp.x0 >= a.fp.x1 - 1e-6) return false;
    }
    if (cam.vy > 1e-4) {
      if (a.fp.y1 <= b.fp.y0 + 1e-6) return true;
      if (b.fp.y1 <= a.fp.y0 + 1e-6) return false;
    } else if (cam.vy < -1e-4) {
      if (a.fp.y0 >= b.fp.y1 - 1e-6) return true;
      if (b.fp.y0 >= a.fp.y1 - 1e-6) return false;
    }
    return a.depth <= b.depth;
  }
  // 拓扑排序（画家算法），处理不规则尺寸物体之间的遮挡
  function topo(ps, cam) {
    var n = ps.length, i, j;
    if (n < 2) return ps;
    var indeg = new Array(n).fill(0), adj = ps.map(function () { return []; });
    for (i = 0; i < n; i++) {
      for (j = i + 1; j < n; j++) {
        if (!ovl(ps[i].bounds, ps[j].bounds)) continue;
        if (behind(ps[i], ps[j], cam)) { adj[i].push(j); indeg[j]++; } else { adj[j].push(i); indeg[i]++; }
      }
    }
    var done = new Array(n).fill(false), out = [];
    for (var c = 0; c < n; c++) {
      var best = -1;
      for (i = 0; i < n; i++) if (!done[i] && indeg[i] === 0 && (best < 0 || ps[i].depth < ps[best].depth)) best = i;
      if (best < 0) for (i = 0; i < n; i++) if (!done[i] && (best < 0 || ps[i].depth < ps[best].depth)) best = i;
      done[best] = true;
      out.push(ps[best]);
      adj[best].forEach(function (k) { indeg[k]--; });
    }
    return out;
  }

  function componentPaintOrder(pieces) {
    return Array.from(new Set(pieces.slice().reverse().map(function (p) { return p.id; }))).reverse();
  }
  function sceneLayerOrder(layout, levelId) {
    return layout.layerOrders && Object.prototype.hasOwnProperty.call(layout.layerOrders, levelId) ? layout.layerOrders[levelId] : [];
  }
  function orderedPieces(pieces, order, cam, layerOrder) {
    var ground = pieces.filter(function (p) { return p.layer === 0; }).sort(function (a, b) { return a.sub - b.sub || order[a.id] - order[b.id]; });
    var automatic = ground.concat(topo(pieces.filter(function (p) { return p.layer !== 0; }), cam));
    if (!layerOrder || layerOrder.length < 2) return automatic;
    var groups = new Map();
    automatic.forEach(function (p) {
      if (!groups.has(p.id)) groups.set(p.id, []);
      groups.get(p.id).push(p);
    });
    var manual = Array.from(new Set(layerOrder)).filter(function (id) { return groups.has(id); });
    if (manual.length < 2) return automatic;
    var overridden = new Set(manual), next = 0, result = [];
    // Keep new components in their automatic slots; all segments of each component move together.
    componentPaintOrder(automatic).forEach(function (id) {
      groups.get(overridden.has(id) ? manual[next++] : id).forEach(function (p) { result.push(p); });
    });
    return result;
  }

  function thumbSvg(html, bounds, cls, pad) {
    pad = pad || 4;
    var x = bounds.x0 - pad, y = bounds.y0 - pad, w = bounds.x1 - bounds.x0 + pad * 2, h = bounds.y1 - bounds.y0 + pad * 2;
    return '<svg viewBox="' + fx(x) + ' ' + fx(y) + ' ' + fx(w) + ' ' + fx(h) + '" preserveAspectRatio="xMidYMid meet"><g class="ms-item ' + (cls || '') + '">' + html + '</g></svg>';
  }

  var DEFAULT_LEVELS = [
    { id: 'surface', name: '地表层', elev: '±0m', kind: 'surface' }
  ];

  function componentGroups(item) { return item && item.groupNames || []; }
  function inGroup(item, name) { return componentGroups(item).indexOf(name) >= 0; }

  function normalizeLayout(l) {
    l = l ? clone(l) : {};
    var c = {}, k;
    for (k in DEFAULT_CANVAS) c[k] = DEFAULT_CANVAS[k];
    for (k in l.canvas || {}) c[k] = l.canvas[k];
    var levels = Array.isArray(l.levels) && l.levels.length ? l.levels.map(function (lv) {
      return { id: String(lv.id || uid('lv')), name: lv.name || '水平层', elev: lv.elev || '', kind: lv.kind || (lv.id === 'surface' ? 'surface' : 'ug') };
    }) : clone(DEFAULT_LEVELS);
    var lvMap = {};
    levels.forEach(function (lv) { lvMap[lv.id] = lv; });
    var defLv = levels[0].id;
    var items = (l.items || []).map(function (it) {
      it = clone(it);
      if (!it.id) it.id = uid(isPath(it) ? 'p' : 's');
      if (!it.level) it.level = defLv;
      else if (!lvMap[it.level]) {
        var nlv = { id: String(it.level), name: String(it.level), elev: '', kind: 'ug' };
        levels.push(nlv); lvMap[nlv.id] = nlv;
      }
      if (isPath(it)) {
        var P = SH.pathMap[it.ptype] || {};
        if (it.width == null) it.width = P.width;
        if (it.h == null) it.h = P.h;
        if (it.ptype === 'belt' && it.h2 == null) it.h2 = it.h;
        if (!it.name) it.name = P.name || it.ptype;
        if (it.showLabel == null) it.showLabel = true;
      } else {
        var D = SH.map[it.type] || {};
        ['w', 'd', 'h'].forEach(function (f) { if (it[f] == null) it[f] = D[f]; });
        if (it.x == null) it.x = 0;
        if (it.y == null) it.y = 0;
        if (it.rot == null) it.rot = 0;
        if (!it.name) it.name = D.name || it.type;
        if (it.showLabel == null) it.showLabel = true;
      }
      if (it.zoneId == null) it.zoneId = '';
      if (it.baseRisk == null) it.baseRisk = 0;
      var names = Array.isArray(it.groupNames) ? it.groupNames.slice() : [];
      if (typeof it.groupName === 'string') names.push(it.groupName);
      names = Array.from(new Set(names.filter(function (name) { return typeof name === 'string'; })
        .map(function (name) { return name.trim(); }).filter(Boolean)));
      delete it.groupName;
      if (names.length) it.groupNames = names;
      else delete it.groupNames;
      return it;
    });
    var result = { version: 2, canvas: c, levels: levels, items: items };
    if (l.layerOrders && typeof l.layerOrders === 'object') {
      var layerOrders = Object.create(null);
      Object.keys(l.layerOrders).forEach(function (id) {
        if (Array.isArray(l.layerOrders[id]) && l.layerOrders[id].length > 1) layerOrders[id] = l.layerOrders[id].slice();
      });
      if (Object.keys(layerOrders).length) result.layerOrders = layerOrders;
    }
    return result;
  }

  function isSurfaceSpace(node) {
    return !!node && (node.id === 'seed-bajiaojing' || (node.depth === 1 && /地表|地面|工业广场/.test(node.name)));
  }

  function firstDistrictPreset(node) {
    var preset = MS.firstDistrictPreset;
    return node && preset && node.id === preset.spaceId ? preset : null;
  }

  function structureComponentType(depth) {
    return ['minefield', 'horizon', 'miningArea', 'sublevel', 'workfaceZone'][Math.min(Math.max(depth, 0), 4)];
  }

  function isStructureComponent(item) {
    return !!(item && (item.structureGenerated || item.structureNodeId));
  }

  var REGION_PLACEMENT_HINT = '当前组件不支持拖入，如需要增加区域，请在系统设置-企业设置-空间架构中增加';
  function isRegionLibraryType(type) {
    var def = type && SH.map[type];
    return !!(def && def.cat === 'zone');
  }

  function syncStructureComponents(layout, node) {
    if (!node || node.depth < 1 || node.depth >= 4 || !layout || !Array.isArray(layout.items)) return layout;
    var children = Array.isArray(node.children) ? node.children : [];
    var childIds = {};
    children.forEach(function (child) { childIds[child.id] = true; });
    var existing = {};
    layout.items = layout.items.filter(function (item) {
      if (!item.structureGenerated || item.structureParentId !== node.id) return true;
      if (childIds[item.structureNodeId]) {
        existing[item.structureNodeId] = item;
        return true;
      }
      return false;
    });
    if (!children.length) return layout;

    var cols = Math.max(32, num(layout.canvas && layout.canvas.cols, 64));
    var rows = Math.max(28, num(layout.canvas && layout.canvas.rows, 46));
    var columns = Math.min(3, Math.max(1, children.length));
    var rowCount = Math.ceil(children.length / columns);
    var gap = 3.2, marginX = 5, marginY = 16;
    var cellW = (cols - marginX * 2 - gap * (columns - 1)) / columns;
    var cellD = (rows - marginY * 2 - gap * (rowCount - 1)) / rowCount;
    var levelId = layout.levels && layout.levels[0] ? layout.levels[0].id : 'surface';

    children.forEach(function (child, index) {
      var type = structureComponentType(child.depth);
      var def = SH.map[type];
      if (!def) return;
      var col = index % columns, row = Math.floor(index / columns);
      var w = Math.max(6, Math.min(def.w, cellW));
      var d = Math.max(4, Math.min(def.d, cellD));
      var generated = {
        id: 'structure-' + String(child.id).replace(/[^a-zA-Z0-9_-]/g, '-'),
        type: type,
        name: child.name,
        level: levelId,
        x: fx(marginX + col * (cellW + gap) + (cellW - w) / 2),
        y: fx(marginY + row * (cellD + gap) + (cellD - d) / 2),
        w: fx(w), d: fx(d), h: def.h, rot: 0,
        zoneId: 'SPACE-' + String(child.id).replace(/[^a-zA-Z0-9]/g, '').slice(-12).toUpperCase(),
        baseRisk: 0,
        showLabel: true,
        structureGenerated: true,
        structureParentId: node.id,
        structureNodeId: child.id,
        sensors: '', owner: '', phone: '', note: ''
      };
      if (existing[child.id]) {
        Object.assign(existing[child.id], {
          type: type,
          name: child.name,
          level: levelId,
          showLabel: layout.canvas.scenePreset === 'first-district' ? existing[child.id].showLabel : true,
          structureGenerated: true,
          structureParentId: node.id,
          structureNodeId: child.id
        });
      } else {
        layout.items.push(generated);
      }
    });
    return layout;
  }

  function mockSpaceLayout(node, canvas) {
    var title = node ? node.name : '全部空间';
    var demo = MS.demoLayout;
    var district = firstDistrictPreset(node);
    if (district) return district.create(node, canvas);
    if (isSurfaceSpace(node) && demo) {
      return {
        canvas: Object.assign({}, demo.canvas, canvas, { cols: demo.canvas.cols, rows: demo.canvas.rows, title: title, mockSpace: 3 }),
        levels: demo.levels.filter(function (level) { return level.id === 'surface'; }),
        items: demo.items.filter(function (item) { return item.level === 'surface'; })
      };
    }
    var seq = 0;
    var items = [];
    var variant = node ? String(node.id).split('').reduce(function (seed, ch) {
      return (seed * 31 + ch.charCodeAt(0)) >>> 0;
    }, 0) : 0;
    var depth = node ? Math.min(Math.max(0, node.depth || 0), 4) : -1;
    var prefix = node ? 'Z-' + String(node.id).replace(/^seed-/, '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase() : 'Z-ALL';

    function addS(type, name, x, y, w, d, h, extra) {
      var def = SH.map[type] || {};
      var it = {
        id: 'preset-s-' + (++seq),
        level: 'surface',
        type: type,
        name: name || def.name || type,
        x: x, y: y,
        w: w != null ? w : def.w,
        d: d != null ? d : def.d,
        h: h != null ? h : def.h,
        rot: 0,
        zoneId: '',
        baseRisk: 0,
        showLabel: !!def.zone || type === 'sign'
      };
      for (var k in extra || {}) it[k] = extra[k];
      if (it.baseRisk && !it.zoneId) it.zoneId = prefix + '-' + seq;
      items.push(it);
      return it;
    }
    function addP(ptype, name, pts, extra) {
      var def = SH.pathMap[ptype] || {};
      var it = {
        id: 'preset-p-' + (++seq),
        level: 'surface',
        kind: 'path',
        ptype: ptype,
        name: name || def.name || ptype,
        pts: pts,
        width: def.width,
        h: def.h,
        zoneId: '',
        baseRisk: 0,
        showLabel: ptype === 'area' || ptype === 'belt' || ptype === 'roadway' || ptype === 'pipe'
      };
      if (ptype === 'belt') it.h2 = def.h2;
      for (var k in extra || {}) it[k] = extra[k];
      if (it.baseRisk && !it.zoneId) it.zoneId = prefix + '-' + seq;
      items.push(it);
      return it;
    }

    var cols = 60, rows = 46;
    if (depth === -1) {
      // 全部空间：矿区工业广场全景
      cols = 62; rows = 46;
      addS('mountain', '北部远山', 1, 1, 26, 8, 7);
      addS('openPit', '东翼露天采场', 34, 1, 22, 12, 5.5);
      addS('gangue', '东侧矸石山', 52, 14, 7.5, 7.5, 6);

      addP('road', '矿区外环公路', [[10, 44], [54, 44]], { width: 3 });
      addP('road', '进矿主干道', [[31.5, 42], [31.5, 32], [12, 32]], { width: 2.6 });
      addP('road', '生产区联络路', [[31.5, 32], [31.5, 22], [22, 22]], { width: 2.4 });
      addP('rail', '运煤铁路专用线', [[54.5, 21], [54.5, 42]], { width: 1.6 });
      addP('belt', '原煤皮带走廊', [[21, 16.5], [27, 15], [34, 18.5]], { width: 1.2, h: 4.5, h2: 6 });

      addS('headframe', '主井井架', 12, 13, 9, 8, 14.5, { baseRisk: 1, showLabel: true, owner: '机电科 张工', sensors: '提升机TS-01, 井口CH4-01' });
      addS('silo', '原煤筒仓', 23, 13.5, 8.2, 3, 9.5, { baseRisk: 3, showLabel: true, sensors: '仓温T-01, 料位LV-01' });
      addS('washPlant', '选煤厂', 34, 15, 10, 7, 8.5, { baseRisk: 3, showLabel: true, owner: '选煤车间 李工' });
      addS('coalYard', '原煤堆存区', 36, 25.5, 14, 10, 4.5, { baseRisk: 3, showLabel: true, owner: '储运科 孙工', sensors: '测温光纤FT-01, CO-21' });
      addS('loading', '铁路装车站', 52.5, 24.5, 4, 9.5, 8.5, { baseRisk: 4 });

      addS('fanHouse', '主通风机房', 3, 15.5, 7, 5, 3.5, { baseRisk: 2, sensors: '风压P-01, 轴承温度T-04' });
      addS('gasPump', '瓦斯抽采泵站', 3, 23.5, 7.5, 5.5, 4, { baseRisk: 2, showLabel: true, owner: '通防科 王工', sensors: 'CH4浓度、负压监测' });
      addS('substation', '35kV变电所', 13.5, 24, 7.2, 5.8, 3, { baseRisk: 3 });
      addS('explosive', '火工品仓库', 3, 33, 8, 5.5, 3.5, { baseRisk: 2, showLabel: true, owner: '保卫科 王队', sensors: '红外对射IR-01, 温湿度TH-02' });

      addS('dispatch', '调度指挥中心', 23.5, 24.5, 7, 6, 7, { baseRisk: 4, showLabel: true, owner: '调度室 赵主任' });
      addS('office', '综合办公楼', 14.5, 34, 9.5, 5.5, 6, { baseRisk: 4 });
      addS('gate', '矿区大门', 27, 39, 9, 3.2, 3.8, { baseRisk: 4, showLabel: true });
      addS('weighbridge', '地磅房', 40, 37.5, 4.5, 6, 2.8);

      [[11, 21], [22, 31], [25, 31], [13, 40.5], [17, 40.5], [21, 40.5], [47, 39], [50, 39]].forEach(function (pt) {
        addS('tree', '乔木', pt[0], pt[1], 1.4, 1.4, 3);
      });
      [[29.5, 36], [29.5, 27], [11.5, 30.5], [34.5, 25]].forEach(function (pt) {
        addS('lamp', '路灯', pt[0], pt[1], 0.9, 0.9, 3.8);
      });
      addS('truck', '运煤卡车', 45.5, 37.5, 2.6, 4.4, 2.4);
    } else if (depth === 0) {
      // 井田级：上部地面工业广场 + 下部辅助与调度设施，中间留给下级「水平」模型
      var flip0 = variant % 2 === 1;
      addS('mountain', '矿区背景山体', flip0 ? 39 : 1, 1, 19, 6, 5.2);
      addS('headframe', '主立井井架', flip0 ? 29 : 21, 1.5, 8.5, 7.5, 13, { baseRisk: 1, showLabel: true, owner: '机电科', sensors: '主提升机监控, 井口CH4' });
      addS('silo', '井口原煤仓', flip0 ? 19 : 31.5, 2.8, 7.2, 2.8, 8.2, { baseRisk: 3 });
      addS('washPlant', '选煤厂', flip0 ? 7 : 40.5, 2, 9.2, 6.5, 7.8, { baseRisk: 3, showLabel: true });
      addS('fanHouse', '主通风机房', flip0 ? 1 : 51.5, 3, 7, 5, 3.2, { baseRisk: 2, showLabel: true });
      addP('belt', '井口输煤栈桥', flip0 ? [[29, 4.8], [22.6, 4.2], [16.2, 5.2]] : [[29.5, 4.8], [35.1, 4.2], [40.5, 5.2]], { width: 1.1, h: 4, h2: 5.2 });
      addP('pipe', '瓦斯抽采主管', [[10, 10.2], [30, 10.2], [53, 10.2]], { width: 0.4, h: 2.2 });

      addP('road', '井田主干道', [[3, 43.5], [57, 43.5]], { width: 2.6 });
      addS('gasPump', '瓦斯抽采泵站', 3.5, 35.8, 7.5, 5.5, 3.8, { baseRisk: 2, showLabel: true, owner: '通防科' });
      addS('substation', '35kV变电所', 13.5, 35.8, 7.5, 5.8, 3, { baseRisk: 3 });
      addS('dispatch', '矿井调度中心', 24.5, 35.8, 7, 5.6, 6.5, { baseRisk: 4, showLabel: true, owner: '调度指挥中心' });
      addS('coalShed', '封闭储煤棚', 35, 35.8, 11, 5.8, 4.5, { baseRisk: 3, showLabel: true });
      addS('gate', '井田大门', 49, 37.8, 8.5, 3, 3.6);
      [[22.5, 39], [33, 39], [47.5, 36.5]].forEach(function (pt) {
        addS('tree', '乔木', pt[0], pt[1], 1.4, 1.4, 2.8);
      });
      addS('camera', '工业广场监控', 30, 10.8, 1, 1, 3.6);
    } else if (depth === 1) {
      // 水平/阶段级：上部井底车场、中央变电所、主排水泵房与运输大巷，下部回风大巷与开拓迎头
      addP('roadway', '水平轨道运输大巷', [[3, 10.5], [30, 10.5], [57, 10.5]], { width: 2.6, h: 2.4, baseRisk: 4, showLabel: true });
      addP('pipe', '水平排水压风管网', [[14, 8.2], [36, 8.2], [55, 8.2]], { width: 0.4, h: 2 });
      addS('shaftStation', '井底车场/马头门', 3, 1.8, 10, 6.8, 10.5, { baseRisk: 4, showLabel: true, owner: '运输区', sensors: '人员定位分站G-01, 信号闭锁' });
      addS('ugBunker', '水平主煤仓', 15, 2.8, 4.2, 4.2, 7, { baseRisk: 3 });
      addS('ugSubstation', '中央变电所', 22.5, 2.2, 9.2, 5, 3.2, { baseRisk: 3, showLabel: true, sensors: '高防馈电监测, 温度T-31' });
      addS('ugPumpHouse', '主排水泵房', 34.5, 1.8, 10, 5.8, 3.4, { baseRisk: 4, showLabel: true, sensors: '水仓水位WL-01, 流量FL-01' });
      addS('refugeChamber', '水平永久避难硐室', 47.5, 2.4, 8.8, 4.5, 3, { baseRisk: 4, showLabel: true, sensors: '正压监测, O2/CH4传感器' });

      addP('roadway', '水平总回风大巷', [[3, 36.8], [30, 36.8], [57, 36.8]], { width: 2.4, h: 2.2, baseRisk: 4, showLabel: true });
      addS('airDoor', '西翼防爆风门', 10, 35, 3, 3.6, 2.6, { baseRisk: 3 });
      addS('airDoor', '东翼防爆风门', 45, 35, 3, 3.6, 2.6, { baseRisk: 3 });
      addS('headingFace', '水平延深开拓迎头', 21, 39.5, 10.5, 4.8, 3, { baseRisk: 2, showLabel: true, owner: '开拓队', sensors: '迎头CH4, 局扇风筒风速' });
      addS('ugBunker', '采区联络煤仓', 36, 39.2, 4, 4, 6.5, { baseRisk: 3 });
      addS('camera', '大巷视频监控', 29.5, 11.4, 1, 1, 3.4);
      addS('sign', '通防警示牌', 17, 11.4, 1.5, 0.4, 2.2);
    } else if (depth === 2) {
      // 采区（盘区）级：采区上下山、煤仓、采区变电所、避难硐室与排水泵房
      var flip2 = variant % 2 === 1;
      addP('roadway', '采区轨道上山', [[4, 10.8], [56, 10.8]], { width: 2.5, h: 2.3, baseRisk: 4, showLabel: true });
      addP('belt', '采区主运胶带', flip2 ? [[48, 7.5], [48, 10.8], [28, 10.8]] : [[12, 7.5], [12, 10.8], [32, 10.8]], { width: 1.1, h: 2.4, h2: 2.4 });
      addS('ugBunker', '采区煤仓/溜煤眼', flip2 ? 46 : 8, 2.8, 4.2, 4.2, 7, { baseRisk: 3, showLabel: true });
      addS('ugSubstation', '采区变电所', flip2 ? 32 : 17.5, 2.8, 9.2, 5, 3.2, { baseRisk: 3, showLabel: true, sensors: '馈电开关, 温度监测' });
      addS('airDoor', '采区进风风门', flip2 ? 24 : 31.5, 3.4, 3, 3.6, 2.6, { baseRisk: 3 });
      addS('refugeChamber', '采区避难硐室', flip2 ? 8 : 42, 2.8, 9, 4.6, 3, { baseRisk: 4, showLabel: true });

      addP('roadway', '采区回风下山', [[4, 36.2], [56, 36.2]], { width: 2.4, h: 2.2, baseRisk: 4, showLabel: true });
      addP('pipe', '采区瓦斯抽采管路', [[6, 38.6], [34, 38.6]], { width: 0.4, h: 2, showLabel: true });
      addS('ugPumpHouse', '采区排水泵房', flip2 ? 41 : 8, 38.5, 9.5, 5.2, 3.2, { baseRisk: 4, showLabel: true });
      addS('airDoor', '回风联巷密闭', 37, 34.4, 3, 3.6, 2.6, { baseRisk: 3, showLabel: true });
      addS('headingFace', '采区准备掘进面', flip2 ? 10 : 36.5, 38.8, 10.5, 4.8, 3, { baseRisk: 2, showLabel: true, sensors: 'CH4-201, CO-202' });
      addS('camera', '采区监控点', 20, 11.6, 1, 1, 3.4, { showLabel: true });
      addS('camera', '回风口监控', 48, 34.8, 1, 1, 3.4, { showLabel: true });
    } else if (depth === 3) {
      // 区段级：区段回风平巷 + 瓦斯抽采管 + 运输平巷与转载设备
      var flip3 = variant % 2 === 1;
      addP('roadway', '区段回风平巷', [[4, 10], [56, 10]], { width: 2.5, h: 2.3, baseRisk: 4, showLabel: true });
      addP('pipe', '顺槽瓦斯抽采管', [[5, 6.8], [54, 6.8]], { width: 0.4, h: 2, baseRisk: 3 });
      addS('airDoor', '回风联巷风门', flip3 ? 42 : 12, 3.4, 3.2, 3.6, 2.6, { baseRisk: 3, showLabel: true });
      addS('refugeChamber', '区段避险硐室', flip3 ? 10 : 38, 2.5, 8.8, 4.5, 2.8, { baseRisk: 4, showLabel: true });
      addS('camera', '上隅角监测站', 26, 7.6, 1, 1, 3.4);

      addP('roadway', '区段胶带运输平巷', [[4, 35.8], [56, 35.8]], { width: 2.7, h: 2.4, baseRisk: 3, showLabel: true });
      addP('belt', '顺槽主运皮带', [[6, 35.8], [52, 35.8]], { width: 1.2, h: 1.7, h2: 1.9 });
      addS('ugSubstation', '区段移动变电站', flip3 ? 40 : 9, 38.8, 9, 4.8, 3, { baseRisk: 3, showLabel: true });
      addS('ugBunker', '区段转载煤仓', 26.5, 38.6, 4, 4, 6.5, { baseRisk: 3 });
      addS('airDoor', '运输联巷风门', flip3 ? 16 : 41, 38, 3.2, 3.6, 2.6, { baseRisk: 3 });
      addS('sign', '瓦斯监测警示牌', 34, 38.8, 1.5, 0.4, 2.2);
      addS('camera', '转载点视频', 20, 34.4, 1, 1, 3.4);
    } else {
      // 工作面级（叶子节点）：完整综采面或掘进面作业全景
      cols = 56; rows = 38;
      if (variant % 2 === 0) {
        addP('area', title + '核心作业区', [[14, 10], [42, 10], [42, 26], [14, 26]], { baseRisk: 1, fenced: false, showLabel: false });
        addP('roadway', '回风顺槽', [[4, 9.5], [45, 9.5], [45, 14]], { width: 2.6, h: 2.4, baseRisk: 3, showLabel: true });
        addP('roadway', '胶带运输顺槽', [[4, 27.5], [45, 27.5], [45, 22]], { width: 2.8, h: 2.4, baseRisk: 3, showLabel: true });
        addP('roadway', '切眼联络巷', [[11, 9.5], [11, 27.5]], { width: 2.4, h: 2.2, baseRisk: 4 });
        addP('belt', '顺槽转载皮带', [[5, 27.5], [27, 27.5]], { width: 1.2, h: 1.8, h2: 1.8 });
        addP('pipe', '抽采与喷雾管路', [[6, 7.2], [44, 7.2]], { width: 0.4, h: 2 });

        addS('longwall', title + '综采机组', 18, 13.5, 18, 9, 3.6, {
          baseRisk: 1, showLabel: true, owner: '综采一队 刘队长',
          sensors: '上隅角CH4-101, 采煤机CH4-102, 支架阻力P-01~48'
        });
        addS('airDoor', '回风顺槽防爆风门', 6, 7.8, 3.2, 3.6, 2.6, { baseRisk: 2, showLabel: true });
        addS('ugBunker', '顺槽转载煤仓', 47, 24.5, 4.2, 4.2, 6.5, { baseRisk: 3 });
        addS('ugSubstation', '移动变电站', 5, 31, 9, 4.8, 3, { baseRisk: 3, showLabel: true });
        addS('refugeChamber', '工作面避难硐室', 32, 31, 8.8, 4.5, 2.8, { baseRisk: 4, showLabel: true });
        addS('camera', '采煤机视频', 37.5, 12.2, 1, 1, 3.4);
        addS('camera', '上隅角监测', 15.5, 11.5, 1, 1, 3.4);
        addS('sign', '安全警示牌', 20, 31, 1.5, 0.4, 2.2);
      } else {
        addP('area', title + '迎头管控区', [[8, 12], [27, 12], [27, 24.5], [8, 24.5]], { baseRisk: 2, fenced: false, showLabel: false });
        addP('roadway', '掘进主巷道', [[21, 18.2], [50, 18.2]], { width: 2.8, h: 2.5, baseRisk: 3, showLabel: true });
        addP('roadway', '联络回风巷', [[35.5, 7], [35.5, 30.5]], { width: 2.5, h: 2.3, baseRisk: 4, showLabel: true });
        addP('belt', '后部出矸皮带', [[24, 18.2], [48, 18.2]], { width: 1.1, h: 1.6, h2: 1.6 });
        addP('pipe', '局扇风筒与防尘管路', [[12, 12.8], [35.5, 12.8], [48, 12.8]], { width: 0.4, h: 2.1 });

        addS('headingFace', title + '悬臂式掘进机', 10, 15.2, 13, 6, 3.4, {
          baseRisk: 2, showLabel: true, owner: '掘进二队 陈队长',
          sensors: '迎头CH4-201, 局扇风速FS-02, CO-202'
        });
        addS('airDoor', '联络巷防爆风门', 34, 8.2, 3.2, 3.6, 2.6, { baseRisk: 3, showLabel: true });
        addS('ugSubstation', '掘进配电硐室', 40.5, 22.8, 9, 4.8, 3, { baseRisk: 3, showLabel: true });
        addS('ugPumpHouse', '迎头排水泵点', 12, 27.2, 9.5, 5.2, 3.2, { baseRisk: 4, showLabel: true });
        addS('refugeChamber', '临时避难硐室', 40.5, 6.2, 8.6, 4.5, 2.8, { baseRisk: 4, showLabel: true });
        addS('camera', '迎头AI视频', 25, 14, 1, 1, 3.4);
        addS('sign', '瓦斯警戒牌', 28, 22, 1.5, 0.4, 2.2);
      }
    }

    return {
      canvas: Object.assign({}, canvas, { cols: cols, rows: rows, title: title, mockSpace: 3 }),
      levels: [{ id: 'surface', name: title, kind: depth < 1 ? 'surface' : 'ug' }],
      items: items
    };
  }

  /* =====================================================================
   *  组件实例
   * ===================================================================== */
  function create(el, opts) {
    if (typeof el === 'string') el = document.querySelector(el);
    if (!el) throw new Error('MineSpace: 容器不存在');
    opts = opts || {};

    var initLayout = normalizeLayout(opts.layout);
    var initYaw = num(opts.yaw != null ? opts.yaw : initLayout.canvas.yaw, 0);
    var S = {
      mode: opts.mode === 'preview' ? 'preview' : 'edit',
      canvasOnly: !!opts.canvasOnly,
      hostFullscreen: false,
      layout: initLayout,
      level: opts.level || initLayout.levels[0].id,
      alarms: (opts.alarms || []).map(normAlarm),
      previewAlarms: [],
      dismissedPreviewIds: {},
      previewCleared: false,
      sel: [],
      highlightedGroup: '',
      k: 1, tx: 0, ty: 0,
      yaw: ((initYaw % 360) + 360) % 360,
      cam: iso.makeCam(initYaw),
      nav: opts.mode === 'preview' ? 'pan' : 'select',
      tool: null,
      draft: null,
      cursor: null,
      cache: {},
      itemBounds: {},
      hist: [], hi: -1,
      clip: null,
      space: false,
      hover: false,
      simOpen: false,
      drawerId: null,
      op: null,
      dragType: null,
      raf: 0, rafO: 0, rafRot: 0, rotAnim: 0, pendingYaw: null, pendingPivot: null,
      timers: []
    };
    var readonly = !!opts.readonly;
    var canvasDrill = S.canvasOnly && !!opts.canvasDrill;
    var themes = ['sketch', 'dark', 'blueprint'];
    var theme = themes.indexOf(opts.theme) >= 0 ? opts.theme : initLayout.canvas.theme;
    if (themes.indexOf(theme) < 0) theme = 'sketch';
    var tabsId = uid('ms-lib');
    var gridId = tabsId + '-grid';
    var spaceRoots = [], spacesById = new Map(), activeSpace = null, spaceReady = false, spaceTileCache = null;
    var entrySpaceId = typeof opts.entrySpace === 'string' ? opts.entrySpace : '';
    var openEntrySpace = !!opts.openEntrySpace;
    var hasInitialAlarms = Array.isArray(opts.alarms) && opts.alarms.length > 0;
    var renderedSpaceTiles = null;
    var renderedSpaceModelKey = '';
    var spaceAlarmCache = null;
    var scenePaintOrder = [];

    function isDerivedMinefield() {
      return !!(activeSpace && activeSpace.depth === 0);
    }

    /* ---------------- DOM ---------------- */
    var root = document.createElement('div');
    root.className = 'ms-root';
    root.innerHTML =
      '<div class="ms-toolbar">' +
      '<div class="ms-title"><i></i><span data-ref="title"></span></div>' +
      (readonly ? '' : '<div class="ms-seg"><button class="ms-btn" data-act="mode-edit">编辑</button><button class="ms-btn" data-act="mode-preview">预览</button></div><span class="ms-sep"></span>') +
      '<span class="ms-edit-only" style="display:inline-flex;gap:6px;align-items:center">' +
      '<button class="ms-btn" data-act="undo" title="撤销 Ctrl+Z">↶ 撤销</button>' +
      '<button class="ms-btn" data-act="redo" title="重做 Ctrl+Shift+Z">↷ 重做</button><span class="ms-sep"></span>' +
      '<button class="ms-btn" data-act="rotate" title="旋转 90° (R)">⟳ 旋转</button>' +
      '<button class="ms-btn" data-act="dup" title="复制 Ctrl+D">⧉ 复制</button>' +
      '<button class="ms-btn danger" data-act="del" title="删除 Delete">✕ 删除</button><span class="ms-sep"></span>' +
      '<button class="ms-btn" data-act="import">导入</button>' +
      '<button class="ms-btn" data-act="export">导出</button>' +
      '<button class="ms-btn" data-act="demo">示例</button>' +
      '<button class="ms-btn danger" data-act="clear">清空</button>' +
      '</span>' +
      '<span class="ms-preview-only" style="display:inline-flex;gap:6px">' +
      '<button class="ms-btn" data-act="sim">报警模拟</button>' +
      '<button class="ms-btn" data-act="clear-alarms">清除报警</button>' +
      '</span>' +
      '<span class="ms-sp"></span>' +
      '<div class="ms-toolbar-actions">' +
      (!readonly && typeof opts.onSave === 'function' ? '<button type="button" class="ms-btn primary ms-edit-only" data-act="save" title="保存当前空间" aria-keyshortcuts="Control+S Meta+S">保存</button>' : '') +
      '<button class="ms-btn" data-act="theme" title="切换空间主题（应用于所有节点）">◐ 主题</button>' +
      '<button type="button" class="ms-btn" data-act="fullscreen" data-ref="fullscreen">全屏</button>' +
      (typeof opts.onClose === 'function' ? '<button type="button" class="ms-btn" data-act="close-editor" title="返回大屏画布">关闭</button>' : '') +
      '</div>' +
      '</div>' +
      '<div class="ms-body">' +
      '<div class="ms-left"><div class="ms-library-tabs" role="tablist" aria-label="编辑器侧栏" data-ref="libraryTabs">' +
      '<button type="button" id="' + tabsId + '-components" data-ref="componentsTab" role="tab" aria-selected="true" aria-controls="' + tabsId + '-components-pane">组件库</button>' +
      '<button type="button" id="' + tabsId + '-spaces" data-ref="spacesTab" role="tab" aria-selected="false" aria-controls="' + tabsId + '-spaces-pane" tabindex="-1">空间</button>' +
      '</div><div class="ms-library-pane" id="' + tabsId + '-components-pane" data-ref="componentsPane" role="tabpanel" aria-labelledby="' + tabsId + '-components">' +
      '<div class="ms-search"><input class="ms-input" data-ref="search" aria-label="搜索组件" placeholder="搜索组件…"></div>' +
      '<div class="ms-scroll" data-ref="lib"></div></div>' +
      '<div class="ms-scroll" id="' + tabsId + '-spaces-pane" data-ref="spacesPane" role="tabpanel" aria-labelledby="' + tabsId + '-spaces" tabindex="0" hidden></div></div>' +
      '<div class="ms-stage" data-ref="stage" tabindex="0">' +
      '<svg class="ms-svg" data-ref="svg" xmlns="http://www.w3.org/2000/svg">' +
      '<defs><pattern id="' + gridId + '" data-ref="gridPattern" patternUnits="userSpaceOnUse" width="5" height="5">' +
      '<path class="ms-grid-repeat-minor" d="M1 0V5 M2 0V5 M3 0V5 M4 0V5 M0 1H5 M0 2H5 M0 3H5 M0 4H5"/>' +
      '<path class="ms-grid-repeat-major" d="M0 0H5V5H0Z"/></pattern></defs>' +
      '<rect class="ms-edit-only" width="100%" height="100%" fill="url(#' + gridId + ')" pointer-events="none" aria-hidden="true"/>' +
      '<g data-ref="vp">' +
      '<g class="ms-preview-only" data-ref="grid"></g><g data-ref="spaceModels" aria-hidden="true"></g><g data-ref="under"></g><g data-ref="scene"></g><g data-ref="over"></g><g data-ref="edit"></g><g data-ref="spaceLinks"></g>' +
      '</g></svg>' +
      '<div class="ms-space-canvas-empty" data-ref="spaceEmpty" hidden>当前空间没有下级节点</div>' +
      '<nav class="ms-space-path" data-ref="spacePath" aria-label="空间路径" hidden></nav>' +
      '<div class="ms-alarm-bar" data-ref="alarmBar" aria-label="预警统计" hidden></div>' +
      '<div class="ms-levels" data-ref="levels"></div>' +
      '<div class="ms-hud ms-preview-only" data-ref="hud"></div>' +
      '<div class="ms-drawer ms-preview-only" data-ref="drawer"></div>' +
      '<div class="ms-sim ms-preview-only" data-ref="sim" style="display:none"></div>' +
      '<div class="ms-coord" data-ref="coord"></div>' +
      '<div class="ms-zoombar">' +
      '<div class="ms-zbar-grp" data-ref="navgrp">' +
      '<button class="ms-btn ms-edit-only" data-act="nav-select" title="选择/编辑模式 (V)">↖</button>' +
      '<button class="ms-btn" data-act="nav-pan" title="拖动画布模式（H 或按住鼠标右键拖动）">✋</button>' +
      '<button class="ms-btn" data-act="nav-rotate" title="旋转画布模式 (O)">⟳</button>' +
      '</div>' +
      '<div class="ms-zbar-grp">' +
      '<button class="ms-btn" data-act="rot-ccw" title="逆时针旋转 45° (Q)">↺</button>' +
      '<button class="ms-btn ms-compass" data-ref="compass" title="点击回正 0° · 按住左右拖拽自由旋转"><i></i><span>0°</span></button>' +
      '<button class="ms-btn" data-act="rot-cw" title="顺时针旋转 45° (E)">↻</button>' +
      '</div>' +
      '<div class="ms-zbar-grp">' +
      '<button class="ms-btn" data-act="zoom-in" title="放大">＋</button>' +
      '<button class="ms-btn" data-act="zoom-out" title="缩小">－</button>' +
      '<button class="ms-btn" data-act="fit" title="适配视图">⤢</button>' +
      '</div>' +
      '</div>' +
      '</div>' +
      '<div class="ms-right"><div class="ms-panel-h" data-ref="propTitle">属性</div><div class="ms-scroll" data-ref="props"></div></div>' +
      '</div>';
    el.innerHTML = '';
    el.appendChild(root);

    var R = {};
    root.querySelectorAll('[data-ref]').forEach(function (n) { R[n.getAttribute('data-ref')] = n; });

    /* ---------------- 基础访问 ---------------- */
    function items() { return S.layout.items; }
    function levels() { return S.layout.levels; }
    function curLevel() {
      var lvs = levels();
      for (var i = 0; i < lvs.length; i++) if (lvs[i].id === S.level) return lvs[i];
      return lvs[0];
    }
    function curItems() {
      var lid = S.level;
      return items().filter(function (it) { return (it.level || 'surface') === lid; });
    }
    function cv() { return S.layout.canvas; }
    function byId(id) {
      var a = items();
      for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i];
      return null;
    }
    function snap(v) { var s = num(cv().snap, 0); return s > 0 ? Math.round(v / s) * s : Math.round(v * 100) / 100; }
    function emit(name) {
      var fn = opts[name];
      if (typeof fn === 'function') {
        try { fn.apply(null, Array.prototype.slice.call(arguments, 1)); } catch (e) { console.error(e); }
      }
    }
    function toast(msg) {
      var t = document.createElement('div');
      t.className = 'ms-toast';
      t.setAttribute('role', 'status');
      t.textContent = msg;
      root.appendChild(t);
      setTimeout(function () { t.style.opacity = 0; }, 1400);
      setTimeout(function () { t.remove(); }, 1800);
    }
    function defOf(it) { return isPath(it) ? SH.pathMap[it.ptype] : SH.map[it.type]; }
    function zoneable(it) { var d = defOf(it); return !!(d && (d.zone || it.zoneId)); }

    /* ---------------- 风险计算 ---------------- */
    function alarmsOf(zoneId) {
      if (S.mode !== 'preview' || !zoneId) return [];
      return currentAlarms().filter(function (a) { return a.zoneId === zoneId; });
    }
    function riskOf(it, canvas) {
      canvas = canvas || cv();
      var lv = 0, al = alarmsOf(it.zoneId), alarmCount = al.length;
      al.forEach(function (a) { if (!lv || a.level < lv) lv = a.level; });
      var alarmLv = lv;
      // Structure-generated regions aggregate alerts from all of their descendants.
      if (S.mode === 'preview' && it.structureNodeId && canvas.scenePreset !== 'first-district') {
        var summary = getSpaceAlarmSummary(it.structureNodeId);
        if (summary && summary.count) {
          alarmCount += summary.count;
          if (!alarmLv || summary.worst < alarmLv) alarmLv = summary.worst;
          if (!lv || summary.worst < lv) lv = summary.worst;
        }
      }
      if (canvas.showBaseRisk && it.baseRisk && (!lv || (canvas.scenePreset !== 'first-district' && it.baseRisk < lv))) lv = +it.baseRisk;
      return { lv: lv, alarm: alarmLv, count: alarmCount };
    }
    function zones(levelId) {
      var map = Object.create(null), list = [];
      var src = levelId ? items().filter(function (it) { return (it.level || 'surface') === levelId; }) : items();
      src.forEach(function (it) {
        if (!it.zoneId) return;
        var z = map[it.zoneId];
        if (!z) { z = map[it.zoneId] = { zoneId: it.zoneId, name: it.name, level: it.level || 'surface', items: [], base: 0 }; list.push(z); }
        if (it.name && it.sceneRole === 'district-zone') {
          z.name = it.name;
          z.hasDistrictBoundary = true;
        } else if (!z.hasDistrictBoundary && it.name && ((isPath(it) && it.ptype === 'area') || (defOf(it) && defOf(it).isRegion))) {
          z.name = it.name;
        }
        z.items.push(it);
        if (it.baseRisk && (!z.base || it.baseRisk < z.base)) z.base = +it.baseRisk;
      });
      list.forEach(function (z) {
        z.alarms = alarmsOf(z.zoneId);
        var lv = 0;
        z.alarms.forEach(function (a) { if (!lv || a.level < lv) lv = a.level; });
        z.alarmLv = lv;
        if (cv().showBaseRisk && z.base && (!lv || z.base < lv)) lv = z.base;
        z.lv = lv;
      });
      return list;
    }
    function levelName(lid) {
      var lvs = levels();
      for (var i = 0; i < lvs.length; i++) if (lvs[i].id === lid) return lvs[i].name + (lvs[i].elev ? ' (' + lvs[i].elev + ')' : '');
      return lid || '地表层';
    }
    function renderLevels() {
      if (!R.levels) return;
      var html = '';
      levels().forEach(function (lv) {
        var zs = zones(lv.id), worst = 0, acnt = 0;
        zs.forEach(function (z) {
          if (z.lv && (!worst || z.lv < worst)) worst = z.lv;
          acnt += z.alarms.length;
        });
        var dotCol = worst ? RISK[worst].color : '#10b981';
        html += '<button class="ms-lv-btn' + (lv.id === S.level ? ' on' : '') + '" data-lv="' + esc(lv.id) + '" title="切换至 ' + esc(lv.name) + '">' +
          '<i class="ms-lv-dot" style="background:' + dotCol + '"></i>' +
          '<span>' + esc(lv.name) + '</span>' +
          (lv.elev ? '<small>' + esc(lv.elev) + '</small>' : '') +
          (acnt ? '<span class="ms-lv-cnt" style="background:' + RISK[worst || 1].color + '">' + acnt + '</span>' : '') +
          '</button>';
      });
      if (S.mode === 'edit') {
        html += '<button class="ms-lv-add" data-act="level-add" title="新增井下水平层">＋ 新增水平</button>';
      }
      R.levels.innerHTML = html;
    }
    function setLevel(id, noFit) {
      var lvs = levels(), found = null;
      for (var i = 0; i < lvs.length; i++) if (lvs[i].id === id) { found = lvs[i]; break; }
      if (!found) found = lvs[0];
      var changed = S.level !== found.id;
      S.level = found.id;
      S.sel = [];
      setTool(null);
      closeDrawer();
      renderLevels();
      renderScene();
      renderProps();
      renderHud();
      renderSim();
      if (changed && !noFit) requestAnimationFrame(function () { fit(true); });
      if (changed) emit('onLevelChange', found.id, clone(found));
    }

    /* ---------------- 视图 ---------------- */
    function stageSize() { var r = R.stage.getBoundingClientRect(); return { w: r.width || 800, h: r.height || 600, l: r.left, t: r.top }; }
    function viewCenter() {
      var s = stageSize();
      var offL = S.mode === 'preview' && !S.canvasOnly && !activeSpace && s.w > 900 ? 320 : 0;
      return [offL + (s.w - offL) / 2, s.h / 2];
    }
    function setView(k, tx, ty) {
      S.k = clamp(k, 0.08, 8);
      S.tx = tx; S.ty = ty;
      R.vp.setAttribute('transform', 'translate(' + fx(S.tx) + ',' + fx(S.ty) + ') scale(' + S.k.toFixed(4) + ')');
      updateGridPattern();
      scheduleOverlay();
    }
    function toLocal(e) { var s = stageSize(); return [(e.clientX - s.l - S.tx) / S.k, (e.clientY - s.t - S.ty) / S.k]; }
    function toWorld(e) { var p = toLocal(e); return iso.unproj(p[0], p[1], S.cam); }
    function groundBounds() {
      var c = cv(), b = null;
      [[0, 0], [c.cols, 0], [c.cols, c.rows], [0, c.rows]].forEach(function (p) {
        var s = iso.proj(p[0], p[1], 0, S.cam);
        b = unionB(b, { x0: s[0], y0: s[1], x1: s[0], y1: s[1] });
      });
      return b;
    }
    function contentBounds() {
      var b = null;
      for (var id in S.itemBounds) b = unionB(b, S.itemBounds[id]);
      spaceTiles().forEach(function (tile) {
        if (tile.model) b = unionB(b, tile.model.bounds);
        tile.points.forEach(function (p) { b = unionB(b, { x0: p[0], y0: p[1], x1: p[0], y1: p[1] }); });
      });
      return b || groundBounds();
    }
    function fitBounds(b, padPx, animate) {
      var s = stageSize();
      var pad = typeof padPx === 'object' && padPx !== null
        ? { t: num(padPx.t, 40), r: num(padPx.r, 40), b: num(padPx.b, 40), l: num(padPx.l, 40) }
        : { t: num(padPx, 40), r: num(padPx, 40), b: num(padPx, 40), l: num(padPx, 40) };
      var bw = Math.max(40, b.x1 - b.x0), bh = Math.max(40, b.y1 - b.y0);
      var offL = S.mode === 'preview' && !S.canvasOnly && !activeSpace && s.w > 900 ? 320 : 0;
      var availW = Math.max(20, s.w - offL - pad.l - pad.r);
      var availH = Math.max(20, s.h - pad.t - pad.b);
      var k = clamp(Math.min(availW / bw, availH / bh), 0.08, 8);
      var cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
      var tx = offL + pad.l + availW / 2 - cx * k, ty = pad.t + availH / 2 - cy * k;
      if (animate) animateView(k, tx, ty); else setView(k, tx, ty);
    }
    function fit(animate) {
      if (S.canvasOnly) {
        var hasModelTag = !!activeSpace && spaceTiles().some(function (tile) { return !!tile.model; });
        fitBounds(contentBounds(), { t: 4, r: 4, b: hasModelTag ? 36 : 4, l: 4 }, animate);
        return;
      }
      fitBounds(contentBounds(), 50, animate);
    }
    function animateView(k, tx, ty) {
      var k0 = S.k, x0 = S.tx, y0 = S.ty, t0 = performance.now(), D = 450;
      function step(now) {
        var t = clamp((now - t0) / D, 0, 1), e = 1 - Math.pow(1 - t, 3);
        setView(k0 + (k - k0) * e, x0 + (tx - x0) * e, y0 + (ty - y0) * e);
        if (t < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    }
    function zoomAt(f, mx, my) {
      var k2 = clamp(S.k * f, 0.08, 8);
      setView(k2, mx - ((mx - S.tx) * k2) / S.k, my - ((my - S.ty) * k2) / S.k);
    }
    function updateNavUI() {
      if (R.compass) {
        var deg = Math.round(S.yaw) % 360;
        var sp = R.compass.querySelector('span');
        var ic = R.compass.querySelector('i');
        if (sp) sp.textContent = deg + '°';
        if (ic) ic.style.transform = 'rotate(' + deg + 'deg)';
      }
      var eff = S.space ? 'pan' : S.nav;
      R.stage.classList.toggle('pan', !canvasDrill && eff === 'pan' && !S.tool);
      R.stage.classList.toggle('rot', !canvasDrill && eff === 'rotate' && !S.tool);
      root.querySelectorAll('[data-act="nav-select"]').forEach(function (b) { b.classList.toggle('on', S.nav === 'select' && !S.tool); });
      root.querySelectorAll('[data-act="nav-pan"]').forEach(function (b) { b.classList.toggle('on', S.nav === 'pan' && !S.tool); });
      root.querySelectorAll('[data-act="nav-rotate"]').forEach(function (b) { b.classList.toggle('on', S.nav === 'rotate' && !S.tool); });
    }
    function setNavMode(m) {
      if (S.mode === 'preview' && m === 'select') m = 'pan';
      if (m !== 'select' && m !== 'pan' && m !== 'rotate') m = S.mode === 'preview' ? 'pan' : 'select';
      S.nav = m;
      if (m !== 'select' && S.tool) setTool(null);
      updateNavUI();
      updateToolbar();
    }
    function applyYaw(deg, pivotInfo) {
      var ny = (((deg || 0) % 360) + 360) % 360;
      var pv = pivotInfo;
      if (pv === true) {
        var vc = viewCenter();
        pv = { scx: vc[0], scy: vc[1], world: iso.unproj((vc[0] - S.tx) / S.k, (vc[1] - S.ty) / S.k, S.cam) };
      }
      S.yaw = ny;
      S.cam = iso.makeCam(ny);
      cv().yaw = Math.round(ny * 10) / 10;
      if (pv && pv.world) {
        var p2 = iso.proj(pv.world[0], pv.world[1], 0, S.cam);
        S.tx = pv.scx - p2[0] * S.k;
        S.ty = pv.scy - p2[1] * S.k;
        R.vp.setAttribute('transform', 'translate(' + fx(S.tx) + ',' + fx(S.ty) + ') scale(' + S.k.toFixed(4) + ')');
      }
      S.cache = {};
      renderGrid();
      renderScene();
      updateNavUI();
      emit('onRotate', S.yaw);
    }
    function scheduleYaw(deg, pivotInfo) {
      S.pendingYaw = deg;
      S.pendingPivot = pivotInfo;
      if (S.rafRot) return;
      S.rafRot = requestAnimationFrame(function () {
        S.rafRot = 0;
        if (S.pendingYaw != null) {
          applyYaw(S.pendingYaw, S.pendingPivot);
          S.pendingYaw = null;
        }
      });
    }
    function setRotation(deg, animate, doCommit) {
      if (S.rotAnim) { cancelAnimationFrame(S.rotAnim); S.rotAnim = 0; }
      var target = (((deg || 0) % 360) + 360) % 360;
      var vc = viewCenter();
      var pv = { scx: vc[0], scy: vc[1], world: iso.unproj((vc[0] - S.tx) / S.k, (vc[1] - S.ty) / S.k, S.cam) };
      var done = function () {
        if (!S.sel.length && S.mode === 'edit') renderProps();
        if (doCommit && S.mode === 'edit') commit();
      };
      if (!animate) { applyYaw(target, pv); done(); return; }
      var start = S.yaw;
      var diff = ((target - start + 540) % 360) - 180;
      if (Math.abs(diff) < 0.05) { applyYaw(target, pv); done(); return; }
      var t0 = performance.now(), D = 320;
      function step(now) {
        var t = clamp((now - t0) / D, 0, 1), e = 1 - Math.pow(1 - t, 3);
        applyYaw(start + diff * e, pv);
        if (t < 1) S.rotAnim = requestAnimationFrame(step);
        else { S.rotAnim = 0; done(); }
      }
      S.rotAnim = requestAnimationFrame(step);
    }
    function rotateView(deltaDeg, animate, doCommit) {
      setRotation(S.yaw + deltaDeg, animate !== false, doCommit);
    }

    /* ---------------- 渲染 ---------------- */
    function keyOf(it) {
      var yk = Math.round(S.yaw * 10);
      return isPath(it)
        ? 'p|' + yk + '|' + it.ptype + '|' + JSON.stringify(it.pts) + '|' + it.width + '|' + it.h + '|' + it.h2
        : 's|' + yk + '|' + it.type + '|' + it.x + '|' + it.y + '|' + it.w + '|' + it.d + '|' + it.h + '|' + it.rot;
    }
    function piecesOf(it) {
      var k = keyOf(it), c = S.cache[it.id];
      if (c && c.key === k) return c.pieces;
      var p = isPath(it) ? pathPieces(it, S.cam) : shapePieces(it, S.cam);
      S.cache[it.id] = { key: k, pieces: p };
      return p;
    }

    function updateGridPattern() {
      var step = S.k * T < 6 ? 5 : 1;
      var u = iso.proj(step, 0, 0, S.cam), v = iso.proj(0, step, 0, S.cam);
      // The tile stays anchored to world coordinates while its fill covers the viewport.
      R.gridPattern.setAttribute('patternTransform', 'matrix(' + [
        u[0] * S.k, u[1] * S.k, v[0] * S.k, v[1] * S.k, S.tx, S.ty
      ].join(' ') + ')');
      R.gridPattern.style.setProperty('--ms-grid-repeat-width', 1 / (T * S.k * step));
    }

    function renderGrid() {
      if (S.canvasOnly) return;
      updateGridPattern();
      var c = cv(), d1 = '', d2 = '', i, a, b;
      for (i = 0; i <= c.cols; i++) {
        a = iso.proj(i, 0, 0, S.cam); b = iso.proj(i, c.rows, 0, S.cam);
        var s = 'M' + fx(a[0]) + ' ' + fx(a[1]) + 'L' + fx(b[0]) + ' ' + fx(b[1]);
        if (i % 5 === 0) d2 += s; else d1 += s;
      }
      for (i = 0; i <= c.rows; i++) {
        a = iso.proj(0, i, 0, S.cam); b = iso.proj(c.cols, i, 0, S.cam);
        var s2 = 'M' + fx(a[0]) + ' ' + fx(a[1]) + 'L' + fx(b[0]) + ' ' + fx(b[1]);
        if (i % 5 === 0) d2 += s2; else d1 += s2;
      }
      var g = [[0, 0], [c.cols, 0], [c.cols, c.rows], [0, c.rows]].map(function (p) { var s = iso.proj(p[0], p[1], 0, S.cam); return fx(s[0]) + ',' + fx(s[1]); }).join(' ');
      var lbl = '';
      for (i = 0; i <= c.cols; i += 10) { a = iso.proj(i, -1.2, 0, S.cam); lbl += '<text class="ms-axis-t" x="' + fx(a[0]) + '" y="' + fx(a[1]) + '" text-anchor="middle">' + i + '</text>'; }
      for (i = 10; i <= c.rows; i += 10) { a = iso.proj(-1.2, i, 0, S.cam); lbl += '<text class="ms-axis-t" x="' + fx(a[0]) + '" y="' + fx(a[1]) + '" text-anchor="middle">' + i + '</text>'; }
      R.grid.innerHTML = '<polygon class="ms-ground" points="' + g + '"/><path class="ms-grid" d="' + d1 + '"/><path class="ms-grid major" d="' + d2 + '"/>' + lbl;
    }

    function canDrillItem(item) {
      return S.mode === 'preview' && (!S.canvasOnly || canvasDrill) && item && spacesById.has(item.structureNodeId);
    }

    function renderScene() {
      var all = [], idx = {};
      S.itemBounds = {};
      curItems().forEach(function (it, i) {
        idx[it.id] = i;
        piecesOf(it).forEach(function (p) {
          all.push(p);
          S.itemBounds[it.id] = unionB(S.itemBounds[it.id], p.bounds);
        });
      });
      var html = '';
      var rendered = orderedPieces(all, idx, S.cam, sceneLayerOrder(S.layout, S.level));
      scenePaintOrder = componentPaintOrder(rendered);
      rendered.forEach(function (p) {
        var item = byId(p.id);
        var drill = canDrillItem(item);
        var labelLink = drill && cv().scenePreset === 'first-district' && cv().showLabels && item.showLabel && item.name;
        html += '<g class="ms-item" data-id="' + p.id + '"' + (drill ? ' data-space="' + esc(item.structureNodeId) + '"' : '') +
          (drill && !labelLink ? ' role="button" tabindex="0" aria-label="进入 ' + esc(item.name) + '"' : '') + '>' + p.html + '</g>';
      });
      R.scene.innerHTML = html;
      applyClasses();
      renderOverlay();
      renderLevels();
    }

    function itemClass(it, canvas) {
      var c = 'ms-item', d = defOf(it);
      if (isPath(it)) c += ' p-' + it.ptype;
      else if (d && d.tint) c += ' tint-' + d.tint;
      if (/^district-(ground|strata|panel|zone|lane|point|vehicle)$/.test(it.sceneRole)) c += ' ' + it.sceneRole;
      if (d && d.isRegion) c += ' is-region';
      if (zoneable(it)) c += ' zoneable';
      var r = riskOf(it, canvas);
      if (r.lv) c += ' risk-' + r.lv;
      if (r.alarm) c += ' alarm';
      if (!canvas && S.sel.indexOf(it.id) >= 0 && S.mode === 'edit') c += ' sel';
      return { cls: c, risk: r };
    }
    function applyClasses() {
      if (S.highlightedGroup && (S.mode !== 'edit' || !S.sel.some(function (id) { return inGroup(byId(id), S.highlightedGroup); }))) {
        S.highlightedGroup = '';
      }
      var nodes = R.scene.children;
      for (var i = 0; i < nodes.length; i++) {
        var g = nodes[i], it = byId(g.getAttribute('data-id'));
        if (!it) continue;
        var ic = itemClass(it);
        var groupClass = S.highlightedGroup ? (inGroup(it, S.highlightedGroup) ? ' group-highlight' : ' group-muted') : '';
        g.setAttribute('class', ic.cls + groupClass);
        // Custom colors win during editing; active preview alerts retain their risk color.
        if (cv().scenePreset === 'first-district' && ic.risk.alarm) g.style.setProperty('--c', RISK[ic.risk.alarm].color);
        else if (it.color && !ic.risk.alarm) g.style.setProperty('--c', it.color);
        else g.style.removeProperty('--c');
      }
      root.style.setProperty('--ms-glow', num(cv().glow, 1));
      root.classList.toggle('no-hidden', !cv().showHidden);
      root.classList.toggle('no-labels', !cv().showLabels);
    }

    function scheduleRender() {
      if (S.raf) return;
      S.raf = requestAnimationFrame(function () { S.raf = 0; renderScene(); });
    }
    function scheduleOverlay() {
      if (S.rafO) return;
      S.rafO = requestAnimationFrame(function () { S.rafO = 0; renderOverlay(); });
    }

    // 标签 / 告警波纹 / 预警气泡引线 / 编辑手柄
    function renderOverlay() {
      renderSpaceLinks();
      var k = S.k, inv = 1 / k, under = '', over = '', isSketch = cv().theme === 'sketch';
      var calloutDone = {}, cItems = curItems();
      cItems.forEach(function (it) {
        var b = S.itemBounds[it.id];
        if (!b) return;
        var r = riskOf(it), col = r.lv ? RISK[r.lv].color : null;
        if (!col && it.sceneRole === 'district-point' && /^#[0-9a-f]{6}$/i.test(it.color)) col = it.color;
        var gx, gy, ax, ay, rr = 2;
        if (isPath(it)) {
          if (it.ptype === 'area') {
            var cx = 0, cy = 0, n = it.pts.length;
            it.pts.forEach(function (p) { cx += p[0]; cy += p[1]; });
            cx /= n; cy /= n;
            var sc = iso.proj(cx + (it.lx || 0), cy + (it.ly || 0), 0, S.cam);
            gx = sc[0]; gy = sc[1]; ax = sc[0]; ay = sc[1];
            var bb = pathBox(it.pts, 0);
            rr = Math.max(bb.x1 - bb.x0, bb.y1 - bb.y0) * 0.35;
          } else {
            var m = midOf(it.pts), zz = it.ptype === 'belt' ? (num(it.h, 0) + num(it.h2, it.h)) / 2 + 1 : num(it.h, 0);
            var sp = iso.proj(m[0], m[1], zz, S.cam), sg = iso.proj(m[0], m[1], 0, S.cam);
            ax = sp[0]; ay = sp[1]; gx = sg[0]; gy = sg[1];
          }
        } else {
          var f = fpOf(it), c = iso.proj(f.x0 + f.fw / 2 + (it.lx || 0), f.y0 + f.fd / 2 + (it.ly || 0), 0, S.cam);
          gx = c[0]; gy = c[1];
          ax = isSketch ? c[0] : (b.x0 + b.x1) / 2;
          ay = isSketch ? c[1] + 10 : b.y0;
          rr = Math.max(f.fw, f.fd) * 0.62;
        }
        if (r.alarm && !isSketch && cv().scenePreset !== 'first-district') {
          var rx = rr * 1.22 * T, ry = rr * 0.707 * T;
          under += '<g data-id="' + it.id + '" style="--rc:' + RISK[r.alarm].color + '"><ellipse class="ms-ripple" cx="' + fx(gx) + '" cy="' + fx(gy) + '" rx="' + fx(rx) + '" ry="' + fx(ry) + '"/><ellipse class="ms-ripple d2" cx="' + fx(gx) + '" cy="' + fx(gy) + '" rx="' + fx(rx) + '" ry="' + fx(ry) + '"/></g>';
        }
        // 区域名称白底标签牌（贴合参考图“火工品仓库 / 一号井 / 办公楼 / 堆存区 / 维修场 / 大门”）
        if (it.showLabel && it.name) {
          var txt = it.name, tw = textW(txt) * (isSketch ? 1.18 : 1) + (isSketch ? 24 : 16);
          var th = isSketch ? 26 : 18, lift = isSketch ? 0 : 26;
          var link = cv().scenePreset === 'first-district' && cv().showLabels && canDrillItem(it);
          var cls = 'ms-label' + (isSketch ? ' zone' : '') + (r.lv ? '' : ' normal') + (link ? ' is-drill' : '');
          if (link) tw += 14;
          over += '<g data-id="' + it.id + '"><g class="' + cls + '"' + (link ? ' data-space="' + esc(it.structureNodeId) + '" role="button" tabindex="0" aria-label="进入 ' + esc(it.name) + '"' : '') + ' style="' + (col ? '--lc:' + col : '') + '" transform="translate(' + fx(ax) + ',' + fx(ay) + ') scale(' + inv.toFixed(4) + ')">' +
            (isSketch ? '' : '<line x1="0" y1="0" x2="0" y2="' + -(lift - 9) + '"/>') +
            '<rect x="' + fx(-tw / 2) + '" y="' + -(lift + th / 2) + '" width="' + fx(tw) + '" height="' + th + '" rx="' + (isSketch ? 5 : 3) + '"/>' +
            '<text x="' + (link ? -5 : 0) + '" y="' + -lift + '">' + esc(txt) + '</text>' +
            (link ? '<path class="ms-label-arrow" d="M' + fx(tw / 2 - 13) + ' ' + (-lift - 3) + 'l3 3-3 3"/>' : '') +
            (!isSketch && r.count ? '<g class="ms-badge" style="--rc:' + RISK[r.alarm].color + '"><circle cx="' + fx(tw / 2) + '" cy="' + -(lift + th / 2) + '" r="8"/><text x="' + fx(tw / 2) + '" y="' + -(lift + th / 2) + '">' + (r.count > 99 ? '99+' : r.count) + '</text></g>' : '') +
            '</g></g>';
        }
        // 顶部彩色预警引线气泡（贴合参考图“⚠ 重大预警 2 / 较大预警 1 / 一般预警 3”）
        if (r.alarm && it.zoneId && !calloutDone[it.zoneId]) {
          // 优先锚定在该区域的主建筑（非区域底板）上
          var zoneItems = cItems.filter(function (x) { return x.zoneId === it.zoneId; });
          var anchor = zoneItems.filter(function (x) { var dx = defOf(x); return !isPath(x) && !(dx && dx.isRegion) && x.type !== 'zone' && x.type !== 'camera'; })[0] || it;
          var ab = S.itemBounds[anchor.id] || b;
          calloutDone[it.zoneId] = 1;
          var dotX = (ab.x0 + ab.x1) / 2 + (anchor.cxOff || 0);
          var dotY = ab.y0 + (ab.y1 - ab.y0) * 0.28 + (anchor.cyOff || 0);
          var dir = anchor.cDir || (dotX > 0 ? 1 : -1);
          var dx = dir * 24, dy = -44;
          var wtxt = RISK[r.alarm].warn + ' ' + r.count;
          var bw = textW(wtxt) * 1.1 + 38, bh = 26;
          var bx = dx + (dir > 0 ? -16 : -bw + 16), by = dy - bh;
          var rc = RISK[r.alarm].color;
          var triX = bx + 15, triY = by + bh / 2;
          over += '<g class="ms-callout" data-id="' + anchor.id + '" data-callout="' + esc(it.zoneId) + '" style="--rc:' + rc + '" transform="translate(' + fx(dotX) + ',' + fx(dotY) + ') scale(' + inv.toFixed(4) + ')">' +
            '<line x1="0" y1="0" x2="' + fx(dx) + '" y2="' + fx(dy) + '"/>' +
            '<circle cx="0" cy="0" r="4"/>' +
            '<rect x="' + fx(bx) + '" y="' + fx(by) + '" width="' + fx(bw) + '" height="' + bh + '" rx="5"/>' +
            '<path d="M ' + fx(triX) + ' ' + fx(triY - 6.5) + ' L ' + fx(triX + 7) + ' ' + fx(triY + 5.5) + ' L ' + fx(triX - 7) + ' ' + fx(triY + 5.5) + ' Z"/>' +
            '<rect x="' + fx(triX - 0.9) + '" y="' + fx(triY - 2.8) + '" width="1.8" height="4.2" fill="' + rc + '"/>' +
            '<rect x="' + fx(triX - 0.9) + '" y="' + fx(triY + 2.4) + '" width="1.8" height="1.8" fill="' + rc + '"/>' +
            '<text x="' + fx(bx + 24 + (bw - 26) / 2) + '" y="' + fx(by + bh / 2 + 0.5) + '">' + esc(wtxt) + '</text>' +
            '</g>';
        }
      });
      R.under.innerHTML = under;
      R.over.innerHTML = over;
      renderEdit();
    }

    function diamond(x0, y0, x1, y1) {
      return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(function (p) { var s = iso.proj(p[0], p[1], 0, S.cam); return fx(s[0]) + ',' + fx(s[1]); }).join(' ');
    }
    function renderEdit() {
      var html = '', inv = 1 / S.k, hr = 5 * inv;
      if (S.mode === 'edit') {
        S.sel.forEach(function (id) {
          var it = byId(id);
          if (!it) return;
          if (isPath(it)) {
            var b = S.itemBounds[id];
            if (b && S.sel.length > 1) html += '<g data-id="' + id + '"><rect class="ms-sel-box" x="' + fx(b.x0 - 4) + '" y="' + fx(b.y0 - 4) + '" width="' + fx(b.x1 - b.x0 + 8) + '" height="' + fx(b.y1 - b.y0 + 8) + '"/></g>';
          } else {
            var f = fpOf(it);
            html += '<g data-id="' + id + '"><polygon class="ms-sel-box" points="' + diamond(f.x0, f.y0, f.x1, f.y1) + '"/></g>';
          }
        });
        if (S.sel.length === 1 && !S.tool) {
          var it = byId(S.sel[0]);
          if (it && isPath(it)) {
            var pts = it.pts, closed = it.ptype === 'area', n = pts.length;
            for (var i = 0; i < n - (closed ? 0 : 1); i++) {
              var a = pts[i], c = pts[(i + 1) % n], m = iso.proj((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, 0, S.cam);
              html += '<circle class="ms-handle mid" data-h="m" data-i="' + i + '" cx="' + fx(m[0]) + '" cy="' + fx(m[1]) + '" r="' + fx(hr * 0.8) + '"><title>拖拽插入顶点</title></circle>';
            }
            pts.forEach(function (p, i) {
              var s = iso.proj(p[0], p[1], 0, S.cam);
              html += '<circle class="ms-handle" data-h="v" data-i="' + i + '" cx="' + fx(s[0]) + '" cy="' + fx(s[1]) + '" r="' + fx(hr) + '"><title>拖拽移动 · 双击删除</title></circle>';
            });
          } else if (it) {
            var f2 = fpOf(it), s2 = iso.proj(f2.x1, f2.y1, 0, S.cam);
            html += '<g data-id="' + it.id + '"><circle class="ms-handle rs" data-h="rs" cx="' + fx(s2[0]) + '" cy="' + fx(s2[1]) + '" r="' + fx(hr) + '"><title>拖拽调整占地尺寸</title></circle></g>';
          }
        }
        // 放置预览
        if (S.cursor && (S.dragType || (S.tool && S.tool.kind === 'shape'))) {
          var type = S.dragType ? S.dragType.type : S.tool.type, D = SH.map[type];
          if (D) {
            var x = snap(S.cursor[0] - D.w / 2), y = snap(S.cursor[1] - D.d / 2);
            html += '<polygon class="ms-ghost-fp" points="' + diamond(x, y, x + D.w, y + D.d) + '"/>';
          }
        }
        // 折线绘制中
        if (S.draft && S.draft.length) {
          var dp = S.draft.slice();
          if (S.cursor) dp.push([snap(S.cursor[0]), snap(S.cursor[1])]);
          if (S.tool && S.tool.ptype === 'area' && dp.length > 2) dp.push(dp[0]);
          html += '<path class="ms-draft" d="' + dp.map(function (p, i) { var s = iso.proj(p[0], p[1], 0, S.cam); return (i ? 'L' : 'M') + fx(s[0]) + ' ' + fx(s[1]); }).join('') + '"/>';
          S.draft.forEach(function (p) { var s = iso.proj(p[0], p[1], 0, S.cam); html += '<circle class="ms-draft-pt" cx="' + fx(s[0]) + '" cy="' + fx(s[1]) + '" r="' + fx(3 * inv) + '"/>'; });
        }
        if (S.op && S.op.type === 'marquee' && S.op.cur) {
          var a0 = S.op.start, a1 = S.op.cur;
          html += '<rect class="ms-marquee" x="' + fx(Math.min(a0[0], a1[0])) + '" y="' + fx(Math.min(a0[1], a1[1])) + '" width="' + fx(Math.abs(a1[0] - a0[0])) + '" height="' + fx(Math.abs(a1[1] - a0[1])) + '"/>';
        }
      }
      R.edit.innerHTML = html;
    }

    /* ---------------- 历史记录 ---------------- */
    function snapshot() {
      return JSON.stringify(Object.assign({}, S.layout, { canvas: Object.assign({}, cv(), { theme: undefined }) }));
    }
    function layoutSpaceId() { return spaceReady ? (activeSpace ? activeSpace.id : '') : undefined; }
    function commit(silent, metadataOnly) {
      var s = snapshot();
      if (S.hist[S.hi] === s) return;
      S.hist = S.hist.slice(0, S.hi + 1);
      S.hist.push(s);
      if (S.hist.length > 100) S.hist.shift();
      S.hi = S.hist.length - 1;
      updateToolbar();
      if (!silent) {
        if (!metadataOnly) {
          invalidateSpaceAlarmCache();
          renderSpaceNavigation();
          renderAlarmBar();
        }
        emit('onChange', getLayout(), layoutSpaceId());
      }
    }
    function saveLayout() {
      if (readonly || S.mode !== 'edit' || typeof opts.onSave !== 'function') return;
      try {
        var draftGroup = R.props.querySelector('[name="groupName"]');
        if (draftGroup) saveGroupField(draftGroup);
        opts.onSave(getLayout(), layoutSpaceId());
        toast('当前空间已保存');
      } catch (e) {
        console.error(e);
        toast('保存失败，请检查浏览器存储后重试');
      }
    }
    function restore(i) {
      if (i < 0 || i >= S.hist.length) return;
      S.hi = i;
      S.layout = normalizeLayout(JSON.parse(S.hist[i]));
      S.yaw = (((num(cv().yaw, 0) % 360) + 360) % 360);
      S.cam = iso.makeCam(S.yaw);
      S.cache = {};
      if (!levels().some(function (l) { return l.id === S.level; })) S.level = levels()[0].id;
      S.sel = S.sel.filter(byId);
      applyTheme();
      renderGrid();
      renderScene();
      renderProps();
      updateNavUI();
      updateToolbar();
      emit('onChange', getLayout(), layoutSpaceId());
    }
    function undo() { restore(S.hi - 1); }
    function redo() { restore(S.hi + 1); }

    /* ---------------- 编辑操作 ---------------- */
    function nextZoneId() {
      var used = {}, n = 1;
      items().forEach(function (it) { if (it.zoneId) used[it.zoneId] = 1; });
      while (used['ZONE-' + (n < 10 ? '00' : n < 100 ? '0' : '') + n]) n++;
      return 'ZONE-' + (n < 10 ? '00' : n < 100 ? '0' : '') + n;
    }
    function addShape(type, cx, cy) {
      if (isRegionLibraryType(type)) { toast(REGION_PLACEMENT_HINT); return null; }
      if (isDerivedMinefield()) { toast('井田页面由下属层级自动汇总，不支持新增组件'); return null; }
      var D = SH.map[type];
      if (!D) return null;
      var it = {
        id: uid('s'), type: type, name: D.name, level: S.level,
        x: snap(cx - D.w / 2), y: snap(cy - D.d / 2), w: D.w, d: D.d, h: D.h, rot: 0,
        zoneId: D.zone && type !== 'camera' ? nextZoneId() : '', baseRisk: 0,
        showLabel: true, sensors: '', owner: '', phone: '', note: ''
      };
      items().push(it);
      S.sel = [it.id];
      renderScene(); renderProps(); commit();
      return it;
    }
    function addPath(ptype, pts) {
      if (isDerivedMinefield()) { toast('井田页面由下属层级自动汇总，不支持新增组件'); return null; }
      var P = SH.pathMap[ptype];
      var clean = [];
      pts.forEach(function (p) { var l = clean[clean.length - 1]; if (!l || Math.hypot(l[0] - p[0], l[1] - p[1]) > 1e-6) clean.push(p); });
      if (clean.length < (P.closed ? 3 : 2)) { toast(P.closed ? '多边形至少需要 3 个点' : '至少需要 2 个点'); return null; }
      var it = { id: uid('p'), kind: 'path', ptype: ptype, name: P.name, level: S.level, pts: clean, width: P.width, h: P.h, zoneId: P.zone ? nextZoneId() : '', baseRisk: 0, showLabel: true, sensors: '', owner: '', phone: '', note: '' };
      if (ptype === 'belt') it.h2 = P.h2;
      items().push(it);
      S.sel = [it.id];
      renderScene(); renderProps(); commit();
      return it;
    }
    function delSel() {
      if (readonly || S.mode !== 'edit' || !S.sel.length) return;
      var locked = S.sel.filter(function (id) { return isStructureComponent(byId(id)); });
      if (locked.length === S.sel.length) { toast('空间树生成的组件不可删除'); return; }
      var selected = new Set(S.sel);
      S.layout.items = items().filter(function (it) { return !selected.has(it.id) || isStructureComponent(it); });
      S.sel = locked;
      renderScene(); renderProps(); commit();
      if (locked.length) toast('已保留 ' + locked.length + ' 个空间树组件');
    }
    function moveItem(it, dx, dy) {
      if (isPath(it)) it.pts = it.pts.map(function (p) { return [fx2(p[0] + dx), fx2(p[1] + dy)]; });
      else { it.x = fx2(it.x + dx); it.y = fx2(it.y + dy); }
    }
    function fx2(v) { return Math.round(v * 100) / 100; }
    function rotateSel() {
      if (!S.sel.length) return;
      S.sel.forEach(function (id) {
        var it = byId(id);
        if (!it) return;
        if (isPath(it)) {
          var b = pathBox(it.pts, 0), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
          it.pts = it.pts.map(function (p) { return [snap(cx - (p[1] - cy)), snap(cy + (p[0] - cx))]; });
        } else {
          var f = fpOf(it), ccx = f.x0 + f.fw / 2, ccy = f.y0 + f.fd / 2;
          it.rot = ((it.rot || 0) + 90) % 360;
          var f2 = fpOf(it);
          it.x = snap(ccx - f2.fw / 2); it.y = snap(ccy - f2.fd / 2);
        }
      });
      renderScene(); renderProps(); commit();
    }
    function copySel() {
      S.clip = S.sel.map(byId).filter(Boolean).map(clone);
      if (S.clip.length) toast('已复制 ' + S.clip.length + ' 个组件');
    }
    function paste() {
      if (!S.clip || !S.clip.length) return;
      var ids = [];
      S.clip = S.clip.map(function (o) {
        var it = clone(o);
        it.id = uid(isPath(it) ? 'p' : 's');
        it.level = S.level;
        delete it.structureGenerated;
        delete it.structureParentId;
        delete it.structureNodeId;
        moveItem(it, 2, 2);
        if (it.zoneId) it.zoneId = nextZoneId();
        items().push(it);
        ids.push(it.id);
        return clone(it);
      });
      S.sel = ids;
      renderScene(); renderProps(); commit();
    }
    function dupSel() { copySel(); paste(); }
    function selectAll() { setSel(curItems().map(function (i) { return i.id; })); }
    function setSel(ids) { S.sel = ids; applyClasses(); renderEdit(); renderProps(); updateToolbar(); }
    function saveGroupField(field) {
      var name = field.value.trim();
      field.value = name;
      if (readonly || S.mode !== 'edit' || S.sel.length < 2 || !name) return;
      var changed = false;
      S.sel.map(byId).filter(Boolean).forEach(function (it) {
        if (!inGroup(it, name)) {
          it.groupNames = componentGroups(it).concat(name);
          changed = true;
        }
      });
      if (changed) commit(false, true);
    }
    function highlightGroup(name) {
      if (S.mode !== 'edit' || !S.sel.some(function (id) { return inGroup(byId(id), name); })) return;
      S.highlightedGroup = S.highlightedGroup === name ? '' : name;
      applyClasses();
      R.props.querySelectorAll('[data-group-name]').forEach(function (button) {
        button.setAttribute('aria-pressed', String(button.getAttribute('data-group-name') === S.highlightedGroup));
      });
    }
    function changeComponentLayer(step, source) {
      if (readonly || S.mode !== 'edit' || isDerivedMinefield() || S.sel.length !== 1) return;
      if (step) {
        var index = scenePaintOrder.indexOf(S.sel[0]), target = index + step;
        if (index < 0 || target < 0 || target >= scenePaintOrder.length) return;
        var order = scenePaintOrder.slice();
        order[index] = order[target];
        order[target] = S.sel[0];
        if (!S.layout.layerOrders) S.layout.layerOrders = Object.create(null);
        S.layout.layerOrders[S.level] = order;
      } else {
        if (!sceneLayerOrder(S.layout, S.level).length) return;
        delete S.layout.layerOrders[S.level];
        if (!Object.keys(S.layout.layerOrders).length) delete S.layout.layerOrders;
      }
      var scroll = R.props.scrollTop;
      var act = source.getAttribute('data-act');
      renderScene();
      renderProps();
      var next = R.props.querySelector('[data-act="' + act + '"]:not(:disabled)') ||
        R.props.querySelector('.ms-layer-controls button:not(:disabled)');
      if (next) next.focus({ preventScroll: true });
      R.props.scrollTop = scroll;
      commit();
    }
    function setTool(t) {
      S.tool = t;
      S.draft = t && t.kind === 'path' ? [] : null;
      if (t && S.mode === 'edit') S.nav = 'select';
      R.stage.classList.toggle('drawing', !!t);
      root.querySelectorAll('.ms-lib-item').forEach(function (n) {
        var on = t && (n.getAttribute('data-type') === t.type || n.getAttribute('data-ptype') === t.ptype);
        n.classList.toggle('on', !!on);
      });
      if (t) { S.sel = []; applyClasses(); renderProps(); }
      renderEdit();
      updateNavUI();
      updateToolbar();
    }
    function finishDraft() {
      if (!S.tool || S.tool.kind !== 'path' || !S.draft) return;
      var pts = S.draft.slice(), pt = S.tool.ptype;
      setTool(null);
      if (pts.length) addPath(pt, pts);
    }

    /* ---------------- 组件库 ---------------- */
    function showLibraryTab(showSpaces) {
      R.componentsPane.hidden = showSpaces;
      R.spacesPane.hidden = !showSpaces;
      R.componentsTab.setAttribute('aria-selected', String(!showSpaces));
      R.spacesTab.setAttribute('aria-selected', String(showSpaces));
      R.componentsTab.tabIndex = showSpaces ? -1 : 0;
      R.spacesTab.tabIndex = showSpaces ? 0 : -1;
    }

    function resolvedEntrySpaceId() {
      return entrySpaceId && (!spaceReady || spacesById.has(entrySpaceId)) ? entrySpaceId : '';
    }

    function isDescendantOrSelf(node, targetId) {
      if (!targetId) return true;
      var cur = node;
      while (cur) {
        if (cur.id === targetId) return true;
        cur = cur.parent;
      }
      return false;
    }

    function invalidateSpaceAlarmCache() {
      spaceAlarmCache = null;
      renderedSpaceModelKey = '';
    }

    function useDemoNodeAlarms() {
      return !S.previewCleared && (S.mode === 'preview' || hasInitialAlarms);
    }

    function previewAlarmsForSpace(node, layout) {
      if (!node || !layout || !Array.isArray(layout.items) || !useDemoNodeAlarms()) return [];
      var zoned = layout.items.filter(function (item) { return item.zoneId; });
      if (!zoned.length) return [];
      function zone(pattern, fallback) {
        var found = zoned.filter(function (item) { return pattern.test(item.name || ''); })[0];
        return found ? found.zoneId : (zoned[fallback] && zoned[fallback].zoneId);
      }
      var now = Date.now();
      var list = [];
      if (node.depth === 1) {
        var gasZone = zone(/开拓迎头|运输大巷/, 0);
        var powerZone = zone(/中央变电所/, 2);
        var waterZone = zone(/主排水泵房/, 3);
        list = [
          { id: 'preview-' + node.id + '-gas', spaceId: node.id, zoneId: gasZone, level: 1, type: '瓦斯浓度超限', message: node.name + '延深迎头 CH4 达 1.16%（阈值 1.0%）', time: new Date(now - 2 * 60000).toISOString() },
          { id: 'preview-' + node.id + '-power', spaceId: node.id, zoneId: powerZone, level: 2, type: '设备温度异常', message: '中央变电所 2# 高压柜触点温度持续升高', time: new Date(now - 6 * 60000).toISOString() },
          { id: 'preview-' + node.id + '-water', spaceId: node.id, zoneId: waterZone, level: 3, type: '水位超限', message: '主水仓水位接近预警线，建议及时排水', time: new Date(now - 11 * 60000).toISOString() }
        ];
      } else if (node.depth === 2) {
        var siblings2 = node.parent && Array.isArray(node.parent.children) ? node.parent.children : [];
        if (!siblings2.length || siblings2[0].id === node.id) {
          var headZone = zone(/准备掘进面|掘进/, 0);
          list = [
            { id: 'preview-' + node.id + '-co', spaceId: node.id, zoneId: headZone, level: 2, type: '一氧化碳超限', message: node.name + '准备掘进面 CO 达 28ppm（阈值 24ppm）', time: new Date(now - 5 * 60000).toISOString() }
          ];
        }
      } else if (node.depth === 4) {
        var siblings4 = node.parent && Array.isArray(node.parent.children) ? node.parent.children : [];
        var idx4 = siblings4.indexOf(node);
        var parentSiblings = node.parent && node.parent.parent && node.parent.parent.parent && Array.isArray(node.parent.parent.parent.children)
          ? node.parent.parent.parent.children : [];
        var isFirstDistrict = !parentSiblings.length || !node.parent || !node.parent.parent || parentSiblings[0].id === node.parent.parent.id;
        var machineZone = zone(/综采机组|掘进机|核心作业区|迎头管控区/, 0);
        if (isFirstDistrict && idx4 <= 0) {
          list = [
            { id: 'preview-' + node.id + '-ch4', spaceId: node.id, zoneId: machineZone, level: 1, type: '瓦斯浓度超限', message: node.name + '上隅角 CH4 达 1.24%（阈值 1.0%）', time: new Date(now - 90 * 1000).toISOString() }
          ];
        } else if (isFirstDistrict && idx4 === 1) {
          list = [
            { id: 'preview-' + node.id + '-vent', spaceId: node.id, zoneId: machineZone, level: 2, type: '局扇风量异常', message: node.name + '迎头风筒末端风速低于阈值', time: new Date(now - 4 * 60000).toISOString() }
          ];
        } else if (!isFirstDistrict && idx4 <= 0) {
          list = [
            { id: 'preview-' + node.id + '-dust', spaceId: node.id, zoneId: machineZone, level: 3, type: '粉尘浓度超限', message: node.name + '回风侧呼吸性粉尘浓度偏高', time: new Date(now - 8 * 60000).toISOString() }
          ];
        }
      }
      return list.filter(function (alarm) {
        return alarm.zoneId && !S.dismissedPreviewIds[alarm.id];
      }).map(normAlarm);
    }

    function ownAlarmsForNode(node, resolvedLayout) {
      if (!node) return S.alarms.slice();
      var layout = resolvedLayout || (node === activeSpace ? S.layout : resolveSpaceLayout(node.id, node));
      var zoneSet = Object.create(null);
      if (layout && Array.isArray(layout.items)) {
        layout.items.forEach(function (it) { if (it && it.zoneId) zoneSet[it.zoneId] = 1; });
      }
      var seen = {}, out = [];
      S.alarms.forEach(function (a) {
        var matchSpace = a.spaceId ? a.spaceId === node.id : !!(a.zoneId && zoneSet[a.zoneId]);
        if (matchSpace && !seen[a.id]) { seen[a.id] = 1; out.push(a); }
      });
      previewAlarmsForSpace(node, layout).forEach(function (a) {
        if (!seen[a.id]) { seen[a.id] = 1; out.push(a); }
      });
      return out;
    }

    function computeSpaceAlarmCache() {
      var map = Object.create(null);
      function walk(node) {
        var own = ownAlarmsForNode(node);
        var seen = {}, all = [], ownWorst = 0, childWorst = 0, childCount = 0;
        own.forEach(function (a) {
          if (!seen[a.id]) {
            seen[a.id] = 1;
            all.push(a);
            if (!ownWorst || a.level < ownWorst) ownWorst = a.level;
          }
        });
        (node.children || []).forEach(function (child) {
          var cs = walk(child);
          cs.alarms.forEach(function (a) {
            if (!seen[a.id]) {
              seen[a.id] = 1;
              all.push(a);
              childCount++;
              if (!childWorst || a.level < childWorst) childWorst = a.level;
            }
          });
        });
        var worst = ownWorst;
        if (childWorst && (!worst || childWorst < worst)) worst = childWorst;
        var summary = {
          ownAlarms: own,
          alarms: all,
          ownCount: own.length,
          childCount: childCount,
          count: all.length,
          worst: worst,
          ownWorst: ownWorst,
          childWorst: childWorst
        };
        map[node.id] = summary;
        return summary;
      }
      spaceRoots.forEach(walk);
      spaceAlarmCache = map;
      return map;
    }

    function getSpaceAlarmSummary(spaceId) {
      if (S.mode !== 'preview' || !spaceReady || !spaceId) return null;
      var cache = spaceAlarmCache || computeSpaceAlarmCache();
      return cache[spaceId] || null;
    }

    function currentAlarms() {
      if (activeSpace) return ownAlarmsForNode(activeSpace, S.layout);
      return S.alarms;
    }

    function setEntrySpace(nextId, silent) {
      var id = typeof nextId === 'string' ? nextId : '';
      if (id && spaceReady && !spacesById.has(id)) id = '';
      var changed = entrySpaceId !== id;
      entrySpaceId = id;
      if (spaceReady) {
        if (S.canvasOnly) {
          openSpace(resolvedEntrySpaceId(), true);
        } else {
          renderSpaceNavigation();
          renderProps();
        }
      } else {
        renderProps();
      }
      if (!silent && changed) emit('onEntrySpaceChange', entrySpaceId);
    }

    function spaceNamesHTML(nodes) {
      if (!nodes.length) return '';
      return '<ul class="ms-space-names" role="list">' + nodes.map(function (node) {
        return '<li>' + spaceButton(node.id, node.name, activeSpace && activeSpace.id === node.id, true) + spaceNamesHTML(node.children) + '</li>';
      }).join('') + '</ul>';
    }

    function spaceButton(id, name, current, showEntryBadge) {
      var isEntry = showEntryBadge && id === resolvedEntrySpaceId();
      return '<button type="button" data-space="' + esc(id) + '"' + (current ? ' aria-current="location"' : '') + '><span>' + esc(name) + '</span>' +
        (isEntry ? '<em class="ms-space-entry-tag">大屏入口</em>' : '') + '</button>';
    }

    function renderSpaceNavigation() {
      R.spacesPane.innerHTML = spaceRoots.length
        ? spaceNamesHTML(spaceRoots)
        : '<p class="ms-space-empty">暂无空间</p>';
      var path = [], node = activeSpace;
      while (node) { path.unshift(node); node = node.parent; }
      R.spacePath.hidden = !spaceRoots.length || (S.canvasOnly && !canvasDrill);
      var entryId = resolvedEntrySpaceId();
      var entryNode = entryId ? spacesById.get(entryId) : null;
      var breadcrumb = '';
      if (S.canvasOnly && canvasDrill && entryNode) {
        var startIdx = path.indexOf(entryNode);
        var trail = startIdx >= 0 ? path.slice(startIdx) : [entryNode];
        breadcrumb = trail.map(function (entry, idx) {
          return (idx ? '<span aria-hidden="true">›</span>' : '') + spaceButton(entry.id, entry.name, entry === activeSpace, false);
        }).join('');
      } else {
        breadcrumb = spaceButton('', '全部空间', !activeSpace, false) + path.map(function (entry) {
          return '<span aria-hidden="true">›</span>' + spaceButton(entry.id, entry.name, entry === activeSpace, false);
        }).join('');
      }
      R.spacePath.innerHTML = breadcrumb + (cv().mockSpace ? '<span class="ms-space-sample">示例图</span>' : '');
    }

    function resolveSpaceLayout(id, next) {
      var saved = typeof opts.getSpaceLayout === 'function' ? opts.getSpaceLayout(id, next, next === spaceRoots[0]) : null;
      var legacyMockOnly = saved && saved.canvas && saved.canvas.mockSpace === true
        && (!Array.isArray(saved.items) || saved.items.every(function (item) { return /^mock-(shape-\d+|route)$/.test(item.id); }));
      var surface = isSurfaceSpace(next);
      var isMineSurface = next && (surface || next.depth === 0);
      var initialCanvas = isMineSurface && MS.demoLayout ? MS.demoLayout.canvas : initLayout.canvas;
      var wrongSurfacePreset = surface && saved && saved.canvas && saved.canvas.mockSpace >= 2
        && Array.isArray(saved.levels) && saved.levels.length === 1 && saved.levels[0].kind === 'ug';
      var layout = saved && !legacyMockOnly && !wrongSurfacePreset
        ? Object.assign({}, saved, { canvas: Object.assign({}, saved.canvas, { title: next ? next.name : '全部空间' }) })
        : mockSpaceLayout(next, saved && saved.canvas ? saved.canvas : initialCanvas);
      // Mining-area scenes are dense; keep labels on for every named facility so the model remains readable.
      if (next && next.depth === 2 && layout.canvas && layout.canvas.mockSpace && layout.canvas.scenePreset !== 'first-district' && Array.isArray(layout.items)) {
        layout.canvas.showLabels = true;
        layout.items = layout.items.map(function (item) {
          return item.name ? Object.assign({}, item, { showLabel: true }) : item;
        });
      }
      if (wrongSurfacePreset) {
        layout.items = layout.items.concat((saved.items || []).filter(function (item) { return !/^preset-[sp]-\d+$/.test(item.id); }));
      }
      // Upgrade saved mockSpace v2 preset items so missing component labels appear without losing user edits.
      if (saved && !legacyMockOnly && !wrongSurfacePreset && saved.canvas && saved.canvas.mockSpace === 2 && Array.isArray(layout.items)) {
        var freshMock = mockSpaceLayout(next, layout.canvas);
        var freshById = {};
        (freshMock.items || []).forEach(function (item) { freshById[item.id] = item; });
        layout.items = layout.items.map(function (item) {
          var ref = freshById[item.id];
          if (!ref) return item;
          var upgraded = Object.assign({}, item);
          if (ref.showLabel && !upgraded.showLabel) upgraded.showLabel = true;
          if (!upgraded.name && ref.name) upgraded.name = ref.name;
          return upgraded;
        });
        layout.canvas = Object.assign({}, layout.canvas, { mockSpace: 3 });
      }
      // Older node scenes include hidden demo fixtures. Keep only placed components.
      if (next && layout.canvas.mockSpace === true && Array.isArray(layout.items)) {
        layout.items = layout.items.filter(function (item) { return !/^mock-(shape-\d+|route)$/.test(item.id); });
      }
      var district = firstDistrictPreset(next);
      if (district && Array.isArray(layout.items)) layout = district.upgradeBindings(layout, next);
      return syncStructureComponents(layout, next);
    }

    function openSpace(id, reload) {
      var next = id ? spacesById.get(id) : null;
      if (id && !next) return;
      if (!reload && activeSpace === next) return;
      activeSpace = next;
      root.classList.toggle('ms-space-children-only', !!activeSpace);
      root.classList.toggle('ms-space-derived', !!(activeSpace && activeSpace.depth === 0));
      var layout = resolveSpaceLayout(id, next);
      invalidateSpaceAlarmCache();
      S.previewAlarms = previewAlarmsForSpace(next, layout);
      if (isSurfaceSpace(next) && layout.levels && layout.levels.some(function (level) { return level.id === 'surface'; })) S.level = 'surface';
      else if (!reload) S.level = layout.levels && layout.levels.length ? layout.levels[0].id : 'surface';
      if (S.rotAnim) { cancelAnimationFrame(S.rotAnim); S.rotAnim = 0; }
      S.dragType = null;
      setTool(null);
      closeDrawer();
      setLayout(layout);
      S.hist = []; S.hi = -1;
      commit(true);
      renderSpaceNavigation();
    }

    function projectSurfaceLayout(id, cam) {
      var node = spacesById.get(id);
      if (!node) return null;
      var layout = node === activeSpace ? S.layout : normalizeLayout(resolveSpaceLayout(id, node));
      var surface = layout.levels.find(function (level) { return level.id === 'surface'; }) ||
        layout.levels.find(function (level) { return level.kind === 'surface'; }) || layout.levels[0];
      var parts = [], order = Object.create(null), styles = Object.create(null), labels = [];
      var bounds = null, shaft = null, zones = new Set(), risk = 0;
      var surfaceItems = layout.items.filter(function (it) { return it.level === surface.id; });
      surfaceItems.forEach(function (it, index) {
        var path = isPath(it), b = null;
        var pieces = path ? pathPieces(it, cam) : shapePieces(it, cam);
        if (!pieces.length) return;
        var style = itemClass(it, layout.canvas);
        order[it.id] = index;
        styles[it.id] = { className: style.cls, color: it.color || '' };
        pieces.forEach(function (piece) { parts.push(piece); b = unionB(b, piece.bounds); });
        bounds = unionB(bounds, b);
        if (it.zoneId) zones.add(it.zoneId);
        if (style.risk.lv && (!risk || style.risk.lv < risk)) risk = style.risk.lv;
        if (it.type === 'headframe' && !shaft) {
          var fp = fpOf(it);
          shaft = [(fp.x0 + fp.x1) / 2, (fp.y0 + fp.y1) / 2];
        }
        if (layout.canvas.showLabels && it.showLabel && it.name) {
          labels.push({ x: (b.x0 + b.x1) / 2, y: b.y0, text: it.name, risk: style.risk.lv });
        }
      });
      var surfaceAlarms = ownAlarmsForNode(node, layout);
      return {
        html: orderedPieces(parts, order, cam, sceneLayerOrder(layout, surface.id)).map(function (p) {
          var style = styles[p.id];
          return '<g data-surface-item="' + esc(p.id) + '" class="' + style.className + '"' +
            (style.color ? ' style="--c:' + esc(style.color) + '"' : '') + '>' + p.html + '</g>';
        }).join(''),
        bounds: bounds, labels: labels, shaft: shaft, cols: layout.canvas.cols, rows: layout.canvas.rows,
        count: surfaceItems.length, risk: risk, alarmCount: S.mode === 'preview' ? surfaceAlarms.filter(function (alarm) { return zones.has(alarm.zoneId); }).length : 0
      };
    }

    function setSpaceTree(nodes) {
      var last = activeSpace && activeSpace.id;
      var initial = !spaceReady;
      spacesById.clear();
      function index(list, parent, depth) {
        return (Array.isArray(list) ? list : []).map(function (item) {
          var node = { id: item.id, name: item.name, parent: parent, depth: depth };
          spacesById.set(node.id, node);
          node.children = index(item.children, node, depth + 1);
          return node;
        });
      }
      spaceRoots = index(nodes, null, 0);
      spaceReady = true;
      invalidateSpaceAlarmCache();
      var entryId = resolvedEntrySpaceId();
      var targetInitial = (S.canvasOnly || openEntrySpace) ? entryId : '';
      if (initial || (last && !spacesById.has(last))) openSpace(targetInitial, true);
      else if (S.canvasOnly && entryId && !isDescendantOrSelf(last ? spacesById.get(last) : null, entryId)) openSpace(entryId, true);
      else {
        activeSpace = last ? spacesById.get(last) : null;
        openSpace(activeSpace ? activeSpace.id : '', true);
      }
    }

    function spaceTiles() {
      var baseNext = activeSpace ? activeSpace.children : spaceRoots;
      var generatedIds = {};
      items().forEach(function (item) {
        if (item && item.structureGenerated && item.structureParentId === (activeSpace && activeSpace.id)) generatedIds[item.structureNodeId] = true;
      });
      // Child nodes rendered as actual canvas components do not need a duplicate drill-down tile.
      var next = baseNext.filter(function (node) { return !generatedIds[node.id]; });
      var cols = Math.max(1, num(cv().cols, 52)), rows = Math.max(1, num(cv().rows, 32));
      var rootBaseX = 5, rootBaseY = rows + 2;
      if (!activeSpace) {
        var cItems = curItems();
        if (cItems.length) {
          var minX = Infinity, maxY = -Infinity;
          cItems.forEach(function (it) {
            if (isPath(it)) {
              (it.pts || []).forEach(function (pt) {
                if (pt[0] < minX) minX = pt[0];
                if (pt[1] > maxY) maxY = pt[1];
              });
            } else {
              var f = fpOf(it);
              if (f.x0 < minX) minX = f.x0;
              if (f.y1 > maxY) maxY = f.y1;
            }
          });
          if (isFinite(maxY)) {
            rootBaseX = isFinite(minX) ? Math.max(0, minX) + 4 : 5;
            rootBaseY = maxY + 2;
          }
        }
      }
      var key = [S.yaw, cols, rows, activeSpace ? activeSpace.id : '', rootBaseX, rootBaseY, Object.keys(generatedIds).sort().join(',')].join(':');
      if (spaceTileCache && spaceTileCache.nodes === baseNext && spaceTileCache.key === key) return spaceTileCache.tiles;
      var columns = Math.max(1, Math.min(next.length, Math.floor(cols / 16)));
      var columnsWidth = cols / columns;
      var rowsHeight = rows / Math.max(1, Math.ceil(next.length / columns));
      var tiles = next.map(function (node, i) {
        var w = 15, d = 8, x = rootBaseX + (i % 3) * 19, y = rootBaseY + Math.floor(i / 3) * 11, model;
        var isDistrict = !!activeSpace && activeSpace.depth === 1 && node.depth === 2;
        var districtColors = ['#2878c9', '#d4872d', '#3b9a73'];
        var tone = isDistrict ? districtColors[i % districtColors.length] : '';
        if (activeSpace && !isSurfaceSpace(activeSpace)) {
          var types = ['minefield', 'horizon', 'miningArea', 'sublevel', 'workfaceZone'];
          var shape = SH.map[types[Math.min(node.depth, types.length - 1)]];
          w = Math.min(24, columnsWidth * .78);
          d = Math.min(w * shape.d / shape.w, rowsHeight * .66);
          x = (i % columns + .5) * columnsWidth - w / 2;
          y = (Math.floor(i / columns) + .5) * rowsHeight - d / 2;
          model = iso.renderShape(shape.build, { x: x, y: y, w: w, d: d, h: shape.h, rot: 0 }, { cam: S.cam, hidden: false });
        }
        var points = [[x, y], [x + w, y], [x + w, y + d], [x, y + d]].map(function (p) {
          return iso.proj(p[0], p[1], 0, S.cam);
        });
        var center = model
          ? [(model.bounds.x0 + model.bounds.x1) / 2, model.bounds.y1]
          : iso.proj(x + w / 2, y + d / 2, 0, S.cam);
        return { node: node, points: points, model: model, center: center, isDistrict: isDistrict, tone: tone, x: x, y: y, w: w, d: d };
      });
      // At district level, expose workfaces from the underlying sections as direct drill-down targets.
      if (activeSpace && activeSpace.depth === 2) {
        var workfaceTiles = [];
        tiles.forEach(function (sectionTile) {
          var faces = sectionTile.node.children || [];
          var faceW = Math.max(5, Math.min(8, (sectionTile.w - 2) / Math.max(1, faces.length)));
          faces.forEach(function (face, index) {
            var x = sectionTile.x + 1 + index * ((sectionTile.w - 2) / Math.max(1, faces.length));
            var y = sectionTile.y + sectionTile.d * .6;
            var d = Math.max(2, Math.min(2.8, sectionTile.d * .28));
            var points = [[x, y], [x + faceW, y], [x + faceW, y + d], [x, y + d]].map(function (p) {
              return iso.proj(p[0], p[1], 0.35, S.cam);
            });
            workfaceTiles.push({
              node: face,
              points: points,
              model: null,
              center: iso.proj(x + faceW / 2, y + d / 2, 0.35, S.cam),
              isDistrict: false,
              isWorkface: true,
              tone: '#1769c2',
              x: x, y: y, w: faceW, d: d
            });
          });
        });
        tiles = tiles.concat(workfaceTiles);
      }
      spaceTileCache = { nodes: baseNext, key: key, tiles: tiles };
      return tiles;
    }

    function renderSpaceLinks() {
      var interactive = S.mode === 'preview' && (!S.canvasOnly || canvasDrill);
      R.spaceEmpty.hidden = !activeSpace || activeSpace.children.length > 0 || curItems().length > 0 || (S.canvasOnly && !canvasDrill);
      if (!R.spaceEmpty.hidden) R.spaceEmpty.textContent = S.mode === 'edit' ? '从左侧组件库拖入组件' : '当前空间没有下级节点';
      var tiles = spaceTiles();
      var alarms = tiles.map(function (tile) { return getSpaceAlarmSummary(tile.node && tile.node.id); });
      var modelKey = alarms.map(function (a) { return a && a.count ? a.worst + ':' + a.count : '0'; }).join('|');
      if (renderedSpaceTiles !== tiles || renderedSpaceModelKey !== modelKey) {
        R.spaceModels.innerHTML = tiles.map(function (tile, idx) {
          if (!tile.model) return '';
          var al = alarms[idx], hasAl = !!(al && al.count > 0);
          var rc = hasAl ? RISK[al.worst].color : '';
          var tone = rc || tile.tone;
          return '<g class="ms-item is-region ms-space-model' + (tile.isDistrict ? ' is-district-tile' : '') +
            (hasAl ? ' risk-' + al.worst + ' alarm has-alarm' : '') + '"' +
            (tone ? ' style="--ms-space-tile:' + esc(tone) + ';--c:' + esc(tone) + (rc ? ';--rc:' + esc(rc) : '') + '"' : '') + '>' +
            tile.model.html + '</g>';
        }).join('');
        renderedSpaceTiles = tiles;
        renderedSpaceModelKey = modelKey;
      }
      var inv = 1 / S.k;
      var nonWfCount = tiles.filter(function (t) { return !t.isWorkface; }).length;
      R.spaceLinks.innerHTML = tiles.map(function (tile, idx) {
        var node = tile.node, label = node.name, offset = tile.model ? 21 : 0;
        var al = alarms[idx], hasAl = !!(al && al.count > 0);
        var rc = hasAl ? RISK[al.worst].color : '';
        var wtxt = hasAl ? RISK[al.worst].warn + ' ' + al.count : '';
        var sectionCount = (node.children || []).length;
        var faceCount = (node.children || []).reduce(function (total, section) { return total + (section.children || []).length; }, 0);
        var detail = tile.isDistrict
          ? sectionCount + ' 个区段 · ' + faceCount + ' 个工作面'
          : (tile.isWorkface ? (hasAl ? wtxt : '工作面 · 点击进入') : '');
        var w = Math.max(72, textW(label) + 30, detail ? textW(detail) + 26 : 0);
        var tagHeight = detail ? 42 : 26;
        var tagY = offset - (detail ? 20 : 13);
        var tone = rc || tile.tone;
        var callout = '';
        if (hasAl && !tile.isWorkface) {
          var dotX, dotY, dir;
          if (tile.model && tile.model.bounds) {
            var mb = tile.model.bounds;
            dotX = (mb.x0 + mb.x1) / 2;
            dotY = mb.y0 + (mb.y1 - mb.y0) * 0.22;
            dir = nonWfCount > 1 ? (idx % 2 === 0 ? -1 : 1) : (dotX > 0 ? 1 : -1);
          } else {
            dotX = tile.center[0];
            dotY = tile.center[1] - 16;
            dir = 1;
          }
          var dx = dir * 22, dy = -34;
          var bw = textW(wtxt) * 1.1 + 38, bh = 26;
          var bx = dx + (dir > 0 ? -16 : -bw + 16), by = dy - bh;
          var triX = bx + 15, triY = by + bh / 2;
          callout = '<g class="ms-callout ms-space-callout" style="--rc:' + rc + '" transform="translate(' + fx(dotX) + ',' + fx(dotY) + ') scale(' + inv.toFixed(4) + ')">' +
            '<line x1="0" y1="0" x2="' + fx(dx) + '" y2="' + fx(dy) + '"/>' +
            '<circle cx="0" cy="0" r="4"/>' +
            '<rect x="' + fx(bx) + '" y="' + fx(by) + '" width="' + fx(bw) + '" height="' + bh + '" rx="5"/>' +
            '<path d="M ' + fx(triX) + ' ' + fx(triY - 6.5) + ' L ' + fx(triX + 7) + ' ' + fx(triY + 5.5) + ' L ' + fx(triX - 7) + ' ' + fx(triY + 5.5) + ' Z"/>' +
            '<rect x="' + fx(triX - 0.9) + '" y="' + fx(triY - 2.8) + '" width="1.8" height="4.2" fill="' + rc + '"/>' +
            '<rect x="' + fx(triX - 0.9) + '" y="' + fx(triY + 2.4) + '" width="1.8" height="1.8" fill="' + rc + '"/>' +
            '<text x="' + fx(bx + 24 + (bw - 26) / 2) + '" y="' + fx(by + bh / 2 + 0.5) + '">' + esc(wtxt) + '</text>' +
            '</g>';
        }
        var tagBadge = hasAl && tile.isWorkface
          ? '<g class="ms-badge" style="--rc:' + rc + '"><circle cx="' + fx(w / 2) + '" cy="' + fx(tagY) + '" r="8"/><text x="' + fx(w / 2) + '" y="' + fx(tagY) + '">' + (al.count > 99 ? '99+' : al.count) + '</text></g>'
          : '';
        return '<g class="ms-space-tile' + (tile.model ? ' has-model' : '') + (tile.isDistrict ? ' is-district-tile' : '') + (tile.isWorkface ? ' is-workface' : '') +
          (hasAl ? ' has-alarm risk-' + al.worst : '') + '"' +
          (tone ? ' style="--ms-space-tile:' + esc(tone) + (rc ? ';--rc:' + esc(rc) : '') + '"' : '') +
          (interactive ? ' data-space="' + esc(node.id) + '" role="button" tabindex="0" aria-label="下钻至 ' + esc(label) + (hasAl ? '（' + esc(wtxt) + '）' : '') + '"' : '') +
          '><polygon points="' + tile.points.map(function (p) { return fx(p[0]) + ',' + fx(p[1]); }).join(' ') + '"/>' +
          '<g class="ms-space-tag" transform="translate(' + fx(tile.center[0]) + ',' + fx(tile.center[1]) + ') scale(' + inv.toFixed(4) + ')">' +
          (tile.model ? '<path d="M0 0v7" aria-hidden="true"/>' : '') +
          '<rect x="' + (-w / 2) + '" y="' + tagY + '" width="' + w + '" height="' + tagHeight + '" rx="5"/>' +
          '<text y="' + (detail ? offset - 6 : offset) + '" text-anchor="middle" dominant-baseline="central">' + esc(label) + '</text>' +
          (detail ? '<text class="ms-space-tag__meta" y="' + (offset + 10) + '" text-anchor="middle" dominant-baseline="central">' + esc(detail) + '</text>' : '') +
          tagBadge +
          '</g>' + callout + '</g>';
      }).join('');
    }

    var openLibCats = ['ug', 'coal'];
    function syncLibCats() {
      R.lib.querySelectorAll('.ms-cat').forEach(function (c) {
        c.classList.toggle('closed', openLibCats.indexOf(c.getAttribute('data-cat')) < 0);
      });
    }
    function buildLibrary() {
      var html = '';
      function renderShapeCat(c) {
        var closed = openLibCats.indexOf(c.key) < 0 ? ' closed' : '';
        html += '<div class="ms-cat' + closed + '" data-cat="' + c.key + '"><div class="ms-cat-h">' + c.name + '<b>▾</b></div><div class="ms-cat-b">';
        SH.list.filter(function (s) { return s.cat === c.key && !s.hiddenInLib; }).forEach(function (s) {
          var r = iso.renderShape(s.build, { x: 0, y: 0, w: s.w, d: s.d, h: s.h, rot: 0 }, { hidden: false });
          html += '<div class="ms-lib-item" draggable="true" data-type="' + s.type + '" data-name="' + esc(s.name) + '" title="' + esc(isRegionLibraryType(s.type) ? REGION_PLACEMENT_HINT : s.name) + '">' +
            thumbSvg(r.html, r.bounds, s.tint ? 'tint-' + s.tint : '', 6) + '<span>' + esc(s.name) + '</span></div>';
        });
        html += '</div></div>';
      }
      SH.cats.filter(function (c) { return c.key !== 'zone'; }).forEach(renderShapeCat);
      html += '<div class="ms-cat' + (openLibCats.indexOf('path') < 0 ? ' closed' : '') + '" data-cat="path"><div class="ms-cat-h">折线工具（拖入或点击后逐点绘制）<b>▾</b></div><div class="ms-cat-b">';
      var sample = [[0, 4], [4, 4], [6, 1.5], [10, 1.5]];
      SH.paths.forEach(function (P) {
        var fake = { id: 'thumb', kind: 'path', ptype: P.ptype, pts: P.closed ? [[0, 0], [7, 0], [8, 5], [1, 6]] : sample, width: P.width, h: P.h, h2: P.h2 != null ? P.h2 + 2 : P.h };
        var ps = pathPieces(fake), h = '', b = null;
        ps.forEach(function (p) { h += p.html; b = unionB(b, p.bounds); });
        html += '<div class="ms-lib-item path-tool" draggable="true" data-ptype="' + P.ptype + '" data-name="' + esc(P.name) + '" title="' + esc(P.name + '：' + P.desc) + '">' +
          thumbSvg(h, b, 'p-' + P.ptype, 6) + '<span>' + esc(P.name) + '</span></div>';
      });
      html += '</div></div>';
      SH.cats.filter(function (c) { return c.key === 'zone'; }).forEach(renderShapeCat);
      R.lib.innerHTML = html;
      syncLibCats();
    }

    /* ---------------- 指针交互 ---------------- */
    function hitItem(t) {
      var g = t && t.closest ? t.closest('#__none, .ms-item') : null;
      if (!g || !R.scene.contains(g)) return null;
      return byId(g.getAttribute('data-id'));
    }
    function startPan(e) {
      S.op = { type: 'pan', sx: e.clientX, sy: e.clientY, tx: S.tx, ty: S.ty, moved: false, item: hitItem(e.target) };
      R.stage.classList.add('panning');
    }
    function startRotate(e) {
      if (S.rotAnim) { cancelAnimationFrame(S.rotAnim); S.rotAnim = 0; }
      var vc = viewCenter();
      var pv = { scx: vc[0], scy: vc[1], world: iso.unproj((vc[0] - S.tx) / S.k, (vc[1] - S.ty) / S.k, S.cam) };
      S.op = { type: 'rotate', sx: e.clientX, sy: e.clientY, yaw0: S.yaw, moved: false, item: hitItem(e.target), pivot: pv };
      R.stage.classList.add('rotating');
    }
    function onDown(e) {
      if (e.button === 0 && e.target.closest('[data-space]')) return;
      R.stage.focus({ preventScroll: true });
      if (e.button === 0 && e.altKey) { e.preventDefault(); R.svg.setPointerCapture(e.pointerId); startRotate(e); return; }
      if (e.button === 1 || e.button === 2 || S.space) { e.preventDefault(); R.svg.setPointerCapture(e.pointerId); startPan(e); return; }
      if (e.button !== 0) return;
      R.svg.setPointerCapture(e.pointerId);
      var w = toWorld(e);
      if (S.mode === 'preview') {
        if (S.nav === 'rotate') startRotate(e);
        else startPan(e);
        return;
      }
      if (isDerivedMinefield()) {
        toast('井田页面由地表层和下属水平自动汇总，不支持编辑');
        return;
      }
      if (!S.tool && S.nav === 'pan') { startPan(e); return; }
      if (!S.tool && S.nav === 'rotate') { startRotate(e); return; }
      if (S.tool && S.tool.kind === 'shape') {
        addShape(S.tool.type, w[0], w[1]);
        if (!e.shiftKey) setTool(null);
        return;
      }
      if (S.tool && S.tool.kind === 'path') {
        if (e.detail >= 2) { finishDraft(); return; }
        S.draft.push([snap(w[0]), snap(w[1])]);
        renderEdit();
        return;
      }
      var h = e.target.getAttribute && e.target.getAttribute('data-h');
      if (h) {
        var it0 = byId(S.sel[0]);
        if (!it0) return;
        if (h === 'v' && e.detail >= 2) {
          var min = it0.ptype === 'area' ? 3 : 2;
          if (it0.pts.length > min) { it0.pts.splice(+e.target.getAttribute('data-i'), 1); renderScene(); commit(); }
          return;
        }
        if (h === 'm') {
          var mi = +e.target.getAttribute('data-i');
          it0.pts.splice(mi + 1, 0, [snap(w[0]), snap(w[1])]);
          S.op = { type: 'vertex', id: it0.id, i: mi + 1 };
          renderScene();
          return;
        }
        S.op = h === 'v' ? { type: 'vertex', id: it0.id, i: +e.target.getAttribute('data-i') } : { type: 'resize', id: it0.id };
        return;
      }
      var it = hitItem(e.target);
      if (it) {
        if (e.shiftKey || e.metaKey || e.ctrlKey) {
          var i = S.sel.indexOf(it.id);
          if (i >= 0) S.sel.splice(i, 1); else S.sel.push(it.id);
          setSel(S.sel.slice());
          if (i >= 0) return;
        } else if (S.sel.indexOf(it.id) < 0) setSel([it.id]);
        S.op = { type: 'move', start: w, dx: 0, dy: 0, ids: S.sel.slice() };
        return;
      }
      if (!e.shiftKey) setSel([]);
      S.op = { type: 'marquee', start: toLocal(e), cur: null, add: e.shiftKey };
    }

    function onMove(e) {
      var w = toWorld(e);
      S.cursor = w;
      R.coord.textContent = 'X ' + w[0].toFixed(1) + '  Y ' + w[1].toFixed(1) + '  ·  ' + Math.round(S.k * 100) + '%  ·  ' + (Math.round(S.yaw) % 360) + '°';
      var op = S.op;
      if (!op) {
        if (S.mode === 'edit' && S.tool) renderEdit();
        return;
      }
      if (op.type === 'pan') {
        var mx = e.clientX - op.sx, my = e.clientY - op.sy;
        if (Math.abs(mx) + Math.abs(my) > 3) op.moved = true;
        setView(S.k, op.tx + mx, op.ty + my);
      } else if (op.type === 'rotate') {
        var rmx = e.clientX - op.sx;
        if (Math.abs(rmx) > 3) op.moved = true;
        scheduleYaw(op.yaw0 + rmx * 0.45, op.pivot);
      } else if (op.type === 'move') {
        var dx = snap(w[0] - op.start[0]), dy = snap(w[1] - op.start[1]);
        if (dx === op.dx && dy === op.dy) return;
        op.dx = dx; op.dy = dy;
        var s = iso.proj(dx, dy, 0, S.cam), tr = 'translate(' + fx(s[0]) + ',' + fx(s[1]) + ')';
        op.ids.forEach(function (id) {
          root.querySelectorAll('svg [data-id="' + id + '"]').forEach(function (n) { n.setAttribute('transform', tr); });
        });
      } else if (op.type === 'resize') {
        var it = byId(op.id), f = fpOf(it);
        var fw = Math.max(0.5, snap(w[0] - f.x0)), fd = Math.max(0.5, snap(w[1] - f.y0));
        var odd = ((Math.round((it.rot || 0) / 90) % 2) + 2) % 2 === 1;
        if (odd) { it.w = fd; it.d = fw; } else { it.w = fw; it.d = fd; }
        scheduleRender();
      } else if (op.type === 'vertex') {
        var p = byId(op.id);
        p.pts[op.i] = [snap(w[0]), snap(w[1])];
        scheduleRender();
      } else if (op.type === 'marquee') {
        op.cur = toLocal(e);
        renderEdit();
      }
    }

    function onUp(e) {
      var op = S.op;
      S.op = null;
      R.stage.classList.remove('panning', 'rotating');
      try { R.svg.releasePointerCapture(e.pointerId); } catch (er) { /* noop */ }
      if (!op) return;
      if (op.type === 'pan') {
        if (!op.moved && S.mode === 'preview' && e.button === 0) {
          if (op.item && zoneable(op.item)) openDrawer(op.item.id, true);
          else closeDrawer();
        }
      } else if (op.type === 'rotate') {
        if (S.pendingYaw != null) { applyYaw(S.pendingYaw, S.pendingPivot); S.pendingYaw = null; }
        if (!op.moved && S.mode === 'preview' && e.button === 0) {
          if (op.item && zoneable(op.item)) openDrawer(op.item.id, true);
          else closeDrawer();
        } else if (op.moved && S.mode === 'edit') {
          if (!S.sel.length) renderProps();
          commit();
        }
      } else if (op.type === 'move') {
        if (op.dx || op.dy) {
          op.ids.forEach(function (id) { var it = byId(id); if (it) moveItem(it, op.dx, op.dy); });
          renderScene(); renderProps(); commit();
        }
      } else if (op.type === 'resize' || op.type === 'vertex') {
        renderScene(); renderProps(); commit();
      } else if (op.type === 'marquee') {
        if (op.cur) {
          var r = { x0: Math.min(op.start[0], op.cur[0]), y0: Math.min(op.start[1], op.cur[1]), x1: Math.max(op.start[0], op.cur[0]), y1: Math.max(op.start[1], op.cur[1]) };
          var ids = op.add ? S.sel.slice() : [];
          if (r.x1 - r.x0 > 3 || r.y1 - r.y0 > 3) {
            curItems().forEach(function (it) {
              var b = S.itemBounds[it.id];
              if (b && ovl(b, r) && ids.indexOf(it.id) < 0) ids.push(it.id);
            });
          }
          setSel(ids);
        } else renderEdit();
      }
    }

    function onWheel(e) {
      e.preventDefault();
      var s = stageSize();
      zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - s.l, e.clientY - s.t);
    }

    function onKey(e) {
      if (S.mode === 'edit' && !readonly && typeof opts.onSave === 'function' && (e.ctrlKey || e.metaKey) &&
        !e.shiftKey && !e.altKey && (e.key === 's' || e.key === 'S') && (S.hover || root.contains(document.activeElement))) {
        e.preventDefault();
        if (!e.repeat) saveLayout();
        return;
      }
      var tag = (e.target && e.target.tagName) || '';
      if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
      if ((e.key === ' ' || e.key === 'Enter') && e.target.closest && e.target.closest('[data-space], [data-group-name]')) return;
      if (!S.hover && !root.contains(document.activeElement)) return;
      var mod = e.ctrlKey || e.metaKey, k = e.key;
      if (k === ' ') { if (!S.space) { S.space = true; updateNavUI(); } e.preventDefault(); return; }
      if (!mod && (k === 'q' || k === 'Q')) { rotateView(-45, true); return; }
      if (!mod && (k === 'e' || k === 'E')) { rotateView(45, true); return; }
      if (!mod && k === '0') { setRotation(0, true); return; }
      if (!mod && (k === 'h' || k === 'H')) { setNavMode('pan'); return; }
      if (!mod && (k === 'o' || k === 'O')) { setNavMode('rotate'); return; }
      if (!mod && (k === 'v' || k === 'V') && S.mode === 'edit') { setNavMode('select'); return; }
      if (k === 'Escape') {
        if (S.tool) setTool(null);
        else if (S.mode === 'edit' && S.nav !== 'select') setNavMode('select');
        else if (S.mode === 'preview' && S.nav !== 'pan') setNavMode('pan');
        else if (S.mode === 'preview') closeDrawer();
        else setSel([]);
        return;
      }
      if (S.mode !== 'edit') return;
      if (k === 'Enter' && S.tool && S.tool.kind === 'path') { finishDraft(); return; }
      if (k === 'Backspace' && S.draft && S.draft.length) { S.draft.pop(); renderEdit(); e.preventDefault(); return; }
      if (mod && (k === 'z' || k === 'Z')) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod && (k === 'y' || k === 'Y')) { e.preventDefault(); redo(); return; }
      if (mod && (k === 'c' || k === 'C')) { copySel(); return; }
      if (mod && (k === 'v' || k === 'V')) { paste(); return; }
      if (mod && (k === 'd' || k === 'D')) { e.preventDefault(); dupSel(); return; }
      if (mod && (k === 'a' || k === 'A')) { e.preventDefault(); selectAll(); return; }
      if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); delSel(); return; }
      if ((k === 'r' || k === 'R') && !mod) { rotateSel(); return; }
      var arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (arrows[k] && S.sel.length) {
        e.preventDefault();
        var st = e.shiftKey ? 5 : num(cv().snap, 0) || 0.5;
        S.sel.forEach(function (id) { var it = byId(id); if (it) moveItem(it, arrows[k][0] * st, arrows[k][1] * st); });
        renderScene(); renderProps(); commit();
      }
    }
    function onKeyUp(e) { if (e.key === ' ') { S.space = false; updateNavUI(); } }

    /* ---------------- 属性面板 ---------------- */
    function fld(label, f, val, type, extra, full) {
      var inp, id = tabsId + '-field-' + f;
      if (type === 'select') {
        inp = '<select class="ms-select" id="' + id + '" data-f="' + f + '">' + extra.map(function (o) {
          return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(val) ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
        }).join('') + '</select>';
      } else if (type === 'chk') {
        return '<div class="ms-f-row chk' + (full ? ' full' : '') + '"><input type="checkbox" data-f="' + f + '" data-t="chk" id="' + id + '"' + (val ? ' checked' : '') + '><label for="' + id + '">' + label + '</label></div>';
      } else if (type === 'display') {
        return '<div class="ms-f-row' + (full ? ' full' : '') + '"><label>' + label + '</label><span class="ms-prop-value">' + esc(val) + '</span></div>';
      } else {
        inp = '<input class="ms-input" id="' + id + '" data-f="' + f + '" data-t="' + (type || 'text') + '" type="' + (type === 'num' ? 'number' : type === 'color' || type === 'tel' ? type : 'text') + '"' + (type === 'num' ? ' step="' + (extra || 0.5) + '"' : '') + ' value="' + esc(val) + '"' + (type === 'color' ? ' style="padding:2px"' : '') + '>';
      }
      return '<div class="ms-f-row' + (full ? ' full' : '') + '"><label for="' + id + '">' + label + '</label>' + inp + '</div>';
    }
    function sec(title, body, key) {
      return '<div class="ms-sec" data-sec="' + key + '"><div class="ms-sec-h">' + title + '<span>▾</span></div><div class="ms-sec-b">' + body + '</div></div>';
    }
    function riskPick(val) {
      var btn = function (lv, t, c) { return '<button data-risk="' + lv + '" class="' + (+val === lv ? 'on' : '') + '" style="' + (c ? 'color:' + c : '') + '">' + t + '</button>'; };
      return '<div class="ms-f-row full"><label>固有风险等级（四色分级管控）</label><div class="ms-risk-pick">' + btn(0, '无', '') + btn(1, '红', RISK[1].color) + btn(2, '橙', RISK[2].color) + btn(3, '黄', RISK[3].color) + btn(4, '蓝', RISK[4].color) + '</div></div>';
    }
    function componentLocation(it) {
      var path = [], node = activeSpace;
      while (node) { path.unshift(node.name); node = node.parent; }
      if (path.length && levels().length === 1) return path.join(' / ');
      var layer = levelName(it.level || S.level);
      if (!path.length && spaceReady && layer !== '全部空间') path.push('全部空间');
      return path.concat(layer).join(' / ');
    }
    function componentGeometry(it) {
      if (!isPath(it)) {
        return fld('朝向', 'rot', it.rot || 0, 'select', [[0, '0°'], [90, '90°'], [180, '180°'], [270, '270°']]) +
          fld('X坐标', 'x', it.x, 'num') + fld('Y坐标', 'y', it.y, 'num') +
          fld('宽', 'w', it.w, 'num') + fld('高', 'h', it.h, 'num') + fld('深度', 'd', it.d, 'num');
      }
      var bounds = pathBox(it.pts, 0), start = it.pts[0];
      var end = start && it.pts.find(function (pt) { return pt[0] !== start[0] || pt[1] !== start[1]; });
      var direction = end ? Math.round((Math.atan2(end[1] - start[1], end[0] - start[0]) * 180 / Math.PI + 360) % 360) % 360 + '°' : '—';
      var height = ['belt', 'pipe', 'fence', 'roadway'].indexOf(it.ptype) >= 0;
      return fld('朝向', '', direction, 'display') +
        fld('X坐标', '', start ? fx2(bounds.x0) : '—', 'display') +
        fld('Y坐标', '', start ? fx2(bounds.y0) : '—', 'display') +
        (it.ptype === 'area' || it.ptype === 'fence'
          ? fld('宽', '', start ? fx2(bounds.x1 - bounds.x0) : '—', 'display')
          : fld('宽', 'width', it.width, 'num', .1)) +
        (height ? fld(it.ptype === 'belt' ? '高（起点）' : '高', 'h', it.h, 'num', .1) : fld('高', '', '—', 'display')) +
        fld('深度', '', start ? fx2(bounds.y1 - bounds.y0) : '—', 'display') +
        (it.ptype === 'belt' ? fld('高（终点）', 'h2', it.h2, 'num', .5) : '') +
        '<div class="ms-f-row full ms-prop-note">拖拽顶点调整位置，双击顶点可删除</div>';
    }
    function componentLayers(it) {
      var index = scenePaintOrder.indexOf(it.id);
      var ordered = sceneLayerOrder(S.layout, S.level).length > 0;
      return '<div class="ms-f-row full"><div class="ms-layer-controls" role="group" aria-label="组件遮挡顺序">' +
        '<button type="button" class="ms-btn" data-act="layer-up" title="向前移动一层"' + (index < 0 || index === scenePaintOrder.length - 1 ? ' disabled' : '') + '>上一层</button>' +
        '<button type="button" class="ms-btn" data-act="layer-down" title="向后移动一层"' + (index <= 0 ? ' disabled' : '') + '>下一层</button>' +
        (ordered ? '<button type="button" class="ms-btn ms-layer-auto" data-act="layer-auto" title="恢复当前画布的自动排序">恢复自动</button>' : '') +
        '</div></div>';
    }
    function groupBadges(label, names) {
      return '<div class="ms-group-badges" role="group" aria-label="' + label + '">' + names.map(function (name) {
        return '<button type="button" class="ms-btn" data-act="highlight-group" data-group-name="' + esc(name) +
          '" aria-pressed="' + (name === S.highlightedGroup) + '">' + esc(name) + '</button>';
      }).join('') + '</div>';
    }
    function componentMetadata(it, typeName) {
      var groups = componentGroups(it);
      return '<dl class="ms-component-meta">' +
        '<div><dt>类型：</dt><dd>' + esc(typeName) + '</dd></div>' +
        '<div><dt>空间位置：</dt><dd>' + esc(componentLocation(it)) + '</dd></div>' +
        '<div><dt>所属组：</dt><dd>' + (groups.length ? groupBadges('所属组', groups) : '未编组') + '</dd></div>' +
        '</dl>';
    }
    function groupEditor() {
      var id = tabsId + '-field-groupName';
      return '<div class="ms-f-row full"><label for="' + id + '">设置组名</label>' +
        '<input type="text" class="ms-input" id="' + id + '" name="groupName" placeholder="输入组名，离开输入框后自动保存"></div>';
    }
    function renderProps() {
      if (S.mode !== 'edit') return;
      var html = '', title = '空间属性';
      if (isDerivedMinefield()) {
        var childSummary = (activeSpace.children || []).map(function (child) {
          var districts = child.children || [];
          var faces = 0;
          districts.forEach(function (district) {
            (district.children || []).forEach(function (section) { faces += (section.children || []).length; });
          });
          return '<div class="ms-space-summary-row"><b>' + esc(child.name) + '</b><span>' + districts.length + ' 个采区 · ' + faces + ' 个工作面</span></div>';
        }).join('');
        title = '井田空间总览';
        html = sec('自动汇总',
          '<div class="ms-f-row full ms-prop-note">井田页面由地表层和下属水平自动汇总生成，不支持拖拽、删除或编辑组件。</div>' +
          '<div class="ms-space-summary-list">' + (childSummary || '<div class="ms-empty">暂无下属水平</div>') + '</div>', 'summary');
      } else if (S.sel.length > 1) {
        title = '编组';
        var selected = S.sel.map(byId).filter(Boolean);
        var lockedCount = selected.filter(isStructureComponent).length;
        html = '<div class="ms-empty">已选中 ' + S.sel.length + ' 个组件<br>' +
          (lockedCount ? '其中 ' + lockedCount + ' 个空间树组件不可删除' : '可整体拖拽、旋转、复制、删除') + '</div>' +
          sec('批量设置', riskPick(-1) + groupEditor(), 'batch');
      } else if (S.sel.length === 1) {
        var it = byId(S.sel[0]), D = defOf(it);
        var typeName = D ? D.name : (it.type || it.ptype || '');
        var nameId = tabsId + '-field-name';
        var showLabelChecked = it.showLabel !== false;
        title = (D ? D.name : '组件') + ' 属性';
        html = sec('基本信息',
          componentMetadata(it, typeName) +
          '<div class="ms-f-row full">' +
            '<div class="ms-name-head">' +
              '<label for="' + nameId + '">组件名称</label>' +
              '<label class="ms-switch" title="是否在大屏上显示该组件名称">' +
                '<input type="checkbox" data-f="showLabel" data-t="chk"' + (showLabelChecked ? ' checked' : '') + '>' +
                '<span class="ms-switch__track"></span>' +
                '<span class="ms-switch__text">大屏显示</span>' +
              '</label>' +
            '</div>' +
            '<input class="ms-input" id="' + nameId + '" data-f="name" data-t="text" type="text" value="' + esc(it.name || typeName) + '" placeholder="' + esc(typeName) + '">' +
          '</div>', 'basic') +
          sec('图层顺序', componentLayers(it), 'layer') +
          sec('位置与尺寸', componentGeometry(it), 'geo') +
          sec('其他',
            (isStructureComponent(it) ? '<div class="ms-f-row full ms-prop-note">由空间树生成，不可删除</div>' : '') +
            (cv().scenePreset === 'first-district' ? fld('区域编码', 'zoneId', it.zoneId || '', 'text', null, true) : '') +
            fld('自定义线框色', 'color', it.color || (D && D.tint === 'green' ? '#34d399' : '#22d3ee'), 'color') +
            '<div class="ms-f-row ms-color-reset"><button type="button" class="ms-btn" data-act="color-reset">恢复默认色</button></div>', 'other') +
          sec('负责人', fld('负责姓名', 'owner', it.owner || '') + fld('联系电话', 'phone', it.phone || '', 'tel'), 'owner');
      } else {
        var c = cv();
        var curSpaceId = activeSpace ? activeSpace.id : '';
        var curSpaceName = activeSpace ? activeSpace.name : '全部空间';
        var effectiveEntryId = resolvedEntrySpaceId();
        var isEntry = curSpaceId === effectiveEntryId;
        var entryNode = effectiveEntryId ? spacesById.get(effectiveEntryId) : null;
        var entryName = entryNode ? entryNode.name : '全部空间';
        html = sec('基本信息',
          fld('当前空间名称', '', curSpaceName, 'display', null, true) +
          '<div class="ms-f-row chk full"><input type="checkbox" data-f="sp.entry" data-t="chk" id="' + tabsId + '-field-sp-entry"' + (isEntry ? ' checked' : '') + (isEntry && !activeSpace ? ' disabled' : '') + '><label for="' + tabsId + '-field-sp-entry">将当前空间作为大屏展示入口</label></div>' +
          '<div class="ms-f-row full ms-prop-note">' + (isEntry
            ? (activeSpace ? '当前空间已作为 BI 大屏展示入口（支持下级下钻），取消勾选将恢复为「全部空间」。' : '当前空间已作为 BI 大屏展示入口（支持下级下钻），可在其他空间节点中切换。')
            : '所有空间同时只能有一个大屏展示入口（当前：' + esc(entryName) + '），勾选后将在 BI 大屏上展示此空间并支持下级下钻。') + '</div>', 'basic') +
          sec('画布设置',
          fld('空间主题', 'c.theme', theme, 'select', [['sketch', '线稿浅色（参考图）'], ['dark', '暗黑大屏'], ['blueprint', '工程蓝图']]) +
          fld('吸附步长', 'c.snap', c.snap, 'select', [[1, '1 格'], [0.5, '0.5 格'], [0.25, '0.25 格'], [0, '关闭']]) +
          fld('显示组件标签', 'c.showLabels', c.showLabels, 'chk', null, true) +
          fld('显示背面透视虚线', 'c.showHidden', c.showHidden, 'chk', null, true) +
          fld('平时显示固有风险色', 'c.showBaseRisk', c.showBaseRisk, 'chk', null, true) +
          '<div class="ms-f-row full"><label>画布视角旋转（' + (Math.round(S.yaw) % 360) + '°）</label><div style="display:flex;gap:6px;align-items:center"><input type="range" min="0" max="360" step="1" data-f="c.yaw" data-t="num" value="' + Math.round(S.yaw) + '" style="flex:1"><button class="ms-btn" data-act="rot-reset" style="height:24px;padding:0 8px">回正</button></div></div>' +
          '<div class="ms-f-row full"><label>报警发光强度</label><input type="range" min="0" max="3" step="0.5" data-f="c.glow" data-t="num" value="' + c.glow + '"></div>', 'canvas') +
          '<div class="ms-empty">当前空间共 ' + curItems().length + ' 个组件（' + zones(S.level).length + ' 个监测区域）</div>';
      }
      R.propTitle.textContent = title;
      R.props.innerHTML = html;
    }

    function onPropInput(e, isChange) {
      var t = e.target, f = t.getAttribute('data-f');
      if (!f) return;
      var tp = t.getAttribute('data-t'), v;
      if (tp === 'chk') v = t.checked;
      else if (tp === 'num') v = num(t.value, 0);
      else v = t.value;
      if (f === 'sp.entry') {
        if (!isChange) return;
        var nextEntry = v ? (activeSpace ? activeSpace.id : '') : '';
        setEntrySpace(nextEntry);
        var nextName = nextEntry && spacesById.has(nextEntry) ? spacesById.get(nextEntry).name : '全部空间';
        toast(v ? '已将「' + nextName + '」设为大屏展示入口' : '已恢复「全部空间」为大屏展示入口');
        return;
      }
      if (f.indexOf('lv.') === 0) {
        var lkey = f.slice(3), clv = curLevel();
        if (lkey === 'switch') { setLevel(v); return; }
        clv[lkey] = v;
        renderLevels();
        if (isChange) { renderProps(); commit(); }
        return;
      }
      if (f.indexOf('c.') === 0) {
        var key = f.slice(2), c = cv();
        if (key === 'theme') { setTheme(v); return; }
        if (key === 'yaw') {
          applyYaw(num(v, 0), true);
          var lbl = t.closest('.ms-f-row') && t.closest('.ms-f-row').querySelector('label');
          if (lbl) lbl.textContent = '画布视角旋转（' + (Math.round(S.yaw) % 360) + '°）';
          if (isChange) commit();
          return;
        }
        if (key === 'snap') v = num(v, 0);
        if (key === 'cols' || key === 'rows') v = clamp(Math.round(v), 10, 300);
        c[key] = v;
        if (key === 'title') R.title.textContent = v;
        if (key === 'cols' || key === 'rows') renderGrid();
        applyClasses(); renderOverlay();
        if (isChange || tp === 'chk' || t.tagName === 'SELECT') commit();
        return;
      }
      var targets = S.sel.map(byId).filter(Boolean);
      if (!targets.length) return;
      targets.forEach(function (it) {
        if (f === 'rot') {
          var fp0 = fpOf(it), cx = fp0.x0 + fp0.fw / 2, cy = fp0.y0 + fp0.fd / 2;
          it.rot = +v;
          var f2 = fpOf(it);
          it.x = snap(cx - f2.fw / 2); it.y = snap(cy - f2.fd / 2);
        } else if (f === 'w' || f === 'd' || f === 'h' || f === 'width' || f === 'h2') {
          it[f] = Math.max(f === 'h' || f === 'h2' ? 0 : 0.1, v);
        } else it[f] = v;
      });
      if (['name', 'sensors', 'owner', 'phone', 'note', 'showLabel', 'zoneId'].indexOf(f) >= 0) { applyClasses(); renderOverlay(); renderLevels(); } else if (f === 'color') applyClasses();
      else scheduleRender();
      if (isChange || tp === 'chk' || t.tagName === 'SELECT' || tp === 'color') { commit(); if (f === 'rot') renderProps(); }
    }

    /* ---------------- 预览：HUD / 抽屉 / 模拟器 ---------------- */
    function renderHud() {
      if (S.mode !== 'preview') return;
      var clv = curLevel(), zsCur = zones(S.level), zsAll = zones();
      var cnt = [0, 0, 0, 0, 0], worst = 0;
      zsCur.forEach(function (z) { cnt[z.lv]++; if (z.lv && (!worst || z.lv < worst)) worst = z.lv; });
      var now = new Date();
      var al = currentAlarms().slice().sort(function (a, b) { return a.level - b.level || new Date(b.time) - new Date(a.time); });
      var zmap = {};
      zsAll.forEach(function (z) { zmap[z.zoneId] = z; });
      var stats = [1, 2, 3, 4].map(function (lv) {
        return '<div class="ms-stat" style="border-color:' + RISK[lv].color + '66;color:' + RISK[lv].color + '"><b>' + cnt[lv] + '</b><span>' + RISK[lv].name + '</span></div>';
      }).join('');
      var list = al.length ? al.map(function (a) {
        var z = zmap[a.zoneId];
        var lvTag = z ? '[' + levelName(z.level) + '] ' : '';
        return '<div class="ms-alarm" data-alarm="' + esc(a.id) + '"><i class="dot" style="background:' + RISK[a.level].color + ';box-shadow:0 0 6px ' + RISK[a.level].color + '"></i><div class="bd">' +
          '<div class="t1"><b>' + esc(a.type) + '</b><small>' + fmtTime(a.time) + '</small></div>' +
          '<div class="t2">' + esc(lvTag + (z ? z.name : a.zoneId || '未绑定区域')) + (a.message ? ' · ' + esc(a.message) : '') + '</div></div></div>';
      }).join('') : '<div class="ms-alarm-empty">✓ 暂无报警，全矿运行正常</div>';
      R.hud.innerHTML =
        '<div class="ms-card"><div class="ms-card-h"><span>' + esc(clv.name) + ' · 态势</span><small data-ref="clock">' + fmtDate(now) + '</small></div>' +
        '<div class="ms-stats">' + stats + '</div>' +
        '<div class="ms-overall"><span>本层态势</span><span class="lv" style="background:' + (worst ? RISK[worst].color : '#10b981') + '">' + (worst ? RISK[worst].name : '安全') + '</span>' +
        '<small style="color:var(--ms-text2)">本层区域 ' + zsCur.length + ' · 当前报警 ' + al.length + '</small></div></div>' +
        '<div class="ms-card" style="display:flex;flex-direction:column;min-height:0"><div class="ms-card-h">实时报警（点击自动定位）<small>' + al.length + ' 条</small></div><div class="ms-alarm-list ms-scroll">' + list + '</div></div>';
    }
    function openDrawer(id, emitIt) {
      S.drawerId = id;
      renderDrawer();
      var it = byId(id);
      if (emitIt && it) emit('onSelectZone', zoneInfo(it));
    }
    function closeDrawer() { S.drawerId = null; R.drawer.classList.remove('open'); }
    function zoneInfo(it) {
      var r = riskOf(it);
      return { item: clone(it), level: it.level || 'surface', levelName: levelName(it.level), zoneId: it.zoneId, name: it.name, risk: r.lv, riskName: RISK[r.lv].name, alarms: alarmsOf(it.zoneId).map(function (a) { return a.raw; }) };
    }
    function renderDrawer() {
      var it = S.drawerId && byId(S.drawerId);
      if (!it || S.mode !== 'preview') { R.drawer.classList.remove('open'); return; }
      var r = riskOf(it), D = defOf(it), al = alarmsOf(it.zoneId);
      var tag = function (lv) { return '<span class="ms-tag" style="background:' + (lv ? RISK[lv].color : '#10b981') + '">' + (lv ? RISK[lv].name : '正常') + '</span>'; };
      R.drawer.innerHTML = '<div class="ms-card"><div class="ms-card-h"><span>' + esc(it.name) + '</span><span class="ms-x" data-act="drawer-close">×</span></div>' +
        '<div class="ms-kv">' +
        '<span>所属水平</span><div>' + esc(levelName(it.level)) + '</div>' +
        '<span>当前态势</span><div>' + tag(r.lv) + '</div>' +
        '<span>区域编码</span><div>' + esc(it.zoneId || '-') + '</div>' +
        '<span>设施类型</span><div>' + esc(D ? D.name : '-') + '</div>' +
        '<span>固有风险</span><div>' + (it.baseRisk ? tag(+it.baseRisk) : '-') + '</div>' +
        '<span>安全负责人</span><div>' + esc(it.owner || '-') + '</div>' +
        '<span>应急电话</span><div>' + esc(it.phone || '-') + '</div>' +
        '<span>关联测点</span><div>' + esc(it.sensors || '-') + '</div>' +
        (it.note ? '<span>备注</span><div>' + esc(it.note) + '</div>' : '') +
        '</div><div class="ms-card-h" style="border-top:1px solid var(--ms-border)">区域报警<small>' + al.length + ' 条</small></div>' +
        '<div class="ms-alarm-list ms-scroll">' + (al.length ? al.map(function (a) {
          return '<div class="ms-alarm" data-alarm="' + esc(a.id) + '"><i class="dot" style="background:' + RISK[a.level].color + '"></i><div class="bd"><div class="t1"><b>' + esc(a.type) + '</b><small>' + fmtTime(a.time) + '</small></div>' +
            '<div class="t2">' + RISK[a.level].name + (a.message ? ' · ' + esc(a.message) : '') + '</div></div>' +
            '<button class="ms-btn" data-act="ack" data-id="' + esc(a.id) + '" style="height:22px">消警</button></div>';
        }).join('') : '<div class="ms-alarm-empty">该区域暂无报警</div>') + '</div></div>';
      R.drawer.classList.add('open');
    }
    function renderSim() {
      var zs = zones();
      R.sim.style.display = S.simOpen && S.mode === 'preview' ? '' : 'none';
      if (!S.simOpen) return;
      var keep = {};
      R.sim.querySelectorAll('[data-s]').forEach(function (n) { keep[n.getAttribute('data-s')] = n.value; });
      R.sim.innerHTML = '<div class="ms-card"><div class="ms-card-h">报警模拟器<span class="ms-x" data-act="sim">×</span></div><div class="ms-sec-b">' +
        '<div class="ms-f-row full"><label>区域</label><select class="ms-select" data-s="zone">' + zs.map(function (z) { return '<option value="' + esc(z.zoneId) + '">' + esc('[' + levelName(z.level) + '] ' + z.name + '（' + z.zoneId + '）') + '</option>'; }).join('') + '</select></div>' +
        '<div class="ms-f-row"><label>等级</label><select class="ms-select" data-s="level">' + [1, 2, 3, 4].map(function (l) { return '<option value="' + l + '">' + RISK[l].name + '</option>'; }).join('') + '</select></div>' +
        '<div class="ms-f-row"><label>类型</label><select class="ms-select" data-s="type">' + ALARM_TYPES.map(function (t) { return '<option>' + t + '</option>'; }).join('') + '</select></div>' +
        '<div class="ms-f-row full"><label>描述</label><input class="ms-input" data-s="msg" placeholder="如: CH4 1.2%（阈值 1.0%）"></div>' +
        '<div class="ms-f-row full" style="flex-direction:row;gap:6px"><button class="ms-btn primary" data-act="sim-add">添加报警</button><button class="ms-btn" data-act="sim-rand">随机 3 条</button><button class="ms-btn danger" data-act="clear-alarms">清空</button></div>' +
        '</div></div>';
      R.sim.querySelectorAll('[data-s]').forEach(function (n) { var k = n.getAttribute('data-s'); if (keep[k] != null && keep[k] !== '') n.value = keep[k]; });
    }

    function activeAlarmListForBar() {
      if (spaceReady) {
        if (activeSpace) {
          var sum = getSpaceAlarmSummary(activeSpace.id);
          return sum ? sum.alarms : [];
        }
        var seen = {}, all = [], rootZones = {};
        items().forEach(function (it) { if (it && it.zoneId) rootZones[it.zoneId] = 1; });
        S.alarms.forEach(function (a) {
          var matchRoot = !a.spaceId && a.zoneId && rootZones[a.zoneId];
          if (matchRoot && !seen[a.id]) { seen[a.id] = 1; all.push(a); }
        });
        spaceRoots.forEach(function (node) {
          var s = getSpaceAlarmSummary(node.id);
          if (!s) return;
          s.alarms.forEach(function (a) {
            if (!seen[a.id]) { seen[a.id] = 1; all.push(a); }
          });
        });
        return all;
      }
      return currentAlarms();
    }

    function renderAlarmBar() {
      if (!R.alarmBar) return;
      var show = S.mode === 'preview' && (!S.canvasOnly || S.hostFullscreen);
      R.alarmBar.hidden = !show;
      root.classList.toggle('has-alarm-bar', show);
      if (!show) return;
      var list = activeAlarmListForBar();
      var cnt = [0, 0, 0, 0, 0];
      list.forEach(function (a) {
        var lv = clamp(Math.round(+a.level || 3), 1, 4);
        cnt[lv]++;
      });
      var itemsMeta = [
        { lv: 1, label: '重大预警' },
        { lv: 2, label: '较大风险' },
        { lv: 3, label: '一般预警' },
        { lv: 4, label: '低风险预警' }
      ];
      R.alarmBar.innerHTML = itemsMeta.map(function (m) {
        var c = cnt[m.lv];
        return '<div class="ms-alarm-pill' + (c ? ' is-active' : ' is-zero') + '" style="--rc:' + RISK[m.lv].color + '">' +
          '<i class="ms-alarm-pill__dot"></i>' +
          '<span class="ms-alarm-pill__label">' + m.label + '</span>' +
          '<b class="ms-alarm-pill__num">' + c + '</b>' +
          '</div>';
      }).join('');
    }

    function setHostFullscreen(active) {
      var next = !!active;
      if (S.hostFullscreen === next) return;
      S.hostFullscreen = next;
      root.classList.toggle('is-host-fullscreen', next);
      renderAlarmBar();
    }

    function refreshStatus() {
      invalidateSpaceAlarmCache();
      applyClasses();
      renderOverlay();
      renderLevels();
      renderSpaceNavigation();
      renderAlarmBar();
      renderHud();
      renderDrawer();
      emit('onAlarmChange');
    }

    /* ---------------- 工具栏 / 模式 / 主题 ---------------- */
    function updateToolbar() {
      root.querySelectorAll('[data-act="mode-edit"]').forEach(function (b) { b.classList.toggle('on', S.mode === 'edit'); });
      root.querySelectorAll('[data-act="mode-preview"]').forEach(function (b) { b.classList.toggle('on', S.mode === 'preview'); });
      var q = function (a) { return root.querySelector('[data-act="' + a + '"]'); };
      if (q('undo')) q('undo').disabled = S.hi <= 0;
      if (q('redo')) q('redo').disabled = S.hi >= S.hist.length - 1;
      ['rotate', 'dup'].forEach(function (a) { if (q(a)) q(a).disabled = !S.sel.length; });
      var del = q('del');
      var lockedSelection = S.sel.length && S.sel.every(function (id) { return isStructureComponent(byId(id)); });
      if (del) {
        del.disabled = !S.sel.length || lockedSelection;
        del.title = lockedSelection ? '空间树生成的组件不可删除' : '删除 Delete';
      }
      ['import', 'clear'].forEach(function (a) { if (q(a)) q(a).disabled = !!activeSpace; });
      if (q('demo')) {
        var district = firstDistrictPreset(activeSpace);
        q('demo').disabled = !!activeSpace && !district;
        q('demo').textContent = district ? '载入参考布局' : '示例';
      }
      if (q('sim')) q('sim').classList.toggle('on', S.simOpen);
    }
    function applyTheme() {
      cv().theme = theme;
      root.classList.toggle('theme-sketch', theme === 'sketch');
      root.classList.toggle('theme-blueprint', theme === 'blueprint');
      root.classList.toggle('ms-first-district', cv().scenePreset === 'first-district');
      R.title.textContent = cv().title || DEFAULT_CANVAS.title;
    }
    function setTheme(next, silent) {
      if (themes.indexOf(next) < 0 || next === theme) return;
      theme = next;
      applyTheme();
      renderOverlay();
      var select = R.props.querySelector('[data-f="c.theme"]');
      if (select) select.value = theme;
      if (!silent) emit('onThemeChange', theme);
    }
    function setMode(m) {
      m = m === 'preview' ? 'preview' : 'edit';
      if (readonly) m = 'preview';
      var changed = S.mode !== m;
      S.mode = m;
      S.nav = m === 'preview' ? 'pan' : 'select';
      root.classList.toggle('mode-edit', m === 'edit');
      root.classList.toggle('mode-preview', m === 'preview');
      setTool(null);
      if (m === 'preview') closeDrawer();
      invalidateSpaceAlarmCache();
      renderAlarmBar();
      requestAnimationFrame(function () {
        // Rebuild SVG groups so structure-generated components gain or lose preview drill-down targets.
        renderScene(); renderSpaceNavigation(); renderAlarmBar(); renderProps(); renderHud(); renderSim(); updateNavUI(); updateToolbar();
        if (changed) fit(true);
      });
      if (changed) emit('onModeChange', m);
    }

    /* ---------------- 导入导出弹窗 ---------------- */
    function modal(title, text, okText, onOk, extraBtn) {
      var m = document.createElement('div');
      m.className = 'ms-modal-mask';
      m.innerHTML = '<div class="ms-modal"><div class="ms-panel-h">' + esc(title) + '<span class="ms-x">×</span></div><textarea class="ms-textarea"></textarea><div class="ms-modal-f">' + (extraBtn || '') + '<button class="ms-btn" data-m="cancel">取消</button><button class="ms-btn primary" data-m="ok">' + esc(okText) + '</button></div></div>';
      var ta = m.querySelector('textarea');
      ta.value = text || '';
      m.addEventListener('click', function (e) {
        var a = e.target.getAttribute('data-m');
        if (e.target === m || e.target.classList.contains('ms-x') || a === 'cancel') m.remove();
        else if (a === 'ok') { if (onOk(ta.value, m) !== false) m.remove(); }
        else if (a === 'file') {
          var inp = document.createElement('input');
          inp.type = 'file'; inp.accept = '.json,application/json';
          inp.onchange = function () { var f = inp.files[0]; if (!f) return; var rd = new FileReader(); rd.onload = function () { ta.value = rd.result; }; rd.readAsText(f); };
          inp.click();
        } else if (a === 'download') {
          var blob = new Blob([ta.value], { type: 'application/json' }), url = URL.createObjectURL(blob), ln = document.createElement('a');
          ln.href = url; ln.download = 'mine-space-layout.json'; ln.click();
          setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        }
      });
      root.appendChild(m);
      ta.focus();
    }

    function syncFullscreen() {
      var active = document.fullscreenElement === root || root.classList.contains('is-viewport-fullscreen');
      var text = active ? '退出全屏' : '全屏';
      if (R.fullscreen.textContent === text) return;
      R.fullscreen.textContent = text;
      fit(false);
    }
    function setViewportFullscreen(active) {
      root.classList.toggle('is-viewport-fullscreen', active);
      syncFullscreen();
    }
    function onAct(act, btn) {
      switch (act) {
        case 'close-editor': emit('onClose'); break;
        case 'save': saveLayout(); break;
        case 'highlight-group': highlightGroup(btn.getAttribute('data-group-name')); break;
        case 'layer-up': changeComponentLayer(1, btn); break;
        case 'layer-down': changeComponentLayer(-1, btn); break;
        case 'layer-auto': changeComponentLayer(0, btn); break;
        case 'mode-edit': setMode('edit'); break;
        case 'mode-preview': setMode('preview'); break;
        case 'undo': undo(); break;
        case 'redo': redo(); break;
        case 'rotate': rotateSel(); break;
        case 'dup': dupSel(); break;
        case 'del': delSel(); break;
        case 'fit': fit(true); break;
        case 'nav-select': setNavMode('select'); break;
        case 'nav-pan': setNavMode('pan'); break;
        case 'nav-rotate': setNavMode('rotate'); break;
        case 'rot-ccw': rotateView(-45, true, true); break;
        case 'rot-cw': rotateView(45, true, true); break;
        case 'rot-reset': setRotation(0, true, true); break;
        case 'zoom-in': { var s = stageSize(); zoomAt(1.25, s.w / 2, s.h / 2); break; }
        case 'zoom-out': { var s2 = stageSize(); zoomAt(0.8, s2.w / 2, s2.h / 2); break; }
        case 'theme': setTheme(themes[(themes.indexOf(theme) + 1) % themes.length]); break;
        case 'fullscreen':
          if (root.classList.contains('is-viewport-fullscreen')) {
            setViewportFullscreen(false);
          } else if (document.fullscreenElement === root) {
            document.exitFullscreen().catch(function () { toast('无法退出全屏'); });
          } else if (root.requestFullscreen) {
            root.requestFullscreen().catch(function () { setViewportFullscreen(true); });
          } else setViewportFullscreen(true);
          break;
        case 'export':
          navigator.clipboard && navigator.clipboard.writeText(JSON.stringify(getLayout(), null, 2)).catch(function () {});
          modal('导出布局 JSON（已尝试复制到剪贴板）', JSON.stringify(getLayout(), null, 2), '关闭', function () {}, '<button class="ms-btn" data-m="download">下载文件</button>');
          break;
        case 'import':
          if (items().some(isStructureComponent)) { toast('当前画布包含空间树组件，不能直接替换'); break; }
          modal('导入布局 JSON', '', '导入', function (txt) {
            try { setLayout(JSON.parse(txt)); commit(); toast('导入成功'); } catch (e) { alert('JSON 解析失败：' + e.message); return false; }
          }, '<button class="ms-btn" data-m="file">从文件选择…</button>');
          break;
        case 'demo': {
          var district = firstDistrictPreset(activeSpace);
          if (district) {
            if (items().length && !confirm('载入参考布局将替换当前一采区画布，已保存的布局可用撤销恢复。是否继续？')) break;
            var layout = syncStructureComponents(district.create(activeSpace, cv()), activeSpace);
            S.previewAlarms = previewAlarmsForSpace(activeSpace, layout);
            setLayout(layout); commit(); toast('已载入一采区参考布局');
            break;
          }
          if (!MS.demoLayout) { toast('未加载 demo-layout.js'); break; }
          if (items().some(isStructureComponent)) { toast('当前画布包含空间树组件，不能直接替换'); break; }
          if (items().length && !confirm('载入示例将替换当前画布，是否继续？')) break;
          setLayout(MS.demoLayout); commit(); break;
        }
        case 'clear': {
          var current = curItems();
          var removable = current.filter(function (it) { return !isStructureComponent(it); });
          if (!removable.length) {
            if (current.length) toast('空间树生成的组件不可删除');
            break;
          }
          var prompt = '确定清空当前层（' + curLevel().name + '）上的' + (removable.length < current.length ? '普通组件？空间树组件将保留。' : '全部组件？');
          if (!confirm(prompt)) break;
          S.layout.items = items().filter(function (it) { return (it.level || 'surface') !== S.level || isStructureComponent(it); });
          S.sel = []; renderScene(); renderProps(); commit(); break;
        }
        case 'level-add': {
          var idx = levels().length;
          var depth = -(idx * 200 + 150);
          var nlv = { id: uid('lv'), name: idx + '水平', elev: depth + 'm', kind: 'ug' };
          levels().push(nlv);
          setLevel(nlv.id);
          commit();
          toast('已新增并切换至 ' + nlv.name + ' (' + nlv.elev + ')');
          break;
        }
        case 'level-del': {
          if (levels().length <= 1) { toast('至少保留一个层'); break; }
          var clv2 = curLevel();
          if (curItems().some(isStructureComponent)) { toast('当前层包含空间树组件，不可删除'); break; }
          if (!confirm('确定删除「' + clv2.name + '」及其包含的 ' + curItems().length + ' 个组件？')) break;
          S.layout.items = items().filter(function (it) { return (it.level || 'surface') !== clv2.id; });
          S.layout.levels = levels().filter(function (l) { return l.id !== clv2.id; });
          setLevel(levels()[0].id);
          commit();
          break;
        }
        case 'sim': S.simOpen = !S.simOpen; renderSim(); updateToolbar(); break;
        case 'sim-add': {
          var z = R.sim.querySelector('[data-s="zone"]').value;
          if (!z) { toast('画布中没有绑定区域编码的组件'); break; }
          addAlarm({ spaceId: activeSpace ? activeSpace.id : '', zoneId: z, level: +R.sim.querySelector('[data-s="level"]').value, type: R.sim.querySelector('[data-s="type"]').value, message: R.sim.querySelector('[data-s="msg"]').value });
          focusZone(z);
          break;
        }
        case 'sim-rand': {
          var zs = zones();
          if (!zs.length) break;
          for (var i = 0; i < 3; i++) {
            var zz = zs[Math.floor(Math.random() * zs.length)];
            addAlarm({ spaceId: activeSpace ? activeSpace.id : '', zoneId: zz.zoneId, level: 1 + Math.floor(Math.random() * 4), type: ALARM_TYPES[Math.floor(Math.random() * ALARM_TYPES.length)], message: '模拟报警 #' + Math.floor(Math.random() * 1000) });
          }
          break;
        }
        case 'clear-alarms': clearAlarms(); break;
        case 'drawer-close': closeDrawer(); break;
        case 'ack': {
          var id = btn.getAttribute('data-id'), a = currentAlarms().filter(function (x) { return x.id === id; })[0];
          if (a) { emit('onAlarmClear', a.raw); if (opts.autoClear !== false) removeAlarm(id); }
          break;
        }
        case 'color-reset': S.sel.map(byId).forEach(function (it) { if (it) delete it.color; }); applyClasses(); renderProps(); commit(); break;
      }
    }

    /* ---------------- 事件绑定 ---------------- */
    var L = [];
    var drillPress = null;
    function on(t, ev, fn, o) { t.addEventListener(ev, fn, o); L.push([t, ev, fn, o]); }

    on(root, 'click', function (e) {
      var space = e.target.closest('[data-space]');
      if (space) {
        if (canvasDrill && e.detail && drillPress && R.spaceLinks.contains(space)
          && Math.hypot(e.clientX - drillPress[0], e.clientY - drillPress[1]) > 5) return;
        openSpace(space.getAttribute('data-space'));
        return;
      }
      var lvb = e.target.closest('[data-lv]');
      if (lvb && root.contains(lvb)) { setLevel(lvb.getAttribute('data-lv')); return; }
      var b = e.target.closest('[data-act]');
      if (b && root.contains(b) && !b.disabled) { onAct(b.getAttribute('data-act'), b); return; }
      var co = e.target.closest('[data-callout]');
      if (co) { focusZone(co.getAttribute('data-callout')); return; }
      var al = e.target.closest('[data-alarm]');
      if (al) {
        var a = currentAlarms().filter(function (x) { return x.id === al.getAttribute('data-alarm'); })[0];
        if (a) { emit('onAlarmClick', a.raw); focusZone(a.zoneId); }
        return;
      }
      var sh = e.target.closest('.ms-sec-h, .ms-cat-h');
      if (sh) {
        if (sh.classList.contains('ms-cat-h')) {
          var catEl = sh.parentNode;
          var catKey = catEl.getAttribute('data-cat');
          if (catEl.classList.contains('closed')) {
            openLibCats = openLibCats.filter(function (k) { return k !== catKey; });
            openLibCats.push(catKey);
            if (openLibCats.length > 2) openLibCats = openLibCats.slice(-2);
          } else {
            openLibCats = openLibCats.filter(function (k) { return k !== catKey; });
          }
          syncLibCats();
        } else {
          sh.parentNode.classList.toggle('closed');
        }
        return;
      }
      var rk = e.target.closest('[data-risk]');
      if (rk) {
        var lv = +rk.getAttribute('data-risk');
        S.sel.map(byId).forEach(function (it) { if (it) it.baseRisk = lv; });
        refreshStatus(); renderProps(); commit();
        return;
      }
      var li = e.target.closest('.ms-lib-item');
      if (li) {
        var tp = li.getAttribute('data-type'), pt = li.getAttribute('data-ptype');
        if (isRegionLibraryType(tp)) { setTool(null); toast(REGION_PLACEMENT_HINT); return; }
        if (isDerivedMinefield()) { toast('井田页面不支持编辑，请进入下属空间配置'); return; }
        var cur = S.tool && (S.tool.type === tp && tp || S.tool.ptype === pt && pt);
        if (cur) setTool(null);
        else setTool(tp ? { kind: 'shape', type: tp } : { kind: 'path', ptype: pt });
      }
    });
    on(root, 'keydown', function (e) {
      var link = e.target.closest('g[data-space][role="button"]');
      if (!link || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      e.stopPropagation();
      openSpace(link.getAttribute('data-space'));
      R.stage.focus({ preventScroll: true });
    });
    on(R.props, 'input', function (e) { onPropInput(e, false); });
    on(R.props, 'change', function (e) { onPropInput(e, true); });
    on(R.props, 'focusout', function (e) {
      if (e.target.name === 'groupName') saveGroupField(e.target);
    });
    on(R.componentsTab, 'click', function () { showLibraryTab(false); });
    on(R.spacesTab, 'click', function () { showLibraryTab(true); });
    on(R.libraryTabs, 'keydown', function (e) {
      var showSpaces;
      if (e.key === 'Home') showSpaces = false;
      else if (e.key === 'End') showSpaces = true;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') showSpaces = e.target === R.componentsTab;
      else return;
      e.preventDefault();
      e.stopPropagation();
      showLibraryTab(showSpaces);
      (showSpaces ? R.spacesTab : R.componentsTab).focus();
    });
    on(R.search, 'input', function () {
      var q = R.search.value.trim().toLowerCase();
      R.lib.querySelectorAll('.ms-lib-item').forEach(function (n) {
        n.style.display = !q || n.getAttribute('data-name').toLowerCase().indexOf(q) >= 0 ? '' : 'none';
      });
      if (q) {
        R.lib.querySelectorAll('.ms-cat').forEach(function (c) {
          var hasVisible = Array.prototype.some.call(c.querySelectorAll('.ms-lib-item'), function (n) { return n.style.display !== 'none'; });
          c.classList.toggle('closed', !hasVisible);
        });
      } else {
        syncLibCats();
      }
    });
    on(R.lib, 'dragstart', function (e) {
      var li = e.target.closest('.ms-lib-item');
      if (S.mode !== 'edit' || !li) { e.preventDefault(); return; }
      var type = li.getAttribute('data-type');
      if (isRegionLibraryType(type)) {
        e.preventDefault();
        setTool(null);
        toast(REGION_PLACEMENT_HINT);
        return;
      }
      if (isDerivedMinefield()) { e.preventDefault(); return; }
      S.dragType = { type: type, ptype: li.getAttribute('data-ptype') };
      e.dataTransfer.setData('text/plain', S.dragType.type || S.dragType.ptype);
      e.dataTransfer.effectAllowed = 'copy';
    });
    on(R.lib, 'dragend', function () { S.dragType = null; S.cursor = null; renderEdit(); });
    on(R.stage, 'dragover', function (e) {
      if (!S.dragType) return;
      e.preventDefault();
      S.cursor = toWorld(e);
      renderEdit();
    });
    on(R.stage, 'dragleave', function () { S.cursor = null; renderEdit(); });
    on(R.stage, 'drop', function (e) {
      if (S.mode !== 'edit' || !S.dragType) return;
      e.preventDefault();
      var w = toWorld(e), t = S.dragType;
      S.dragType = null;
      S.cursor = null;
      if (t.ptype) {
        setTool({ kind: 'path', ptype: t.ptype });
        S.draft.push([snap(w[0]), snap(w[1])]);
        renderEdit();
        R.stage.focus({ preventScroll: true });
      } else {
        setTool(null);
        addShape(t.type, w[0], w[1]);
      }
    });
    if (!canvasDrill) {
      on(R.svg, 'pointerdown', onDown);
      on(R.svg, 'pointermove', onMove);
      on(R.svg, 'pointerup', onUp);
      on(R.svg, 'pointercancel', onUp);
    } else {
      on(R.svg, 'pointerdown', function (e) { drillPress = [e.clientX, e.clientY]; });
    }
    // 指南针按钮：点击回正 0°，按住左右拖拽可自由 360° 旋转画布
    var cpOp = null;
    if (R.compass) {
      on(R.compass, 'pointerdown', function (e) {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        R.compass.setPointerCapture(e.pointerId);
        if (S.rotAnim) { cancelAnimationFrame(S.rotAnim); S.rotAnim = 0; }
        var vc = viewCenter();
        cpOp = { sx: e.clientX, yaw0: S.yaw, moved: false, pivot: { scx: vc[0], scy: vc[1], world: iso.unproj((vc[0] - S.tx) / S.k, (vc[1] - S.ty) / S.k, S.cam) } };
        R.stage.classList.add('rotating');
      });
      on(R.compass, 'pointermove', function (e) {
        if (!cpOp) return;
        var dx = e.clientX - cpOp.sx;
        if (Math.abs(dx) > 3) cpOp.moved = true;
        if (cpOp.moved) scheduleYaw(cpOp.yaw0 + dx * 0.65, cpOp.pivot);
      });
      var endCompass = function (e) {
        if (!cpOp) return;
        var c = cpOp;
        cpOp = null;
        R.stage.classList.remove('rotating');
        try { R.compass.releasePointerCapture(e.pointerId); } catch (er) { /* noop */ }
        if (!c.moved) { setRotation(0, true, true); }
        else {
          if (S.pendingYaw != null) { applyYaw(S.pendingYaw, S.pendingPivot); S.pendingYaw = null; }
          if (S.mode === 'edit') { if (!S.sel.length) renderProps(); commit(); }
        }
      };
      on(R.compass, 'pointerup', endCompass);
      on(R.compass, 'pointercancel', endCompass);
    }
    on(R.svg, 'wheel', onWheel, { passive: false });
    on(R.svg, 'contextmenu', function (e) { e.preventDefault(); });
    on(R.svg, 'dblclick', function (e) { if (S.mode === 'edit' && S.tool && S.tool.kind === 'path') finishDraft(); });
    on(root, 'mouseenter', function () { S.hover = true; });
    on(root, 'mouseleave', function () { S.hover = false; S.cursor = null; if (S.tool) renderEdit(); });
    on(window, 'keydown', onKey);
    on(window, 'keyup', onKeyUp);
    on(document, 'fullscreenchange', syncFullscreen);
    on(window, 'keydown', function (e) {
      if (e.key === 'Escape' && root.classList.contains('is-viewport-fullscreen')) {
        e.stopImmediatePropagation();
        setViewportFullscreen(false);
      }
    }, true);
    var ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(function () {
      scheduleOverlay();
      if (S.canvasOnly) fit(false);
    }) : null;
    if (ro) ro.observe(R.stage);
    S.timers.push(setInterval(function () {
      var c = R.hud.querySelector('[data-ref="clock"]');
      if (c) c.textContent = fmtDate(new Date());
    }, 1000));

    /* ---------------- 对外 API ---------------- */
    function getLayout() { return clone(S.layout); }
    function setLayout(l) {
      S.layout = normalizeLayout(l);
      S.yaw = (((num(cv().yaw, 0) % 360) + 360) % 360);
      S.cam = iso.makeCam(S.yaw);
      if (!levels().some(function (lv) { return lv.id === S.level; })) S.level = levels()[0].id;
      S.sel = [];
      S.highlightedGroup = '';
      S.cache = {};
      spaceTileCache = null;
      applyTheme(); renderGrid(); renderScene(); renderProps(); renderAlarmBar(); renderHud(); renderSim(); updateNavUI();
      if (S.canvasOnly) fit(false);
      requestAnimationFrame(function () { fit(false); });
    }
    function setAlarms(list) { S.alarms = (list || []).map(normAlarm); S.previewCleared = true; S.dismissedPreviewIds = {}; refreshStatus(); renderSim(); }
    function addAlarm(a) {
      var n = normAlarm(a);
      S.alarms = S.alarms.filter(function (x) { return x.id !== n.id; });
      S.alarms.push(n);
      refreshStatus();
      return n.id;
    }
    function removeAlarm(id) {
      var sid = String(id);
      S.alarms = S.alarms.filter(function (x) { return x.id !== sid; });
      S.previewAlarms = S.previewAlarms.filter(function (x) { return x.id !== sid; });
      S.dismissedPreviewIds[sid] = true;
      refreshStatus();
    }
    function clearAlarms() { S.alarms = []; S.previewAlarms = []; S.previewCleared = true; S.dismissedPreviewIds = {}; refreshStatus(); }
    function focusZone(key) {
      var its = items().filter(function (it) { return it.zoneId === key || it.id === key; });
      if (!its.length) return false;
      var targetLv = its[0].level || 'surface';
      if (targetLv !== S.level) setLevel(targetLv, true);
      its = curItems().filter(function (it) { return it.zoneId === key || it.id === key; });
      var b = null;
      its.forEach(function (it) { if (S.itemBounds[it.id]) b = unionB(b, S.itemBounds[it.id]); });
      if (!b) return false;
      var s = stageSize(), offL = S.mode === 'preview' && !S.canvasOnly && s.w > 900 ? 320 : 0, offR = (S.drawerId || S.mode === 'preview') && !S.canvasOnly ? 340 : 0;
      var vw = s.w - offL - offR, bw = Math.max(80, b.x1 - b.x0), bh = Math.max(80, b.y1 - b.y0);
      var k = clamp(Math.min(vw / bw, s.h / bh) * 0.45, 0.5, 2.6);
      var cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
      animateView(k, offL + vw / 2 - cx * k, s.h / 2 - cy * k);
      setTimeout(function () {
        its.forEach(function (it) {
          R.scene.querySelectorAll('[data-id="' + it.id + '"]').forEach(function (g) {
            g.classList.remove('flash'); void g.getBoundingClientRect(); g.classList.add('flash');
            setTimeout(function () { g.classList.remove('flash'); }, 2800);
          });
        });
      }, 300);
      if (S.mode === 'preview') openDrawer(its[0].id, false);
      return true;
    }
    function getZoneStatus(levelId) {
      return zones(levelId).map(function (z) {
        return { zoneId: z.zoneId, level: z.level, levelName: levelName(z.level), name: z.name, risk: z.lv, riskName: RISK[z.lv].name, baseRisk: z.base, alarmCount: z.alarms.length };
      });
    }
    function destroy() {
      L.forEach(function (x) { x[0].removeEventListener(x[1], x[2], x[3]); });
      if (ro) ro.disconnect();
      if (S.rotAnim) cancelAnimationFrame(S.rotAnim);
      if (S.rafRot) cancelAnimationFrame(S.rafRot);
      S.timers.forEach(clearInterval);
      root.remove();
    }

    /* ---------------- 初始化 ---------------- */
    if (readonly) root.classList.add('readonly');
    buildLibrary();
    renderSpaceNavigation();
    applyTheme();
    renderGrid();
    root.classList.add(S.mode === 'edit' ? 'mode-edit' : 'mode-preview');
    renderScene();
    commit(true);
    renderProps();
    renderAlarmBar();
    renderHud();
    updateNavUI();
    updateToolbar();
    requestAnimationFrame(function () { fit(false); });

    return {
      root: root,
      getLayout: getLayout,
      setLayout: function (l) { setLayout(l); commit(true); },
      setAlarms: setAlarms,
      addAlarm: addAlarm,
      removeAlarm: removeAlarm,
      clearAlarms: clearAlarms,
      getAlarms: function () { return S.alarms.map(function (a) { return a.raw; }); },
      getSpaceAlarmSummary: function (id) {
        var s = getSpaceAlarmSummary(id);
        return s ? {
          count: s.count,
          ownCount: s.ownCount,
          childCount: s.childCount,
          worst: s.worst,
          ownWorst: s.ownWorst,
          childWorst: s.childWorst,
          alarms: s.alarms.map(function (a) { return a.raw; })
        } : null;
      },
      setMode: setMode,
      getMode: function () { return S.mode; },
      setLevel: function (id) { setLevel(id); },
      getLevel: function () { return S.level; },
      getLevels: function () { return clone(levels()); },
      projectSurfaceLayout: projectSurfaceLayout,
      setSpaceTree: setSpaceTree,
      setEntrySpace: setEntrySpace,
      getEntrySpace: resolvedEntrySpaceId,
      setHostFullscreen: setHostFullscreen,
      reloadSpaceLayout: function () {
        if (!spaceReady) return false;
        openSpace(activeSpace ? activeSpace.id : '', true);
        return true;
      },
      setRotation: function (deg, animate) { setRotation(deg, animate !== false); },
      rotateView: rotateView,
      getRotation: function () { return S.yaw; },
      setNavMode: setNavMode,
      focusZone: focusZone,
      getZoneStatus: getZoneStatus,
      fit: function () { fit(true); },
      setTheme: setTheme,
      undo: undo,
      redo: redo,
      destroy: destroy
    };
  }

  MS.create = create;
  MS.RISK = RISK;
  MS.version = '1.0.0';
})();
