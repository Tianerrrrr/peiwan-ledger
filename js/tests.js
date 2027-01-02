// 自动测试：用浏览器打开 tests.html 就会运行。每个测试都从一份全新的示例数据开始。

const testResults = [];
let alerts = [];
window.alert = (m) => alerts.push(m);
window.confirm = () => true;

function test(name, fn) {
  state = makeDefaultState();
  seedOrders();
  user = { role: 'admin' };
  alerts = [];
  Object.assign(ui, { tab: null, range: 'all', from: '', to: '', fCompanion: '', fBoss: '', fStatus: '', q: '', draft: null });
  try { fn(); testResults.push({ ok: true, name }); } catch (e) { testResults.push({ ok: false, name: `${name}：${e.message}` }); }
}
function eq(actual, expected) {
  const a = JSON.stringify(actual), b = JSON.stringify(expected);
  if (a !== b) throw new Error(`应该是 ${b}，实际是 ${a}`);
}
const draftFor = (companionId, bossId, items, adjust = 0) => ({ companionId, bossId, adjust, items: items.map(([serviceId, qty]) => ({ serviceId, qty })) });
const findOrder = (c, b) => state.orders.find((o) => o.companionId === c && o.bossId === b);

test('按等级价和默认抽成算钱', () => {
  const o = computeOrder(draftFor('c1', '', [['s_pw_ju', 5]]));
  eq([o.total, o.clubIncome, o.companionIncome], [100, 20, 80]);
});
test('陪玩自己的抽成优先于默认抽成', () => {
  const o = computeOrder(draftFor('c2', '', [['s_pw_ju', 3]]));
  eq([o.total, o.commissionRate, o.clubIncome], [105, 15, 15.75]);
});
test('专属价优先于等级价', () => {
  companion('c1').overrides.s_pw_ju = 50;
  eq(computeOrder(draftFor('c1', '', [['s_pw_ju', 2]])).total, 100);
});
test('先加调整金额再打折，抽成按折后价算', () => {
  boss('b1').discount = 90;
  const o = computeOrder(draftFor('c1', 'b1', [['s_pw_ju', 5]], -10));
  eq([o.original, o.total, o.clubIncome, o.companionIncome], [90, 81, 16.2, 64.8]);
});
test('俱乐部收入加陪玩收入等于合计', () => {
  companion('c1').commission = 33;
  const o = computeOrder(draftFor('c1', '', [['s_pw_ju', 1.5], ['s_tm_h', 1]]));
  eq(round2(o.clubIncome + o.companionIncome), o.total);
});
test('改旧单时沿用当时的价格、折扣和抽成', () => {
  const o = findOrder('c1', 'b1'), before = [o.total, o.clubIncome];
  service('s_pw_ju').prices.t_jishu = 99;
  boss('b1').discount = 80;
  companion('c1').commission = 50;
  App.editOrder(o.id);
  App.submitOrder();
  eq([o.total, o.clubIncome], before);
});
test('待确认的单不扣老板余额', () => {
  const before = bossBalance('b1').balance;
  const o = state.orders.find((x) => x.status === 'pending');
  App.confirmOrder(o.id);
  eq(bossBalance('b1').balance, round2(before - o.total));
});
test('导出表格时不让文字变成公式', () => {
  eq([csvCell('=1+1'), csvCell('a"b'), csvCell(-5)], ['"\'=1+1"', '"a""b"', '-5']);
});
test('管理层每个页面都能打开', () => {
  tabsFor('admin').forEach(([k]) => { App.tab(k); if (!$('main').textContent.trim()) throw new Error(k + ' 是空的'); });
});

test('负数金额的负号写在 ¥ 前面', () => {
  eq([money(-5), money(0), money(1234.5)], ['-¥5', '¥0', '¥1,234.5']);
});

test('抽成只能填 0 到 100', () => {
  App.compSet('c1', 'commission', '120');
  App.setting('defaultCommission', '-5');
  eq([companion('c1').commission, state.settings.defaultCommission, alerts.length], [null, 20, 2]);
  App.compSet('c1', 'commission', '0');
  eq(companion('c1').commission, 0);
});

test('导入前拦下有问题的备份', () => {
  const copy = () => JSON.parse(JSON.stringify(state));
  const rejected = (change) => { const s = copy(); change(s); try { checkBackup(s); return false; } catch (e) { return true; } };
  checkBackup(copy());
  eq([
    rejected((s) => { delete s.companions; }),
    rejected((s) => { s.orders[0].total = '100'; }),
    rejected((s) => { s.orders[0].date = '<b>'; }),
    rejected((s) => { s.bosses[0].id = "x');alert(1);('"; }),
    rejected((s) => { s.companions[0].commission = '"><img>'; }),
  ], [true, true, true, true, true]);
});
test('没有折扣和原价的旧备份还能导入', () => {
  const s = JSON.parse(JSON.stringify(state));
  s.orders.forEach((o) => { delete o.discount; delete o.original; });
  delete s.gifts;
  checkBackup(s);
  eq(s.gifts, []);
});

