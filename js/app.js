// 记账小程序的主体：计算价格、显示页面、处理点击。

// ============ 小工具 ============
const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const money = (n) => (round2(n) < 0 ? '-' : '') + '¥' + Math.abs(round2(n)).toLocaleString('zh-CN', { maximumFractionDigits: 2 });
const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const num = (v) => (v === '' || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v));

let state = null;   // 所有数据
let user = null;    // 当前身份 { role: 'admin' | 'companion' | 'boss', id }
const ui = {
  tab: null,
  range: 'month', from: '', to: '',
  shown: 100, // 单子列表现在显示几张
  fCompanion: '', fBoss: '', fStatus: '', q: '',
  openCompanion: null,
  draft: null,
};

const tierName = (id) => (state.tiers.find((t) => t.id === id) || {}).name || '（等级已删）';
const companion = (id) => state.companions.find((c) => c.id === id);
const boss = (id) => state.bosses.find((b) => b.id === id);
const service = (id) => state.services.find((s) => s.id === id);
const bossName = (id) => (id ? (boss(id) || {}).name || '（已删）' : '未登记老板');
// 已删除的单单独放，不算进余额、工资和汇总；以前的数据没有这一项，当作空的
const deletedOrders = () => state.deletedOrders || [];
const hasDeletedOrders = (key, id) => deletedOrders().some((o) => o[key] === id);
// 陪玩看不看得到这张单的老板：报单时选了「匿名」，或者老板设了对陪玩匿名，就一直显示匿名，后台补了真名也一样
const bossHidden = (o) => !o.bossId || !!o.anon || !!(boss(o.bossId) || {}).anon;
const compName = (id) => (companion(id) || {}).name || '（已删）';

// 没存进去（多半是浏览器空间满了）时要说清楚，并退回到上次存好的数据；
// 接着抛出错误，让后面的「已记下」不会出现，录单页填的内容也还在。
function save() {
  try {
    Store.save(state);
  } catch (e) {
    const last = Store.load();
    if (last) { state = last; render(); }
    alert('没有保存成功，可能是浏览器的存储空间满了。刚才的改动没有记下，请先到「设置」里导出备份。');
    throw e;
  }
}

// ============ 价格计算 ============
// 某个陪玩做某个项目的单价：先看这个陪玩有没有专属价，没有就按他的等级查价目表。
function unitPriceFor(comp, svc) {
  if (!svc) return null;
  if (comp && comp.overrides && num(comp.overrides[svc.id]) !== null) return num(comp.overrides[svc.id]);
  if (svc.mode === 'flat') return num(svc.price);
  if (!comp) return null;
  return num((svc.prices || {})[comp.tierId]);
}

function commissionOf(comp) {
  if (comp && num(comp.commission) !== null) return num(comp.commission);
  return num(state.settings.defaultCommission) || 0;
}

// 老板的折扣：没设就是 100（不打折）。95 表示 95 折。
function discountOf(b) {
  const d = b ? num(b.discount) : null;
  return d !== null && d > 0 && d <= 100 ? d : 100;
}
// 按平常的说法显示：95 → 95折，90 → 9折
const discountText = (d) => (d >= 100 ? '不打折' : d % 10 === 0 ? `${d / 10}折` : `${String(d).replace('.', '')}折`);

// 活动：以前存的数据没有这一项，先用默认的；改动时才存下来
const activities = () => state.activities || DEFAULT_ACTIVITIES;
function editActivities() {
  if (!state.activities) state.activities = JSON.parse(JSON.stringify(DEFAULT_ACTIVITIES));
  return state.activities;
}
const activeOn = (date) => activities().filter((a) => a.on && (!a.from || date >= a.from) && (!a.to || date <= a.to));

// 这张单选的活动折扣。改旧单时没换活动就沿用当时的，活动结束了也不受影响
function promoFor(d) {
  if (!d.promoId) return null;
  if (d.snap && d.snap.promo && d.snap.promo.id === d.promoId) return d.snap.promo;
  for (const a of activeOn(d.date || today())) {
    const p = a.discounts.find((x) => x.id === d.promoId);
    if (p && num(p.rate) !== null) return { id: p.id, name: p.name, rate: p.rate, daily: !!p.daily };
  }
  return null;
}

// ---- 折扣跟着每笔充值走 ----
// 先充的钱先花：余额里旧的钱按旧折扣，花完才轮到后面充的。
// 以前的充值没记折扣，就按老板现在的折扣算（老板折扣要变之前会先把它记下来，见 keepOldRates）
const rateOf = (r) => num(r.rate) ?? discountOf(boss(r.bossId));
// 老板还没花完的钱，按先后排：[[折扣, 剩多少], ...]。待确认的单也算花掉了，exceptId 是正在改的那张
function lotsOf(bossId, exceptId) {
  if (!bossId) return [];
  const mine = state.recharges.filter((r) => r.bossId === bossId);
  let used = state.orders.filter((o) => o.bossId === bossId && o.id !== exceptId).reduce((s, o) => s + o.total, 0)
    - mine.filter((r) => r.amount < 0).reduce((s, r) => s + r.amount, 0); // 退款也当作花掉
  const lots = [];
  mine.filter((r) => r.amount > 0).sort((a, b) => a.date.localeCompare(b.date)).forEach((r) => {
    const left = round2(r.amount - Math.max(0, used));
    used = round2(used - r.amount);
    if (left <= 0) return;
    const last = lots[lots.length - 1], rate = rateOf(r);
    if (last && last[0] === rate) last[1] = round2(last[1] + left); else lots.push([rate, left]);
  });
  return lots;
}
const lotsText = (lots) => lots.map(([rate, left]) => `${money(left)}（${discountText(rate)}）`).join('，再用 ');
function keepOldRates(b) {
  state.recharges.forEach((r) => { if (r.bossId === b.id && num(r.rate) === null) r.rate = discountOf(b); });
}

// 原价 original 的单要扣多少：依次用每笔钱的折扣，余额不够的部分按 own。cap 是活动折扣，更低时用它
function payFor(original, lots, own, cap) {
  const parts = [];
  let rest = original;
  for (const [r, left] of [...lots, [own, Infinity]]) {
    const rate = Math.min(r, cap), need = round2(rest * rate / 100), all = need <= left;
    const paid = all ? need : left, last = parts[parts.length - 1];
    if (last && last.rate === rate) last.paid = round2(last.paid + paid); else parts.push({ rate, paid });
    rest -= paid * 100 / rate;
    if (all) break;
  }
  if (parts.length === 1) return { total: round2(original * parts[0].rate / 100), discount: parts[0].rate, parts: null };
  const total = round2(parts.reduce((s, p) => s + p.paid, 0));
  return { total, discount: round2(total / original * 100), parts };
}

// 把草稿算成一张完整的单（价格在下单时「拍快照」存下来，以后改价目表不会影响旧账）
// 修改旧单时 d.snap 是当时的快照：没换陪玩就沿用原单价和抽成，没换老板就沿用原折扣。
function snapItem(d, serviceId) {
  return d.snap && d.snap.companionId === d.companionId ? d.snap.items.find((i) => i.serviceId === serviceId) : undefined;
}
function computeOrder(d) {
  const comp = companion(d.companionId);
  const items = d.items.map((it) => {
    const old = snapItem(d, it.serviceId);
    const svc = old || service(it.serviceId);
    const price = old ? old.unitPrice : unitPriceFor(comp, svc);
    const qty = num(it.qty) || 0;
    return {
      serviceId: it.serviceId,
      name: svc ? svc.name : '?',
      unit: svc ? svc.unit : '',
      qty,
      unitPrice: price,
      subtotal: price === null ? 0 : round2(price * qty),
    };
  });
  const adjust = num(d.adjust) || 0;
  const original = round2(items.reduce((s, i) => s + i.subtotal, 0) + adjust); // 原价
  const kept = d.snap && d.snap.bossId === d.bossId; // 改旧单：沿用下单时的折扣和余额构成
  const own = kept ? d.snap.ownDiscount : discountOf(boss(d.bossId)); // 老板自己的折扣，比如 95 = 95折
  const lots = kept ? d.snap.lots : lotsOf(d.bossId, d.editingId);
  while (!kept && lots.length && lots[lots.length - 1][0] === own) lots.pop(); // 最后一笔和 own 一样，不用单独存
  const promo = promoFor(d);
  const { total, discount, parts } = payFor(original, lots, own, promo ? promo.rate : 100); // 活动和老板自己的折扣不叠加，用更低的那个
  const rate = d.snap && d.snap.companionId === d.companionId ? d.snap.commissionRate : commissionOf(comp);
  const clubIncome = round2(total * rate / 100); // 按折后价抽成：俱乐部和陪玩按比例一起让利
  return { items, adjust, original, discount, ownDiscount: own, lots, parts, promo, total, commissionRate: rate, clubIncome, companionIncome: round2(total - clubIncome) };
}

// ============ 日期范围 ============
function weekStart() {
  const d = new Date();
  const back = (d.getDay() + 6) % 7; // 周一为一周开始
  return today(-back);
}
function rangeDates() {
  switch (ui.range) {
    case 'today': return [today(), today()];
    case 'yesterday': return [today(-1), today(-1)];
    case 'week': return [weekStart(), today()];
    case 'month': return [today().slice(0, 8) + '01', today()];
    case 'lastMonth': { const end = today(-new Date().getDate()); return [end.slice(0, 8) + '01', end]; } // 往回退到上个月最后一天
    case 'all': return ['', ''];
    default: return ui.from && ui.to && ui.from > ui.to ? [ui.to, ui.from] : [ui.from, ui.to]; // 填反了就调过来
  }
}
function inRange(date) {
  const [f, t] = rangeDates();
  return (!f || date >= f) && (!t || date <= t);
}

// ============ 启动 ============
// 以前存的数据打开时自动换成新价目表和新名字；已经记下的单只换项目名，金额不动。
// 陪玩专属价、自己加的项目和等级都保留。
function upgradeState() {
  if (state.settings.priceList === PRICE_LIST) return false;
  if (state.settings.clubName === OLD_CLUB_NAME) state.settings.clubName = CLUB_NAME;
  DEFAULT_SERVICES.forEach((n) => {
    const s = service(n.id), fresh = JSON.parse(JSON.stringify(n));
    if (!s) return; // 自己删掉的项目不加回来
    if (n.mode === 'tier') fresh.prices = { ...(s.prices || {}), ...fresh.prices };
    Object.assign(s, fresh);
  });
  // 新价目表没有「头牌」；还有陪玩是这个等级时先留着，免得他的单算不出价格
  if (!state.companions.some((c) => c.tierId === 't_toupai')) state.tiers = state.tiers.filter((t) => t.id !== 't_toupai');
  [...state.orders, ...deletedOrders()].forEach((o) => o.items.forEach((i) => {
    const now = OLD_NAMES[i.name];
    if (now) i.name = now;
  }));
  state.settings.priceList = PRICE_LIST;
  return true;
}

function init() {
  state = Store.load();
  if (state && upgradeState()) save();
  if (!state) {
    state = makeDefaultState();
    seedOrders();
    save();
    if (Store.damagedKeys().length) alert('之前的数据损坏了，读不出来，现在显示的是示例数据。原始内容没有丢，可以在「设置」里下载；有备份的话也可以在那里导入。');
  }
  user = Store.loadUser();
  if (user && !validUser(user)) user = null;
  render();
}

// 同时开着几个标签页时，别的标签页存了新数据就马上读进来，不然这边一保存会把那边刚记的单盖掉
function syncFromStore() {
  if (!Store.changedElsewhere()) return;
  const fresh = Store.load();
  if (!fresh) return;
  state = fresh;
  upgradeState();
  if (user && !validUser(user)) user = null;
  keepTyping(render);
}

// 自动同步会重画页面：把还没点保存的内容（充值金额、新名字等）和光标放回原处
function keepTyping(redraw) {
  const keyOf = (el) => el.id || el.getAttribute('oninput');
  const fields = () => [...document.querySelectorAll('#app input, #app select')];
  const typed = new Map(fields().filter((el) => el.id && el.type !== 'file').map((el) => [el.id, el.value]));
  const active = document.activeElement;
  const focus = active && active.matches('#app input') ? keyOf(active) : null;
  const pos = focus ? active.selectionStart : null; // 数字框没有光标位置，会是 null
  redraw();
  fields().forEach((el) => {
    const v = typed.get(el.id);
    if (v !== undefined && (el.tagName !== 'SELECT' || [...el.options].some((o) => o.value === v))) el.value = v;
  });
  const back = focus && fields().find((el) => keyOf(el) === focus);
  if (!back) return;
  back.focus({ preventScroll: true });
  if (pos !== null) back.setSelectionRange(pos, pos);
}

