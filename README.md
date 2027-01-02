# 陪玩俱乐部记账（试用版）

纯网页，不用安装任何东西。以后可以直接放到 GitHub Pages（`xxx.github.io`）上一直运行。

**English:** A bookkeeping web app for a gaming companion club. It prices orders by companion tier, splits income between the club and the companion, and tracks prepaid customer balances and payouts, with separate views for admins, companions and customers. Plain HTML, CSS and JavaScript with no build step or dependencies; data stays in the browser. The interface is in Chinese. This is a trial version without passwords.

## 截图
图里都是示例数据。

<img src="docs/summary.jpg" alt="电脑上的汇总页：流水趋势和每个陪玩的未结工资" width="560"> <img src="docs/orders-mobile.jpg" alt="手机上的账单页：筛选、搜索和导出" width="200">

## 文件说明
- `index.html`：页面入口
- `style.css`：样式（粉色主题）
- `js/defaults.js`：第一次打开时的默认价目表和示例数据
- `js/store.js`：数据存在哪里（现在：浏览器本地；以后接云端只改这一个文件）
- `js/app.js`：价格计算、三种身份的页面
- `tests.html`、`js/tests.js`：自动测试，用浏览器打开 `tests.html` 就会运行，不会碰到真实账目

## 本机预览
在这个文件夹里运行：

```bash
python3 -m http.server 8765
```

然后浏览器打开 http://127.0.0.1:8765/

## 已有功能
- 三种身份：管理层 / 陪玩 / 老板（试用版点名字进入，没有密码）
- 录单：选陪玩、老板、项目和数量，按陪玩等级（或专属价）自动算钱，可加多个项目、调整金额；录单时能看到老板扣完还剩多少；常做的单可以点「再来一单」；同一天记了一样的单、日期还没到或合计是负数时会先问一句
- 抽成：管理层设默认比例，每个陪玩也可单独设
- 陪玩录的单需要管理层确认才算数，可以一张张确认，也可以全部确认，改完还能直接「保存并确认」；确认前陪玩可以自己改或撤回
- 陪玩工资：每张单可以标记已结/未结，也可以在汇总里按日期一次结清，还能导出工资表（CSV）；已结的单要先撤销才能改
- 老板：余额（充值 − 已确认消费）、充值记录、赠送权益（手动录入，可标记已使用）；余额低于设定的金额会提醒；老板自己的页面会马上显示刚报的单并算进余额，改过的单只显示最新内容，看不到已删除的单；管理层可以一键复制对账单，发给老板
- 账单：按日期、陪玩、老板、状态筛选，也可以搜索；可以把筛选出来的单导出成 Excel 能打开的表格（CSV）
- 改过的单会留下修改记录：什么时候改的、哪里从多少改成多少，只有管理层看得到
- 删掉的单会放进「已删除的单」，随时可以恢复；删掉充值记录或赠送权益后，10 秒内可以撤销
- 汇总：按陪玩、按老板、按日期，可选今天/昨天/本周/本月/上月/全部/自选日期，带流水趋势图
- 价目表、等级都能在程序里改；改价不影响已经记下的旧单（修改旧单时也沿用当时的价格，需要时可以手动按现价重算）
- 折扣跟着每笔充值走：先充的先花，旧余额用旧折扣，花完才用新充的；一张单跨两笔时分段算
- 活动：预存档位（自动加赠送余额、折扣和权益）和点单折扣都能自己改；节日活动可以新建，填好起止日期，到期自动停
- 俱乐部出了新价目表时，打开页面自动换成新价；旧单金额、陪玩专属价和自己加的项目不变
- 同一个浏览器里开几个标签页时，数据会自动同步，不会互相覆盖
- 设置里可以导出/导入备份；导入前会检查文件，有问题的文件不会覆盖现有数据；超过 7 天没备份会提醒；数据万一损坏，原始内容会留一份，可以下载；存储空间满了没存进去时会提示