test('按陪玩、老板、项目和备注搜索账单', () => {
  findOrder('c1', 'b1').note = 'VIP 老客户';
  const count = (q) => { ui.q = q; return filteredOrders().length; };
  eq([count(''), count('小樱'), count('小樱 王老板'), count('vip'), count('不存在')], [5, 2, 1, 1, 0]);
});

test('余额低于提醒线才提醒，没充过值的不提醒', () => {
  state.bosses.push({ id: 'b3', name: '散客', note: '' });
  eq(['b1', 'b2', 'b3'].map(isLowBalance), [false, false, false]);
  App.setting('lowBalance', '300');
  eq(['b1', 'b2', 'b3'].map(isLowBalance), [false, true, false]);
});

test('录单时算出老板剩多少，改旧单不会重复扣', () => {
  const now = bossBalance('b1').balance, o = findOrder('c1', 'b1');
  eq(balanceAfter({ bossId: 'b1' }, 50), round2(now - 50));
  eq(balanceAfter({ bossId: 'b1', editingId: o.id }, o.total), now);
});

test('结工资后不算未结，撤销后又算回来', () => {
  const o = findOrder('c1', 'b1'), before = unpaidTotal(state.orders);
  App.settleOrder(o.id, true);
  eq([o.settledAt, unpaidTotal(state.orders)], [today(), round2(before - o.companionIncome)]);
  App.settleOrder(o.id, false);
  eq(unpaidTotal(state.orders), before);
});
test('工资已结的单不能直接改或删', () => {
  const o = findOrder('c1', 'b1'), n = state.orders.length;
  App.settleOrder(o.id, true);
  App.editOrder(o.id);
  App.deleteOrder(o.id);
  eq([alerts.length, state.orders.length, !!(ui.draft && ui.draft.editingId)], [2, n, false]);
});

test('一次结清只影响所选日期里已确认的单', () => {
  ui.range = 'custom'; ui.from = today(-5); ui.to = today(-2);
  App.settleCompanion('c1');
  eq([!!findOrder('c1', 'b1').settledAt, !!findOrder('c1', 'b2').settledAt], [true, false]);
  ui.range = 'all';
  App.settleCompanion('c2');
  eq(state.orders.filter((o) => o.companionId === 'c2').map((o) => !!o.settledAt), [true, false]);
});

test('按老板汇总，消费多的排前面', () => {
  const rows = groupByBoss(state.orders.filter((o) => o.status === 'confirmed'));
  eq(rows.map(([id, s]) => [id, s.n]), [['b1', 2], ['b2', 2]]);
  eq(round2(rows[0][1].total), bossBalance('b1').spent);
});

test('再来一单用今天的日期和现在的价格，不动旧单', () => {
  const o = findOrder('c1', 'b1'), before = JSON.stringify(o), n = state.orders.length;
  service('s_pw_ju').prices.t_jishu = 30;
  App.repeatOrder(o.id);
  App.submitOrder();
  const made = state.orders[n];
  eq([made.date, made.total, JSON.stringify(o) === before], [today(), 150, true]);
});

test('名字不能清空，重名要先确认', () => {
  App.compSet('c1', 'name', '  ');
  eq([companion('c1').name, alerts.length], ['小樱', 1]);
  window.confirm = () => false;
  App.bossSet('b1', 'name', '李老板');
  window.confirm = () => true;
  eq(boss('b1').name, '王老板');
  App.bossSet('b1', 'name', '王老板');
  eq(boss('b1').name, '王老板');
});

test('超过 7 天没备份才提醒', () => {
  const at = (d) => { state.settings.lastBackup = d; return backupOverdue(); };
  eq([at(undefined), at(today(-8)), at(today(-7)), at(today())], [true, true, false, false]);
});

test('趋势图短的按天、长的按月，没单的日子记 0', () => {
  const done = () => state.orders.filter((o) => o.status === 'confirmed');
  const days = trendBuckets(done());
  eq([days.length, days[0].total, days[1].total], [5, 100, 0]);
  eq(round2(days.reduce((s, x) => s + x.total, 0)), round2(sumOrders(done()).total));
  findOrder('c1', 'b1').date = today(-100);
  const months = trendBuckets(done());
  eq([months[0].key, months.length >= 4], [today(-100).slice(0, 7), true]);
});