// 正在改的单被删掉或结了工资（在这一页或别的标签页），就不能再接着改；
// 陪玩只能改自己还没确认的单，改到一半管理层确认了也要停下
function dropStaleDraft() {
  const id = ui.draft && ui.draft.editingId;
  const byComp = user && user.role === 'companion';
  if (!id || state.orders.some((o) => o.id === id && !o.settledAt && (!byComp || o.status === 'pending'))) return;
  ui.draft = null;
  toast(byComp ? '这张单已经确认或删掉了，要改请找管理层' : '正在改的单已经删掉或结了工资，不能再改');
}

function seedOrders() {
  const seeds = state._seedOrders || [];
  delete state._seedOrders;
  seeds.forEach((s) => {
    const d = { companionId: s.companionId, bossId: s.bossId, date: s.date, adjust: 0, note: '',
      items: s.items.map(([serviceId, qty]) => ({ serviceId, qty })) };
    state.orders.push({ id: uid('o'), date: s.date, companionId: s.companionId, bossId: s.bossId,
      note: '', status: s.pending ? 'pending' : 'confirmed', createdBy: s.pending ? 'companion' : 'admin',
      createdAt: Date.now(), ...computeOrder(d) });
  });
}

function validUser(u) {
  if (u.role === 'admin') return true;
  if (u.role === 'companion') return !!companion(u.id);
  if (u.role === 'boss') return !!boss(u.id);
  return false;
}

function tabsFor(role) {
  if (role === 'admin') return [['entry', '录单'], ['orders', '账单'], ['summary', '汇总'], ['companions', '陪玩'], ['bosses', '老板'], ['prices', '价目表'], ['activities', '活动'], ['settings', '设置']];
  if (role === 'companion') return [['mine', '我的单'], ['entry', '录单']];
  return [['boss', '我的账']];
}

// ============ 总渲染 ============
function render() {
  const app = $('#app');
  dropStaleDraft();
  if (!Gate.passed()) { app.innerHTML = viewGate(); return; }
  if (!user) { app.innerHTML = viewLogin(); return; }
  const tabs = tabsFor(user.role);
  if (!tabs.find((t) => t[0] === ui.tab)) ui.tab = tabs[0][0];
  if (ui.tab === 'entry' && !ui.draft) ui.draft = newDraft();

  const who = user.role === 'admin' ? '管理层' : user.role === 'companion' ? '陪玩 · ' + compName(user.id) : '老板 · ' + bossName(user.id);
  const views = { entry: viewEntry, orders: viewOrders, summary: viewSummary, companions: viewCompanions,
    bosses: viewBosses, prices: viewPrices, activities: viewActivities, settings: viewSettings, mine: viewMine, boss: viewBoss };

  // 重画页面会让分区滚回顶部，先记下每个分区滑到哪里
  const zonePos = {};
  document.querySelectorAll('.zone-scroll').forEach((el) => { zonePos[el.dataset.zone] = [el.scrollTop, el.scrollLeft]; });

  app.innerHTML = `
    <header class="top">
      <div class="brand"><img src="art/cat.svg" alt="" width="46" height="42"><span class="puffy">${esc(state.settings.clubName)}</span><span class="brand-sub">记账</span></div>
      <div class="who">${esc(who)} <button class="link" onclick="App.logout()">切换身份</button></div>
    </header>
    <nav class="tabs">${tabs.map(([k, n]) => `<button class="${ui.tab === k ? 'on' : ''}" onclick="App.tab('${k}')">${n}</button>`).join('')}</nav>
    <main>${views[ui.tab]()}</main>
    ${user.role === 'admin' && backupOverdue() ? `<p class="notice">${state.settings.lastBackup ? `上次备份是 ${esc(state.settings.lastBackup)}，` : '还没有备份过，'}数据只在这个浏览器里，清掉就没了。<button class="link" onclick="App.exportData()">现在备份</button></p>` : ''}
    <footer class="foot">试用版：数据只保存在这台设备的这个浏览器里</footer>`;
  // 手机上标签栏放不下，重画后把当前标签滑回看得见的地方
  const tabBar = $('.tabs'), on = $('.tabs .on');
  tabBar.scrollLeft = on.offsetLeft - (tabBar.clientWidth - on.offsetWidth) / 2;
  document.querySelectorAll('.zone-scroll').forEach((el) => { [el.scrollTop, el.scrollLeft] = zonePos[el.dataset.zone] || [0, 0]; });
}

// 超过 7 天没导出备份就提醒
const backupOverdue = () => state.orders.length > 0 && (state.settings.lastBackup || '') < today(-7);

// ============ 登录 / 切换身份 ============
function viewGate() {
  return `
    <div class="login">
      <img class="hero" src="art/hero.svg" alt="" width="520" height="250">
      <h1 class="puffy">${esc(state.settings.clubName)}</h1>
      <p class="muted">记账小程序 · 请先登录</p>
      <form class="card" onsubmit="event.preventDefault(); App.enterGate()">
        <label>用户名<input id="gateName" autocomplete="username" autocapitalize="none" required></label>
        <label>密码<input id="gatePass" type="password" autocomplete="current-password" required></label>
        <p class="warn" id="gateMsg" role="alert"></p>
        <button class="btn" id="gateBtn">登录</button>
      </form>
    </div>`;
}

function viewLogin() {
  const comps = state.companions.filter((c) => c.active);
  return `
    <div class="login">
      <img class="hero" src="art/hero.svg" alt="" width="520" height="250">
      <h1 class="puffy">${esc(state.settings.clubName)}</h1>
      <p class="muted">记账小程序 · 选择你的身份</p>
      <div class="card">
        <h3>管理层</h3>
        <button class="btn" onclick="App.login('admin')">以管理层身份进入</button>
      </div>
      <div class="card">
        <h3>陪玩</h3>
        <div class="chips">${comps.map((c) => `<button class="chip" onclick="App.login('companion','${c.id}')">${esc(c.name)}<small>${esc(tierName(c.tierId))}</small></button>`).join('') || '<span class="muted">还没有陪玩，请管理层先添加</span>'}</div>
      </div>
      <div class="card">
        <h3>老板</h3>
        <div class="chips">${state.bosses.map((b) => `<button class="chip" onclick="App.login('boss','${b.id}')">${esc(b.name)}</button>`).join('') || '<span class="muted">还没有老板，请管理层先添加</span>'}</div>
      </div>
      <p class="muted small">演示版：登录后可以点任意身份进去看，改动只保存在你自己的浏览器里。<button class="link" onclick="App.leaveGate()">退出登录</button></p>
    </div>`;
}

// ============ 录单 ============
function newDraft() {
  const firstComp = user.role === 'companion' ? user.id : (state.companions.find((c) => c.active) || {}).id || '';
  return { editingId: null, date: today(), companionId: firstComp, bossId: '', adjust: '', note: '', promoId: '', anon: false,
    items: [{ serviceId: '', qty: 1 }] };
}

function serviceOptions(d, selected) {
  const priced = user.role === 'admin'; // 陪玩只看得到项目名和单位
  const comp = companion(d.companionId);
  const old = snapItem(d, selected);
  // 旧单里的项目可能已经从价目表删掉了，补一个选项，不然下拉框会变成空白
  const gone = old && !service(selected) ? `<option value="${esc(selected)}" selected>${esc(old.name)} · ${priced ? money(old.unitPrice) + '/' : ''}${esc(old.unit)}（已从价目表删除）</option>` : '';
  return gone + ZONES.map((z) => {
    const list = state.services.filter((s) => s.zone === z);
    if (!list.length) return '';
    return `<optgroup label="${z}">${list.map((s) => {
      const kept = snapItem(d, s.id);
      const p = kept ? kept.unitPrice : unitPriceFor(comp, s);
      return `<option value="${s.id}" ${s.id === selected ? 'selected' : ''}>${esc(s.name)} · ${!priced ? esc(s.unit) : p === null ? '未定价' : money(p) + '/' + esc(s.unit)}</option>`;
    }).join('')}</optgroup>`;
  }).join('');
}

