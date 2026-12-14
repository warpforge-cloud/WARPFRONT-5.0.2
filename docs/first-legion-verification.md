# 第一军团验证

- `npm test` 运行规则、边界及 WebSocket 回归。
- `node tests/draw-audit.mjs` 为六个阵营各抽取 10,000 组四张牌。报告还包含耗尽、回收、爆牌和限定抽牌。
- `node tests/faction-matrix.mjs` 运行六阵营的 36 种有序自战。
- `WF_TEST_LEGION=1 python tests/online.py` 在本地桌面与手机模拟端完成黑暗天使对内环的对战。
- `python tests/first_legion_browser.py` 在本地 Worker 端口 8797 验证两种阵营、素材载入及刷新恢复。也可传入两个已部署入口。
- `python tests/worker_reconnect.py http://127.0.0.1:8797` 在本地 Worker 验证丢回执与断线恢复。

抽牌配额只在权威房间状态中推进。满手销毁不计入配额，限定类型的成功抽牌计入配额。选牌只考虑当前抽牌阶段允许的牌。对战和背包数据使用原表结构，无需新迁移。