test('别的标签页记的单会读进来，不会被这边盖掉', () => {
  save();
  const other = JSON.parse(JSON.stringify(state)), n = state.orders.length;
  other.orders.push({ ...other.orders[0], id: 'o_other' });
  localStorage.setItem(Store.KEY, JSON.stringify(other));
  syncFromStore();
  App.confirmOrder(state.orders.find((o) => o.status === 'pending').id);
  const saved = JSON.parse(localStorage.getItem(Store.KEY)).orders;
  eq([saved.length, saved.some((o) => o.id === 'o_other')], [n + 1, true]);
});
test('正在改的单在别的标签页删掉后，不再接着改；没填完的新单会留着', () => {
  save();
  const o = findOrder('c1', 'b1'), other = JSON.parse(JSON.stringify(state));
  App.editOrder(o.id);
  other.orders = other.orders.filter((x) => x.id !== o.id);
  localStorage.setItem(Store.KEY, JSON.stringify(other));
  syncFromStore();
  eq(ui.draft.editingId, null);
  ui.draft.note = '没写完';
  other.settings.clubName = '新名字';
  localStorage.setItem(Store.KEY, JSON.stringify(other));
  syncFromStore();
  eq([ui.draft.note, state.settings.clubName], ['没写完', '新名字']);
});

test('数据损坏时原始内容会留一份，不会被盖掉', () => {
  const bad = '{"orders":[{"id":"o1"';
  localStorage.setItem(Store.KEY, bad);
  const loaded = Store.load(), keys = Store.damagedKeys();
  const kept = keys.map((k) => localStorage.getItem(k));
  keys.forEach((k) => localStorage.removeItem(k));
  eq([loaded, kept], [null, [bad]]);
});

test('没存进去时会提示并退回，填好的单还在', () => {
  save();
  const n = state.orders.length, real = Store.save;
  ui.draft = { ...newDraft(), companionId: 'c1', note: '要留着', items: [{ serviceId: 's_pw_ju', qty: 1 }] };
  Store.save = () => { throw new Error('空间满了'); };
  let threw = false;
  try { App.submitOrder(); } catch (e) { threw = true; } finally { Store.save = real; }
  eq([threw, alerts.length, state.orders.length, ui.draft.note], [true, 1, n, '要留着']);
});

test('正在改的单在同一页结了工资或删掉后，不能再保存', () => {
  const o = findOrder('c1', 'b1');
  App.editOrder(o.id);
  App.settleOrder(o.id, true);
  eq(ui.draft.editingId, null);
  App.settleOrder(o.id, false);
  App.editOrder(o.id);
  App.tab('orders');
  App.deleteOrder(o.id);
  App.tab('entry');
  eq(ui.draft.editingId, null);
});

test('价目表不收负数价格和空名字，价格可以空着', () => {
  const s = service('s_yyt'), before = [s.name, s.price];
  App.svcSet('s_yyt', 'price', '-5');
  App.svcSet('s_yyt', 'name', '  ');
  App.svcTierPrice('s_pw_ju', 't_jishu', '-1');
  App.compOverride('c1', 's_pw_ju', '-1');
  App.tierRename('t_jishu', '');
  eq([s.name, s.price, alerts.length, tierName('t_jishu') !== ''], [...before, 5, true]);
  eq(computeOrder(draftFor('c1', '', [['s_pw_ju', 1]])).total, 20);
  App.svcSet('s_yyt', 'price', '');
  eq(s.price, null);
});

test('自选日期填反了也能查到', () => {
  Object.assign(ui, { range: 'custom', from: today(-1), to: today(-3) });
  eq(filteredOrders().length, 3);
  eq(rangeDates(), [today(-3), today(-1)]);
});

test('删掉的单、充值和权益可以撤销，余额也跟着恢复', () => {
  const undo = () => document.querySelector('.toast.undo button').click();
  const o = findOrder('c1', 'b1'), before = JSON.stringify(o), bal = bossBalance('b1').balance;
  App.deleteOrder(o.id);
  eq(bossBalance('b1').balance, round2(bal + o.total));
  undo();
  eq([JSON.stringify(findOrder('c1', 'b1')), bossBalance('b1').balance], [before, bal]);
  App.delRecharge('r1'); undo();
  App.delGift('g1'); undo();
  eq([bossBalance('b1').balance, state.gifts.length], [bal, 2]);
});
test('清空账目后不能再撤销之前的删除', () => {
  App.delRecharge('r1');
  App.clearLedger();
  eq([document.querySelectorAll('.toast.undo').length, state.recharges.length], [0, 0]);
});

