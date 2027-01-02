# 陪玩俱乐部记账（演示版）

给陪玩俱乐部用的记账网页：陪玩报单，管理层审核，自动算好价格、折扣、抽成、工资和老板余额。手机和电脑都能用，不用安装。

**在线演示：** https://tianerrrrr.github.io/peiwan-ledger/ （需要用户名和密码，请向作者要）

[English](#english) · [怎么用](#怎么用) · [功能](#功能) · [钱是怎么算的](#钱是怎么算的) · [数据和安全](#数据和安全) · [给开发者](#给开发者)

## 截图
图里都是示例数据。

<img src="docs/summary.jpg" alt="管理层的汇总页：流水趋势和每个陪玩的未结工资" width="640">

| 管理层：账单 | 陪玩：我的单 | 老板：我的账 |
| --- | --- | --- |
| <img src="docs/orders-mobile.jpg" alt="管理层在手机上看账单" width="220"> | <img src="docs/companion-mobile.jpg" alt="陪玩看自己的单和收入" width="220"> | <img src="docs/customer-mobile.jpg" alt="老板看自己的余额和消费" width="220"> |

## 三种身份
「老板」指点单的客人。

| | 能做什么 | 看不到什么 |
| --- | --- | --- |
| **管理层** | 录单、审核、改单、记充值、结工资、看汇总，改价目表和活动 | — |
| **陪玩** | 报单；看自己的每张单、报单时间和收入，以及老板的名字和余额 | 单价、折扣、合计，别的陪玩的单 |
| **老板** | 看自己的余额、消费、充值记录和赠送权益 | 抽成、陪玩收入、修改记录、已删除的单，别的老板的账 |

## 怎么用
1. **登录**后选一个身份，右上角可以随时切换。
2. **陪玩报单**：选老板、项目和数量，提交就行。匿名的老板当场付款，选「匿名」。日期和时间按提交的那一刻自动记。
3. **管理层审核**：在「账单」里核对后点「确认」，报错了就点「改」，再点「保存并确认」。确认后才算进工资和汇总。
4. **老板充值**：在「老板」页选预存档位，赠送余额、折扣和权益会一次加好；不按档位也可以只记金额。
5. **发工资**：在「汇总」里选日期，可以导出工资表，再点「全部结清」。
6. **对账**：在「老板」页点「复制对账单」，直接发给老板。

第一次打开是示例数据。要记自己的账，先到「设置」里点「清空所有账目」。

## 功能

**录单和审核**
- 按陪玩等级或专属价自动算钱，一张单可以有多个项目，也可以调整金额
- 常做的单点「再来一单」；待确认的单可以全部确认
- 记了一样的单、日期还没到、合计是负数时，会先问一句
- 确认前，陪玩可以自己改或撤回

**改错和找回**
- 改过的单留有修改记录：什么时候改的、从多少改成多少，只有管理层看得到
- 删掉的单放进「已删除的单」，随时可以恢复；删掉充值或权益后，10 秒内可以撤销
- 工资已结的单要先撤销才能改

**账单、汇总和工资**
- 按日期、陪玩、老板、状态筛选，也可以搜索
- 按陪玩、老板、日期汇总，带流水趋势图
- 账单和工资表都能导出成 Excel 能打开的表格（CSV）

**老板和活动**
- 匿名的单哪边都不显示名字，不扣任何老板的余额，也不用预存折扣，只算流水、抽成和陪玩工资
- 充值、余额、赠送权益；余额低于设定的金额会提醒
- 预存档位和点单折扣都能自己改；节日活动可以新建，填好起止日期，到期自动停

**价目表**
- 等级、项目和价格都能在网页里改，改价不影响已经记下的单

## 钱是怎么算的
- **合计** =（单价 × 数量 + 调整金额）× 折扣
- **俱乐部收入** = 合计 × 抽成比例，剩下的是**陪玩收入**。默认抽成在「设置」里改，也可以给某个陪玩单独设。
- **折扣跟着每笔充值走**：先充的先花，旧余额用旧折扣，花完才用新充的。例如余额剩 ¥200 是 98 折，又充了一笔 95 折，这时来一张原价 ¥300 的单：¥200 抵掉原价 ¥204.08，剩下的 ¥95.92 按 95 折是 ¥91.12，一共扣 ¥291.12。
- **活动折扣不叠加**：和老板自己的折扣比，哪个低用哪个。
- **旧单不变**：价格、折扣和抽成在下单时就存下来，以后改价不影响。
- **待确认的单**：老板自己的页面会马上算进余额；管理层看到的余额、工资和汇总要确认后才算。

## 数据和安全
- **数据只存在当前这个浏览器里**，换手机、换浏览器都看不到，不同的人之间也不会同步。
- 请定期在「设置」里导出备份，超过 7 天没备份会提醒。导入前会检查文件，有问题的不会覆盖现有数据。
- **登录只适合演示。** 代码是公开的，懂技术的人可以绕过登录，登录后也能切换成任何身份，所以不要存真实的老板和账目。
- 正式使用需要把数据放到云端，并给每个人单独的账号。这部分还没做。

## 给开发者
纯 HTML / CSS / JavaScript，没有依赖，不用构建。在这个文件夹里运行：

```bash
python3 -m http.server 8765
```

然后打开 http://127.0.0.1:8765/ 。自动测试在 http://127.0.0.1:8765/tests.html ，打开就会运行，不会碰到账目。

| 文件 | 内容 |
| --- | --- |
| `index.html`、`style.css` | 页面入口和样式 |
| `art/` | 自己画的小猫、爱心等插图 |
| `js/defaults.js` | 默认价目表、活动和示例数据 |
| `js/store.js` | 数据的读取和保存，现在用浏览器的 localStorage |
| `js/login.js` | 演示用的登录，只存密码的校验值 |
| `js/app.js` | 价格计算和所有页面 |
| `tests.html`、`js/tests.js` | 自动测试 |

**换新价目表**：改 `js/defaults.js` 里的价格，再把 `PRICE_LIST` 改成新的日期。用过的浏览器下次打开会自动换成新价，在网页上改过的同名项目会被盖掉；旧单金额、陪玩专属价和自己加的项目不变。

## English
A bookkeeping web app for a gaming companion club. Companions report orders, admins review them, and the app works out prices, discounts, commission, payouts and prepaid customer balances.

- **Three views.** Admins manage everything. Companions see only their own orders and pay, plus the customer's name and balance. Anonymous customers pay on the spot, so those orders carry no name and touch no balance. Customers see their own balance and spending.
- **Discounts follow each top-up.** The oldest balance is spent first at its own rate, and an order that spans two top-ups is split.
- **Mistakes are recoverable.** Edits are logged for admins and deleted orders can be restored.
- **No build step or dependencies.** Plain HTML, CSS and JavaScript, with browser-based tests in `tests.html`.

This is a demo. Data stays in the browser, and the shared login is not real access control. The interface is in Chinese.
