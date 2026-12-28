# 双军团扩展

死亡守卫和禁军联合军团各有 22 张单位、8 张计谋和 3 名独立指挥官。两军可在单人配置和在线房间里分别选择，也可以同阵营对战。人机使用浏览器的随机先手，房间由服务端一次性决定先手。先手初始 3 张牌、1 点能量，后手初始 4 张牌、2 点能量。后手第一次行动前仍按既有回合规则抽牌。

## 死亡守卫

- 疫染附着在战场单位实例上，最多 3 层。每个单位在所属回合结束时按当前层数受到技能伤害，然后失去一层。反击与普通攻击造成的疫染要求受害者实际损失生命并存活。
- 引爆先消耗疫染，再结算伤害。因此一次引爆不能同时取得带疫阵亡奖励。常规带疫阵亡可触发指挥官或牧者的效果。结算采用回合结束时的单位快照，确保召唤与阵亡不会改变后续结算顺序。
- 朽壳抵消 1 点伤害。天生拥有朽壳的单位初始可用，每个己方回合开始时刷新。计谋临时授予的一次朽壳无法自动刷新。
- 莫尔岑主打疫染追击，乌铎通过带疫阵亡与行尸维持战线，赫斯克偏重修复与载具。

## 禁军联合军团

部队分为禁军、太阳辅助军、寂静修女三支，共用同一副联合牌库。不同部队达到两支时组成联阵，禁军近战 +1，太阳辅助军远程 +1，寂静修女所受技能伤害 −1。三军齐聚时，己方回合结束后指挥官获得 2 点护甲。一旦某个分支最后一名单位阵亡，立即重算阵型。召唤单位可补齐联阵，但不会触发从手牌部署的指挥官被动。

赫利安强化禁军和全军护甲，维拉用封印限制主动技能，塞维洛提供持续的前排支援。封印继承内环的下一所属回合限制，不影响普通攻击和反击。强度来自明示面板与技能，胜率目标仅用于离线评估。游戏运行时没有胜率控制、专属抽牌奖励或额外能量。

## 实现与兼容

- 在 HTML 中按浏览器执行顺序给规则脚本加 `data-wf-engine`。Node 服务和 Worker 通过 `server/rule-source.mjs` 读取同一组脚本。纯界面脚本不打该标记。
- `assets/first-legion.js` 的 `registerArmy` 管理阵营、牌库和指挥官注册。局内新增字段须可 JSON 序列化，阵营单方状态使用 player 或 enemy 前缀。注册新卡时追加 ID，保留旧房间快照中的数字索引。
- 新卡的行为和展示分类分别定义。图集通过 `assets/first-legion-art.js` 按卡片位置加载。新插画均为原创。图集 5 到 8 各包含 12 张，图集 9 包含各阵营最后 6 张计谋。
- 服务器对行动做合法性验证。拒绝不当目标、重复修订号及对方回合操作。战场可见状态可同步给双方，敌方手牌、牌库、实例元数据及保底进度仍受保护。
- Cloudflare 构建会给脚本和样式添加内容版本。页面的 `meta[name=wf-build]` 和 `/health` 的 build 必须一致。备用入口需在 Floot 的 `endpoints/warpfront-free-room_POST.schema.ts` 接受 `plague` 和 `custodes`。
- 无需 D1 结构迁移。回滚时应等待使用新增 ID 的房间结束，旧版本不能识别新增卡牌。不要删除现有数据库。

## 验证

在 Node 22.13 或更高版本下运行以下命令。浏览器测试另需 Playwright 和 Chromium。

```sh
npm ci
npm test
npm run build:cloudflare
node tests/draw-audit.mjs
node tests/faction-matrix.mjs
node tests/planning-benchmark.mjs
python3 -B tests/battle.py
python3 -B tests/twin-fronts-browser.py
```

本地启动 Worker 后，在另一个终端执行以下测试。故障注入和并发测试只接受本机地址。

```sh
npx wrangler dev --local --port 8795
```

```sh
node tests/worker-twins.mjs
python3 -B tests/worker_reconnect.py
python3 -B tests/twin-fronts-browser.py --worker http://127.0.0.1:8795
python3 -B tests/first_legion_browser.py --twin http://127.0.0.1:8795
```

## 胜率复测

先构建 Worker。以下模拟在本地执行构建后的规则，覆盖两支军团对其余阵营的所有指挥官组合。每个随机种子双方交换先后手。两个分片分别运行后一起汇总。

```sh
WF_WORKER=1 WF_ONLY=plague,custodes WF_SAMPLES=12 WF_OFFSET=100 node tests/balance-crossplay.mjs 0 2 > games-0.jsonl
WF_WORKER=1 WF_ONLY=plague,custodes WF_SAMPLES=12 WF_OFFSET=100 node tests/balance-crossplay.mjs 1 2 > games-1.jsonl
node tests/paired-summary.mjs games-0.jsonl games-1.jsonl
```

移除 WF_ONLY 可评估全部非镜像对手。汇总器拒绝重复对局、缺失的交换局、不完整的指挥官组合和超时。equalOpponent 为对各对手等权的得分率，胜 1 分，平 0.5 分，负 0 分。score 为逐局统计的得分率。没有平局时这两个指标分别等于按对手等权和按场次统计的胜率。AI 自战不代表真人胜率。