test('已删除的单不算进余额和汇总，可以原样恢复', () => {
  const o = findOrder('c1', 'b1'), before = JSON.stringify(o), bal = bossBalance('b1').balance;
  App.deleteOrder(o.id);
  App.tab('orders');
  eq([deletedOrders().length, bossBalance('b1').balance, filteredOrders().length], [1, round2(bal + o.total), 4]);
  App.deleteBoss('b1');
  eq([!!boss('b1'), alerts.length], [true, 1]);
  App.restoreOrder(o.id);
  App.restoreOrder(o.id);
  eq([JSON.stringify(findOrder('c1', 'b1')), deletedOrders().length, state.orders.length, bossBalance('b1').balance], [before, 0, 5, bal]);
});
test('彻底删除后不再保留；没有「已删除的单」的旧备份还能导入', () => {
  const o = findOrder('c1', 'b1');
  App.deleteOrder(o.id);
  App.purgeOrder(o.id);
  eq([deletedOrders().length, state.orders.length, document.querySelectorAll('.toast.undo').length], [0, 4, 0]);
  const old = JSON.parse(JSON.stringify(state));
  delete old.deletedOrders;
  checkBackup(old);
  old.deletedOrders = [{ ...o, id: "x')" }];
  let msg = '';
  try { checkBackup(old); } catch (e) { msg = e.message; }
  eq(msg, '已删除的单里有编号不对的数据');
});

test('老板马上能看到待确认的单，看不到已删除的，改过的只显示改完的', () => {
  const pending = state.orders.find((o) => o.status === 'pending' && o.bossId === 'b1');
  pending.note = '待确认的单';
  const [gone, fixed] = state.orders.filter((o) => o.bossId === 'b1' && o.status === 'confirmed');
  gone.note = '报错的单';
  fixed.note = '改之前';
  App.deleteOrder(gone.id);
  App.editOrder(fixed.id);
  ui.draft.note = '改好了';
  App.submitOrder();
  const seen = () => { user = { role: 'boss', id: 'b1' }; const html = viewBoss(); user = { role: 'admin' }; return ['待确认的单', '报错的单', '改之前', '改好了'].map((t) => html.includes(t)); };
  eq(seen(), [true, false, false, true]);
  user = { role: 'boss', id: 'b1' };
  eq(/badge pending|已确认/.test(viewBoss()), false);
});

test('换身份后，管理层的「撤销」提示不会留给别人', () => {
  App.deleteOrder(findOrder('c1', 'b1').id);
  App.logout();
  const left = document.querySelectorAll('.toast.undo').length;
  App.login('admin');
  eq(left, 0);
});

test('老板页的余额连刚报的单一起算，管理层的余额仍然只算确认过的', () => {
  const p = state.orders.find((o) => o.status === 'pending' && o.bossId === 'b1');
  const admin = bossBalance('b1').balance;
  eq(bossBalance('b1', true).balance, round2(admin - p.total));
  user = { role: 'boss', id: 'b1' };
  eq(viewBoss().includes(money(admin - p.total)), true);
  user = { role: 'admin' };
  App.confirmOrder(p.id);
  eq(bossBalance('b1').balance, bossBalance('b1', true).balance);
  App.deleteOrder(p.id);
  eq(bossBalance('b1', true).balance, admin);
});

test('别的标签页存了数据时，这边没保存的充值金额和光标还在', () => {
  save();
  App.tab('bosses');
  $('#rAmt_b1').value = '888';
  $('#rNote_b1').value = '还没点保存';
  const other = JSON.parse(JSON.stringify(state));
  other.recharges.push({ id: 'r_other', bossId: 'b1', amount: 5, date: today(), note: '' });
  localStorage.setItem(Store.KEY, JSON.stringify(other));
  syncFromStore();
  eq([state.recharges.length, $('#rAmt_b1').value, $('#rNote_b1').value, $('#rAmt_b2').value], [3, '888', '还没点保存', '']);
});

test('全部确认只改待确认的单，金额不变', () => {
  const p = state.orders.find((o) => o.status === 'pending');
  state.orders.push({ ...p, id: 'o_p2' });
  const before = state.orders.map((o) => o.total);
  App.confirmAll();
  eq([state.orders.filter((o) => o.status === 'pending').length, state.orders.map((o) => o.total)], [0, before]);
});

test('损坏数据的提示可以关掉，不影响现在的账目', () => {
  save();
  const now = localStorage.getItem(Store.KEY);
  Store.keepDamaged('坏数据');
  localStorage.setItem(Store.KEY, now);
  App.tab('settings');
  const shown = $('#app').innerHTML.includes('App.exportDamaged()');
  App.clearDamaged();
  eq([shown, $('#app').innerHTML.includes('App.exportDamaged()'), localStorage.getItem(Store.KEY) === now], [true, false, true]);
});

