// 默认数据：第一次打开时用这里的价目表和示例数据。
// 之后管理层在程序里改价，改的是浏览器里保存的那份，不用改这个文件。
// 标了「待确认」的是宣传图上看不清的字，请在「价目表」页核对后修改。

const DEFAULT_TIERS = [
  { id: 't_yule', name: '娱乐' },
  { id: 't_yuji', name: '娱技' },
  { id: 't_jishu', name: '技术' },
  { id: 't_dingjian', name: '顶尖' },
  { id: 't_mx30', name: '明星30' },
  { id: 't_mx35', name: '明星35' },
  { id: 't_mx40', name: '明星40' },
  { id: 't_toupai', name: '头牌' },
];

// 按等级定价的项目：prices 里按上面等级的顺序写
function tierPrices(arr) {
  const p = {};
  DEFAULT_TIERS.forEach((t, i) => { if (arr[i] !== undefined && arr[i] !== null) p[t.id] = arr[i]; });
  return p;
}

const DEFAULT_SERVICES = [
  // ---- 娱乐区 ----
  { id: 's_yl_ju', zone: '娱乐区', name: '娱乐区 按局', unit: '局', mode: 'tier',
    prices: tierPrices([12, 13, 16, 18, 21, 21, 21, 23]),
    note: '头牌=明星+2/局（待确认）。娱乐/巴配/钻石段位（不含）以下的排位都按娱乐区算' },
  { id: 's_yl_h', zone: '娱乐区', name: '娱乐区 按小时', unit: '小时', mode: 'tier',
    prices: tierPrices([40, 45, 55, 60, 70, 70, 70, 75.2]),
    note: '头牌小时价看不清，暂按明星+5.2（待确认）' },
  // ---- 排位区 ----
  { id: 's_pw_ju', zone: '排位区', name: '排位区 按局', unit: '局', mode: 'tier',
    prices: tierPrices([12, 15, 20, 25, 30, 35, 40, 33]),
    note: '头牌=明星+3/局（待确认）' },
  { id: 's_pw_30m', zone: '排位区', name: '排位区 按时间', unit: '半小时', mode: 'tier',
    prices: tierPrices([25, 35, 55, 65, 75, 85, 95, 84.9]),
    note: '时间单不收高星加价；超时10分钟多算一单。头牌价看不清（待确认）' },
  // ---- 其他区 ----
  { id: 's_tm_ju', zone: '其他区', name: '甜蜜单加价（按局）', unit: '局', mode: 'flat', price: 5.2 },
  { id: 's_tm_h', zone: '其他区', name: '甜蜜单加价（按小时）', unit: '小时', mode: 'flat', price: 13.14 },
  { id: 's_jiajia', zone: '其他区', name: '加价单（名称待确认）', unit: '小时', mode: 'flat', price: 10 },
  { id: 's_pl_jb', zone: '其他区', name: '陪练·金标', unit: '局', mode: 'flat', price: 20 },
  { id: 's_pl_xg', zone: '其他区', name: '陪练·小国', unit: '局', mode: 'flat', price: 30 },
  { id: 's_pl_dg', zone: '其他区', name: '陪练·大国', unit: '局', mode: 'flat', price: 50 },
  { id: 's_sy', zone: '其他区', name: '其他手游', unit: '小时', mode: 'flat', price: 45 },
  { id: 's_dy', zone: '其他区', name: '其他端游', unit: '小时', mode: 'flat', price: 60 },
  { id: 's_liao', zone: '其他区', name: '聊天（名称待确认）', unit: '小时', mode: 'flat', price: 35 },
  { id: 's_yuliao', zone: '其他区', name: '语聊/哄睡', unit: '小时', mode: 'flat', price: 45 },
  { id: 's_yyt', zone: '其他区', name: '语音条', unit: '条', mode: 'flat', price: 10 },
  { id: 's_gd', zone: '其他区', name: '歌单', unit: '首', mode: 'flat', price: 30 },
  { id: 's_tg', zone: '其他区', name: '听歌', unit: '小时', mode: 'flat', price: 35 },
  { id: 's_sp', zone: '其他区', name: '刷视频/电影', unit: '小时', mode: 'flat', price: 35 },
  { id: 's_gxw1', zone: '其他区', name: '关系位·普通', unit: '月', mode: 'flat', price: 258 },
  { id: 's_gxw2', zone: '其他区', name: '关系位·情侣', unit: '月', mode: 'flat', price: 999 },
  { id: 's_hyw', zone: '其他区', name: '好友位', unit: '个', mode: 'flat', price: 1999 },
  { id: 's_gq_d', zone: '其他区', name: '个签/头像', unit: '天', mode: 'flat', price: 30 },
  { id: 's_gq_w', zone: '其他区', name: '个签/头像', unit: '周', mode: 'flat', price: 188 },
  { id: 's_gq_m', zone: '其他区', name: '个签/头像', unit: '月', mode: 'flat', price: 520 },
  { id: 's_qg_d', zone: '其他区', name: '群冠（名称待确认）', unit: '天', mode: 'flat', price: 52 },
  { id: 's_qg_w', zone: '其他区', name: '群冠（名称待确认）', unit: '周', mode: 'flat', price: 298 },
  { id: 's_qg_m', zone: '其他区', name: '群冠（名称待确认）', unit: '月', mode: 'flat', price: 988 },
  // ---- 包场区 ----
  { id: 's_bt', zone: '包场区', name: '包天（10小时）', unit: '次', mode: 'tier',
    prices: tierPrices([399, 599, 828, 999, 1111, 1111, 1111]),
    note: '明星三档和头牌的包场价请自己填' },
  { id: 's_by', zone: '包场区', name: '包夜（5小时）', unit: '次', mode: 'tier',
    prices: tierPrices([218, 308, 448, 520, 588, 588, 588]) },
];

