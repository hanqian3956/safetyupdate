(function () {
  'use strict';
  var MS = window.MineSpace;
  var SPACE_ID = 'seed-district-1';
  var SECTION_ID = 'seed-section-150';
  var COLORS = {
    stone: '#667789', rail: '#859eb2', intake: '#42a875', returnAir: '#cd7060',
    junction: '#c5a04c', firstFace: '#438abf', secondFace: '#be685a', vehicle: '#d99b48'
  };
  var COMPONENT_PREFIX = 'first-district-';
  var ZONE_PREFIX = 'DISTRICT-ONE-';
  var BINDING_VERSION = 1;
  var zonesByItem = new Map();
  Object.entries({
    'FACE-1': ['face-blue-area', 'face-one', 'face-one-return', 'face-one-haul', 'face-one-cut', 'point-face-one'],
    'FACE-2': ['face-red-area', 'face-two', 'face-two-return', 'face-two-haul', 'face-two-cut', 'point-face-two'],
    'INTAKE': ['intake-area', 'intake', 'west-intake', 'intake-block-0', 'intake-block-1', 'intake-block-2', 'intake-block-3',
      'intake-cross-0', 'intake-cross-1', 'intake-cross-2', 'point-a1', 'point-a2', 'air-door'],
    'RETURN': ['return-area', 'return', 'point-b1', 'point-b2'],
    'WEST-RETURN': ['west-return-area', 'west-return', 'point-a3'],
    'TRANSPORT': ['transport-area', 'haul', 'track', 'transfer', 'lower-link', 'east-service', 'east-escape', 'belt', 'point-c1', 'point-c2'],
    'SECTION-150': ['section-150']
  }).forEach(function (group) {
    group[1].forEach(function (item) { zonesByItem.set(COMPONENT_PREFIX + item, ZONE_PREFIX + group[0]); });
  });

  function bind(item) {
    var zoneId = zonesByItem.get(item.id);
    if (!zoneId) return item;
    var legacyPoint = /^first-district-point-([a-c][1-3])$/.exec(item.id);
    if (item.zoneId && (!legacyPoint || item.zoneId !== ZONE_PREFIX + legacyPoint[1].toUpperCase())) return item;
    return Object.assign({}, item, { zoneId: zoneId });
  }

  function create(node, canvas) {
    var items = [];
    var section = (node.children || []).find(function (child) { return child.id === SECTION_ID; });
    var faces = section ? section.children || [] : [];

    function path(id, type, name, points, options) {
      items.push(Object.assign({ id: COMPONENT_PREFIX + id, level: 'district', kind: 'path', ptype: type,
        name: name, pts: points, showLabel: false }, options));
    }
    function shape(id, type, name, x, y, w, d, h, options) {
      items.push(Object.assign({ id: COMPONENT_PREFIX + id, level: 'district', type: type,
        name: name, x: x, y: y, w: w, d: d, h: h, rot: 0, showLabel: false }, options));
    }
    function lane(id, name, pts, width, color, options) {
      path(id, 'roadway', name, pts, Object.assign({ width: width, h: 0.95, color: color, sceneRole: 'district-lane' }, options));
    }
    function panel(id, name, left, top, right, bottom, color) {
      path(id, 'area', name, [[left, top], [right, top], [right, bottom], [left, bottom]],
        { fenced: false, color: color, sceneRole: 'district-panel' });
    }
    function zone(id, name, points, color) {
      path(id, 'area', name, points, { fenced: false, color: color, sceneRole: 'district-zone' });
    }

    path('ground', 'area', '一采区巷道底板', [[2, 10], [8, 3], [78, 3], [85, 8], [85, 56], [80, 62], [8, 62], [2, 56]],
      { fenced: false, sceneRole: 'district-ground' });
    path('strata-north', 'area', '北侧围岩边界', [[8, 3], [78, 3], [85, 8], [83, 10], [77, 6], [9, 6]],
      { fenced: false, sceneRole: 'district-strata' });
    path('strata-west', 'area', '西侧围岩边界', [[2, 10], [8, 3], [9, 6], [5, 11], [5, 55], [8, 62], [2, 56]],
      { fenced: false, sceneRole: 'district-strata' });

    zone('intake-area', '进风联巷区域', [[14.5, 7], [27.1, 7], [27.1, 48], [14.5, 48]], COLORS.intake);
    zone('return-area', '采区回风区域', [[34.2, 6.7], [40.5, 6.7], [40.5, 36], [37.8, 36], [37.8, 48.5], [34.2, 48.5]], COLORS.returnAir);
    zone('west-return-area', '西翼回风区域', [[6.6, 7], [11.2, 7], [11.2, 46], [6.6, 46]], COLORS.returnAir);
    zone('transport-area', '公共运输区域', [[27.3, 7], [33.6, 7], [33.6, 49], [83, 49], [83, 58.8], [33.6, 58.8], [33.6, 60.7], [27.3, 60.7]], COLORS.rail);
    panel('face-blue-area', '1#工作面作业带', 40, 15, 63, 23, COLORS.firstFace);
    panel('face-red-area', '2#工作面作业带', 40, 35.5, 63, 44.5, COLORS.secondFace);
    [[13, 20], [22, 29], [31, 37], [39, 45]].forEach(function (span, i) {
      panel('intake-block-' + i, '进风联巷隔离带 ' + (i + 1), 17.6, span[0], 24.4, span[1], COLORS.intake);
    });

    lane('haul', '一采区主运输巷', [[30, 60], [30, 7]], 3.5, COLORS.rail);
    path('track', 'rail', '主运输双轨', [[30, 60], [30, 7]], { width: 2.5, color: COLORS.rail });
    lane('return', '采区回风巷', [[36, 56], [36, 7]], 2.5, COLORS.returnAir);
    lane('intake', '采区进风巷', [[25.8, 55], [25.8, 8], [30, 8]], 2.45, COLORS.intake);
    lane('west-intake', '西翼进风联巷', [[16, 46], [16, 11], [25.8, 11]], 2.1, COLORS.intake);
    lane('west-return', '西翼回风联巷', [[9, 46], [9, 8], [25.8, 8]], 2.05, COLORS.returnAir);
    [19.2, 28.4, 37.2].forEach(function (y, i) {
      lane('intake-cross-' + i, '进风联络巷 ' + (i + 1), [[16, y], [25.8, y]], 1.65, COLORS.intake);
    });

    lane('transfer', '运输与通风联络口', [[6, 45.8], [36, 45.8]], 2.65, COLORS.junction);
    lane('lower-link', '南端运输联络巷', [[9, 50.2], [30, 50.2]], 2.3, COLORS.rail);
    lane('east-service', '东翼辅助运输巷', [[30, 52.4], [82, 52.4]], 3.2, COLORS.rail);
    lane('east-escape', '东翼辅助联络巷', [[36, 52.4], [36, 57.8], [67, 57.8]], 1.7, COLORS.rail);
    lane('face-one-return', '1#工作面回风顺槽', [[36, 13.5], [81, 13.5]], 2.1, COLORS.rail);
    lane('face-one-haul', '1#工作面运输顺槽', [[30, 24], [76, 24]], 2.4, COLORS.rail);
    lane('face-two-return', '2#工作面回风顺槽', [[36, 34.5], [81, 34.5]], 2.1, COLORS.rail);
    lane('face-two-haul', '2#工作面运输顺槽', [[30, 46], [80, 46]], 2.7, COLORS.rail);
    lane('face-one-cut', '1#工作面切眼', [[63, 13.5], [63, 24]], 1.75, COLORS.firstFace);
    lane('face-two-cut', '2#工作面切眼', [[63, 34.5], [63, 46]], 1.75, COLORS.secondFace);
    path('belt', 'belt', '主运皮带', [[38.5, 12], [38.5, 34.5], [48, 34.5]], { width: 0.9, h: 0.5, h2: 0.5, color: COLORS.stone });

    if (section) {
      shape('section-150', 'sublevel', section.name, 8.3, 29.2, 7, 13.5, 0.65, {
        showLabel: true, structureGenerated: true, structureParentId: node.id,
        structureNodeId: section.id
      });
    }
    shape('face-one', 'longwall', (faces[0] ? faces[0].name : '1#工作面') + ' · 综采', 48, 16.2, 13.6, 6, 1.9,
      { showLabel: true, color: COLORS.firstFace, structureNodeId: faces[0] && faces[0].id });
    shape('face-two', 'headingFace', (faces[1] ? faces[1].name : '2#工作面') + ' · 掘进', 48, 36.7, 13.6, 6.5, 2.0,
      { showLabel: true, color: COLORS.secondFace, structureNodeId: faces[1] && faces[1].id });

    [
      ['a1', 'A1 进风口', 16.8, 10, COLORS.intake, '风速、风向'],
      ['a2', 'A2 进风联巷', 22.8, 26, COLORS.intake, '风速、瓦斯'],
      ['a3', 'A3 西翼风口', 8, 44.2, COLORS.intake, '风速、风向'],
      ['b1', 'B1 回风口', 37.2, 8, COLORS.firstFace, '瓦斯、一氧化碳'],
      ['b2', 'B2 回风联巷', 39.4, 31.8, COLORS.firstFace, '风速、瓦斯'],
      ['c1', 'C1 运输联络口', 27.5, 51, COLORS.firstFace, '车辆、人员定位'],
      ['c2', 'C2 东翼运输口', 58, 49.7, COLORS.firstFace, '车辆、人员定位'],
      ['face-one', '1#回风监测', 43.2, 14.7, COLORS.firstFace, '瓦斯、风速'],
      ['face-two', '2#掘进监测', 43.2, 40.8, COLORS.secondFace, '瓦斯、一氧化碳']
    ].forEach(function (point) {
      shape('point-' + point[0], 'camera', point[1], point[2], point[3], 0.9, 0.9, 2.9,
        { showLabel: true, color: point[4], sensors: point[5], sceneRole: 'district-point' });
    });

    [[29, 34, 0], [31, 18.5, 0], [44, 51.4, 90], [65, 51.4, 90], [66, 44.9, 90], [72, 22.9, 90]].forEach(function (position, i) {
      shape('truck-' + i, 'truck', '矿用运输车 ' + (i + 1), position[0], position[1], 1.95, 3.5, 1.6,
        { rot: position[2], color: COLORS.vehicle, sceneRole: 'district-vehicle' });
    });
    shape('air-door', 'airDoor', '进风联巷风门', 15, 20.7, 2.4, 1.65, 1.4, { rot: 90, color: COLORS.intake });

    return {
      canvas: Object.assign({}, canvas, { title: node.name, cols: 88, rows: 64, yaw: 346, mockSpace: 3,
        scenePreset: 'first-district', zoneBindingsVersion: BINDING_VERSION, showLabels: true }),
      levels: [{ id: 'district', name: node.name, kind: 'ug' }],
      items: items.map(bind)
    };
  }

  function upgradeBindings(layout, node) {
    if (layout.canvas.scenePreset !== 'first-district' || layout.canvas.zoneBindingsVersion >= BINDING_VERSION) return layout;
    var ids = new Set(layout.items.map(function (item) { return item.id; }));
    var extras = create(node, layout.canvas).items.filter(function (item) {
      return !ids.has(item.id) && (item.sceneRole === 'district-zone' || /^first-district-point-face-/.test(item.id));
    });
    return Object.assign({}, layout, {
      canvas: Object.assign({}, layout.canvas, { zoneBindingsVersion: BINDING_VERSION }),
      items: layout.items.map(bind).concat(extras)
    });
  }

  MS.firstDistrictPreset = { spaceId: SPACE_ID, create: create, upgradeBindings: upgradeBindings };
})();