test('陪玩能改自己没确认的单，管理层确认后就不能再改', () => {
  const p = state.orders.find((o) => o.status === 'pending');
  user = { role: 'companion', id: p.companionId };
  App.editOrder(p.id);
  ui.draft.items[0].qty = 1;
  App.submitOrder();
  eq([p.total, p.status, ui.tab], [35, 'pending', 'mine']);
  App.editOrder(p.id);
  p.status = 'confirmed';
  render();
  eq(ui.draft.editingId, null);
});

test('一样的单、还没到的日期、负数合计会先问一句，取消就不记', () => {
  const asked = [], real = window.confirm, n = state.orders.length;
  window.confirm = (m) => { asked.push(m); return false; };
  const put = (o) => { ui.draft = { ...newDraft(), companionId: 'c1', bossId: 'b1', items: [{ serviceId: 's_pw_ju', qty: 5 }], ...o }; App.submitOrder(); };
  try {
    put({ date: today(-5) });
    put({ date: today(1) });
    put({ adjust: -500 });
    eq([asked.length, state.orders.length], [3, n]);
    put({ date: today(-4) });
    eq([asked.length, state.orders.length], [3, n + 1]);
    App.editOrder(state.orders[n].id);
    App.submitOrder();
    eq([asked.length, state.orders.length], [3, n + 1]);
  } finally { window.confirm = real; }
});

test('工资表每个陪玩一行，合计和已结未结都对得上', () => {
  findOrder('c1', 'b1').settledAt = today();
  const rows = payrollCsv(confirmedInRange()).slice(1).trim().split('\r\n').map((r) => r.split(','));
  eq(rows.length, 5);
  eq(rows[1], ['"小樱"', '"技术"', '2', '196', '39.2', '156.8', '80', '76.8']);
  const col = (i) => round2(rows.slice(1, 4).reduce((s, r) => s + Number(r[i]), 0));
  eq([3, 4, 5, 6, 7].map(col), rows[4].slice(3).map(Number));
});

test('对账单和老板看到的余额一致，不带抽成和确认状态', () => {
  const text = statementText('b1'), lines = text.split('\n');
  eq([lines.length, lines[1]], [6, `余额 ${money(bossBalance('b1', true).balance)}（充值 ¥1,000，消费 ¥551.28）`]);
  eq(/抽成|俱乐部|待确认|已确认|陪玩/.test(text), false);
  state.bosses.push({ id: 'b9', name: '新老板', note: '' });
  eq(statementText('b9').split('\n').slice(1), ['累计消费 ¥0', '还没有单']);
});

test('「昨天」和「上月」的日期范围正确', () => {
  ui.range = 'yesterday';
  eq(rangeDates(), [today(-1), today(-1)]);
  const real = window.Date;
  const at = (iso) => { window.Date = class extends real { constructor(...a) { super(...(a.length ? a : [iso])); } }; };
  ui.range = 'lastMonth';
  try {
    at('2027-01-01T01:00:00'); const jan = rangeDates();
    at('2028-03-31T23:00:00'); const mar = rangeDates();
    eq([jan, mar], [['2026-12-01', '2026-12-31'], ['2028-02-01', '2028-02-29']]);
  } finally { window.Date = real; }
});

test('单子很多时先显示 100 张，合计和导出仍然算全部', () => {
  const o = findOrder('c1', 'b1');
  for (let i = 0; i < 245; i++) state.orders.push({ ...o, id: 'many' + i });
  App.tab('orders');
  const cards = () => document.querySelectorAll('#app .order').length;
  const seen = [cards()];
  App.showMore(); seen.push(cards());
  App.showMore(); seen.push(cards());
  App.filter('fBoss', 'b1'); seen.push(cards());
  eq(seen, [100, 200, 250, 100]);
  eq([filteredOrders().length, ordersCsv(filteredOrders()).trim().split('\r\n').length], [248, 249]);
});

test('改单会留下修改记录，只有管理层看得到，没改动就不记', () => {
  const o = findOrder('c1', 'b1');
  App.editOrder(o.id);
  App.submitOrder();
  eq(o.history, undefined);
  App.editOrder(o.id);
  ui.draft.items[0].qty = 3;
  ui.draft.note = '<b>少报</b>';
  App.submitOrder();
  eq([o.history.length, o.history[0].by, o.history[0].changes], [1, 'admin',
    ['项目：排位区 按局 5局 × ¥20 → 排位区 按局 3局 × ¥20', '备注：无 → <b>少报</b>', '合计：¥100 → ¥60']]);
  const seen = [orderCard(o).includes('改过 1 次'), orderCard(o).includes('<b>少报')];
  user = { role: 'companion', id: 'c1' }; seen.push(viewMine().includes('改过'));
  user = { role: 'boss', id: 'b1' }; seen.push(viewBoss().includes('改过'), statementText('b1').includes('5局'));
  eq(seen, [true, false, false, false, false]);
  checkBackup(JSON.parse(JSON.stringify(state)));
});

