/*!
 * MineSpace 示例布局：地表层 + 井下一水平(-350m) + 井下二水平(-580m)
 * 加载后通过 MineSpace.demoLayout 访问
 */
(function () {
  'use strict';
  var items = [];
  var n = 0;
  var curLv = 'surface';

  function S(type, name, x, y, w, d, h, zoneId, baseRisk, extra) {
    var it = {
      id: 'd' + (++n), level: curLv, type: type, name: name,
      x: x, y: y, w: w, d: d, h: h, rot: 0,
      zoneId: zoneId || '', baseRisk: baseRisk || 0, showLabel: false
    };
    for (var k in extra || {}) it[k] = extra[k];
    items.push(it);
    return it;
  }
  function P(ptype, name, pts, o) {
    var it = {
      id: 'd' + (++n), level: curLv, kind: 'path', ptype: ptype,
      name: name, pts: pts, zoneId: '', baseRisk: 0, showLabel: false
    };
    for (var k in o || {}) it[k] = o[k];
    items.push(it);
    return it;
  }
  function deco(type, x, y, extra) {
    var it = { id: 'd' + (++n), level: curLv, type: type, x: x, y: y, rot: 0, showLabel: false };
    for (var k in extra || {}) it[k] = extra[k];
    items.push(it);
  }

  /* =====================================================================
   *  第一层：地表层（surface，±0m）
   * ===================================================================== */
  curLv = 'surface';
  deco('mountain', 1, 2, { w: 28, d: 9, h: 7.5 });
  deco('mountain', 2, 26, { w: 24, d: 8, h: 6.5, rot: 90 });
  deco('openPit', 28, 1, { w: 22, d: 13, h: 5.5 });

  P('area', '一号井', [[15, 13], [32, 13], [32, 28], [15, 28]], {
    zoneId: 'ZONE-SHAFT-1', baseRisk: 1, showLabel: true, lx: 2.5, ly: 2.5
  });
  P('area', '火工品仓库', [[9, 31], [22, 31], [22, 43], [9, 43]], {
    zoneId: 'ZONE-EXP', baseRisk: 2, showLabel: true, lx: 1.8, ly: 1.5
  });
  P('area', '办公楼', [[21, 46], [36, 46], [36, 60], [21, 60]], {
    zoneId: 'ZONE-OFFICE', baseRisk: 4, showLabel: true, lx: 1.5, ly: 1.2
  });
  P('area', '维修场', [[35, 14], [49, 14], [49, 26], [35, 26]], {
    zoneId: 'ZONE-WORKSHOP', baseRisk: 4, showLabel: true, lx: 1.2, ly: 1.2
  });
  P('area', '堆存区', [[35, 29], [54, 29], [54, 46], [35, 46]], {
    zoneId: 'ZONE-YARD', baseRisk: 3, showLabel: true, lx: 1.5, ly: 1.8
  });
  P('area', '大门', [[39, 50], [49, 50], [49, 56], [39, 56]], {
    zoneId: 'ZONE-GATE', baseRisk: 4, showLabel: true, fenced: false, lx: -0.6, ly: -0.5
  });

  P('road', '矿区外公路', [[18, 63], [59, 51]], { width: 3.4 });
  P('road', '进矿主干道', [[43.5, 56], [33.5, 44.5], [33.5, 29.5]], { width: 2.8 });
  P('road', '西侧支路', [[33.5, 44.5], [22.5, 44.5], [22.5, 30]], { width: 2.5 });
  P('road', '东侧支路', [[33.5, 29.5], [33.5, 14]], { width: 2.5 });

  S('headframe', '一号井主井架', 18, 16, 9.5, 8.5, 15.5, 'ZONE-SHAFT-1', 1, {
    sensors: '提升机 TS-01, 井口 CH4-01, CO-01', owner: '机电科 张工', phone: '0351-6001201',
    cDir: 1, cxOff: 12, cyOff: -8
  });
  S('silo', '井口原煤仓', 26.5, 14.2, 4.4, 2.2, 8.5, 'ZONE-SHAFT-1', 1, {
    sensors: '仓温 T-01, 料位 LV-01', showLabel: true
  });
  S('explosive', '火工品仓库', 11, 33, 9, 6.2, 3.8, 'ZONE-EXP', 2, {
    sensors: '红外对射 IR-01, 温湿度 TH-02, 视频 08', owner: '保卫科 王队', phone: '0351-6001110',
    cDir: -1, cxOff: -6, cyOff: -6
  });
  S('office', '综合办公楼', 23.5, 48, 10, 6.2, 6.8, 'ZONE-OFFICE', 4, {
    sensors: '消防烟感 SM-01~12', owner: '综合办 李主任', phone: '0351-6001000'
  });
  S('parking', '办公区车位', 28, 55, 6.5, 4, 0.8, 'ZONE-OFFICE', 4);
  S('workshop', '机修大棚', 36.5, 15.8, 11, 7.2, 4.5, 'ZONE-WORKSHOP', 4, {
    sensors: '烟感 SM-21, 视频 15', owner: '机修厂 赵工', phone: '0351-6001308'
  });
  S('coalYard', '原煤堆存区', 36.8, 30.8, 15.5, 13.2, 4.8, 'ZONE-YARD', 3, {
    sensors: '测温光纤 FT-01~03, CO-21, 喷淋联动', owner: '储运科 孙工', phone: '0351-6001502',
    cDir: 1, cxOff: -35, cyOff: 6
  });
  S('gate', '矿区大门', 39.5, 51, 9.2, 3.2, 4, 'ZONE-GATE', 4, {
    sensors: '车牌识别 01, 门禁道闸 02', owner: '保卫科', phone: '0351-6001001'
  });

  [[24, 43], [27, 43], [30, 43], [32, 39], [32, 35], [32, 31],
   [22, 48], [22, 52], [22, 56], [26, 58.5], [31, 58.5],
   [49, 48], [52, 48], [55, 48]].forEach(function (p) {
    deco('tree', p[0], p[1], { w: 1.5, d: 1.5, h: 3.1 });
  });
  [[14, 29], [23, 29], [31, 29], [34.5, 25], [34.5, 36], [34.5, 43], [38, 49], [20, 45]].forEach(function (p) {
    deco('lamp', p[0], p[1], { w: 0.9, d: 0.9, h: 4 });
  });

  /* =====================================================================
   *  第二层：井下一水平（lv-350，-350m）
   * ===================================================================== */
  curLv = 'lv-350';
  // 1. 井下各作业面与硐室功能分区底板
  P('area', '1101 综采工作面', [[34, 10], [54, 10], [54, 23], [34, 23]], {
    zoneId: 'ZONE-UG1-1101', baseRisk: 1, showLabel: true, lx: 1.5, ly: 2.2
  });
  P('area', '1102 掘进工作面', [[10, 38], [27, 38], [27, 50], [10, 50]], {
    zoneId: 'ZONE-UG1-1102', baseRisk: 2, showLabel: true, lx: 1.2, ly: 1.5
  });
  P('area', '一水平井底车场', [[12, 11], [29, 11], [29, 24], [12, 24]], {
    zoneId: 'ZONE-UG1-STATION', baseRisk: 4, showLabel: true, lx: 1.5, ly: 1.8
  });
  P('area', '中央变电所与水泵房', [[11, 26], [28, 26], [28, 36], [11, 36]], {
    zoneId: 'ZONE-UG1-PUMP', baseRisk: 4, showLabel: true, lx: 1.5, ly: 1.2
  });
  P('area', '一采区避难硐室', [[38, 42], [52, 42], [52, 52], [38, 52]], {
    zoneId: 'ZONE-UG1-REFUGE', baseRisk: 4, showLabel: true, lx: 1.2, ly: 1.2
  });

  // 2. 井下立体拱形大巷与顺槽网络（roadway）
  P('roadway', '一水平轨道大巷', [[18, 23], [31, 23], [31, 54]], {
    width: 3.0, h: 2.6, zoneId: 'ZONE-UG1-MAIN-ROAD', baseRisk: 4, showLabel: true
  });
  P('roadway', '一水平胶带运输大巷', [[25, 23], [34.5, 23], [34.5, 54]], {
    width: 2.8, h: 2.5, zoneId: 'ZONE-UG1-BELT-ROAD', baseRisk: 4, showLabel: false
  });
  P('roadway', '1101 运输顺槽', [[34.5, 34], [52, 34], [52, 22]], {
    width: 2.8, h: 2.4, zoneId: 'ZONE-UG1-GATEWAY', baseRisk: 3, showLabel: true
  });
  P('roadway', '1101 回风顺槽', [[31, 28], [36, 28], [36, 22]], {
    width: 2.6, h: 2.4, zoneId: 'ZONE-UG1-RETURN', baseRisk: 4, showLabel: true
  });
  P('roadway', '1102 掘进巷道', [[23, 44], [31, 44]], {
    width: 2.6, h: 2.4, zoneId: 'ZONE-UG1-1102', baseRisk: 2, showLabel: false
  });
  P('roadway', '避难硐室联络巷', [[34.5, 47], [39, 47]], {
    width: 2.4, h: 2.2, zoneId: 'ZONE-UG1-REFUGE', baseRisk: 4, showLabel: false
  });

  // 3. 井下工作面与机电硐室立体设备单元
  S('longwall', '1101 综采工作面机组', 36, 12, 16, 8.2, 3.5, 'ZONE-UG1-1101', 1, {
    sensors: '上隅角 CH4-101, 采煤机 CH4-102, 支架压力 P-01~32, 粉尘 D-11',
    owner: '综采一队 刘队长', phone: '井下直拨 8101',
    cDir: 1, cxOff: 10, cyOff: -6
  });
  S('headingFace', '1102 掘进迎头', 12, 41, 11, 5.2, 3.2, 'ZONE-UG1-1102', 2, {
    sensors: '迎头 CH4-201, 局扇风筒风速 FS-02, CO-202',
    owner: '掘进二队 陈队长', phone: '井下直拨 8102',
    cDir: -1, cxOff: -8, cyOff: -6
  });
  S('shaftStation', '一号井井底马头门', 14.5, 13.5, 10.5, 7.5, 12.5, 'ZONE-UG1-STATION', 4, {
    sensors: '操车系统, 井底信号闭锁, 人员定位分站 G-01', owner: '运输区'
  });
  S('ugBunker', '一水平主煤仓', 24.5, 14, 3.8, 3.8, 7.5, 'ZONE-UG1-STATION', 4, { showLabel: true });
  S('ugSubstation', '一水平中央变电所', 12.5, 27.5, 7.5, 4.5, 3.2, 'ZONE-UG1-PUMP', 4, {
    sensors: '高防开关馈电状态, 硐室温度 T-31'
  });
  S('ugPumpHouse', '一水平主排水泵房', 20.2, 27.5, 7.2, 5.2, 3.4, 'ZONE-UG1-PUMP', 4, {
    sensors: '水仓水位 WL-01, 排水流量 FL-01~03', owner: '机电区'
  });
  S('refugeChamber', '一采区永久避难硐室', 40, 44.5, 9.5, 4.8, 3.0, 'ZONE-UG1-REFUGE', 4, {
    sensors: '室压正压传感器, O2/CO2/CH4 监测, 压风供氧阀', owner: '通防科'
  });
  S('airDoor', '1101 联巷防爆风门', 42, 32.1, 3.2, 3.8, 2.8, 'ZONE-UG1-GATEWAY', 3, {
    sensors: '风门开闭传感器, 压差传感器 DP-11', cDir: 1, cxOff: 12, cyOff: -4, showLabel: true
  });

  /* =====================================================================
   *  第三层：井下二水平（lv-580，-580m）
   * ===================================================================== */
  curLv = 'lv-580';
  P('area', '2101 智能化综采面', [[32, 12], [53, 12], [53, 26], [32, 26]], {
    zoneId: 'ZONE-UG2-2101', baseRisk: 3, showLabel: true, lx: 1.5, ly: 2.0
  });
  P('area', '2103 岩巷掘进面', [[35, 38], [52, 38], [52, 50], [35, 50]], {
    zoneId: 'ZONE-UG2-2103', baseRisk: 4, showLabel: true, lx: 1.5, ly: 1.5
  });
  P('area', '二水平暗立井车场', [[12, 14], [28, 14], [28, 28], [12, 28]], {
    zoneId: 'ZONE-UG2-STATION', baseRisk: 4, showLabel: true, lx: 1.5, ly: 1.5
  });
  P('area', '二水平水泵房与煤仓', [[12, 32], [28, 32], [28, 46], [12, 46]], {
    zoneId: 'ZONE-UG2-PUMP', baseRisk: 4, showLabel: true, lx: 1.5, ly: 1.5
  });

  P('roadway', '二水平大巷', [[20, 27], [30, 27], [30, 52]], {
    width: 3.0, h: 2.6, zoneId: 'ZONE-UG2-MAIN', baseRisk: 4, showLabel: true
  });
  P('roadway', '2101 运输顺槽', [[30, 32], [50, 32], [50, 25]], {
    width: 2.8, h: 2.4, zoneId: 'ZONE-UG2-2101', baseRisk: 3, showLabel: true
  });
  P('roadway', '2101 回风顺槽', [[30, 25], [35, 25]], {
    width: 2.6, h: 2.4, zoneId: 'ZONE-UG2-2101', baseRisk: 3, showLabel: false
  });
  P('roadway', '2103 掘进顺槽', [[30, 44], [37, 44]], {
    width: 2.6, h: 2.4, zoneId: 'ZONE-UG2-2103', baseRisk: 4, showLabel: true
  });

  S('longwall', '2101 智能化综采机组', 34.5, 14, 16, 8.2, 3.5, 'ZONE-UG2-2101', 3, {
    sensors: '工作面 CH4-301, 记忆截割电控箱, 矿压在线监测',
    owner: '综采二队 郭队长', phone: '井下直拨 8201',
    cDir: 1, cxOff: 8, cyOff: -6
  });
  S('headingFace', '2103 岩巷掘进机', 37.5, 41, 11, 5.2, 3.2, 'ZONE-UG2-2103', 4, {
    sensors: '激光指向仪, 局扇风电闭锁, CH4-305', owner: '开拓一队'
  });
  S('shaftStation', '二水平暗井车场', 14.5, 16.5, 10, 7.5, 11.5, 'ZONE-UG2-STATION', 4);
  S('ugPumpHouse', '二水平中央水泵房', 13.5, 34.5, 9, 5.5, 3.5, 'ZONE-UG2-PUMP', 4);
  S('ugBunker', '二采区煤仓', 23.2, 35, 3.8, 3.8, 7.5, 'ZONE-UG2-PUMP', 4, { showLabel: true });

  window.MineSpace = window.MineSpace || {};
  window.MineSpace.demoLayout = {
    version: 3,
    canvas: {
      cols: 64, rows: 64, theme: 'sketch', snap: 0.5,
      showLabels: true, showHidden: false, showBaseRisk: true, glow: 1,
      title: '某煤矿 · 空间安全态势一张图'
    },
    levels: [
      { id: 'surface', name: '地表层', elev: '±0m', kind: 'surface' },
      { id: 'lv-350', name: '一水平', elev: '-350m', kind: 'ug' },
      { id: 'lv-580', name: '二水平', elev: '-580m', kind: 'ug' }
    ],
    items: items
  };
  // 包含地表层、-350m 一水平、-580m 二水平的示例实时报警
  window.MineSpace.demoAlarms = [
    // 地表层报警
    { id: 'A1', zoneId: 'ZONE-SHAFT-1', level: 1, type: '瓦斯浓度超限', message: '一号井井口 CH4 达 1.28%（阈值 1.0%）', time: Date.now() - 45 * 1000 },
    { id: 'A2', zoneId: 'ZONE-SHAFT-1', level: 1, type: '设备故障停机', message: '主提升机减速箱温度偏高告警', time: Date.now() - 120 * 1000 },
    { id: 'A3', zoneId: 'ZONE-EXP', level: 2, type: '人员违规闯入', message: '火工品仓库周界红外对射触发', time: Date.now() - 5 * 60 * 1000 },
    { id: 'A4', zoneId: 'ZONE-YARD', level: 3, type: '温度异常/自燃预警', message: '1# 煤堆内部测温 64℃', time: Date.now() - 12 * 60 * 1000 },
    { id: 'A5', zoneId: 'ZONE-YARD', level: 3, type: '粉尘浓度超限', message: '落煤栈桥粉尘传感器超标', time: Date.now() - 18 * 60 * 1000 },
    { id: 'A6', zoneId: 'ZONE-YARD', level: 3, type: 'AI识别:未戴安全帽', message: '堆存区南侧通道抓拍', time: Date.now() - 25 * 60 * 1000 },
    // -350m 一水平报警
    { id: 'U1', zoneId: 'ZONE-UG1-1101', level: 1, type: '瓦斯浓度超限', message: '1101综采面上隅角 T0 瓦斯达 1.18%', time: Date.now() - 30 * 1000 },
    { id: 'U2', zoneId: 'ZONE-UG1-1101', level: 2, type: '矿压/初撑力异常', message: '1101面 18#~24# 液压支架工作阻力偏低', time: Date.now() - 90 * 1000 },
    { id: 'U3', zoneId: 'ZONE-UG1-1102', level: 2, type: '局扇风量异常', message: '1102掘进迎头风筒末端风速低于阈值', time: Date.now() - 4 * 60 * 1000 },
    { id: 'U4', zoneId: 'ZONE-UG1-GATEWAY', level: 3, type: '一氧化碳超限', message: '1101运输顺槽 CO 达 26ppm', time: Date.now() - 8 * 60 * 1000 },
    // -580m 二水平报警
    { id: 'U5', zoneId: 'ZONE-UG2-2101', level: 3, type: '粉尘浓度超限', message: '2101智能化综采面回风侧粉尘预警', time: Date.now() - 15 * 60 * 1000 }
  ];
})();
