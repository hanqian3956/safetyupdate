/*!
 * MineSpace - 井田多层立体叠层（2.5D 地表 + 多水平垂向剖面叠放）
 * 顶层复用空间编辑器中的地表布局，井下各层保留剖面展示。
 */
(function () {
  'use strict';

  var RISK_COLORS = { 0: '#10b981', 1: '#ef4444', 2: '#f97316', 3: '#eab308', 4: '#3b82f6' };
  var RISK_NAMES = { 0: '正常', 1: '重大风险', 2: '较大风险', 3: '一般风险', 4: '低风险' };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fx(v) { return Math.round(v * 10) / 10; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function unionB(a, b) {
    if (!a) return { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 };
    return { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
  }

  function countDescendants(node, targetDepth) {
    if (!node || !Array.isArray(node.children)) return 0;
    var n = 0;
    node.children.forEach(function (ch) {
      if (targetDepth == null || ch.depth === targetDepth) n++;
      n += countDescendants(ch, targetDepth);
    });
    return n;
  }

  function isSurfaceName(name) {
    return /地表|地面|工业广场/.test(String(name || ''));
  }

  function inferElev(name, ugIndex) {
    var m = String(name || '').match(/(-?\d+\s*m)/i);
    if (m) return m[1].replace(/\s+/g, '');
    if (isSurfaceName(name)) return '±0m';
    var defaults = ['-350m', '-580m', '-780m', '-960m'];
    return defaults[ugIndex] || ('-' + (350 + ugIndex * 220) + 'm');
  }

  /* 汇总井下层的示例报警 */
  function collectLayerAlarms(alarms, ugIndex) {
    var list = Array.isArray(alarms) ? alarms : [];
    var matched = list.filter(function (a) {
      var z = String(a && a.zoneId || '');
      if (ugIndex === 0) return /^ZONE-UG1-/.test(z);
      if (ugIndex === 1) return /^ZONE-UG2-/.test(z);
      return false;
    });
    var worst = 0;
    matched.forEach(function (a) {
      var lv = +a.level || 3;
      if (!worst || lv < worst) worst = lv;
    });
    return { count: matched.length, worst: worst };
  }

  /* 根据当前井田节点构建垂向叠层定义（从上到下：地表 ±0m → 一水平 → 二水平…） */
  function buildLayerDefs(minefieldNode, alarms, getSummary) {
    var children = Array.isArray(minefieldNode && minefieldNode.children) ? minefieldNode.children : [];
    var layers = [];
    var surfaceNode = null;
    var ugNodes = [];

    children.forEach(function (ch) {
      if (!surfaceNode && isSurfaceName(ch.name)) surfaceNode = ch;
      else ugNodes.push(ch);
    });

    // 1. 顶层：地表层（±0m）
    layers.push({
      key: 'surface',
      nodeId: surfaceNode ? surfaceNode.id : null,
      kind: 'surface',
      name: surfaceNode ? surfaceNode.name : '地表工业广场',
      elev: '±0m',
      summary: '地表布局',
      risk: 0,
      alarmCount: 0,
      isMock: false,
      ugIndex: -1
    });

    // 2. 井下真实水平层（来自空间树，汇聚该水平及所有下级采区/区段/工作面预警）
    ugNodes.forEach(function (node, idx) {
      var districts = Array.isArray(node.children) ? node.children : [];
      var faceCount = countDescendants(node, 4);
      var sum = typeof getSummary === 'function' ? getSummary(node.id) : null;
      var al = sum ? { count: sum.count, worst: sum.worst } : collectLayerAlarms(alarms, idx);
      var summary = districts.length
        ? districts.length + ' 采区' + (faceCount ? ' · ' + faceCount + ' 工作面' : '')
        : '井下水平层';
      layers.push({
        key: 'ug-' + idx,
        nodeId: node.id,
        kind: 'ug',
        name: node.name,
        elev: inferElev(node.name, idx),
        summary: summary,
        districts: districts,
        risk: al.worst || (sum ? 0 : (idx === 0 ? 2 : 3)),
        alarmCount: al.count,
        isMock: false,
        ugIndex: idx
      });
    });

    // 3. 当空间树中该井田下水平不足 2 层时，自动补一层半透明深部示意层以直观呈现多层地质叠层
    if (ugNodes.length === 0) {
      var a0 = collectLayerAlarms(alarms, 0);
      layers.push({
        key: 'ug-mock-0',
        nodeId: null,
        kind: 'ug',
        name: '一水平（示意）',
        elev: '-350m',
        summary: '可在空间架构新增',
        districts: [{ name: '一采区' }, { name: '二采区' }],
        risk: a0.worst || 2,
        alarmCount: a0.count,
        isMock: true,
        ugIndex: 0
      });
    }
    if (ugNodes.length <= 1) {
      var a1 = collectLayerAlarms(alarms, 1);
      layers.push({
        key: 'ug-mock-1',
        nodeId: null,
        kind: 'ug',
        name: '二水平（深部示意）',
        elev: '-580m',
        summary: '深部延深 · 可新增节点',
        districts: [{ name: '三采区（规划）' }],
        risk: a1.worst || 3,
        alarmCount: a1.count,
        isMock: true,
        ugIndex: 1
      });
    }

    return layers;
  }

  /* 渲染单层地质岩盘底板 */
  function renderSlab(iso, W, D, thickness, cam) {
    var b = new iso.Builder();
    var m = 2.2;
    var rim = [
      [m, 0], [W - m, 0], [W, m], [W, D - m],
      [W - m, D], [m, D], [0, D - m], [0, m]
    ];
    function contour(z) { return rim.map(function (p) { return [p[0], p[1], z]; }); }
    b.loft(contour(-thickness), contour(0), { cls: 'stack-rock', noHidden: true });
    b.flat(contour(0), { cls: 'stack-ground' });
    b.line(contour(-thickness * 0.52), { cls: 'stack-strata', thin: true, close: true });
    // 轻微内部参考网格线
    for (var x = 8; x < W - 4; x += 8) b.line([[x, 1.5, 0.02], [x, D - 1.5, 0.02]], { cls: 'stack-grid', thin: true });
    for (var y = 6; y < D - 3; y += 6) b.line([[1.5, y, 0.02], [W - 1.5, y, 0.02]], { cls: 'stack-grid', thin: true });
    return iso.renderShape(function (builder) {
      builder.solids = b.solids;
      builder.lines = b.lines;
      builder.flats = b.flats;
    }, { x: 0, y: 0, w: W, d: D, rot: 0 }, { cam: cam, hidden: false });
  }

  function textW(s) {
    var w = 0;
    s = String(s || '');
    for (var i = 0; i < s.length; i++) w += s.charCodeAt(i) > 255 ? 10.5 : 6.2;
    return w;
  }

  function stackTag(x, y, text, cls, color, badgeCount) {
    if (!text) return '';
    var w = Math.max(40, textW(text) + 14);
    var badge = badgeCount
      ? '<g class="ms-stack-tag-badge" style="--rc:' + (color || '#ef4444') + '"><circle cx="' + fx(w / 2) + '" cy="-9" r="7.5"/><text x="' + fx(w / 2) + '" y="-8.5">' + (badgeCount > 99 ? '99+' : badgeCount) + '</text></g>'
      : '';
    return '<g class="ms-stack-tag ' + (cls || '') + '" data-tx="' + fx(x) + '" data-ty="' + fx(y) + '"' +
      (color ? ' style="--dc:' + color + '"' : '') +
      ' transform="translate(' + fx(x) + ',' + fx(y) + ')">' +
      '<rect x="' + fx(-w / 2) + '" y="-9" width="' + fx(w) + '" height="18" rx="3"/>' +
      '<text y="0.5">' + esc(text) + '</text>' + badge + '</g>';
  }

  function fitSurfaceLayout(iso, layer, layout, W, D, cam, mainShaft) {
    var title = iso.proj(2.8, D - 1.2, 0.4, cam);
    var heading = stackTag(title[0], title[1], layer.name + ' · ' + layer.elev, 'is-layer-title', RISK_COLORS[layer.risk], layer.alarmCount || 0);
    if (!layout) return { html: heading, bounds: null };
    var w = Math.max(1, Number(layout.cols) || W), d = Math.max(1, Number(layout.rows) || D);
    var scale = Math.min((W - 2) / w, (D - 2) / d);
    var x = (W - w * scale) / 2, y = (D - d * scale) / 2;
    var shaft = layout.shaft;
    if (shaft && shaft[0] > 0 && shaft[0] < w && shaft[1] > 0 && shaft[1] < d) {
      scale = Math.min(scale, (mainShaft[0] - 1) / shaft[0], (W - mainShaft[0] - 1) / (w - shaft[0]),
        (mainShaft[1] - 1) / shaft[1], (D - mainShaft[1] - 1) / (d - shaft[1]));
      x = mainShaft[0] - shaft[0] * scale;
      y = mainShaft[1] - shaft[1] * scale;
    }
    var shift = iso.proj(x, y, 0, cam), b = layout.bounds;
    var html = '<g class="ms-stack-surface-scene" transform="translate(' + shift[0] + ',' + shift[1] + ') scale(' + scale + ')">' + layout.html + '</g>';
    html += layout.labels.map(function (label) {
      return stackTag(shift[0] + label.x * scale, shift[1] + label.y * scale, label.text, 'is-comp', RISK_COLORS[label.risk]);
    }).join('');
    return {
      html: html + heading,
      bounds: b && { x0: shift[0] + b.x0 * scale, y0: shift[1] + b.y0 * scale, x1: shift[0] + b.x1 * scale, y1: shift[1] + b.y1 * scale }
    };
  }

  /* 渲染单层上的 2.5D 微缩矿山场景 */
  function renderLayerContent(iso, SH, layer, W, D, cam, mainShaft, ventShaft, getSummary) {
    var parts = [];
    var tags = [];
    var bounds = null;

    function addTag(wx, wy, wz, text, cls, color, badgeCount) {
      var lp = iso.proj(wx, wy, wz || 0, cam);
      tags.push(stackTag(lp[0], lp[1], text, cls, color, badgeCount));
    }

    function addShape(type, x, y, w, d, h, extraCls, label) {
      var def = SH.map[type];
      if (!def) return;
      var p = { x: x, y: y, w: w != null ? w : def.w, d: d != null ? d : def.d, h: h != null ? h : def.h, rot: 0 };
      var r = iso.renderShape(def.build, p, { cam: cam, hidden: false });
      bounds = unionB(bounds, r.bounds);
      var mx = x + p.w / 2, my = y + p.d / 2;
      parts.push({
        html: '<g class="ms-item' + (def.tint ? ' tint-' + def.tint : '') + (extraCls ? ' ' + extraCls : '') + '">' + r.html + '</g>',
        depth: mx * cam.vx + my * cam.vy
      });
      if (label) {
        var rMatch = String(extraCls || '').match(/risk-(\d)/);
        var rCol = rMatch ? RISK_COLORS[+rMatch[1]] : null;
        addTag(mx, my, p.h + 0.6, label, 'is-comp', rCol);
      }
    }

    function addRoute(pts, width, cls) {
      var r = iso.renderShape(function (b) {
        for (var i = 1; i < pts.length; i++) {
          var a = pts[i - 1], c = pts[i], dx = c[0] - a[0], dy = c[1] - a[1], len = Math.hypot(dx, dy) || 1;
          var nx = -dy * width / (2 * len), ny = dx * width / (2 * len);
          b.flat([
            [a[0] + nx, a[1] + ny, 0.05], [c[0] + nx, c[1] + ny, 0.05],
            [c[0] - nx, c[1] - ny, 0.05], [a[0] - nx, a[1] - ny, 0.05]
          ], { cls: cls });
          b.line([[a[0], a[1], 0.08], [c[0], c[1], 0.08]], { cls: cls === 'section-route vent' ? 'section-air' : 'road-mid', dash: true, thin: true });
        }
      }, { x: 0, y: 0, w: W, d: D, rot: 0 }, { cam: cam, hidden: false });
      bounds = unionB(bounds, r.bounds);
      return '<g class="ms-item">' + r.html + '</g>';
    }

    var flatHtml = '';

    // 岩盘前角层空间名牌
    addTag(2.8, D - 1.2, 0.4, layer.name + ' · ' + layer.elev, 'is-layer-title', RISK_COLORS[layer.risk] || null, layer.alarmCount || 0);

    // 井下水平层：主运输大巷 + 回风大巷 + 井底车场（精确对准主立井）+ 真实采区区块
    flatHtml += addRoute([[5, mainShaft[1]], [W - 5, mainShaft[1]]], 2.0, 'section-route haul');
    flatHtml += addRoute([[7, ventShaft[1]], [W - 6, ventShaft[1]]], 1.4, 'section-route vent');
    flatHtml += addRoute([[mainShaft[0], ventShaft[1]], [mainShaft[0], mainShaft[1]]], 1.3, 'section-route crosscut');
    flatHtml += addRoute([[ventShaft[0], ventShaft[1]], [ventShaft[0], mainShaft[1]]], 1.3, 'section-route crosscut');

    // 井底车场对准主立井
    addShape('shaftStation', mainShaft[0] - 4.2, mainShaft[1] - 3.2, 8.4, 6.0, 5.4, 'risk-4', '井底车场');
    addShape('ugSubstation', 3.2, 4.0, 6.5, 3.8, 2.4, 'risk-3', '中央变电所');
    addShape('ugPumpHouse', 3.2, D - 7.5, 7.2, 4.4, 2.6, 'risk-4', '主排水泵房');
    addShape('refugeChamber', W - 11.5, 3.6, 7.2, 3.8, 2.4, 'risk-4', '永久避难硐室');

    // 根据空间树中该水平的真实子采区动态排布采区区块与微缩采掘设备
    var districts = layer.districts && layer.districts.length ? layer.districts : [{ name: '采区' }];
    var count = Math.min(districts.length, 3);
    var areaStartX = 16.5, areaSpanX = W - areaStartX - 3.5;
    var slotW = areaSpanX / count;
    var areaY = mainShaft[1] + 2.8, areaD = Math.max(6.8, D - areaY - 3.0);

    for (var i = 0; i < count; i++) {
      var dist = districts[i];
      var dx0 = areaStartX + i * slotW + 0.8;
      var dw = Math.max(6.5, slotW - 1.6);
      var dSum = dist && dist.id && typeof getSummary === 'function' ? getSummary(dist.id) : null;
      var dCount = dSum ? dSum.count : 0;
      var dRisk = dSum && dSum.worst ? dSum.worst : (dSum ? 0 : (i === 0 ? (layer.risk || 2) : (layer.ugIndex === 0 ? 3 : 4)));
      var dCol = RISK_COLORS[dRisk] || '#3b82f6';
      var poly = [[dx0, areaY], [dx0 + dw, areaY], [dx0 + dw, areaY + areaD], [dx0, areaY + areaD]].map(function (pt) {
        var s = iso.proj(pt[0], pt[1], 0.06, cam);
        bounds = unionB(bounds, { x0: s[0], y0: s[1], x1: s[0], y1: s[1] });
        return fx(s[0]) + ',' + fx(s[1]);
      }).join(' ');
      flatHtml += '<polygon class="ms-stack-district' + (dCount ? ' has-alarm' : '') + '" style="--dc:' + dCol + '" points="' + poly + '"/>';

      // 采区内部微缩工作面设备
      var eqCls = dRisk ? 'risk-' + dRisk : '';
      if (i % 2 === 0) {
        addShape('longwall', dx0 + 0.8, areaY + 1.0, Math.min(dw - 1.6, 11.5), Math.min(areaD - 2.0, 5.4), 2.4, eqCls);
      } else {
        addShape('headingFace', dx0 + 0.8, areaY + 1.2, Math.min(dw - 1.6, 9.5), Math.min(areaD - 2.2, 4.2), 2.3, eqCls);
      }

      // 采区名称标牌（放在区块前缘，附带汇聚预警角标）
      var lbl = String(dist.name || ('采区 ' + (i + 1)));
      addTag(dx0 + dw / 2, areaY + areaD + 0.4, 0.2, lbl, 'is-district' + (dCount ? ' has-alarm' : ''), dCol, dCount);
    }
    parts.sort(function (a, b) { return a.depth - b.depth; });
    var html = flatHtml + parts.map(function (p) { return p.html; }).join('') + tags.join('');
    return { html: html, bounds: bounds };
  }

  /* 渲染相邻两层之间的贯通立井井筒柱段 */
  function renderShaftSegment(iso, pt, zLow, zHigh, radius, isVent, cam) {
    var pLow = iso.proj(pt[0], pt[1], zLow, cam);
    var pHigh = iso.proj(pt[0], pt[1], zHigh, cam);
    var rx = radius * iso.CX * iso.T;
    var ry = radius * iso.SY * iso.T;
    var x = fx(pLow[0]), yBot = fx(pLow[1]), yTop = fx(pHigh[1]);
    var shellPath = 'M' + fx(x - rx) + ' ' + yTop + 'L' + fx(x - rx) + ' ' + yBot +
      'A' + fx(rx) + ' ' + fx(ry) + ' 0 0 0 ' + fx(x + rx) + ' ' + yBot +
      'L' + fx(x + rx) + ' ' + yTop + 'Z';
    return '<g class="ms-stack-shaft">' +
      '<path class="ms-stack-shaft-shell" d="' + shellPath + '"/>' +
      '<line class="ms-stack-shaft-core' + (isVent ? ' is-vent' : '') + '" x1="' + x + '" y1="' + yTop + '" x2="' + x + '" y2="' + yBot + '"/>' +
      '<ellipse class="ms-stack-shaft-ring" cx="' + x + '" cy="' + yBot + '" rx="' + fx(rx) + '" ry="' + fx(ry) + '"/>' +
      '</g>';
  }

  function attach(ms, opts) {
    if (!ms || !ms.root || !window.MineSpace || !window.MineSpace.iso || !window.MineSpace.shapes) return null;
    opts = opts || {};
    var iso = window.MineSpace.iso;
    var SH = window.MineSpace.shapes;
    var root = ms.root;
    var stage = root.querySelector('[data-ref="stage"]');
    var spacesPane = root.querySelector('[data-ref="spacesPane"]');
    if (!stage || !spacesPane) return null;

    var canvasOnly = !!opts.canvasOnly;
    var canvasDrill = !!opts.canvasDrill;
    var stackOnOverview = !!opts.stackOnOverview;
    var interactive = !canvasOnly || canvasDrill;

    var state = {
      enabled: opts.defaultEnabled !== false, // 井田级是否默认启用立体叠层（可一键切回平面视角）
      expanded: false,     // 层间距：紧凑 / 展开
      yaw: 0,
      hoveredKey: null,
      soloKey: null,
      spaceRoots: [],
      spacesById: new Map(),
      activeSpaceId: '',
      treeReady: false,
      dragging: false,
      dragX: 0,
      dragYaw0: 0
    };

    var W = 46, D = 26;
    var MAIN_SHAFT = [11.5, 11.5];
    var VENT_SHAFT = [35.5, 7.2];

    /* 创建轻量切换条 + 立体叠层 DOM */
    var fab = document.createElement('div');
    fab.className = 'ms-stack-fab';
    fab.hidden = true;
    stage.appendChild(fab);

    var overlay = document.createElement('div');
    overlay.className = 'ms-stack-overlay';
    overlay.hidden = true;
    overlay.innerHTML =
      '<div class="ms-stack-canvas">' +
      '<svg class="ms-stack-svg" xmlns="http://www.w3.org/2000/svg"><g data-sref="vp"></g></svg>' +
      '</div>' +
      '<aside class="ms-stack-rail" aria-label="井田垂向标高导览">' +
      '<div class="ms-stack-rail-head"><strong data-sref="mineName"></strong><span>垂向分层</span></div>' +
      '<div class="ms-stack-rail-list" data-sref="rail"></div>' +
      '</aside>' +
      '<div class="ms-stack-tip" data-sref="tip">悬停各层可抽离预览 · 点击水平层直接下钻</div>';
    stage.appendChild(overlay);

    var svgEl = overlay.querySelector('.ms-stack-svg');
    var vpEl = overlay.querySelector('[data-sref="vp"]');
    var mineNameEl = overlay.querySelector('[data-sref="mineName"]');
    var railEl = overlay.querySelector('[data-sref="rail"]');
    var tipEl = overlay.querySelector('[data-sref="tip"]');

    var curLayers = [];
    var curMinefield = null;
    var curBounds = null;
    var lastViewBox = null;

    function indexTree(nodes) {
      state.spacesById.clear();
      function walk(list, parent, depth) {
        return (Array.isArray(list) ? list : []).map(function (item) {
          var n = { id: item.id, name: item.name, parent: parent, depth: depth };
          state.spacesById.set(n.id, n);
          n.children = walk(item.children, n, depth + 1);
          return n;
        });
      }
      state.spaceRoots = walk(nodes, null, 0);
      state.treeReady = true;
    }

    function readActiveSpaceId() {
      var curBtn = spacesPane.querySelector('[aria-current="location"]');
      return curBtn ? (curBtn.getAttribute('data-space') || '') : '';
    }

    function isPreviewMode() {
      return root.classList.contains('mode-preview');
    }

    function navigateNativeSpace(id) {
      var btn = spacesPane.querySelector('[data-space="' + String(id).replace(/"/g, '\\"') + '"]');
      if (btn) {
        btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        syncState();
      }
    }

    function buildDemoLevelLayout(layer) {
      var demo = window.MineSpace && window.MineSpace.demoLayout;
      var cur = typeof ms.getLayout === 'function' ? ms.getLayout() : null;
      var targetLvId = layer.ugIndex === 0 ? 'lv-350' : 'lv-580';
      var demoItems = demo && Array.isArray(demo.items)
        ? demo.items.filter(function (it) { return it.level === targetLvId; })
        : [];
      var baseCanvas = cur && cur.canvas ? cur.canvas : (demo && demo.canvas ? demo.canvas : {});
      return {
        version: 2,
        canvas: Object.assign({}, baseCanvas, { cols: 64, rows: 64, title: layer.name, mockSpace: 2 }),
        levels: [{ id: targetLvId, name: layer.name, elev: layer.elev, kind: 'ug' }],
        items: demoItems
      };
    }

    function exitMockSubLayer() {
      if (!state.mockSubLayer) return;
      state.mockSubLayer = null;
      if (typeof ms.reloadSpaceLayout === 'function') ms.reloadSpaceLayout();
    }

    function currentMinefieldNode() {
      if (!state.activeSpaceId) {
        return stackOnOverview && state.spaceRoots.length ? state.spaceRoots[0] : null;
      }
      var node = state.spacesById.get(state.activeSpaceId);
      return node && node.depth === 0 ? node : null;
    }

    function shouldShowStack() {
      if (!state.enabled || state.mockSubLayer) return false;
      return !!currentMinefieldNode();
    }

    function renderFab() {
      if (!interactive) {
        fab.hidden = true;
        return;
      }
      if (state.mockSubLayer) {
        fab.hidden = false;
        fab.innerHTML =
          '<button type="button" data-sact="back-stack" class="on">← 返回立体叠层</button>' +
          '<span class="ms-stack-sep"></span>' +
          '<button type="button" disabled style="opacity:0.9;cursor:default">' + esc(state.mockSubLayer.name) + '（' + esc(state.mockSubLayer.elev) + '）</button>';
        return;
      }
      var mf = currentMinefieldNode();
      if (mf) {
        fab.hidden = false;
        fab.innerHTML =
          '<button type="button" data-sact="mode-stack" class="' + (state.enabled ? 'on' : '') + '">立体叠层</button>' +
          '<button type="button" data-sact="mode-flat" class="' + (!state.enabled ? 'on' : '') + '">平面视角</button>' +
          (state.enabled
            ? '<span class="ms-stack-sep"></span>' +
              '<button type="button" data-sact="toggle-gap" title="切换层间距">' + (state.expanded ? '紧凑' : '展开') + '</button>' +
              '<button type="button" data-sact="rot-ccw" title="逆时针旋转 45°">↺</button>' +
              '<button type="button" data-sact="rot-cw" title="顺时针旋转 45°">↻</button>'
            : '');
        return;
      }
      // 在「全部空间」预览页面提供一个不打扰的直达井田叠层按钮
      if (isPreviewMode() && !state.activeSpaceId && state.spaceRoots.length) {
        fab.hidden = false;
        fab.innerHTML = '<button type="button" data-sact="enter-first-stack" title="以井田多层立体叠层方式查看 ' + esc(state.spaceRoots[0].name) + '">井田立体叠层</button>';
        return;
      }
      fab.hidden = true;
    }

    function applyHoverVisuals() {
      var activeKey = state.hoveredKey || state.soloKey;
      var activeIdx = -1;
      if (activeKey) {
        for (var j = 0; j < curLayers.length; j++) {
          if (curLayers[j].key === activeKey) { activeIdx = j; break; }
        }
      }
      overlay.classList.toggle('has-focus', activeIdx >= 0);
      vpEl.querySelectorAll('.ms-stack-layer').forEach(function (g) {
        var k = g.getAttribute('data-layer');
        var idx = parseInt(g.getAttribute('data-layer-idx'), 10);
        var isHov = activeKey === k;
        var isDim = activeIdx >= 0 && !isHov;
        g.classList.toggle('is-hovered', isHov);
        g.classList.toggle('is-dimmed', isDim);
        g.classList.toggle('is-dimmed-above', isDim && idx < activeIdx);
        g.classList.toggle('is-dimmed-below', isDim && idx > activeIdx);
      });
      railEl.querySelectorAll('.ms-stack-card').forEach(function (btn) {
        btn.classList.toggle('is-hovered', activeKey === btn.getAttribute('data-layer'));
      });
      if (activeKey) {
        var found = curLayers.filter(function (l) { return l.key === activeKey; })[0];
        if (found) {
          var actionHint = '点击进入「' + esc(found.name) + '」下级页面';
          tipEl.innerHTML = '<b>' + esc(found.name) + '（' + esc(found.elev) + '）</b> · ' + esc(found.summary) + ' · ' + actionHint;
          return;
        }
      }
      tipEl.textContent = '悬停各层可抽离预览 · 点击水平层直接下钻';
    }

    function fitSvg() {
      if (!curBounds) return;
      var rect = svgEl.getBoundingClientRect();
      var sw = rect.width || 600, sh = rect.height || 360;
      var padT = canvasOnly ? 38 : 44;
      var padB = canvasOnly ? 26 : 36;
      var padX = canvasOnly ? 12 : 24;
      var bw = Math.max(80, curBounds.x1 - curBounds.x0);
      var bh = Math.max(80, curBounds.y1 - curBounds.y0);
      var availW = Math.max(40, sw - padX * 2);
      var availH = Math.max(40, sh - padT - padB);
      var k = clamp(Math.min(availW / bw, availH / bh), 0.08, 3);
      var cx = (curBounds.x0 + curBounds.x1) / 2;
      var cy = (curBounds.y0 + curBounds.y1) / 2;
      var tx = padX + availW / 2 - cx * k;
      var ty = padT + availH / 2 - cy * k;
      var key = [fx(k * 100), fx(tx), fx(ty)].join(':');
      if (key === lastViewBox) return;
      lastViewBox = key;
      vpEl.setAttribute('transform', 'translate(' + fx(tx) + ',' + fx(ty) + ') scale(' + k.toFixed(4) + ')');
      var inv = (1 / k).toFixed(4);
      vpEl.querySelectorAll('.ms-stack-tag').forEach(function (g) {
        g.setAttribute('transform', 'translate(' + g.getAttribute('data-tx') + ',' + g.getAttribute('data-ty') + ') scale(' + inv + ')');
      });
    }

    function renderStack() {
      var mf = currentMinefieldNode();
      curMinefield = mf;
      var active = shouldShowStack();
      root.classList.toggle('ms-stack-active', active);
      overlay.hidden = !active;
      renderFab();
      if (!active || !mf) return;

      var showAlarms = isPreviewMode();
      var alarms = showAlarms && typeof ms.getAlarms === 'function' ? ms.getAlarms() : [];
      var getSummary = showAlarms && typeof ms.getSpaceAlarmSummary === 'function'
        ? ms.getSpaceAlarmSummary
        : function () { return { count: 0, worst: 0 }; };
      curLayers = buildLayerDefs(mf, alarms, getSummary);
      mineNameEl.textContent = mf.name;

      var cam = iso.makeCam(state.yaw);
      var surface = curLayers[0];
      var surfaceLayout = ms.projectSurfaceLayout(surface.nodeId || mf.id, cam);
      if (surfaceLayout) {
        surface.summary = surfaceLayout.count + ' 个组件';
        surface.alarmCount = surfaceLayout.alarmCount;
        surface.risk = surfaceLayout.risk;
      }
      var dz = state.expanded ? 20 : 13.5;
      var count = curLayers.length;
      var slab = renderSlab(iso, W, D, 1.6, cam);

      var svgHtml = '';
      var totalBounds = null;

      // 从底层到顶层依次绘制（画家算法保证正确的 3D 遮挡与贯通立井关系）
      for (var i = count - 1; i >= 0; i--) {
        var layer = curLayers[i];
        var z = (count - 1 - i) * dz;
        var baseY = -z * iso.ZK * iso.T;
        var content = layer.kind === 'surface'
          ? fitSurfaceLayout(iso, layer, surfaceLayout, W, D, cam, MAIN_SHAFT)
          : renderLayerContent(iso, SH, layer, W, D, cam, MAIN_SHAFT, VENT_SHAFT, getSummary);

        // 合并当前层包围盒（平移到 baseY）
        var lb = content.bounds ? unionB(slab.bounds, content.bounds) : slab.bounds;
        totalBounds = unionB(totalBounds, { x0: lb.x0, y0: lb.y0 + baseY, x1: lb.x1, y1: lb.y1 + baseY });

        // 绘制当前层岩盘 + 设施
        var layerCls = 'ms-stack-layer ' + (layer.kind === 'surface' ? 'is-surface' : 'is-ug') +
          (layer.risk ? ' risk-' + layer.risk : '') + (layer.isMock ? ' is-mock' : '');
        svgHtml += '<g class="' + layerCls + '" data-layer="' + esc(layer.key) + '" data-layer-idx="' + i + '" transform="translate(0,' + fx(baseY) + ')">' +
          '<g class="ms-stack-layer-inner">' +
          '<g class="ms-item ms-stack-slab">' + slab.html + '</g>' +
          content.html +
          '</g></g>';

        // 绘制从当前层向上贯通到上一层的立井井筒段（夹在两层之间，立体感最强）
        if (i > 0) {
          var zNext = (count - i) * dz;
          svgHtml += renderShaftSegment(iso, MAIN_SHAFT, z, zNext, 1.15, false, cam);
          svgHtml += renderShaftSegment(iso, VENT_SHAFT, z, zNext, 0.85, true, cam);
        }
      }

      vpEl.innerHTML = svgHtml;
      curBounds = totalBounds;
      lastViewBox = null;

      // 渲染右侧垂向标高导览卡（自上而下：地表 → 一水平 → 二水平）
      railEl.innerHTML = curLayers.map(function (layer) {
        var col = RISK_COLORS[layer.risk] || '#10b981';
        var rightMeta = layer.alarmCount
          ? '<span class="ms-stack-card-badge" style="--rc:' + col + '">' + layer.alarmCount + ' 预警</span>'
          : '<span class="ms-stack-card-safe">' + (RISK_NAMES[layer.risk] || '正常') + '</span>';
        return '<button type="button" class="ms-stack-card' + (layer.isMock ? ' is-mock' : '') + '" data-layer="' + esc(layer.key) + '" style="--rc:' + col + '">' +
          '<div class="ms-stack-card-top"><span class="ms-stack-card-name" title="' + esc(layer.name) + '">' + esc(layer.name) + '</span>' +
          '<span class="ms-stack-card-elev">' + esc(layer.elev) + '</span></div>' +
          '<div class="ms-stack-card-meta"><span>' + esc(layer.summary) + '</span>' + rightMeta + '</div>' +
          '</button>';
      }).join('');

      fitSvg();
      applyHoverVisuals();
    }

    function activateLayer(key) {
      var layer = curLayers.filter(function (l) { return l.key === key; })[0];
      if (!layer) return;
      state.hoveredKey = null;
      state.soloKey = null;
      if (layer.nodeId) {
        // 下钻到真实空间树节点（如「一水平」），完全走原生空间下钻逻辑
        state.mockSubLayer = null;
        navigateNativeSpace(layer.nodeId);
        return;
      }
      if (layer.kind === 'surface') {
        // The overview preview can show the stack without opening its mine node yet.
        state.mockSubLayer = null;
        state.enabled = false;
        if (curMinefield && state.activeSpaceId !== curMinefield.id) navigateNativeSpace(curMinefield.id);
        else if (ms.getLevel() !== 'surface') ms.setLevel('surface');
        renderStack();
        return;
      }
      // 示意水平层（空间树尚未建该水平时）：直接进入对应井下水平的下级展示页面（不写入 localStorage）
      state.mockSubLayer = layer;
      if (typeof ms.setLayout === 'function') ms.setLayout(buildDemoLevelLayout(layer));
      renderStack();
    }

    /* 事件绑定（完全限制在 fab / overlay 内，零干扰原生画布事件） */
    fab.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-sact]');
      if (!btn) return;
      var act = btn.getAttribute('data-sact');
      if (act === 'back-stack') { exitMockSubLayer(); state.enabled = true; renderStack(); }
      else if (act === 'mode-stack') { exitMockSubLayer(); state.enabled = true; state.soloKey = null; renderStack(); }
      else if (act === 'mode-flat') { exitMockSubLayer(); state.enabled = false; state.hoveredKey = null; state.soloKey = null; renderStack(); }
      else if (act === 'toggle-gap') { state.expanded = !state.expanded; renderStack(); }
      else if (act === 'rot-ccw') { state.yaw = (state.yaw - 45 + 360) % 360; renderStack(); }
      else if (act === 'rot-cw') { state.yaw = (state.yaw + 45) % 360; renderStack(); }
      else if (act === 'enter-first-stack' && state.spaceRoots.length) {
        exitMockSubLayer();
        state.enabled = true;
        navigateNativeSpace(state.spaceRoots[0].id);
      }
    });

    overlay.addEventListener('pointerover', function (e) {
      if (state.dragging) return;
      var target = e.target.closest('[data-layer]');
      var key = target ? target.getAttribute('data-layer') : null;
      if (key !== state.hoveredKey) {
        state.hoveredKey = key;
        applyHoverVisuals();
      }
    });
    overlay.addEventListener('pointerleave', function () {
      if (state.hoveredKey) {
        state.hoveredKey = null;
        applyHoverVisuals();
      }
    });
    overlay.addEventListener('click', function (e) {
      if (!interactive) return;
      var card = e.target.closest('.ms-stack-card[data-layer]');
      if (card) { activateLayer(card.getAttribute('data-layer')); }
    });

    // 支持在叠层舞台上左右拖拽旋转 360° 视角；未拖拽的单击直接进入对应层的下一级页面
    svgEl.addEventListener('pointerdown', function (e) {
      if (!interactive || e.button !== 0) return;
      var layerEl = e.target.closest('.ms-stack-layer[data-layer]');
      state.dragging = true;
      state.justDragged = false;
      state.captured = false;
      state.dragX = e.clientX;
      state.dragYaw0 = state.yaw;
      state.pressLayerKey = layerEl ? layerEl.getAttribute('data-layer') : null;
    });
    var rotRaf = 0;
    svgEl.addEventListener('pointermove', function (e) {
      if (!state.dragging) return;
      var dx = e.clientX - state.dragX;
      if (Math.abs(dx) > 6) {
        if (!state.captured) {
          state.captured = true;
          try { svgEl.setPointerCapture(e.pointerId); } catch (err) {}
        }
        state.justDragged = true;
        svgEl.classList.add('is-dragging');
        state.yaw = ((state.dragYaw0 + dx * 0.45) % 360 + 360) % 360;
        if (!rotRaf) {
          rotRaf = requestAnimationFrame(function () {
            rotRaf = 0;
            renderStack();
          });
        }
      }
    });
    function endDrag(e) {
      if (!state.dragging) return;
      var clickedLayer = !state.justDragged ? state.pressLayerKey : null;
      state.dragging = false;
      state.pressLayerKey = null;
      svgEl.classList.remove('is-dragging');
      if (state.captured) {
        state.captured = false;
        try { svgEl.releasePointerCapture(e.pointerId); } catch (err) {}
      }
      if (e.type === 'pointerup' && clickedLayer) {
        activateLayer(clickedLayer);
      }
      if (state.justDragged) setTimeout(function () { state.justDragged = false; }, 60);
    }
    svgEl.addEventListener('pointerup', endDrag);
    svgEl.addEventListener('pointercancel', endDrag);

    /* 监听原生编辑器状态变化（切换空间 / 切换编辑与预览 / 切换主题） */
    function syncState() {
      var nextSpaceId = readActiveSpaceId();
      if (nextSpaceId !== state.activeSpaceId) {
        state.activeSpaceId = nextSpaceId;
        state.hoveredKey = null;
        state.soloKey = null;
        state.mockSubLayer = null;
      }
      renderStack();
    }

    // 在编辑模式下若从左侧组件库主动点击或拖拽组件，自动切到平面画布便于放置
    var libEl = root.querySelector('[data-ref="lib"]');
    function switchFlatForLib(e) {
      if (isPreviewMode() || !shouldShowStack()) return;
      if (e.target && e.target.closest && e.target.closest('.ms-lib-item')) {
        state.enabled = false;
        state.hoveredKey = null;
        state.soloKey = null;
        renderStack();
      }
    }
    if (libEl) {
      libEl.addEventListener('click', switchFlatForLib);
      libEl.addEventListener('dragstart', switchFlatForLib);
    }

    var paneObserver = new MutationObserver(syncState);
    paneObserver.observe(spacesPane, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-current'] });

    var rootObserver = new MutationObserver(syncState);
    rootObserver.observe(root, { attributes: true, attributeFilter: ['class'] });

    var resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(function () {
      if (!overlay.hidden) fitSvg();
    }) : null;
    if (resizeObserver) resizeObserver.observe(svgEl);

    // 独立直接打开 public/mine-space/index.html 时，提供默认演示树便于独立预览
    if (window.parent === window) {
      setTimeout(function () {
        if (!state.treeReady) {
          var fallbackTree = [{
            id: 'seed-bajiaojing', name: '八角井矿', children: [{
              id: 'seed-level-1', name: '一水平', children: [
                { id: 'seed-district-1', name: '一采区（盘区）', children: [{ id: 'seed-section-150', name: '150m区段', children: [{ id: 'seed-face-1', name: '1#工作面', children: [] }, { id: 'seed-face-2', name: '2#工作面', children: [] }] }] },
                { id: 'seed-district-2', name: '二采区', children: [{ id: 'seed-section-200', name: '200区段', children: [{ id: 'seed-face-3', name: '1#工作面', children: [] }] }] }
              ]
            }]
          }];
          ms.setSpaceTree(fallbackTree);
          indexTree(fallbackTree);
          syncState();
        }
      }, 260);
    }

    return {
      setSpaceTree: function (nodes) {
        indexTree(nodes);
        syncState();
      },
      sync: syncState,
      setEnabled: function (on) {
        state.enabled = !!on;
        renderStack();
      },
      destroy: function () {
        paneObserver.disconnect();
        rootObserver.disconnect();
        if (resizeObserver) resizeObserver.disconnect();
        if (libEl) {
          libEl.removeEventListener('click', switchFlatForLib);
          libEl.removeEventListener('dragstart', switchFlatForLib);
        }
        root.classList.remove('ms-stack-active');
        fab.remove();
        overlay.remove();
      }
    };
  }

  window.MineSpaceStack = { attach: attach };
})();