test('管理层改待确认的单可以直接保存并确认，陪玩不行', () => {
  const p = state.orders.find((o) => o.status === 'pending');
  user = { role: 'companion', id: p.companionId };
  App.editOrder(p.id);
  const compSees = $('#app').innerHTML.includes('保存并确认');
  App.submitOrder(true);
  eq([compSees, p.status], [false, 'pending']);
  user = { role: 'admin' };
  App.editOrder(p.id);
  const adminSees = $('#app').innerHTML.includes('保存并确认');
  ui.draft.items[0].qty = 1;
  App.submitOrder(true);
  eq([adminSees, p.status, p.total], [true, 'confirmed', 35]);
  App.editOrder(p.id);
  eq($('#app').innerHTML.includes('保存并确认'), false);
});

test('旧数据自动换成新价目表和新名字，旧单金额、专属价和自己加的项目不变', () => {
  eq(upgradeState(), false);
  delete state.settings.priceList; // 以前存的数据没有这一项
  state.settings.clubName = OLD_CLUB_NAME;
  state.tiers.push({ id: 't_toupai', name: '头牌' }, { id: 't_mine', name: '自己加的' });
  const pw = service('s_pw_30m');
  Object.assign(pw.prices, { t_mx35: 85, t_toupai: 84.9, t_mine: 66 });
  service('s_liao').name = '聊天（名称待确认）';
  state.services.push({ id: 's_mine', zone: '其他区', name: '自己加的项目', unit: '次', mode: 'flat', price: 7 });
  companion('c2').overrides.s_pw_30m = 77;
  state.orders[0].items[0].name = '陪练·金标';
  const amounts = () => JSON.stringify(state.orders.map((o) => [o.total, o.clubIncome, o.items.map((i) => [i.unitPrice, i.subtotal])]));
  const before = amounts();
  eq([upgradeState(), amounts() === before], [true, true]);
  eq([pw.prices.t_mx35, pw.prices.t_mine, service('s_liao').name, service('s_mine').price], [80, 66, '文聊', 7]);
  eq([companion('c2').overrides.s_pw_30m, state.tiers.some((t) => t.id === 't_toupai'), state.settings.clubName, state.orders[0].items[0].name], [77, false, '解忧酒馆', '蹭标·金标']);
});

test('活动折扣和老板自己的折扣不叠加，用更低的；改旧单时沿用', () => {
  boss('b1').discount = 95;
  ui.draft = { ...newDraft(), companionId: 'c1', bossId: 'b1', promoId: 'ad_car', items: [{ serviceId: 's_pw_ju', qty: 5 }] };
  App.submitOrder();
  const o = state.orders[state.orders.length - 1];
  eq([o.original, o.discount, o.total, o.promo.name], [100, 88, 88, '每日首车（王者4陪）']);
  App.actSet('act_open', 'on', false);
  App.editOrder(o.id);
  App.submitOrder();
  eq([o.total, o.history], [88, undefined]);
  App.editOrder(o.id);
  App.draft('promoId', '');
  App.submitOrder();
  eq([o.total, o.promo], [95, null]);
  boss('b1').discount = 80;
  App.actSet('act_open', 'on', true);
  eq(computeOrder({ ...draftFor('c1', 'b1', [['s_pw_ju', 5]]), promoId: 'ad_car' }).total, 80);
});
test('没有活动信息的旧单改了也不变价', () => {
  const o = findOrder('c1', 'b1');
  o.discount = 90; o.original = 100; o.total = 90; o.clubIncome = 18; o.companionIncome = 72;
  delete o.ownDiscount; delete o.promo;
  App.editOrder(o.id);
  App.submitOrder();
  eq([o.total, o.discount, o.history], [90, 90, undefined]);
});
test('活动只在起止日期内、启用时能选', () => {
  App.actSet('act_open', 'from', today(-1));
  App.actSet('act_open', 'to', today(1));
  const has = (n) => activeOn(today(n)).some((a) => a.id === 'act_open');
  eq([has(-2), has(-1), has(1), has(2)], [false, true, true, false]);
  App.actSet('act_open', 'on', false);
  eq(has(0), false);
});
test('按档位记充值：加赠送余额、折扣和权益，已有更低折扣就不动', () => {
  const pay = (id, amt) => { App.tab('bosses'); $('#rPlan_b2').value = id; App.pickPlan('b2', id); if (amt !== undefined) $('#rAmt_b2').value = amt; App.addRecharge('b2'); };
  state.recharges = []; state.gifts = [];
  pay('ap_o999');
  eq([bossBalance('b2').rech, bossBalance('b2').bonus, state.gifts.map((g) => g.name)], [1099, 100, ['永久小窝', '个冠3天', '群冠3天', 'vip卡']]);
  pay('ap_l3688');
  eq(boss('b2').discount, 95);
  pay('ap_o288');
  eq(boss('b2').discount, 95);
  const n = state.recharges.length;
  pay('ap_l688', '600');
  eq([state.recharges.length, alerts.length], [n, 1]);
  pay('ap_r300');
  eq([state.recharges.length, bossBalance('b2').bonus], [n + 1, 118.8]);
  checkBackup(JSON.parse(JSON.stringify(state)));
});
test('新建活动、加折扣和档位', () => {
  App.tab('activities');
  $('#newActName').value = '春节活动';
  App.actAdd();
  const a = state.activities[state.activities.length - 1];
  App.actNew(a.id, 'discounts');
  App.actRow(a.id, 'discounts', a.discounts[0].id, 'rate', '85');
  App.actRow(a.id, 'discounts', a.discounts[0].id, 'rate', '850');
  App.actNew(a.id, 'plans');
  App.actRow(a.id, 'plans', a.plans[0].id, 'amount', '666');
  eq([a.name, a.discounts[0].rate, a.plans[0].amount, alerts.length], ['春节活动', 85, 666, 1]);
  App.actRemove(a.id);
  eq(state.activities.map((x) => x.id), ['act_long', 'act_open']);
});