function viewEntry() {
  const d = ui.draft;
  const comp = companion(d.companionId);
  const o = computeOrder(d);
  const isAdmin = user.role === 'admin';
  const compSelect = isAdmin
    ? `<select onchange="App.draft('companionId', this.value)">
        <option value="">请选择陪玩</option>
        ${state.companions.filter((c) => c.active || c.id === d.companionId).map((c) => `<option value="${c.id}" ${c.id === d.companionId ? 'selected' : ''}>${esc(c.name)}（${esc(tierName(c.tierId))}）</option>`).join('')}
      </select>`
    : `<div class="static">${esc(compName(d.companionId))}（${esc(tierName(comp && comp.tierId))}）</div>`;

  return `
    <section class="card">
      <h2>${d.editingId ? '修改这张单' : '录一笔单'}</h2>
      ${!isAdmin ? '<p class="hint">玩完请及时报单：日期和时间按提交的那一刻自动记，管理层审核后才算进账。知道是哪位老板就直接选；不知道就选「匿名」，由管理层来补。</p>' : ''}
      ${d.snap && isAdmin ? '<p class="hint">这张单沿用当时的价格、折扣和抽成；换陪玩或老板会按新的人重算。<button class="link" onclick="App.repriceDraft()">按现在的价格重算</button></p>' : ''}
      <div class="grid2">
        ${isAdmin ? `<label>日期<input type="date" value="${esc(d.date)}" onchange="App.draft('date', this.value)"></label>` : ''}
        <label>陪玩${compSelect}</label>
        ${isAdmin ? `<label>老板<select onchange="App.draft('bossId', this.value)">
          <option value="">未登记老板</option>
          ${state.bosses.map((b) => `<option value="${b.id}" ${b.id === d.bossId ? 'selected' : ''}>${esc(b.name)}${discountOf(b) < 100 ? `（${discountText(discountOf(b))}）` : ''}</option>`).join('')}
        </select></label>
        ${promoSelect(d)}
        <label class="check"><input type="checkbox" ${d.anon ? 'checked' : ''} onchange="App.draft('anon', this.checked, true)">对陪玩匿名（陪玩看不到是哪位老板）</label>` : `<label>老板<select onchange="App.pickBoss(this.value)">
          <option value="">匿名（不知道是谁）</option>
          ${state.bosses.filter((b) => !b.anon).map((b) => `<option value="${b.id}" ${!bossHidden(d) && b.id === d.bossId ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}
        </select>${bossHidden(d) ? '' : `<span class="hint">${bossLeftText(d.bossId)}</span>`}</label>`}
      </div>

      <h3>项目</h3>
      <div class="items">
        ${d.items.map((it, i) => {
          const li = o.items[i];
          const svc = service(it.serviceId);
          return `<div class="item-row">
            <select onchange="App.item(${i}, 'serviceId', this.value)">
              <option value="">选择项目</option>${serviceOptions(d, it.serviceId)}
            </select>
            <div class="qty"><input type="number" min="0" step="0.5" inputmode="decimal" value="${esc(it.qty)}" oninput="App.itemQty(${i}, this.value)"><span>${it.serviceId ? esc(li.unit) : ''}</span></div>
            <div class="sub" id="sub${i}">${li.unitPrice === null ? (it.serviceId ? '<span class="warn">没定价</span>' : '') : isAdmin ? money(li.subtotal) : ''}</div>
            <button class="x" title="删掉这一项" onclick="App.removeItem(${i})">×</button>
          </div>${svc && svc.note && isAdmin ? `<div class="hint item-note">${esc(svc.note)}</div>` : ''}`;
        }).join('')}
      </div>
      <button class="btn ghost" onclick="App.addItem()">+ 再加一项（比如甜蜜单加价）</button>

      <div class="grid2">
        ${isAdmin ? `<label>调整金额（优惠填负数）<input type="number" step="0.01" inputmode="decimal" value="${esc(d.adjust)}" oninput="App.draftQuiet('adjust', this.value)"></label>` : ''}
        <label>备注<input type="text" value="${esc(d.note)}" oninput="App.draftQuiet('note', this.value)" placeholder="可不填"></label>
      </div>

      <div class="totals" id="totals">${totalsHtml(o)}</div>

      <div class="row">
        <button class="btn" onclick="App.submitOrder()">${d.editingId ? '保存修改' : isAdmin ? '记下这笔单' : '提交给管理层确认'}</button>
        ${isAdmin && (state.orders.find((x) => x.id === d.editingId) || {}).status === 'pending' ? '<button class="btn" onclick="App.submitOrder(true)">保存并确认</button>' : ''}
        ${d.editingId ? '<button class="btn ghost" onclick="App.cancelEdit()">取消修改</button>' : ''}
      </div>
    </section>`;
}

// 给陪玩看的余额：和老板自己看到的一样，刚报的单也算进去
function bossLeftText(id) {
  const bal = bossBalance(id, true);
  return bal.rech ? `老板余额 ${money(bal.balance)}` : '这位老板没有充值，没有余额';
}

function promoSelect(d) {
  const groups = activeOn(d.date || today()).filter((a) => a.discounts.length);
  const now = promoFor(d);
  const listed = groups.some((a) => a.discounts.some((p) => p.id === d.promoId));
  if (!groups.length && !now) return '';
  return `<label>活动折扣<select onchange="App.draft('promoId', this.value)">
          <option value="">不用活动</option>
          ${now && !listed ? `<option value="${esc(now.id)}" selected>${esc(now.name)} ${discountText(now.rate)}（活动已结束，沿用当时的）</option>` : ''}
          ${groups.map((a) => `<optgroup label="${esc(a.name)}">${a.discounts.map((p) => `<option value="${esc(p.id)}" ${p.id === d.promoId ? 'selected' : ''}>${esc(p.name)} ${discountText(p.rate)}</option>`).join('')}</optgroup>`).join('')}
        </select></label>`;
}
// 折扣是哪来的：活动更低时写活动名，不然就是老板自己的折扣
const discountFrom = (o) => (o.promo && !o.parts && o.promo.rate === o.discount ? o.promo.name + ' ' : '');

// 一张单用了几种折扣时分开写
const discountLabel = (o) => (o.parts ? o.parts.map((p) => `${money(p.paid)} 按${discountText(p.rate)}`).join(' + ') : discountFrom(o) + discountText(o.discount ?? 100));

function totalsHtml(o) {
  if (user.role !== 'admin') return `<div><span>预计我能拿到（以管理层确认为准）</span><b>${money(o.companionIncome)}</b></div>`;
  const disc = o.discount < 100
    ? `<div class="muted"><span>原价</span><span>${money(o.original)}</span></div>
       <div class="muted"><span>${o.parts ? '先用旧余额：' : discountFrom(o) ? '' : '老板'}${esc(discountLabel(o))}</span><span>−${money(o.original - o.total)}</span></div>` : '';
  return `${disc}<div><span>${o.discount < 100 ? '折后合计（扣老板余额）' : '合计'}</span><b>${money(o.total)}</b></div>
    <div><span>俱乐部抽成（${o.commissionRate}%）</span><b>${money(o.clubIncome)}</b></div>
    <div><span>陪玩收入</span><b>${money(o.companionIncome)}</b></div>${balanceAfterHtml(o)}`;
}

// 记下这张单以后老板还剩多少。改已确认的旧单时，先把旧单扣的钱加回来再算。
function balanceAfter(d, total) {
  const old = d.editingId && state.orders.find((x) => x.id === d.editingId);
  const back = old && old.status === 'confirmed' && old.bossId === d.bossId ? old.total : 0;
  return round2(bossBalance(d.bossId).balance + back - total);
}
function balanceAfterHtml(o) {
  const d = ui.draft;
  if (user.role !== 'admin' || !d.bossId || !(bossBalance(d.bossId).rech > 0)) return ''; // 余额只给管理层看
  const left = balanceAfter(d, o.total);
  return `<div class="${left < 0 ? 'neg' : 'muted'}"><span>${left < 0 ? '余额不够，记下后老板欠' : '记下后老板余额'}</span><b>${money(Math.abs(left))}</b></div>`;
}

function refreshTotals() {
  const o = computeOrder(ui.draft);
  o.items.forEach((li, i) => {
    const el = $('#sub' + i);
    if (el && li.unitPrice !== null && user.role === 'admin') el.textContent = money(li.subtotal);
  });
  const t = $('#totals');
  if (t) t.innerHTML = totalsHtml(o);
}

// ============ 修改记录（只给管理层看） ============
const itemsText = (o) => o.items.map((i) => `${i.name} ${i.qty}${i.unit} × ${money(i.unitPrice)}`).join('；');
// 比较改前和改后，列出哪里变了。直接存成文字，以后陪玩或老板改名也不影响
function orderChanges(a, b) {
  const rows = [
    ['日期', a.date, b.date],
    ['陪玩', compName(a.companionId), compName(b.companionId)],
    ['老板', bossName(a.bossId), bossName(b.bossId)],
    ['对陪玩', a.anon ? '匿名' : '显示老板', b.anon ? '匿名' : '显示老板'],
    ['项目', itemsText(a), itemsText(b)],
    ['调整金额', money(a.adjust), money(b.adjust)],
    ['折扣', discountLabel(a), discountLabel(b)],
    ['活动', a.promo ? a.promo.name : '无', b.promo ? b.promo.name : '无'],
    ['抽成', a.commissionRate + '%', b.commissionRate + '%'],
    ['备注', a.note || '无', b.note || '无'],
    ['合计', money(a.total), money(b.total)],
  ];
  return rows.filter(([, x, y]) => x !== y).map(([k, x, y]) => `${k}：${x} → ${y}`);
}
function timeText(ms) {
  const d = new Date(ms), p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
// 报单时间：登记的人点提交的那一刻，自动记，改单也不会变
function reportedAt(o) {
  const ms = num(o.createdAt);
  return ms ? `${o.createdBy === 'companion' ? '陪玩报单' : '管理层登记'}：${timeText(ms)}` : '';
}
function historyHtml(o) {
  const list = o.history || []; // 以前的单没有这一项
  if (user.role !== 'admin' || !list.length) return '';
  return `<details class="history"><summary>改过 ${list.length} 次</summary>${list.slice().reverse().map((h) =>
    `<div>${timeText(h.at)} ${h.by === 'companion' ? '陪玩改' : '管理层改'}<br>${h.changes.map(esc).join('<br>')}</div>`).join('')}</details>`;
}

// ============ 订单列表（共用） ============
// 陪玩看到的单：每玩一单单独一条，写报单时间、玩了什么、多少，自己拿多少钱；匿名的单不能出现老板名字。
// 单价、折扣、合计都不能出现在这里。管理层录的单，备注里可能写了老板，也不显示
function myOrderCard(o) {
  const pending = o.status === 'pending';
  return `<div class="order">
    <div class="order-head"><span>${esc(o.date)}</span>${pending ? '<span class="badge pending">待确认</span>' : '<span class="badge ok">已确认</span>'}${o.settledAt ? `<span class="badge">工资已结 ${esc(o.settledAt)}</span>` : ''}<b>${money(o.companionIncome)}</b></div>
    <div>${o.items.map((i) => `${esc(i.name)} ${i.qty}${esc(i.unit)}`).join('；')} · 老板：${bossHidden(o) ? '匿名' : esc(bossName(o.bossId))}</div>
    <div class="muted small">${reportedAt(o)}</div>
    ${o.note && o.createdBy === 'companion' ? `<div class="muted small">备注：${esc(o.note)}</div>` : ''}
    <div class="row">${pending ? `<button class="btn sm ghost" onclick="App.editOrder('${o.id}')">改</button>
      <button class="btn sm danger" onclick="App.deleteOrder('${o.id}')">撤回</button>` : ''}<button class="btn sm ghost" onclick="App.repeatOrder('${o.id}')">再来一单</button></div>
  </div>`;
}

function orderCard(o, opts = {}) {
  if (user.role === 'companion') return myOrderCard(o);
  const st = opts.showStatus === false ? '' : o.status === 'pending' ? '<span class="badge pending">待确认</span>' : '<span class="badge ok">已确认</span>';
  const paid = o.settledAt && opts.showSplit !== false ? `<span class="badge">工资已结 ${esc(o.settledAt)}</span>` : '';
  const items = o.items.map((i) => `${esc(i.name)} ${i.qty}${esc(i.unit)} × ${money(i.unitPrice)}`).join('；');
  const split = opts.showSplit !== false
    ? `<div class="split">俱乐部 ${money(o.clubIncome)}（${o.commissionRate}%）· 陪玩 ${money(o.companionIncome)}</div>` : '';
  let actions = '';
  if (opts.deleted) {
    actions = `<button class="btn sm" onclick="App.restoreOrder('${o.id}')">恢复</button>
      <button class="btn sm danger" onclick="App.purgeOrder('${o.id}')">彻底删除</button>
      <span class="muted small">${esc(o.deletedAt)} ${o.deletedBy === 'companion' ? '陪玩撤回' : '管理层删除'}</span>`;
  } else if (user.role === 'admin') {
    actions = `${o.status === 'pending' ? `<button class="btn sm" onclick="App.confirmOrder('${o.id}')">确认</button>`
      : `<button class="btn sm ghost" onclick="App.settleOrder('${o.id}', ${!o.settledAt})">${o.settledAt ? '撤销已结' : '结工资'}</button>`}
      <button class="btn sm ghost" onclick="App.editOrder('${o.id}')">改</button>
      <button class="btn sm danger" onclick="App.deleteOrder('${o.id}')">删</button>`;
  }
  if (user.role !== 'boss' && !opts.deleted) actions += `<button class="btn sm ghost" onclick="App.repeatOrder('${o.id}')">再来一单</button>`;
  return `<div class="order">
    <div class="order-head"><span>${esc(o.date)}</span>${st}${paid}<b>${money(o.total)}</b></div>
    <div>陪玩 <b>${esc(compName(o.companionId))}</b> · 老板 <b>${esc(bossName(o.bossId))}</b></div>
    <div class="muted small">${items}${o.adjust ? `；调整 ${money(o.adjust)}` : ''}${o.discount < 100 ? `；原价 ${money(o.original)}，${esc(discountLabel(o))}` : ''}${o.note ? `；备注：${esc(o.note)}` : ''}</div>
    ${split}
    ${user.role === 'admin' ? `<div class="muted small">${reportedAt(o)}</div>` : ''}
    ${historyHtml(o)}
    ${actions ? `<div class="row">${actions}</div>` : ''}
  </div>`;
}

// 单子很多时一次全画出来会卡，先显示最近 100 张；合计和导出仍然算全部
const PAGE = 100;
function orderList(list, opts, empty) {
  const more = list.length - ui.shown;
  return (list.slice(0, ui.shown).map((o) => orderCard(o, opts)).join('') || `<p class="muted">${empty}</p>`)
    + (more > 0 ? `<button class="btn ghost" onclick="App.showMore()">再显示 ${Math.min(PAGE, more)} 张（还有 ${more} 张）</button>` : '');
}

function rangeBar() {
  const opts = [['today', '今天'], ['yesterday', '昨天'], ['week', '本周'], ['month', '本月'], ['lastMonth', '上月'], ['all', '全部'], ['custom', '自选']];
  return `<div class="rangebar">
    ${opts.map(([k, n]) => `<button class="chip ${ui.range === k ? 'on' : ''}" onclick="App.range('${k}')">${n}</button>`).join('')}
    ${ui.range === 'custom' ? `<input type="date" value="${esc(ui.from)}" onchange="App.setFrom(this.value)"> 到 <input type="date" value="${esc(ui.to)}" onchange="App.setTo(this.value)">` : ''}
  </div>`;
}

const sortOrders = (list) => list.slice().sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));

// 陪玩工资：已确认、还没结的单
const isUnpaid = (o) => o.status === 'confirmed' && !o.settledAt;
const unpaidTotal = (list) => round2(list.filter(isUnpaid).reduce((s, o) => s + o.companionIncome, 0));

function sumOrders(list) {
  return list.reduce((s, o) => ({ n: s.n + 1, total: s.total + o.total, club: s.club + o.clubIncome, comp: s.comp + o.companionIncome }),
    { n: 0, total: 0, club: 0, comp: 0 });
}

// ============ 管理层：账单 ============
// 搜索：可以输入几个词，用空格隔开，每个词都要找到
function matchesSearch(o) {
  const text = [o.date, compName(o.companionId), bossName(o.bossId), o.note, ...o.items.map((i) => i.name)].join(' ').toLowerCase();
  return ui.q.toLowerCase().split(/\s+/).every((w) => text.includes(w));
}

// 符合当前筛选条件的单（页面显示和导出表格都用这一份，保证两边一致）
function filteredOrders() {
  return sortOrders(state.orders.filter((o) => inRange(o.date)
    && (!ui.fCompanion || o.companionId === ui.fCompanion)
    && (!ui.fBoss || (ui.fBoss === '_none' ? !o.bossId : o.bossId === ui.fBoss))
    && (!ui.fStatus || o.status === ui.fStatus)
    && matchesSearch(o)));
}

// CSV 的一格。数字原样写，方便在 Excel 里求和；
// 文字如果以 = + - @ 开头（包括全角），前面加一个单引号，不让 Excel 当成公式执行。
function csvCell(v) {
  if (typeof v === 'number') return String(v);
  let t = String(v ?? '');
  if (/^\s*[=+\-@＝＋－＠]/.test(t)) t = "'" + t;
  return '"' + t.replace(/"/g, '""') + '"';
}

function ordersCsv(list) {
  const head = ['日期', '报单时间', '状态', '陪玩', '老板', '项目', '调整金额', '原价', '折扣', '合计', '抽成比例（%）', '俱乐部收入', '陪玩收入', '工资', '备注'];
  const rows = list.map((o) => [
    o.date, num(o.createdAt) ? timeText(o.createdAt) : '', o.status === 'pending' ? '待确认' : '已确认', compName(o.companionId), bossName(o.bossId),
    itemsText(o),
    round2(o.adjust), round2(o.original ?? o.total), discountLabel(o), // 早期的单没有原价和折扣，按不打折算
    round2(o.total), round2(o.commissionRate), round2(o.clubIncome), round2(o.companionIncome), o.settledAt ? `已结 ${o.settledAt}` : '未结', o.note,
  ]);
  return toCsv([head, ...rows]);
}

// 开头的 BOM 让 Excel 认出是 UTF-8，中文不会乱码
const toCsv = (rows) => '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

// 工资表：每个陪玩一行，只算确认过的单
function payrollCsv(list) {
  const byComp = {};
  list.forEach((o) => { (byComp[o.companionId] = byComp[o.companionId] || []).push(o); });
  const row = (name, tier, os) => { const s = sumOrders(os), unpaid = unpaidTotal(os);
    return [name, tier, s.n, round2(s.total), round2(s.club), round2(s.comp), round2(s.comp - unpaid), unpaid]; };
  return toCsv([['陪玩', '等级', '单数', '流水', '俱乐部收入', '陪玩收入', '已结工资', '未结工资'],
    ...Object.entries(byComp).map(([id, os]) => row(compName(id), companion(id) ? tierName(companion(id).tierId) : '', os)),
    row('合计', '', list)]);
}
const confirmedInRange = () => state.orders.filter((o) => o.status === 'confirmed' && inRange(o.date));
// 导出文件名里的日期范围
function rangeName() {
  const [f, t] = rangeDates();
  return f || t ? `${f || '最早'}至${t || '最新'}` : '全部';
}

function orderResults() {
  const list = filteredOrders();
  return `<div class="row list-head">
        <span class="muted">共 ${list.length} 张，合计 ${money(sumOrders(list).total)}</span>
        ${list.length ? '<button class="btn sm ghost" onclick="App.exportOrders()">导出表格（CSV）</button>' : ''}
      </div>
      ${orderList(list, {}, ui.q.trim() ? '没有找到符合的单' : '这段时间没有单')}`;
}

function viewOrders() {
  const pending = state.orders.filter((o) => o.status === 'pending').length;
  return `
    <section class="card">
      <h2>账单</h2>
      ${pending ? `<p class="notice">有 ${pending} 张陪玩录的单等你确认 <button class="link" onclick="App.filter('fStatus','pending')">只看这些</button> <button class="link" onclick="App.confirmAll()">全部确认</button></p>` : ''}
      ${rangeBar()}
      <div class="grid3">
        <select onchange="App.filter('fCompanion', this.value)"><option value="">全部陪玩</option>
          ${state.companions.map((c) => `<option value="${c.id}" ${ui.fCompanion === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
        <select onchange="App.filter('fBoss', this.value)"><option value="">全部老板</option><option value="_none" ${ui.fBoss === '_none' ? 'selected' : ''}>未登记老板</option>
          ${state.bosses.map((b) => `<option value="${b.id}" ${ui.fBoss === b.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select>
        <select onchange="App.filter('fStatus', this.value)"><option value="">全部状态</option>
          <option value="confirmed" ${ui.fStatus === 'confirmed' ? 'selected' : ''}>已确认</option>
          <option value="pending" ${ui.fStatus === 'pending' ? 'selected' : ''}>待确认</option></select>
      </div>
      <input type="search" class="search" value="${esc(ui.q)}" oninput="App.search(this.value)" placeholder="搜索陪玩、老板、项目或备注" aria-label="搜索账单">
      <div id="orderResults">${orderResults()}</div>
    </section>${viewDeleted()}`;
}

function viewDeleted() {
  const list = deletedOrders().slice().reverse(); // 最近删的排前面
  if (!list.length) return '';
  return `
    <section class="card">
      <div class="row list-head"><h2>已删除的单（${list.length}）</h2>
        <button class="btn sm ghost" onclick="App.toggleDeleted()">${ui.showDeleted ? '收起' : '展开'}</button></div>
      <p class="hint">删错了可以恢复。这里的单不算进余额、工资和汇总，也不受上面的筛选影响。</p>
      ${ui.showDeleted ? list.map((o) => orderCard(o, { deleted: true })).join('') : ''}
    </section>`;
}

// ============ 管理层：汇总 ============
// 流水趋势：31 天以内按天，再长就按月。没有单的日子也留出来，不然会看错节奏。
function trendBuckets(list) {
  if (!list.length) return [];
  const dates = list.map((o) => o.date).sort();
  const [f, t] = rangeDates();
  const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const pad = (n) => String(n).padStart(2, '0');
  const end = parse(t || dates[dates.length - 1]);
  let d = parse(f || dates[0]);
  const monthly = (end - d) / 86400000 > 31;
  if (monthly) { d = parse(dates[0]); d.setDate(1); }
  const sums = {};
  list.forEach((o) => { const k = monthly ? o.date.slice(0, 7) : o.date; sums[k] = (sums[k] || 0) + o.total; });
  const out = [];
  while (d <= end) {
    const month = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    const key = monthly ? month : `${month}-${pad(d.getDate())}`;
    out.push({ key, label: monthly ? key.slice(2) : key.slice(5), total: round2(sums[key] || 0) });
    if (monthly) d.setMonth(d.getMonth() + 1); else d.setDate(d.getDate() + 1);
  }
  return out;
}

function trendHtml(list) {
  const data = trendBuckets(list);
  if (data.length < 2) return ''; // 只有一天时，上面的总数已经说清楚了
  const max = Math.max(...data.map((x) => x.total));
  if (max <= 0) return '';
  const every = Math.ceil(data.length / 8); // 日期太密会叠在一起，隔几个标一个
  const peak = data.findIndex((x) => x.total === max);
  return `<h3>流水趋势</h3>
      <div class="trend" role="group" aria-label="流水趋势，具体数字见下面的按日期表格">
        ${data.map((x, i) => `<div class="trend-col" tabindex="0" title="${x.key}：${money(x.total)}" aria-label="${x.key} ${money(x.total)}">
          <div class="trend-plot">${i === peak ? `<small>${money(x.total)}</small>` : ''}<div class="trend-bar" style="height:${Math.max(0, x.total) / max * 100}px"></div></div>
          <small class="muted">${i % every === 0 ? x.label : '&nbsp;'}</small></div>`).join('')}
      </div>`;
}

// 每个老板的合计，消费多的排前面
function groupByBoss(list) {
  const by = {};
  list.forEach((o) => { (by[o.bossId || ''] = by[o.bossId || ''] || []).push(o); });
  return Object.entries(by).map(([id, os]) => [id, sumOrders(os)]).sort((a, b) => b[1].total - a[1].total);
}

function viewSummary() {
  const list = confirmedInRange();
  const all = sumOrders(list);
  const byComp = {};
  list.forEach((o) => { (byComp[o.companionId] = byComp[o.companionId] || []).push(o); });
  const byDay = {};
  list.forEach((o) => { (byDay[o.date] = byDay[o.date] || []).push(o); });
  const pending = state.orders.filter((o) => o.status === 'pending' && inRange(o.date)).length;

  return `
    <section class="card">
      <h2>汇总</h2>
      ${rangeBar()}
      <div class="stats">
        <div><small>单数</small><b>${all.n}</b></div>
        <div><small>总流水</small><b>${money(all.total)}</b></div>
        <div><small>俱乐部收入</small><b>${money(all.club)}</b></div>
        <div><small>陪玩收入</small><b>${money(all.comp)}</b></div>
      </div>
      ${pending ? `<p class="hint">另有 ${pending} 张待确认的单没算进来。</p>` : ''}
      ${trendHtml(list)}
      <div class="row list-head"><h3>按陪玩</h3>${list.length ? '<button class="btn sm ghost" onclick="App.exportPayroll()">导出工资表（CSV）</button>' : ''}</div>
      <div class="scroll"><table>
        <tr><th>陪玩</th><th>等级</th><th>单数</th><th>流水</th><th>俱乐部</th><th>陪玩收入</th><th>未结工资</th><th></th></tr>
        ${Object.entries(byComp).map(([id, os]) => { const s = sumOrders(os); const c = companion(id);
          return `<tr><td>${esc(compName(id))}</td><td>${esc(c ? tierName(c.tierId) : '')}</td><td>${s.n}</td><td>${money(s.total)}</td><td>${money(s.club)}</td><td>${money(s.comp)}</td><td>${money(unpaidTotal(os))}</td><td>${os.some(isUnpaid) ? `<button class="btn sm ghost" onclick="App.settleCompanion('${id}')">全部结清</button>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="8" class="muted">没有数据</td></tr>'}
      </table></div>
      <h3>按老板</h3>
      <div class="scroll"><table>
        <tr><th>老板</th><th>单数</th><th>消费</th><th>俱乐部</th></tr>
        ${groupByBoss(list).map(([id, s]) => `<tr><td>${esc(bossName(id))}</td><td>${s.n}</td><td>${money(s.total)}</td><td>${money(s.club)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">没有数据</td></tr>'}
      </table></div>
      <h3>按日期</h3>
      <div class="scroll"><table>
        <tr><th>日期</th><th>单数</th><th>流水</th><th>俱乐部</th><th>陪玩收入</th></tr>
        ${Object.keys(byDay).sort().reverse().map((d) => { const s = sumOrders(byDay[d]);
          return `<tr><td>${d}</td><td>${s.n}</td><td>${money(s.total)}</td><td>${money(s.club)}</td><td>${money(s.comp)}</td></tr>`; }).join('') || '<tr><td colspan="5" class="muted">没有数据</td></tr>'}
      </table></div>
    </section>`;
}

// ============ 管理层：陪玩 ============
function viewCompanions() {
  const tierServices = state.services.filter((s) => s.mode === 'tier');
  return `
    <section class="card">
      <h2>添加陪玩</h2>
      <div class="grid3">
        <input id="newCompName" placeholder="名字">
        <select id="newCompTier">${state.tiers.map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select>
        <button class="btn" onclick="App.addCompanion()">添加</button>
      </div>
    </section>
    <section class="card">
      <h2>陪玩列表</h2>
      <p class="hint">抽成留空 = 用默认抽成（${state.settings.defaultCommission}%，在「设置」里改）。改等级/抽成只影响以后的新单。</p>
      ${state.companions.map((c) => {
        const n = state.orders.filter((o) => o.companionId === c.id).length;
        const nOverride = Object.values(c.overrides || {}).filter((v) => num(v) !== null).length;
        return `<div class="person ${c.active ? '' : 'inactive'}">
          <div class="grid4">
            <label>名字<input value="${esc(c.name)}" onchange="App.compSet('${c.id}','name',this.value)"></label>
            <label>等级<select onchange="App.compSet('${c.id}','tierId',this.value)">${state.tiers.map((t) => `<option value="${t.id}" ${t.id === c.tierId ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
            <label>抽成 %<input type="number" min="0" max="100" value="${c.commission ?? ''}" placeholder="${state.settings.defaultCommission}" onchange="App.compSet('${c.id}','commission',this.value)"></label>
            <label class="check"><input type="checkbox" ${c.active ? 'checked' : ''} onchange="App.compSet('${c.id}','active',this.checked)">在职</label>
          </div>
          <div class="row">
            <button class="btn sm ghost" onclick="App.toggleComp('${c.id}')">${ui.openCompanion === c.id ? '收起专属价' : `专属价${nOverride ? `（已设 ${nOverride} 项）` : ''}`}</button>
            <span class="muted small">${n} 张单</span>
            ${n === 0 ? `<button class="btn sm danger" onclick="App.deleteCompanion('${c.id}')">删除</button>` : ''}
          </div>
          ${ui.openCompanion === c.id ? `<div class="overrides">
            <p class="hint">给这个陪玩单独定价（比如头牌）。留空 = 按等级价。</p>
            ${tierServices.map((s) => `<label>${esc(s.name)}（每${esc(s.unit)}）<input type="number" step="0.01" value="${c.overrides[s.id] ?? ''}" placeholder="等级价 ${num((s.prices || {})[c.tierId]) ?? '未定'}" onchange="App.compOverride('${c.id}','${s.id}',this.value)"></label>`).join('')}
          </div>` : ''}
        </div>`;
      }).join('')}
    </section>`;
}

// ============ 管理层：老板 ============
// 默认只算确认过的单。老板自己的页面连刚报的单一起算（withPending），这样列出来的单和余额对得上
function bossBalance(id, withPending = false) {
  const mine = state.recharges.filter((r) => r.bossId === id);
  const rech = mine.reduce((s, r) => s + r.amount, 0), bonus = mine.filter((r) => r.bonus).reduce((s, r) => s + r.amount, 0);
  const spent = state.orders.filter((o) => o.bossId === id && (withPending || o.status === 'confirmed')).reduce((s, o) => s + o.total, 0);
  return { rech: round2(rech), bonus: round2(bonus), spent: round2(spent), balance: round2(rech - spent) };
}

// 充值总额；里面有活动送的就写清楚
const rechText = (bal) => money(bal.rech) + (bal.bonus ? `（含赠送 ${money(bal.bonus)}）` : '');

// 余额里有几种折扣时列出来
function mixedLots(id) {
  const lots = lotsOf(id);
  return lots.length > 1 ? `<small>先用 ${lotsText(lots)}</small>` : '';
}

// 余额提醒线。没充过值的老板是单次付款，不提醒。
const lowBalanceLine = () => num(state.settings.lowBalance) ?? 100;
function isLowBalance(id, withPending = false) {
  const b = bossBalance(id, withPending);
  return b.rech > 0 && b.balance < lowBalanceLine();
}

// 发给老板的对账单：和老板自己页面上的数字一致，不含抽成、陪玩收入和确认状态
function statementText(id) {
  const bal = bossBalance(id, true);
  const orders = sortOrders(state.orders.filter((o) => o.bossId === id));
  const recent = orders.slice(0, 10);
  return [
    `【${state.settings.clubName}】${bossName(id)} 对账单 ${today()}`,
    bal.rech ? `余额 ${money(bal.balance)}（充值 ${rechText(bal)}，消费 ${money(bal.spent)}）` : `累计消费 ${money(bal.spent)}`,
    ...(lotsOf(id).length > 1 ? [`余额先用 ${lotsText(lotsOf(id))}`] : []),
    recent.length ? `${orders.length > 10 ? '最近 10 张单' : '全部单子'}（共 ${orders.length} 张）：` : '还没有单',
    ...recent.map((o) => `${o.date} ${compName(o.companionId)} ${o.items.map((i) => `${i.name} ${i.qty}${i.unit}`).join('、')} ${money(o.total)}`),
  ].join('\n');
}

// ============ 活动：预存档位 ============
const giftList = (p) => String(p.gifts || '').split(/[+＋]/).map((x) => x.trim()).filter(Boolean);
const planName = (p) => p.name || `存 ${money(p.amount)}`;
function planText(p) {
  return [p.bonus ? `送 ${money(p.bonus)}` : '', p.discount ? discountText(p.discount) : '', ...giftList(p)].filter(Boolean).join('、');
}
function planSelect(bid) {
  const groups = activeOn(today()).filter((a) => a.plans.length);
  if (!groups.length) return '';
  return `<select id="rPlan_${bid}" class="plan-pick" aria-label="预存档位" onchange="App.pickPlan('${bid}', this.value)">
          <option value="">不按档位，只记金额</option>
          ${groups.map((a) => `<optgroup label="${esc(a.name)}">${a.plans.map((p) => `<option value="${esc(p.id)}">${esc(planName(p))}：${esc(planText(p))}</option>`).join('')}</optgroup>`).join('')}
        </select>`;
}
function findPlan(id) {
  for (const a of activities()) { const p = a.plans.find((x) => x.id === id); if (p) return { a, p }; }
  return null;
}

function viewActivities() {
  const cell = (a, kind, x, k, attrs = '') => `<input ${attrs} value="${esc(x[k] ?? '')}" onchange="App.actRow('${a.id}','${kind}','${x.id}','${k}',this.value)">`;
  const tick = (a, kind, x, k, label) => `<label class="check"><input type="checkbox" ${x[k] ? 'checked' : ''} onchange="App.actRow('${a.id}','${kind}','${x.id}','${k}',this.checked)">${label}</label>`;
  const on = new Set(activeOn(today()).map((a) => a.id));
  return `
    <section class="card">
      <h2>活动</h2>
      <p class="hint">这里的折扣在录单时选，不和老板自己的折扣叠加，哪个低用哪个；预存档位在「老板」页记充值时选。改动只影响以后的新单和新充值。起止日期空着就是一直有效。</p>
      <div class="grid3"><input id="newActName" placeholder="新活动名字，比如：春节活动"><button class="btn" onclick="App.actAdd()">新建活动</button></div>
    </section>
    ${activities().map((a) => `<section class="card">
      <div class="grid4">
        <label>活动名字<input value="${esc(a.name)}" onchange="App.actSet('${a.id}','name',this.value)"></label>
        <label>开始日期<input type="date" value="${esc(a.from)}" onchange="App.actSet('${a.id}','from',this.value)"></label>
        <label>结束日期<input type="date" value="${esc(a.to)}" onchange="App.actSet('${a.id}','to',this.value)"></label>
        <label class="check"><input type="checkbox" ${a.on ? 'checked' : ''} onchange="App.actSet('${a.id}','on',this.checked)">启用 <span class="badge ${on.has(a.id) ? 'ok' : ''}">${on.has(a.id) ? '进行中' : a.on ? '不在日期内' : '已停用'}</span></label>
      </div>
      <h3>点单折扣</h3>
      <div class="scroll"><table class="price">
        <tr><th>名字</th><th>折扣（88 = 88折）</th><th></th><th></th></tr>
        ${a.discounts.map((x) => `<tr><td>${cell(a, 'discounts', x, 'name', 'class="w-gifts"')}</td><td>${cell(a, 'discounts', x, 'rate', 'class="w-num" type="number" min="1" max="100" step="0.5"')}</td>
          <td>${tick(a, 'discounts', x, 'daily', '每位老板每天一次')}</td><td><button class="x" title="删掉这一行" onclick="App.actDel('${a.id}','discounts','${x.id}')">×</button></td></tr>`).join('')}
      </table></div>
      <button class="btn sm ghost" onclick="App.actNew('${a.id}','discounts')">+ 加一个折扣</button>
      <h3>预存档位</h3>
      <div class="scroll"><table class="price">
        <tr><th>存多少</th><th>送余额</th><th>长期折扣</th><th>赠送权益（用 + 隔开）</th><th></th><th></th></tr>
        ${a.plans.map((x) => `<tr><td>${x.name ? esc(x.name) : cell(a, 'plans', x, 'amount', 'class="w-num" type="number" min="0" step="0.01"')}</td><td>${cell(a, 'plans', x, 'bonus', 'class="w-num" type="number" min="0" step="0.01"')}</td>
          <td>${cell(a, 'plans', x, 'discount', 'class="w-num" type="number" min="1" max="100" step="0.5" placeholder="无"')}</td><td>${cell(a, 'plans', x, 'gifts', 'class="w-gifts"')}</td>
          <td>${tick(a, 'plans', x, 'first', '仅限首充')}</td><td><button class="x" title="删掉这一行" onclick="App.actDel('${a.id}','plans','${x.id}')">×</button></td></tr>`).join('')}
      </table></div>
      <div class="row"><button class="btn sm ghost" onclick="App.actNew('${a.id}','plans')">+ 加一个档位</button>
        <button class="btn sm danger" onclick="App.actRemove('${a.id}')">删除这个活动</button></div>
    </section>`).join('')}`;
}

function viewBosses() {
  const low = state.bosses.filter((b) => isLowBalance(b.id));
  return `
    ${low.length ? `<p class="notice">余额低于 ${money(lowBalanceLine())}：${low.map((b) => `${esc(b.name)}（${money(bossBalance(b.id).balance)}）`).join('、')}</p>` : ''}
    <section class="card">
      <h2>添加老板</h2>
      <div class="grid3">
        <input id="newBossName" placeholder="名字 / 昵称">
        <input id="newBossNote" placeholder="备注（可不填）">
        <button class="btn" onclick="App.addBoss()">添加</button>
      </div>
    </section>
    ${state.bosses.map((b) => {
      const bal = bossBalance(b.id), shown = bossBalance(b.id, true);
      const rs = state.recharges.filter((r) => r.bossId === b.id).sort((x, y) => y.date.localeCompare(x.date));
      const gs = state.gifts.filter((g) => g.bossId === b.id);
      return `<section class="card">
        <div class="grid4">
          <label>名字<input value="${esc(b.name)}" onchange="App.bossSet('${b.id}','name',this.value)"></label>
          <label>备注<input value="${esc(b.note)}" onchange="App.bossSet('${b.id}','note',this.value)"></label>
          <label>以后充值的折扣（95 = 95折，空着 = 不打折）<input type="number" min="1" max="100" step="0.5" value="${b.discount ?? ''}" placeholder="100" onchange="App.bossSet('${b.id}','discount',this.value)"></label>
          <div class="balance ${bal.balance < 0 ? 'neg' : ''}"><small>余额</small><b>${money(bal.balance)}</b><small>充值 ${rechText(bal)} · 消费 ${money(bal.spent)}</small>${shown.spent !== bal.spent ? `<small>待确认 ${money(shown.spent - bal.spent)}，老板看到的余额是 ${money(shown.balance)}</small>` : ''}${mixedLots(b.id)}</div>
        </div>
        <label class="check"><input type="checkbox" ${b.anon ? 'checked' : ''} onchange="App.bossSet('${b.id}','anon',this.checked)">对陪玩匿名（陪玩看不到他的名字和余额）</label>
        <h3>充值</h3>
        ${planSelect(b.id)}
        <div class="grid4">
          <input id="rAmt_${b.id}" type="number" step="0.01" inputmode="decimal" placeholder="金额（退款填负数）">
          <input id="rDate_${b.id}" type="date" value="${today()}">
          <input id="rNote_${b.id}" placeholder="备注">
          <button class="btn sm" onclick="App.addRecharge('${b.id}')">记充值</button>
        </div>
        ${rs.map((r) => `<div class="line"><span class="day">${esc(r.date)}</span><b>${money(r.amount)}</b>${r.bonus ? '<span class="badge ok">赠送</span>' : ''}<span class="muted">${esc(r.note)}</span>${r.amount > 0 ? `<label class="rate">折扣<input type="number" min="1" max="100" step="0.5" value="${rateOf(r) < 100 ? rateOf(r) : ''}" placeholder="无" onchange="App.rechargeRate('${r.id}', this.value)"></label>` : ''}<button class="x" onclick="App.delRecharge('${r.id}')">×</button></div>`).join('')}
        <h3>赠送权益</h3>
        <div class="grid3">
          <input id="gName_${b.id}" placeholder="比如：群冠 7 天">
          <input id="gNote_${b.id}" placeholder="备注">
          <button class="btn sm" onclick="App.addGift('${b.id}')">添加权益</button>
        </div>
        ${gs.map((g) => `<div class="line">
          <span>${esc(g.name)}</span><span class="muted">${esc(g.note)}</span>
          <label class="check"><input type="checkbox" ${g.used ? 'checked' : ''} onchange="App.giftUsed('${g.id}', this.checked)">已使用</label>
          <button class="x" onclick="App.delGift('${g.id}')">×</button></div>`).join('') || '<p class="muted small">还没有赠送权益</p>'}
        <div class="row"><button class="btn sm ghost" onclick="App.copyStatement('${b.id}')">复制对账单</button>${state.orders.some((o) => o.bossId === b.id) || rs.length ? '' : `<button class="btn sm danger" onclick="App.deleteBoss('${b.id}')">删除这个老板</button>`}</div>
      </section>`;
    }).join('')}`;
}

// ============ 管理层：价目表 ============
function viewPrices() {
  return `
    <section class="card">
      <h2>等级</h2>
      <p class="hint">可以改名、增加等级。加了新等级后，在下面按等级定价的表里会多出一列。</p>
      <div class="chips">${state.tiers.map((t) => `<span class="tier-edit"><input value="${esc(t.name)}" onchange="App.tierRename('${t.id}', this.value)">${state.companions.some((c) => c.tierId === t.id) ? '' : `<button class="x" onclick="App.tierDelete('${t.id}')">×</button>`}</span>`).join('')}</div>
      <div class="grid3"><input id="newTier" placeholder="新等级名字"><button class="btn sm" onclick="App.tierAdd()">加等级</button></div>
    </section>
    ${ZONES.map((z) => {
      const list = state.services.filter((s) => s.zone === z);
      const tierRows = list.filter((s) => s.mode === 'tier');
      const flatRows = list.filter((s) => s.mode === 'flat');
      return `<section class="card">
        <h2>${z}</h2>
        <div class="zone-scroll" data-zone="${z}" tabindex="0" role="region" aria-label="${z}价目表">
        ${tierRows.length ? `<table class="price">
          <tr><th>项目</th><th>单位</th>${state.tiers.map((t) => `<th>${esc(t.name)}</th>`).join('')}<th></th></tr>
          ${tierRows.map((s) => `<tr>
            <td><input class="w-name" value="${esc(s.name)}" onchange="App.svcSet('${s.id}','name',this.value)"></td>
            <td><input class="w-unit" value="${esc(s.unit)}" onchange="App.svcSet('${s.id}','unit',this.value)"></td>
            ${state.tiers.map((t) => `<td><input class="w-num" type="number" step="0.01" value="${num((s.prices || {})[t.id]) ?? ''}" onchange="App.svcTierPrice('${s.id}','${t.id}',this.value)"></td>`).join('')}
            <td><button class="x" onclick="App.svcDelete('${s.id}')">×</button></td></tr>
            ${s.note !== undefined ? `<tr class="note-row"><td colspan="${state.tiers.length + 3}"><input class="w-note" value="${esc(s.note)}" placeholder="备注" onchange="App.svcSet('${s.id}','note',this.value)"></td></tr>` : ''}`).join('')}
        </table>` : ''}
        ${flatRows.length ? `<table class="price">
          <tr><th>项目（统一价）</th><th>单位</th><th>价格</th><th></th></tr>
          ${flatRows.map((s) => `<tr>
            <td><input class="w-name" value="${esc(s.name)}" onchange="App.svcSet('${s.id}','name',this.value)"></td>
            <td><input class="w-unit" value="${esc(s.unit)}" onchange="App.svcSet('${s.id}','unit',this.value)"></td>
            <td><input class="w-num" type="number" step="0.01" value="${num(s.price) ?? ''}" onchange="App.svcSet('${s.id}','price',this.value)"></td>
            <td><button class="x" onclick="App.svcDelete('${s.id}')">×</button></td></tr>`).join('')}
        </table>` : ''}
        </div>
      </section>`;
    }).join('')}
    <section class="card">
      <h2>新增项目</h2>
      <div class="grid4">
        <select id="nsZone">${ZONES.map((z) => `<option>${z}</option>`).join('')}</select>
        <input id="nsName" placeholder="项目名">
        <input id="nsUnit" placeholder="单位（局/小时/半小时/条…）">
        <select id="nsMode"><option value="tier">按等级定价</option><option value="flat">统一价</option></select>
      </div>
      <button class="btn" onclick="App.svcAdd()">新增</button>
      <p class="hint">改价只影响以后的新单，已经记下的单不会变。</p>
    </section>`;
}

// ============ 管理层：设置 ============
function viewSettings() {
  return `
    <section class="card">
      <h2>基本设置</h2>
      <div class="grid2">
        <label>俱乐部名字<input value="${esc(state.settings.clubName)}" onchange="App.setting('clubName', this.value)"></label>
        <label>默认抽成 %（俱乐部拿的比例）<input type="number" min="0" max="100" value="${state.settings.defaultCommission}" onchange="App.setting('defaultCommission', this.value)"></label>
        <label>老板余额低于多少元时提醒<input type="number" min="0" value="${lowBalanceLine()}" onchange="App.setting('lowBalance', this.value)"></label>
      </div>
    </section>
    <section class="card">
      <h2>备份</h2>
      <p class="hint">试用版的数据只存在这个浏览器里，清浏览器数据会丢。建议定期「导出备份」。</p>
      <div class="row">
        <button class="btn" onclick="App.exportData()">导出备份</button>
        <label class="btn ghost">导入备份<input type="file" accept=".json" hidden onchange="App.importData(this.files[0])"></label>
      </div>
      ${Store.damagedKeys().length ? `<p class="notice">有数据损坏读不出来，原始内容已经留了一份。<button class="link" onclick="App.exportDamaged()">下载原始内容</button> <button class="link" onclick="App.clearDamaged()">不需要了，删掉</button></p>` : ''}
    </section>
    <section class="card">
      <h2>危险操作</h2>
      <div class="row">
        <button class="btn danger" onclick="App.clearLedger()">清空所有账目（保留价目表和人员）</button>
        <button class="btn danger" onclick="App.resetAll()">全部恢复成示例数据</button>
      </div>
    </section>`;
}

// ============ 陪玩：我的单 ============
function viewMine() {
  const mine = state.orders.filter((o) => o.companionId === user.id && inRange(o.date));
  const ok = sumOrders(mine.filter((o) => o.status === 'confirmed'));
  const pend = mine.filter((o) => o.status === 'pending');
  return `
    <section class="card">
      <h2>我的单</h2>
      ${rangeBar()}
      <div class="stats">
        <div><small>已确认单数</small><b>${ok.n}</b></div>
        <div><small>我的收入</small><b>${money(ok.comp)}</b></div>
        <div><small>还没结的工资</small><b>${money(unpaidTotal(mine))}</b></div>
        <div><small>待确认</small><b>${pend.length}</b></div>
      </div>
      ${orderList(sortOrders(mine), {}, '这段时间没有单')}
    </section>`;
}

// ============ 老板：我的账 ============
function viewBoss() {
  const b = boss(user.id);
  const bal = bossBalance(b.id, true);
  // 陪玩一报单，老板就能看到并算进余额，不显示是否确认；删掉的不给看，改过的单只有改完的样子
  const orders = sortOrders(state.orders.filter((o) => o.bossId === b.id));
  const rs = state.recharges.filter((r) => r.bossId === b.id).sort((x, y) => y.date.localeCompare(x.date));
  const gs = state.gifts.filter((g) => g.bossId === b.id);
  return `
    ${isLowBalance(b.id, true) ? '<p class="notice">余额不多了，需要的话请联系管理层充值。</p>' : ''}
    <section class="card">
      <div class="stats">
        <div class="${bal.balance < 0 ? 'neg' : ''}"><small>余额</small><b>${money(bal.balance)}</b>${mixedLots(b.id)}</div>
        <div><small>累计充值</small><b>${money(bal.rech)}</b>${bal.bonus ? `<small>含赠送 ${money(bal.bonus)}</small>` : ''}</div>
        <div><small>累计消费</small><b>${money(bal.spent)}</b></div>
        <div><small>下单数</small><b>${orders.length}</b></div>
      </div>
    </section>
    <section class="card">
      <h2>赠送权益</h2>
      ${gs.map((g) => `<div class="line"><span>${esc(g.name)}</span><span class="muted">${esc(g.note)}</span>${g.used ? '<span class="badge">已使用</span>' : '<span class="badge ok">未使用</span>'}</div>`).join('') || '<p class="muted">暂无</p>'}
    </section>
    <section class="card">
      <h2>我的消费</h2>
      ${orderList(orders, { showSplit: false, showStatus: false }, '还没有单')}
    </section>
    <section class="card">
      <h2>充值记录</h2>
      ${rs.map((r) => `<div class="line"><span class="day">${esc(r.date)}</span><b>${money(r.amount)}</b>${r.bonus ? '<span class="badge ok">赠送</span>' : ''}<span class="muted">${esc(r.note)}</span></div>`).join('') || '<p class="muted">暂无</p>'}
    </section>`;
}

// 抽成超出 0–100 会让俱乐部或陪玩的收入变成负数，直接拦下并恢复原来的值
function validCommission(v) {
  if (v === null || (v >= 0 && v <= 100)) return true;
  alert('抽成要在 0 到 100 之间'); render();
  return false;
}

// 价格可以空着（没定价），但不能是负数；要优惠就在录单时填「调整金额」
function validPrice(v) {
  if (!(num(v) < 0)) return true;
  alert('价格不能是负数。要优惠的话，录单时填「调整金额」'); render();
  return false;
}
// 项目名、单位、等级名不能清空，不然录单时认不出来
function filled(v) {
  if (v.trim()) return true;
  alert('这里不能空着'); render();
  return false;
}

// 导入前检查备份：有问题就报错，现有数据不动。
// 编号、日期和数字会直接写进页面，所以格式也要查，防止被人改过的文件混进代码。
function checkBackup(s) {
  const fail = (m) => { throw new Error(m); };
  const isId = (v) => typeof v === 'string' && /^[\w-]+$/.test(v);
  const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const optNum = (v) => v === undefined || v === null || isNum(v);
  if (!s || typeof s !== 'object' || Array.isArray(s)) fail('格式不对');
  if (!s.settings || !isNum(s.settings.defaultCommission)) fail('缺少设置');
  const names = { tiers: '等级', services: '价目表', companions: '陪玩', bosses: '老板', orders: '账单', recharges: '充值记录', gifts: '赠送权益', deletedOrders: '已删除的单' };
  s.recharges = s.recharges ?? [];
  s.gifts = s.gifts ?? [];
  s.deletedOrders = s.deletedOrders ?? [];
  Object.entries(names).forEach(([k, n]) => {
    if (!Array.isArray(s[k])) fail(`缺少${n}`);
    if (!s[k].every((x) => x && isId(x.id))) fail(`${n}里有编号不对的数据`);
  });
  s.companions.forEach((c) => {
    c.overrides = c.overrides ?? {};
    if (!optNum(c.commission) || !Object.values(c.overrides).every(optNum)) fail('陪玩的抽成或专属价不是数字');
  });
  if (s.activities !== undefined && !(Array.isArray(s.activities) && s.activities.every((a) => a && isId(a.id)
    && [a.from, a.to].every((d) => !d || isDate(d)) && Array.isArray(a.discounts) && a.discounts.every((x) => x && isId(x.id) && isNum(x.rate))
    && Array.isArray(a.plans) && a.plans.every((x) => x && isId(x.id) && isNum(x.amount) && isNum(x.bonus) && optNum(x.discount))))) fail('活动设置不对');
  if (!s.bosses.every((b) => optNum(b.discount))) fail('老板的折扣不是数字');
  if (!s.recharges.every((x) => isNum(x.amount) && isDate(x.date) && optNum(x.rate))) fail('充值记录的金额或日期不对');
  [...s.orders, ...s.deletedOrders].forEach((o) => {
    if (!isDate(o.date) || (o.settledAt && !isDate(o.settledAt))) fail('有账单的日期不对');
    if (!['total', 'clubIncome', 'companionIncome', 'commissionRate'].every((k) => isNum(o[k])) || ![o.adjust, o.original, o.discount].every(optNum)) fail('有账单的金额不对');
    if (o.history && !(Array.isArray(o.history) && o.history.every((h) => h && isNum(h.at) && Array.isArray(h.changes)))) fail('有账单的修改记录不对');
    if ((o.lots && !(Array.isArray(o.lots) && o.lots.every((l) => Array.isArray(l) && l.length === 2 && l.every(isNum))))
      || (o.parts && !(Array.isArray(o.parts) && o.parts.every((p) => p && isNum(p.rate) && isNum(p.paid))))) fail('有账单的折扣不对');
    if (!optNum(o.ownDiscount) || (o.promo && !(isId(o.promo.id) && isNum(o.promo.rate)))) fail('有账单的活动折扣不对');
    if (!Array.isArray(o.items) || !o.items.every((i) => i && isId(i.serviceId) && isNum(i.qty) && optNum(i.unitPrice))) fail('有账单的项目不对');
  });
}

// 工资已经结掉的单先锁住，免得改了金额和付出去的钱对不上
function settledBlocked(id) {
  if (!state.orders.find((o) => o.id === id).settledAt) return false;
  alert('这张单的工资已经结了。要改或删，请先点「撤销已结」。');
  return true;
}

// 常见的报错先问一句，确定没错还是可以照记
function looksRight(d, o) {
  const isAdmin = user.role === 'admin'; // 给陪玩的提示里不能有老板和合计
  const date = d.date || today();
  const same = (x) => JSON.stringify(x.items.map((i) => [i.serviceId, i.qty]));
  if (date > today() && !confirm(`日期 ${date} 还没到，确定没填错吗？`)) return false;
  if (o.total < 0 && !confirm(`合计是负数${isAdmin ? `（${money(o.total)}）` : ''}，确定调整金额没填错吗？`)) return false;
  const used = isAdmin && o.promo && o.promo.daily && d.bossId && state.orders.find((x) => x.id !== d.editingId && x.date === date && x.bossId === d.bossId && x.promo && x.promo.id === o.promo.id);
  if (used && !confirm(`${bossName(d.bossId)} 在 ${date} 已经用过「${o.promo.name}」了，这个活动每天只能用一次。确定还要用吗？`)) return false;
  const twin = !d.editingId && state.orders.find((x) => x.date === date && x.companionId === d.companionId
    && (x.bossId || '') === (d.bossId || '') && (x.original ?? x.total) === o.original && same(x) === same(o));
  return !twin || confirm(`${date} 已经有一张一样的单了${isAdmin ? `（${compName(d.companionId)}，${bossName(d.bossId)}，${money(o.total)}）` : ''}，确定还要再记一张吗？`);
}

// 名字不能空；重名时先问一句，免得录单时选错人
function nameOk(list, name, exceptId) {
  if (!name) { alert('请填名字'); return false; }
  return !list.some((x) => x.id !== exceptId && x.name.trim() === name) || confirm(`已经有叫「${name}」的了，确定要用一样的名字吗？`);
}

// ============ 点击/输入的处理 ============
const App = {
  // 换身份时收掉「撤销」提示，不让老板看到管理层刚删了什么
  login(role, id) { dropUndo(); user = { role, id }; Store.saveUser(user); ui.tab = null; ui.shown = PAGE; ui.draft = null; render(); },
  async enterGate() {
    const btn = $('#gateBtn'), msg = $('#gateMsg');
    btn.disabled = true; msg.textContent = '';
    try {
      if (await Gate.check($('#gateName').value, $('#gatePass').value)) { Gate.enter(); render(); return; }
      msg.textContent = '用户名或密码不对';
    } catch (e) { msg.textContent = '这个浏览器没法登录，请用新版浏览器打开 https 开头的网址'; }
    btn.disabled = false;
  },
  leaveGate() { Gate.leave(); user = null; Store.saveUser(null); render(); },
  logout() { dropUndo(); user = null; Store.saveUser(null); render(); },
  tab(k) { ui.tab = k; ui.shown = PAGE; render(); window.scrollTo(0, 0); },
  showMore() { ui.shown += PAGE; render(); },
  range(k) { ui.range = k; ui.shown = PAGE; if (k === 'custom' && !ui.from) { ui.from = today(-7); ui.to = today(); } render(); },
  setFrom(v) { ui.from = v; render(); },
  setTo(v) { ui.to = v; render(); },
  filter(k, v) { ui[k] = v; ui.shown = PAGE; render(); },

  // 录单
  draft(k, v, quiet) { ui.draft[k] = v; if (quiet) return; render(); },
  // 陪玩选老板。改单时如果后台已经补了真名，选回「匿名」就保留后台补的，不会冲掉
  pickBoss(v) {
    const d = ui.draft, o = d.editingId && state.orders.find((x) => x.id === d.editingId);
    d.anon = !v;
    d.bossId = v || (o && bossHidden(o) ? o.bossId : '');
    render();
  },
  draftQuiet(k, v) { ui.draft[k] = v; refreshTotals(); },
  item(i, k, v) { ui.draft.items[i][k] = v; render(); },
  itemQty(i, v) { ui.draft.items[i].qty = v; refreshTotals(); },
  addItem() { ui.draft.items.push({ serviceId: '', qty: 1 }); render(); },
  removeItem(i) { ui.draft.items.splice(i, 1); if (!ui.draft.items.length) ui.draft.items.push({ serviceId: '', qty: 1 }); render(); },
  cancelEdit() { ui.draft = newDraft(); ui.tab = 'orders'; render(); },
  submitOrder(andConfirm = false) { // andConfirm：管理层改完待确认的单，顺手确认
    const d = ui.draft;
    // 陪玩报单的日期就是提交当天，不能自己挑；改单时保持原来的日期
    if (user.role === 'companion' && !d.editingId) d.date = today();
    if (!d.companionId) return alert('请选择陪玩');
    const items = d.items.filter((i) => i.serviceId);
    if (!items.length) return alert('请至少选一个项目');
    if (items.some((i) => !(num(i.qty) > 0))) return alert('数量要大于 0');
    const o = computeOrder({ ...d, items });
    if (o.items.some((i) => i.unitPrice === null)) return alert('有项目还没定价，请先到「价目表」或陪玩「专属价」里填上');
    if (!looksRight(d, o)) return;
    const base = { date: d.date || today(), companionId: d.companionId, bossId: d.bossId, note: d.note,
      anon: !!d.anon || (user.role === 'companion' && !d.bossId), ...o };
    if (d.editingId) {
      const old = state.orders.find((x) => x.id === d.editingId);
      const changes = orderChanges(old, base);
      if (changes.length) old.history = [...(old.history || []), { at: Date.now(), by: user.role, changes }];
      Object.assign(old, base);
      if (andConfirm && user.role === 'admin') old.status = 'confirmed';
    } else {
      state.orders.push({ id: uid('o'), status: user.role === 'admin' ? 'confirmed' : 'pending',
        createdBy: user.role, createdAt: Date.now(), ...base });
    }
    save();
    const msg = d.editingId ? (andConfirm ? '已保存并确认' : '已保存修改') : user.role === 'admin' ? `已记下：${money(o.total)}` : '已提交，等管理层确认';
    const keep = d.editingId ? null : { companionId: d.companionId, bossId: d.bossId, date: d.date };
    ui.draft = newDraft();
    if (keep) Object.assign(ui.draft, keep); // 连续录单时保留陪玩/老板/日期
    else ui.tab = 'orders';
    render();
    toast(msg);
  },

  // 账单
  search(v) { ui.q = v; ui.shown = PAGE; $('#orderResults').innerHTML = orderResults(); }, // 只更新结果，输入框不会失去光标
  exportOrders() {
    const list = filteredOrders();
    if (!list.length) return alert('现在的筛选条件下没有单可以导出');
    download(`账单-${rangeName()}.csv`, ordersCsv(list), 'text/csv;charset=utf-8');
    toast(`已导出 ${list.length} 张单`);
  },
  exportPayroll() {
    download(`工资表-${rangeName()}.csv`, payrollCsv(confirmedInRange()), 'text/csv;charset=utf-8');
    toast('已导出工资表');
  },
  confirmOrder(id) {
    const o = state.orders.find((x) => x.id === id);
    if (!o.bossId && !confirm('这张单还没选老板，确认后不会扣任何老板的余额。确定吗？\n要选老板的话，点「取消」，再点「改」。')) return;
    o.status = 'confirmed'; save(); render(); toast('已确认'); },
  confirmAll() {
    const list = state.orders.filter((o) => o.status === 'pending');
    const noBoss = list.filter((o) => !o.bossId).length;
    if (!list.length || !confirm(`把待确认的 ${list.length} 张单，共 ${money(sumOrders(list).total)} 全部确认？确认后会算进余额、工资和汇总。${noBoss ? `\n注意：有 ${noBoss} 张还没选老板，不会扣任何老板的余额。` : ''}`)) return;
    list.forEach((o) => { o.status = 'confirmed'; });
    save(); render(); toast(`已确认 ${list.length} 张单`);
  },
  settleOrder(id, paid) {
    state.orders.find((o) => o.id === id).settledAt = paid ? today() : null;
    save(); render(); toast(paid ? '已标记工资结清' : '已改回未结');
  },
  settleCompanion(id) { // 只结汇总页当前日期范围里的单
    const list = state.orders.filter((o) => o.companionId === id && inRange(o.date) && isUnpaid(o));
    if (!list.length || !confirm(`把 ${compName(id)} 在所选日期里的 ${list.length} 张单，共 ${money(unpaidTotal(list))} 标记为工资已结？`)) return;
    list.forEach((o) => { o.settledAt = today(); });
    save(); render(); toast(`已结清 ${list.length} 张单`);
  },
  deleteOrder(id) {
    if (settledBlocked(id)) return;
    if (!confirm(user.role === 'admin' ? '确定删掉这张单吗？之后可以在账单页最下面的「已删除的单」里恢复。' : '确定撤回这张单吗？撤错了可以找管理层恢复。')) return;
    const o = state.orders.find((x) => x.id === id);
    state.orders = state.orders.filter((x) => x.id !== id);
    state.deletedOrders = [...deletedOrders(), { ...o, deletedAt: today(), deletedBy: user.role }];
    save(); render(); undoToast('已删掉这张单', () => App.restoreOrder(id));
  },
  restoreOrder(id) {
    const found = deletedOrders().find((x) => x.id === id);
    if (!found) return;
    const { deletedAt, deletedBy, ...o } = found; // 原样放回，金额和状态都不重算
    state.deletedOrders = deletedOrders().filter((x) => x.id !== id);
    if (!state.orders.some((x) => x.id === id)) state.orders.push(o);
    dropUndo(); save(); render(); toast('已恢复这张单');
  },
  purgeOrder(id) {
    if (!confirm('彻底删除这张单？这次真的找不回来了。')) return;
    state.deletedOrders = deletedOrders().filter((x) => x.id !== id);
    dropUndo(); save(); render(); toast('已彻底删除');
  },
  toggleDeleted() { ui.showDeleted = !ui.showDeleted; render(); },
  editOrder(id) {
    if (settledBlocked(id)) return;
    const o = state.orders.find((x) => x.id === id);
    ui.draft = { editingId: id, date: o.date, companionId: o.companionId, bossId: o.bossId || '', adjust: o.adjust || '', note: o.note || '',
      promoId: o.promo ? o.promo.id : '',
      anon: o.anon ?? (o.createdBy === 'companion' && !o.bossId), // 以前陪玩报的单没选老板，补上真名后也保持匿名
      items: o.items.map((i) => ({ serviceId: i.serviceId, qty: i.qty })),
      snap: { companionId: o.companionId, bossId: o.bossId || '', ownDiscount: o.ownDiscount ?? o.discount ?? 100, lots: o.lots || [], promo: o.promo || null, commissionRate: o.commissionRate,
        items: o.items.map((i) => ({ ...i })) } };
    ui.tab = 'entry'; render(); window.scrollTo(0, 0);
  },
  // 照着旧单新开一张：日期用今天，价格按现在的算
  repeatOrder(id) {
    const o = state.orders.find((x) => x.id === id);
    const items = o.items.filter((i) => service(i.serviceId)).map((i) => ({ serviceId: i.serviceId, qty: i.qty }));
    ui.draft = { ...newDraft(), companionId: o.companionId, bossId: boss(o.bossId) && (user.role === 'admin' || !bossHidden(o)) ? o.bossId : '', anon: user.role === 'admin' && !!o.anon };
    if (items.length) ui.draft.items = items;
    ui.tab = 'entry'; render(); window.scrollTo(0, 0);
    toast('已照着填好，核对后再保存');
  },
  repriceDraft() { ui.draft.snap = null; render(); toast('已改用现在的价格，保存后生效'); },

  // 陪玩管理
  addCompanion() {
    const name = $('#newCompName').value.trim();
    if (!nameOk(state.companions, name)) return;
    state.companions.push({ id: uid('c'), name, tierId: $('#newCompTier').value, commission: null, overrides: {}, active: true });
    save(); render();
  },
  compSet(id, k, v) {
    const c = companion(id);
    if (k === 'name') { v = v.trim(); if (!nameOk(state.companions, v, id)) { render(); return; } }
    if (k === 'commission') { v = num(v); if (!validCommission(v)) return; }
    c[k] = v; save(); render();
  },
  compOverride(id, sid, v) {
    if (!validPrice(v)) return;
    const c = companion(id);
    if (num(v) === null) delete c.overrides[sid]; else c.overrides[sid] = num(v);
    save();
  },
  toggleComp(id) { ui.openCompanion = ui.openCompanion === id ? null : id; render(); },
  deleteCompanion(id) { if (hasDeletedOrders('companionId', id)) return alert('「已删除的单」里还有这个陪玩的单，请先恢复或彻底删除'); if (!confirm('删除这个陪玩？')) return; state.companions = state.companions.filter((c) => c.id !== id); save(); render(); },

  // 老板管理
  addBoss() {
    const name = $('#newBossName').value.trim();
    if (!nameOk(state.bosses, name)) return;
    state.bosses.push({ id: uid('b'), name, note: $('#newBossNote').value.trim() }); save(); render();
  },
  bossSet(id, k, v) {
    if (k === 'name') { v = v.trim(); if (!nameOk(state.bosses, v, id)) { render(); return; } }
    if (k === 'discount') { v = num(v); if (v !== null && (v <= 0 || v > 100)) { alert('折扣要在 1 到 100 之间，比如 95'); render(); return; } }
    const b = boss(id);
    if (k === 'discount') {
      const left = lotsOf(id);
      const both = left.length && confirm(`以后充的钱按${discountText(v ?? 100)}。\n现在剩的余额 ${lotsText(left)} 也一起改吗？\n点「确定」一起改，点「取消」余额保持原来的折扣。`);
      if (both) state.recharges.forEach((r) => { if (r.bossId === id) r.rate = v ?? 100; }); else keepOldRates(b);
    }
    b[k] = v; save();
    if (k === 'discount') { render(); toast('已改好，已经记下的单不变'); }
  },
  copyStatement(id) {
    const text = statementText(id);
    const done = () => toast('已复制，可以粘贴发给老板');
    // 新办法被浏览器拦住时用老办法再试一次，还不行就弹出来手动复制
    const fallback = () => {
      const box = document.createElement('textarea');
      box.value = text;
      document.body.appendChild(box); box.select();
      const ok = document.execCommand('copy');
      box.remove();
      if (ok) done(); else prompt('浏览器不让自动复制，请手动复制下面的内容：', text);
    };
    if (!navigator.clipboard) return fallback();
    return navigator.clipboard.writeText(text).then(done, fallback);
  },
  deleteBoss(id) { if (hasDeletedOrders('bossId', id)) return alert('「已删除的单」里还有这位老板的单，请先恢复或彻底删除'); if (!confirm('删除这个老板？')) return; state.bosses = state.bosses.filter((b) => b.id !== id); state.gifts = state.gifts.filter((g) => g.bossId !== id); save(); render(); },
  addRecharge(bid) {
    const pick = $('#rPlan_' + bid), plan = pick && pick.value ? findPlan(pick.value) : null;
    const amt = num($('#rAmt_' + bid).value), date = $('#rDate_' + bid).value || today(), note = $('#rNote_' + bid).value.trim();
    if (!plan && (amt === null || amt === 0)) return alert('请填金额');
    const push = (amount, text, bonus) => state.recharges.push({ id: uid('r'), bossId: bid, amount, date, note: text, rate: discountOf(boss(bid)), ...(bonus ? { bonus: true } : {}) });
    if (!plan) { push(amt, note); save(); render(); toast('已记充值'); return; }
    const { a, p } = plan, b = boss(bid), label = `${a.name}·${planName(p)}`;
    if ((amt || 0) !== p.amount) return alert(`「${label}」要存 ${money(p.amount)}，现在填的是 ${money(amt || 0)}。金额不一样的话，请改选「不按档位」`);
    if (p.first && state.recharges.some((r) => r.bossId === bid && !r.bonus && r.amount > 0) && !confirm(`「${label}」仅限首充，${b.name} 以前充过值了。确定还要用吗？`)) return;
    const better = p.discount && p.discount < discountOf(b); // 已经有更低的折扣就不动
    const gifts = giftList(p);
    const todo = [p.amount ? `记充值 ${money(p.amount)}` : '', p.bonus ? `送余额 ${money(p.bonus)}` : '',
      better ? `这次充的钱按${discountText(p.discount)}${lotsOf(bid).length ? `；以前剩下的先用，折扣不变：${lotsText(lotsOf(bid))}` : ''}` : p.discount ? `折扣不变，现在已经是${discountText(discountOf(b))}` : '',
      gifts.length ? `添加权益：${gifts.join('、')}` : ''].filter(Boolean);
    if (!confirm(`${b.name}，${label}：\n${todo.join('\n')}\n确定吗？`)) return;
    if (better) { keepOldRates(b); b.discount = p.discount; }
    if (p.amount) push(p.amount, note ? `${label}，${note}` : label);
    if (p.bonus) push(p.bonus, label, true);
    gifts.forEach((name) => state.gifts.push({ id: uid('g'), bossId: bid, name, note: label, used: false, date }));
    save(); render(); toast('已按档位记好');
  },
  rechargeRate(id, v) { // 单独改某一笔充值的折扣
    const n = num(v) ?? 100;
    if (n <= 0 || n > 100) { alert('折扣要在 1 到 100 之间，比如 95'); render(); return; }
    state.recharges.find((r) => r.id === id).rate = n; save(); render(); toast('已改好，已经记下的单不变');
  },
  pickPlan(bid, id) {
    const plan = findPlan(id);
    if (plan) $('#rAmt_' + bid).value = plan.p.amount || '';
  },

  // 活动
  actAdd() {
    const name = $('#newActName').value.trim();
    if (!filled(name)) return;
    editActivities().push({ id: uid('act'), name, on: true, from: '', to: '', discounts: [], plans: [] });
    save(); render(); toast('已新建，往下拉就能填');
  },
  actSet(id, k, v) {
    if (k === 'name') { if (!filled(v)) return; v = v.trim(); }
    editActivities().find((a) => a.id === id)[k] = v; save(); render();
  },
  actRow(id, kind, rid, k, v) {
    const n = num(v);
    if (k === 'rate' || (k === 'discount' && n !== null)) {
      if (n === null || n <= 0 || n > 100) { alert('折扣要在 1 到 100 之间，比如 88'); render(); return; }
    }
    if ((k === 'amount' || k === 'bonus') && n < 0) { alert('金额不能是负数'); render(); return; }
    if (k === 'name' && !filled(v)) return;
    const row = editActivities().find((a) => a.id === id)[kind].find((x) => x.id === rid);
    row[k] = k === 'rate' || k === 'discount' ? n : k === 'amount' || k === 'bonus' ? n || 0 : v;
    save(); render();
  },
  actNew(id, kind) {
    editActivities().find((a) => a.id === id)[kind].push(kind === 'plans'
      ? { id: uid('ap'), amount: 0, bonus: 0, discount: null, first: false, gifts: '' }
      : { id: uid('ad'), name: '新折扣', rate: 100, daily: false });
    save(); render();
  },
  actDel(id, kind, rid) {
    if (!confirm('删掉这一行？已经记下的单和充值不受影响。')) return;
    const a = editActivities().find((x) => x.id === id);
    a[kind] = a[kind].filter((x) => x.id !== rid); save(); render();
  },
  actRemove(id) {
    if (!confirm('删除这个活动？已经记下的单和充值不受影响。只是暂时不用的话，取消勾选「启用」就行。')) return;
    state.activities = editActivities().filter((a) => a.id !== id); save(); render();
  },
  delRecharge(id) { if (confirm('删掉这条充值记录？')) removeWithUndo('recharges', id, '已删掉充值记录'); },
  addGift(bid) {
    const name = $('#gName_' + bid).value.trim();
    if (!name) return alert('请填权益名称');
    state.gifts.push({ id: uid('g'), bossId: bid, name, note: $('#gNote_' + bid).value.trim(), used: false, date: today() });
    save(); render();
  },
  giftUsed(id, v) { state.gifts.find((g) => g.id === id).used = v; save(); },
  delGift(id) { if (confirm('删掉这项权益？')) removeWithUndo('gifts', id, '已删掉这项权益'); },

  // 价目表
  svcSet(id, k, v) {
    if (k === 'price' ? !validPrice(v) : k !== 'note' && !filled(v)) return;
    service(id)[k] = k === 'price' ? num(v) : k === 'note' ? v : v.trim(); save();
  },
  svcTierPrice(id, tid, v) { if (!validPrice(v)) return; const s = service(id); s.prices = s.prices || {}; if (num(v) === null) delete s.prices[tid]; else s.prices[tid] = num(v); save(); },
  svcDelete(id) { if (!confirm('删掉这个项目？已经记下的单不受影响。')) return; state.services = state.services.filter((s) => s.id !== id); save(); render(); },
  svcAdd() {
    const name = $('#nsName').value.trim(), unit = $('#nsUnit').value.trim();
    if (!name || !unit) return alert('请填项目名和单位');
    const mode = $('#nsMode').value;
    state.services.push({ id: uid('s'), zone: $('#nsZone').value, name, unit, mode, ...(mode === 'tier' ? { prices: {}, note: '' } : { price: null }) });
    save(); render(); toast('已新增，请在上面的表里填价格');
  },
  tierRename(id, v) { if (!filled(v)) return; state.tiers.find((t) => t.id === id).name = v.trim(); save(); render(); },
  tierAdd() { const n = $('#newTier').value.trim(); if (!n) return; state.tiers.push({ id: uid('t'), name: n }); save(); render(); },
  tierDelete(id) { if (!confirm('删掉这个等级？它的价格也会一起删掉。')) return; state.tiers = state.tiers.filter((t) => t.id !== id); save(); render(); },

  // 设置
  setting(k, v) {
    if (k === 'defaultCommission') { v = num(v) ?? 0; if (!validCommission(v)) return; }
    if (k === 'lowBalance') v = Math.max(0, num(v) ?? 100);
    state.settings[k] = v; save(); render();
  },
  exportData() {
    state.settings.lastBackup = today();
    download(`记账备份-${today()}.json`, JSON.stringify(state, null, 2), 'application/json'); // 先下载再存：空间满了也能备份
    save();
    render(); toast('已导出备份');
  },
  exportDamaged() {
    Store.damagedKeys().forEach((k, i) => download(`损坏的原始数据-${today()}-${i + 1}.txt`, localStorage.getItem(k), 'text/plain;charset=utf-8'));
  },
  clearDamaged() {
    if (!confirm('删掉损坏数据的原始内容？删了就找不回来了，请先确认已经下载或不需要。现在的账目不受影响。')) return;
    Store.damagedKeys().forEach((k) => localStorage.removeItem(k)); render(); toast('已删掉');
  },
  importData(file) {
    if (!file) return;
    file.text().then((t) => {
      let s;
      try {
        s = JSON.parse(t);
        checkBackup(s);
      } catch (e) { alert('这个文件不是记账备份：' + e.message); return; }
      if (!confirm('导入会覆盖现在的全部数据，确定吗？')) return;
      state = s; upgradeState(); ui.draft = null; dropUndo(); save(); render(); toast('已导入');
    });
  },
  clearLedger() {
    if (!confirm('清空所有单子（包括已删除的单）、充值和赠送权益？价目表和人员会保留。')) return;
    state.orders = []; state.deletedOrders = []; state.recharges = []; state.gifts = []; dropUndo(); save(); render(); toast('已清空');
  },
  resetAll() {
    if (!confirm('全部恢复成示例数据？你改过的价目表、人员、账目都会没了。')) return;
    state = makeDefaultState(); seedOrders(); dropUndo(); save(); user = { role: 'admin' }; Store.saveUser(user); ui.draft = null; render();
  },
};

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000); // 等浏览器存完再释放
}

// 删掉东西后，10 秒内可以点「撤销」原样放回去
function dropUndo() { document.querySelectorAll('.toast.undo').forEach((el) => el.remove()); }
function removeWithUndo(key, id, msg) {
  const item = state[key].find((x) => x.id === id);
  if (!item) return;
  state[key] = state[key].filter((x) => x.id !== id);
  save(); render();
  undoToast(msg, () => {
    // 这期间老板可能也被删了，放回去就成了没人认领的记录
    if (!boss(item.bossId)) return alert('这位老板已经删掉了，没法撤销');
    if (!state[key].some((x) => x.id === id)) state[key].push(item);
    save(); render(); toast('已撤销，恢复原样');
  });
}
function undoToast(msg, undo) {
  dropUndo();
  const t = document.createElement('div');
  t.className = 'toast undo';
  t.setAttribute('role', 'status');
  t.innerHTML = `${esc(msg)} <button class="link">撤销</button>`;
  t.querySelector('button').onclick = () => { t.remove(); undo(); };
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 10000);
}

function toast(msg) {
  document.querySelectorAll('.toast:not(.undo)').forEach((el) => el.remove()); // 连着出现时只留最新的，不叠在一起
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}

window.App = App;
init();
window.addEventListener('storage', syncFromStore);
// 手机浏览器会暂停后台标签页、漏掉上面的通知，所以切回来时再查一次
window.addEventListener('pageshow', syncFromStore);
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncFromStore(); });