const ZONES = ['娱乐区', '排位区', '其他区', '包场区'];

function today(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

// 示例数据：方便第一次打开就能点着试。设置页可以「清空所有账目」。
function makeDefaultState() {
  return {
    version: 1,
    settings: { clubName: '悸动Club', defaultCommission: 20 },
    tiers: JSON.parse(JSON.stringify(DEFAULT_TIERS)),
    services: JSON.parse(JSON.stringify(DEFAULT_SERVICES)),
    companions: [
      { id: 'c1', name: '小樱', tierId: 't_jishu', commission: null, overrides: {}, active: true },
      { id: 'c2', name: '阿星', tierId: 't_mx35', commission: 15, overrides: {}, active: true },
      { id: 'c3', name: '糖糖', tierId: 't_yule', commission: null, overrides: {}, active: true },
    ],
    bosses: [
      { id: 'b1', name: '王老板', note: '' },
      { id: 'b2', name: '李老板', note: '' },
    ],
    recharges: [
      { id: 'r1', bossId: 'b1', amount: 1000, date: today(-6), note: '首充' },
      { id: 'r2', bossId: 'b2', amount: 500, date: today(-3), note: '' },
    ],
    gifts: [
      { id: 'g1', bossId: 'b1', name: '群冠 7 天', note: '首充赠送', used: false, date: today(-6) },
      { id: 'g2', bossId: 'b1', name: '个签 1 天', note: '', used: true, date: today(-6) },
    ],
    orders: [],
    _seedOrders: [
      { date: today(-5), companionId: 'c1', bossId: 'b1', items: [['s_pw_ju', 5]] },
      { date: today(-3), companionId: 'c2', bossId: 'b1', items: [['s_pw_30m', 4], ['s_tm_h', 2]] },
      { date: today(-2), companionId: 'c3', bossId: 'b2', items: [['s_yl_h', 3]] },
      { date: today(-1), companionId: 'c1', bossId: 'b2', items: [['s_yl_ju', 6]] },
      { date: today(0), companionId: 'c2', bossId: 'b1', items: [['s_pw_ju', 3]], pending: true },
    ],
  };
}