test('旧余额用旧折扣，花完才用新充的折扣，跨两笔时分段算', () => {
  state.orders = []; state.recharges = []; state.gifts = [];
  const b = boss('b1'); b.discount = 98;
  const buy = (qty) => { ui.draft = { ...newDraft(), companionId: 'c1', bossId: 'b1', items: [{ serviceId: 's_pw_ju', qty }] }; App.submitOrder(); return state.orders[state.orders.length - 1]; };
  App.tab('bosses'); $('#rAmt_b1').value = '200'; App.addRecharge('b1');
  App.tab('bosses'); $('#rPlan_b1').value = 'ap_l3688'; App.pickPlan('b1', 'ap_l3688'); App.addRecharge('b1');
  eq([b.discount, lotsOf('b1')], [95, [[98, 200], [95, 3688]]]);
  const first = buy(5), cross = buy(15), later = buy(5);
  eq([first.total, first.parts], [98, null]);
  // 旧余额剩 102，抵原价 104.08；其余 195.92 按 95 折 = 186.12
  eq([cross.original, cross.total, cross.parts], [300, 288.12, [{ rate: 98, paid: 102 }, { rate: 95, paid: 186.12 }]]);
  eq([later.total, lotsOf('b1')], [95, [[95, 3406.88]]]);
  App.editOrder(cross.id); App.submitOrder();
  eq([cross.total, cross.history], [288.12, undefined]);
  App.editOrder(first.id); ui.draft.items[0].qty = 1; App.submitOrder();
  eq([first.total, cross.total], [19.6, 288.12]);
  checkBackup(JSON.parse(JSON.stringify(state)));
});
test('活动折扣不和每笔钱的折扣叠加；余额不够的部分按老板现在的折扣', () => {
  eq(payFor(100, [[98, 50], [95, 500]], 95, 88), { total: 88, discount: 88, parts: null });
  eq(payFor(300, [[98, 200], [95, 1000]], 95, 100).total, 291.12);
  eq(payFor(100, [[98, 49]], 100, 100), { total: 99, discount: 99, parts: [{ rate: 98, paid: 49 }, { rate: 100, paid: 50 }] });
  eq(payFor(-20, [[98, 49]], 100, 100).total, -19.6);
});
test('手动改老板折扣：取消就只用于以后充的钱，确定才连余额一起改', () => {
  const real = window.confirm;
  window.confirm = () => false;
  try { App.bossSet('b1', 'discount', '90'); } finally { window.confirm = real; }
  eq([lotsOf('b1').map((l) => l[0]), boss('b1').discount], [[100], 90]);
  App.bossSet('b1', 'discount', '85');
  eq(lotsOf('b1').map((l) => l[0]), [85]);
  App.rechargeRate('r1', '97');
  eq(lotsOf('b1').map((l) => l[0]), [97]);
});

