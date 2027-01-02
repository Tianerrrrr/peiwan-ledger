// 默认数据：第一次打开时用这里的价目表和示例数据。
// 之后管理层在程序里改价，改的是浏览器里保存的那份，不用改这个文件。
// 俱乐部发了新价目表时：改下面的价格，再把 PRICE_LIST 换成新的日期，
// 已经在用的浏览器下次打开时会自动换成新价（会盖掉在页面上改过的同名项目）。
const PRICE_LIST = '2027-01-01';
const CLUB_NAME = '解忧酒馆';
const OLD_CLUB_NAME = '悸动Club';
// 旧价目表里的项目名 → 现在的名字
const OLD_NAMES = { '加价单（名称待确认）': '教学单加价', '聊天（名称待确认）': '文聊', '群冠（名称待确认）': '群冠', '个签/头像': '个冠/头像单',
  '陪练·金标': '蹭标·金标', '陪练·小国': '蹭标·小国', '陪练·大国': '蹭标·大国' };

const DEFAULT_TIERS = [
  { id: 't_yule', name: '娱乐' },
  { id: 't_yuji', name: '娱技' },
  { id: 't_jishu', name: '技术' },
  { id: 't_dingjian', name: '顶尖' },
  { id: 't_mx30', name: '明星30' },
  { id: 't_mx35', name: '明星35' },
  { id: 't_mx40', name: '明星40' },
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
    prices: tierPrices([12, 13, 16, 18, 22, 22, 25]), note: '' },
  { id: 's_yl_h', zone: '娱乐区', name: '娱乐区 按小时', unit: '小时', mode: 'tier',
    prices: tierPrices([45, 50, 65, 70, 85, 85, 90]), note: '' },
  // ---- 排位区 ----
  { id: 's_pw_ju', zone: '排位区', name: '排位区 按局', unit: '局', mode: 'tier',
    prices: tierPrices([12, 15, 20, 25, 30, 35, 40]), note: '钻石段位以下八折' },
  { id: 's_pw_30m', zone: '排位区', name: '排位区 按时间', unit: '半小时', mode: 'tier',
    prices: tierPrices([25, 35, 50, 60, 70, 80, 90]), note: '时间单无需加价；超时 15 分钟多算一单；钻石段位以下八折' },
  // ---- 其他区 ----
  { id: 's_tm_ju', zone: '其他区', name: '甜蜜单加价（按局）', unit: '局', mode: 'flat', price: 5.2 },
  { id: 's_tm_h', zone: '其他区', name: '甜蜜单加价（按小时）', unit: '小时', mode: 'flat', price: 13.14 },
  { id: 's_jiajia', zone: '其他区', name: '教学单加价', unit: '小时', mode: 'flat', price: 10 },
  { id: 's_pl_jb', zone: '其他区', name: '蹭标·金标', unit: '局', mode: 'flat', price: 20 },
  { id: 's_pl_xg', zone: '其他区', name: '蹭标·小国', unit: '局', mode: 'flat', price: 30 },
  { id: 's_pl_dg', zone: '其他区', name: '蹭标·大国', unit: '局', mode: 'flat', price: 50 },
  { id: 's_sy', zone: '其他区', name: '其他手游', unit: '小时', mode: 'flat', price: 45 },
  { id: 's_dy', zone: '其他区', name: '其他端游', unit: '小时', mode: 'flat', price: 60 },
  { id: 's_liao', zone: '其他区', name: '文聊', unit: '小时', mode: 'flat', price: 35 },
  { id: 's_yuliao', zone: '其他区', name: '语聊/哄睡', unit: '小时', mode: 'flat', price: 45 },
  { id: 's_yyt', zone: '其他区', name: '语音条', unit: '条', mode: 'flat', price: 10 },
  { id: 's_gd', zone: '其他区', name: '歌单', unit: '首', mode: 'flat', price: 30 },
  { id: 's_tg', zone: '其他区', name: '听歌', unit: '小时', mode: 'flat', price: 35 },
  { id: 's_sp', zone: '其他区', name: '刷视频/电影', unit: '小时', mode: 'flat', price: 35 },
  { id: 's_gxw1', zone: '其他区', name: '关系位·普通', unit: '月', mode: 'flat', price: 258 },
  { id: 's_gxw2', zone: '其他区', name: '关系位·情侣', unit: '月', mode: 'flat', price: 999 },
  { id: 's_hyw', zone: '其他区', name: '好友位', unit: '个', mode: 'flat', price: 1999 },
  { id: 's_gq_d', zone: '其他区', name: '个冠/头像单', unit: '天', mode: 'flat', price: 30 },
  { id: 's_gq_w', zone: '其他区', name: '个冠/头像单', unit: '周', mode: 'flat', price: 188 },
  { id: 's_gq_m', zone: '其他区', name: '个冠/头像单', unit: '月', mode: 'flat', price: 520 },
  { id: 's_qg_d', zone: '其他区', name: '群冠', unit: '天', mode: 'flat', price: 52 },
  { id: 's_qg_w', zone: '其他区', name: '群冠', unit: '周', mode: 'flat', price: 298 },
  { id: 's_qg_m', zone: '其他区', name: '群冠', unit: '月', mode: 'flat', price: 988 },
  // ---- 包场区 ----
  { id: 's_bt', zone: '包场区', name: '包天（10小时）', unit: '次', mode: 'tier',
    prices: tierPrices([399, 599, 828, 999, 1111, 1288, 1388]), note: '' },
  { id: 's_by', zone: '包场区', name: '包夜（5小时）', unit: '次', mode: 'tier',
    prices: tierPrices([218, 308, 448, 520, 588, 688, 768]), note: '' },
];

