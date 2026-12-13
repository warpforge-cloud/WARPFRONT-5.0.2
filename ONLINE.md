# WARPFRONT 双人联机开发版

分支 `feature/online-rooms` 基于 `4daf0ad`。保留 GitHub Pages 现有入口。Pages 无法运行 Node 服务，请将这个分支作为**单独的 Web Service** 发布。网页、资源和 WebSocket 使用同一域名。不要将静态预览地址发给联机玩家。

## 玩家使用

双方打开部署后的同一个 HTTPS 根网址。进入战场，点「在线联机」。房主创建房间并私发六位码，好友输入房间码加入。双方各自选择派系、指挥官，点「准备战斗」。系统随机决定先手，双方都在屏幕下半场操作。

- 右侧回合按钮显示同步、等待或离线状态。断线时双方暂停操作，恢复网络后自动重连。在原标签页刷新可恢复座位，清空会话或关掉标签页可能丢失凭证。
- 离开房间会关闭双方的房间。未刷新页面时返回进入联机前的人机局。刷新后只能恢复联机局。
- 玩家无需账号、安装或端口映射。跨网络使用需要一台可从公网访问的服务器。

## 方案一 · Render 独立部署

1. 由项目维护者登录 [Render](https://dashboard.render.com/)，选择 New → Blueprint，连接 GitHub 仓库 `warpforge-cloud/WARPFRONT-5.0.2`，**切到 feature/online-rooms 分支**，选择根目录的 `render.yaml`，检查套餐和地区后创建。不要更改 Pages 设置。
2. 若控制台无法从分支读取 Blueprint，选 New → Web Service，选择相同仓库和分支。运行环境选 Node，根目录留空，构建命令 `npm ci --omit=dev --ignore-scripts`，启动命令 `npm start`。健康检查填 `/health`，实例数 1，关闭自动部署。环境变量 NODE_VERSION 为 24.22.3。仅在可信反代会追加真实来源 IP 时设 TRUST_PROXY=1。
3. 默认使用 Render 注入的 RENDER_EXTERNAL_URL 校验同源。若使用自定义域名或连接被拒绝，设 PUBLIC_ORIGIN 为实际外部地址，例如 `https://example.onrender.com`，末尾不带斜杠。不要手动填写 PORT，不需要任何前端密钥。
4. 等服务显示 Live。访问 `https://你的域名/health` 应返回 ok。双方打开根网址，检查浏览器网络面板中 `/ws` 升级成功，分别使用手机流量和另一网络完成建房、准备、攻击和刷新重连。
5. 免费实例可能休眠、冷启动，文件系统可能在重启、迁移或部署时清空。需要持久恢复时，选择支持持久磁盘的套餐，挂载到 `/var/data`，设置 DB_PATH 为 `/var/data/rooms.sqlite`，然后重新部署。套餐及费用以控制台为准。不要将数据库纳入 Git 或静态目录。

## 方案二 · Docker

在 HTTPS 反向代理后运行一个容器。示例使用持久卷并只向本机代理开放 3000。

```sh
docker build -t warpfront-rooms .
docker run -d --name warpfront --restart unless-stopped -p 127.0.0.1:3000:3000 \
  -v wfdata:/data -e PUBLIC_ORIGIN=https://play.example.org -e TRUST_PROXY=1 warpfront-rooms
```

把示例域名替换为实际域名并解析至服务器。Caddy 配置如下，服务端需允许 HTTPS 和证书验证流量。

```
play.example.org {
    reverse_proxy 127.0.0.1:3000
}
```

反代必须支持 WebSocket Upgrade。没有可信代理时不设置 TRUST_PROXY。构建网络若使用自签代理，可在构建时加 `--secret id=ca,src=本机代理CA证书路径`，证书不会复制进镜像。

## 本地验证

使用 Node 24，Python 3、Playwright 和 PATH 中可执行的 chromium。

```sh
npm ci --ignore-scripts
npm test
python -m pip install playwright
python tests/online.py
python tests/battle.py
npm start
```

浏览器打开 http://localhost:3000/ 。用两个独立窗口测试。两个 Python 脚本会自行启动临时服务或拦截测试资源。只用静态服务器无法联机。

## 实现与改动

- `index.html` 标记四段现有规则，分离 AI 行动与回合准备、结束效果，接入对局切换。单机仍用原 AI 和资源。
- `assets/arena.js`、`assets/targets.js` 复用目标限制、拖拽、回放与音效。联机操作只上报意图。非己方回合允许查看详情。
- `assets/online.js`、`assets/online.css` 管理房间、座位、连接状态、顺序播放和重连。
- `server/game.mjs` 从本地受信版本加载同一套规则、场地命令和战术脚本。每次操作在副本上校验，成功才提交。按座位翻转视角，敌方手牌、牌库、弃牌只保留数量，隐藏爆牌名称。丛林侦察按原规则揭示一张。
- `server/main.mjs` 提供静态文件、WebSocket、单进程房间和 SQLite。六位房间码只用于第二人加入，重连凭证为 32 字节随机数，服务端存摘要。限制来源、消息大小、频率和容量。每次提交后存档并广播带版本号的快照。等待室 20 分钟、对战 120 分钟无操作、结算后 15 分钟回收。
- `package.json`、`package-lock.json`、`.gitignore`、`.dockerignore`、`Dockerfile`、`render.yaml` 和本文档用于安装、隔离数据和部署。
- 新增 `tests/game.test.mjs`、`tests/rooms.test.mjs` 和 `tests/online.py`，保留原 `tests/battle.py`。

## 验证范围与限制

- 两个座位各执行全部 113 张卡、68 个单位技能入口和六名指挥官。用构造局面核对双方可见状态、献血、先锋、费用、冷却、抽牌及隐藏信息。未穷举所有被动组合和随机分支。
- 本地真实 WebSocket 验证满房、伪造凭证、跨回合、重复请求、断开暂停、重启进程并从磁盘恢复。Chromium 两个独立上下文完成桌面与模拟手机对局、掉线重连、刷新和胜负结算。三组人机对局、触控与隐身回归通过。未做真人异地真机、长时间压测或云平台实测。
- 单实例上限为 500 房间、1000 连接，属于保护阈值，未验证容量。房间码应私发，泄露后他人可能抢先占位。服务端校验操作，无法防止代打或自动操作。已离开的玩家不能仅凭房间码恢复。无账号、跨设备迁移、观战或长久战绩。升级规则前请等旧对局结束，暂无跨版本存档迁移。
