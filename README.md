# 场景图鉴 · 公开部署

线上地址（Cloudflare，免费，无需绑卡）：**https://scene-atlas.chj764466.workers.dev**

访客可以浏览、编辑、下载和提交预设；维护者用维护口令登录审核队列，通过后进入公开目录。

## 目录结构

```
public/index.html      自包含单页（1.49 MB，无外链脚本）
public/_headers        静态资源安全响应头
worker.mjs             Cloudflare Worker：/api/* 全部接口
migrations/*.sql       D1 表结构
wrangler.jsonc         Workers + D1 绑定
server.mjs             Node 版同构服务（Render 用）
render.yaml            Render Blueprint（付费 Starter + 1 GB 磁盘）
```

静态页面由 Cloudflare Static Assets 直接返回（不占 Worker 请求额度），`/api/*` 才进 Worker；D1 是 SQLite，数据强一致、跨实例不丢。

## 方式 A · Cloudflare Workers + D1（推荐，当前线上）

免费额度：Worker 10 万请求/天；D1 500 MB、每天 500 万行读 / 10 万行写；静态资源不限量。注册不需要信用卡。

首次部署：

```bash
npm install
npx wrangler login
npx wrangler d1 create scene-atlas          # 把返回的 database_id 填进 wrangler.jsonc
npx wrangler d1 migrations apply scene-atlas --remote
npx wrangler secret put SCENE_REVIEW_TOKEN  # 至少 24 字符的维护口令
npx wrangler deploy
```

日常更新：改 `public/index.html` 后 `npx wrangler deploy`；改表结构就往 `migrations/` 加 `0002_*.sql` 再 `migrations apply --remote`。

## 方式 B · Render（需要 Starter 实例 + 持久磁盘，付费）

1. 仓库根目录已带 `render.yaml`，在 Render Dashboard 选 New → Blueprint 连接本仓库。
2. 确认 Starter 服务和 1 GB 持久磁盘的费用，设置 `SCENE_REVIEW_TOKEN`（≥24 字符），再部署。
3. Render Free 计划没有持久磁盘，服务休眠/重启会清空 `submissions.json`，不适合正式使用。

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/submissions` | 返回 `{reviewer, entries}`，条目含 `id/status/preset` |
| POST | `/api/submissions` | 访客提交，校验后入库为 `pending`，返回 `{id}` |
| POST | `/api/login` | 维护口令换签名 cookie（8 小时，退出即吊销全部会话） |
| POST | `/api/logout` | 清 cookie 并自增会话 epoch |
| POST | `/api/review` | 维护者通过/驳回，`{id, status, reason?}` |

约束：仅接受 `application/json`、请求体 ≤4 MiB、跨站 POST 直接 403。

## 材质包

卡片和材质编辑器导出 `.material.zip`，场景卡片与场景编辑页导出 `.scene.zip`。上传入口可读取场景 ZIP、材质 ZIP 与旧版预设 JSON；同一个 ZIP 里同时含 `scene.json` 与 `material.json` 会被拒绝。

材质 ZIP 里只保留还原观感所需的内容：`material.json`（含 `packageVersion:1`、`files` 引用、`renderGuide` 文本）、`textures/`、`shader/vertex.glsl` 与 `shader/fragment.glsl`（outline / ocean / iridescent-metal / builtin-standard 模板）。引擎接入脚本（`integration/`）不再打包，manifest 里的 `engines` / `engineIntegration` 会被剔除。上传时客户端解包并把 `textures/` 还原成 data URL 后，按普通材质预设提交，服务端结构不变。

场景 ZIP 为 `scene.json`（含 `packageVersion:1` 与 `implementation`：shader 文件清单、绑定说明、验证步骤）+ `shader/lighting.vert|frag.glsl`，另按阴影类型附 `shader/depth.vert|frag.glsl`（ShadowMap）或 `shader/planar.vert|frag.glsl`（Planar）。上传时只取 `scene.json` 并去掉 `packageVersion`，服务端结构不变。

## 本地验收

```bash
node ../_scene-atlas-verify/cf-node-server.mjs   # 用内存 D1 跑 Worker 逻辑
node ../_scene-atlas-verify/acceptance.mjs       # 23 项用例（BASE 指向本地或线上）
node ../scene-atlas-deploy/live-check.mjs https://<域名>  # 线上 9 项体检
```