// 预存档位和点单折扣。长期的一直有效；短期活动可以在「活动」页填起止日期、停用或新建。
// discount：存了以后老板长期享受的折扣；bonus：额外送的余额；gifts：赠送权益，用 + 隔开
const DEFAULT_ACTIVITIES = [
  { id: 'act_long', name: '长期', on: true, from: '', to: '',
    discounts: [{ id: 'ad_zuan', name: '钻石段位以下', rate: 80, daily: false }],
    plans: [
      { id: 'ap_l288', amount: 288, bonus: 0, discount: null, first: false, gifts: '永久小窝+排面' },
      { id: 'ap_l688', amount: 688, bonus: 0, discount: null, first: false, gifts: '表情包9个+个冠3天+群冠1天+排面' },
      { id: 'ap_l1588', amount: 1588, bonus: 0, discount: 98, first: false, gifts: '定制板卡+专属接待表情包+个冠12天+群冠3天' },
      { id: 'ap_l3688', amount: 3688, bonus: 0, discount: 95, first: false, gifts: '定制礼物单+周星定制权+个冠30天+群冠7天+包含以上档位福利' },
      { id: 'ap_l6480', amount: 6480, bonus: 0, discount: 93, first: false, gifts: '守护星自介+定制排面+定制冠卡/小卡+包含以上档位福利' },
      { id: 'ap_l13140', amount: 13140, bonus: 0, discount: 90, first: false, gifts: '全群个冠3天+下期活动定制权+限定全群定制礼物单+专属点单群+全体陪陪语音条感谢' },
    ] },
  { id: 'act_open', name: '开业活动', on: true, from: '', to: '',
    discounts: [
      { id: 'ad_first', name: '每日首单（2陪及以上）', rate: 90, daily: true },
      { id: 'ad_car', name: '每日首车（王者4陪）', rate: 88, daily: true },
      { id: 'ad_post', name: '发帖95折券', rate: 95, daily: false },
    ],
    plans: [
      { id: 'ap_o999', amount: 999, bonus: 100, discount: null, first: true, gifts: '永久小窝+个冠3天+群冠3天+vip卡' },
      { id: 'ap_o288', amount: 288, bonus: 0, discount: 98, first: false, gifts: '永久小窝+定断邀请函+个冠1天' },
      { id: 'ap_o520', amount: 520, bonus: 0, discount: null, first: false, gifts: '塔罗牌+表情包9个+群冠1天+个冠3天' },
      { id: 'ap_o1314', amount: 1314, bonus: 0, discount: 98, first: false, gifts: '定断vip卡+板卡+包含以上档位福利' },
      { id: 'ap_o3344', amount: 3344, bonus: 0, discount: 95, first: false, gifts: '定断守护星一周/定断板卡（二选一）+专属接待表情包+包含以上档位福利' },
      { id: 'ap_o5200', amount: 5200, bonus: 0, discount: 93, first: false, gifts: '定断守护星一周×2+定断板卡+定制礼物单+周星定制冠名权+包含以上档位福利' },
      { id: 'ap_o13140', amount: 13140, bonus: 0, discount: 90, first: false, gifts: '永久95折+专属点单小群+全员感谢+任意定断卡+定制排面+包含以上档位福利' },
      { id: 'ap_r300', amount: 0, bonus: 18.8, discount: null, first: false, gifts: '', name: '发帖浏览量满300' },
      { id: 'ap_r1000', amount: 0, bonus: 28.8, discount: null, first: false, gifts: '', name: '发帖浏览量满1000' },
      { id: 'ap_r3000', amount: 0, bonus: 52, discount: null, first: false, gifts: '', name: '发帖浏览量满3000' },
      { id: 'ap_r5000', amount: 0, bonus: 88, discount: null, first: false, gifts: '', name: '发帖浏览量满5000' },
    ] },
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
    settings: { clubName: CLUB_NAME, defaultCommission: 20, priceList: PRICE_LIST },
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
      { id: 'g2', bossId: 'b1', name: '个冠 1 天', note: '', used: true, date: today(-6) },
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