test('匿名老板的单，陪玩只看到时间、项目、数量和自己的收入', () => {
  const p = state.orders.find((o) => o.status === 'pending'), done = state.orders.find((o) => o.companionId === 'c2' && o.status === 'confirmed');
  Object.assign(p, { createdAt: new Date(2027, 0, 1, 21, 30).getTime(), createdBy: 'companion' });
  Object.assign(done, { note: '王老板让记的', createdBy: 'admin', promo: { id: 'ad_car', name: '每日首车', rate: 88, daily: true } });
  boss('b1').discount = 95;
  boss('b1').anon = true;
  const pages = [], said = [], real = window.confirm;
  window.confirm = (m) => { said.push(m); return true; };
  const see = () => pages.push($('#app').textContent);
  try {
    user = { role: 'companion', id: 'c2' };
    App.tab('mine'); see();
    App.editOrder(p.id); see();
    App.itemQty(0, '2'); see();
    App.submitOrder(); see();
    App.repeatOrder(p.id); see();
    App.submitOrder(); App.repeatOrder(p.id); ui.draft.date = today(-3); App.submitOrder(); App.tab('mine'); see();
  } finally { window.confirm = real; }
  const text = [...pages, ...said].join('\n');
  eq(['王老板', '折', '抽成', '余额', '合计', '流水', '首车', '调整金额', '× ¥', '/局'].filter((w) => text.includes(w)), []);
  // 页面上出现的金额只能是他自己的收入
  const mine = state.orders.filter((o) => o.companionId === 'c2').map((o) => money(o.companionIncome));
  eq(pages[0].includes('陪玩报单：2027-01-01 21:30') && pages[0].includes('按局 3局') && pages[0].includes('¥89.25'), true);
  eq([p.companionIncome, p.total, p.bossId, state.orders[state.orders.length - 1].bossId, said.length], [59.5, 70, 'b1', '', 1]);
  eq([mine.length, pages[5].split('老板：匿名').length - 1, state.orders[state.orders.length - 1].date], [4, 4, today()]); // 每单一条，老板都是匿名
});
test('没选老板的单，确认前会提醒', () => {
  const p = state.orders.find((o) => o.status === 'pending'), real = window.confirm;
  p.bossId = '';
  window.confirm = () => false;
  try { App.confirmOrder(p.id); } finally { window.confirm = real; }
  eq(p.status, 'pending');
  App.confirmOrder(p.id);
  eq(p.status, 'confirmed');
});

test('没登录时只显示登录框，看不到任何名字和账目', () => {
  Gate.leave();
  render();
  const text = $('#app').textContent;
  Gate.enter();
  render();
  eq([text.includes('请先登录'), /小樱|王老板|¥/.test(text), $('#app').textContent.includes('录一笔单')], [true, false, true]);
});

test('陪玩知道老板就直接选，能看到名字和余额；别的钱还是看不到', () => {
  user = { role: 'companion', id: 'c1' };
  App.tab('entry');
  App.pickBoss('b2');
  const entry = $('#app').textContent;
  App.item(0, 'serviceId', 's_pw_ju');
  App.submitOrder();
  const o = state.orders[state.orders.length - 1];
  App.range('all');
  App.tab('mine');
  const mine = $('#app').textContent;
  eq([o.bossId, o.anon, o.status], ['b2', false, 'pending']);
  eq([entry.includes('老板余额 ¥' ), mine.includes('老板：李老板')], [true, true]);
  eq(['折', '抽成', '合计', '流水', '× ¥', '/局'].filter((w) => (entry + mine).includes(w)), []);
});
test('陪玩选匿名，后台补了真名后陪玩那边还是匿名，改单也不会冲掉', () => {
  user = { role: 'companion', id: 'c1' };
  App.tab('entry');
  App.item(0, 'serviceId', 's_pw_ju');
  App.submitOrder();
  const o = state.orders[state.orders.length - 1];
  eq([o.bossId, o.anon], ['', true]);
  user = { role: 'admin' };
  App.editOrder(o.id);
  App.draft('bossId', 'b1');
  App.submitOrder();
  user = { role: 'companion', id: 'c1' };
  eq([o.bossId, myOrderCard(o).includes('老板：匿名')], ['b1', true]);
  App.editOrder(o.id);
  const edit = $('#app').textContent;
  App.itemQty(0, '2');
  App.pickBoss('');
  App.submitOrder();
  eq([/老板余额/.test(edit), o.bossId, o.anon, o.total], [false, 'b1', true, 40]);
  boss('b2').anon = true;
  App.tab('entry');
  eq([$('#app').textContent.includes('李老板'), $('#app').textContent.includes('王老板')], [false, true]);
});

// ---- 新的测试加在这一行上面 ----

Store.clear();
Store.saveUser(null);
Gate.leave();
{
  const failed = testResults.filter((x) => !x.ok).length;
  $('#summary').textContent = failed ? `${failed} 个没通过，共 ${testResults.length} 个` : `全部通过，共 ${testResults.length} 个`;
  $('#results').innerHTML = testResults.map((x) => `<li>${x.ok ? '通过' : '<b>没通过</b>'} · ${esc(x.name)}</li>`).join('');
}
