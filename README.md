# 场景图鉴 · 公开部署

线上地址（Cloudflare，免费，无需绑卡）：**https://scene-atlas.chj764466.workers.dev**

访客可以浏览（只能看到已通过）、编辑、下载和提交预设；维护者用维护口令登录审核队列，查看待审与驳回原因。内置模板预览不执行上传包里的 GLSL，导出 Shader 的最终效果请在目标项目验证。

## 目录结构

```
public/index.html           单页（约 1.56 MB）
public/standard-textures.js 内置模板贴图（4.4 MB，页面通过 <script> 引入）
public/_headers             静态资源安全响应头
worker.mjs                  Cloudflare Worker：/api/* 全部接口
material-package.js         预设校验入口（Worker 与 Node 共用）
material-fields.js          模板材质参数字段校验（按模板收窄必填字段与取值范围）
preset-schema.mjs / presets.js  场景参数抽取
migrations/*.sql            D1 表结构
wrangler.jsonc              Workers + D1 绑定
server.mjs                  Node 版同构服务（Render 用，SQLite 存储）
render.yaml                 Render Blueprint（付费 Starter + 1 GB 磁盘）
```

静态页面与贴图脚本由 Cloudflare Static Assets 直接返回（不占 Worker 请求额度），`/api/*` 才进 Worker；D1 是 SQLite，数据强一致、跨实例不丢。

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

日常更新：改 `public/` 下文件后 `npx wrangler deploy`；改表结构就往 `migrations/` 加 `0002_*.sql` 再 `migrations apply --remote`。

## 方式 B · Render（需要 Starter 实例 + 持久磁盘，付费）

1. 仓库根目录已带 `render.yaml`，在 Render Dashboard 选 New → Blueprint 连接本仓库（要求 Node ≥22.13，`render.yaml` 指定 Node 24）。
2. 确认 Starter 服务和 1 GB 持久磁盘的费用，设置 `SCENE_REVIEW_TOKEN`（≥24 字符），再部署。
3. 新版 `server.mjs` 首次启动会把已有 `submissions.json` 迁移到同目录的 `submissions.json.sqlite`（原 JSON 保留），之后只读写 SQLite。备份请用 SQLite backup 或停服后复制数据库及 WAL 文件。

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/submissions?status=approved\|pending\|rejected&before=<id>` | 分页列表（按 id 倒序、每页 20 条），返回 `{reviewer, entries:[{id,status,title,description,kind,reason?}], next}`；不传 status 默认 `approved`。访客读非 approved 返回 403「需要维护者权限。」 |
| GET | `/api/submissions/<id>` | 详情 `{preset}`；已通过条目任何人可读，待审/驳回仅维护者，否则 404「预设不存在。」 |
| POST | `/api/submissions` | 访客提交，校验后入库为 `pending`，返回 `{id}` |
| POST | `/api/login` | 维护口令换签名 cookie（8 小时，退出即吊销全部会话） |
| POST | `/api/logout` | 清 cookie 并自增会话 epoch |
| POST | `/api/review` | 维护者通过/驳回，`{id, status, reason?}` |

约束：仅接受 `application/json`、请求 JSON 文本 ≤4 MiB、跨站 POST 直接 403、列表摘要不含 preset 正文。参数对象（`parameters` 与 `integration.parameters`）的键不能包含点号或纯数字，必须用嵌套对象 / 数组，嵌套深度 ≤48；否则返回 400「参数 … 必须使用嵌套对象或数组。」或「参数嵌套过深。」。

## 材质包 / 场景包（统一清单）

卡片和材质编辑器导出 `.material.zip`，场景卡片与场景编辑页导出 `.scene.zip`。新版 ZIP 根目录放 `manifest.json`（`schemaVersion:1`、`kind: material|scene`、`effect`、`parameters`、`resources`、`passes`、`requirements`），资源由 `resources` 声明、被 `passes` 引用，文件放在 `shader/`、`textures/`、`preview/`。

- 内置模板按绘制步骤（passes）保留参数与资源（如 outline 的 `surface` + `shell`，silhouette 的 `mask` + `composite`）；
- 自带演示的材质保留作者提供的 `preview/index.html|css|js` 与 `requirements.integration`；
- 图鉴使用站内模板预览内置效果；`engines` / `engineIntegration` 不再打包。

模板材质的参数现在按模板字段校验（`material-fields.js`）：缺字段、类型不对或越界会返回 400「材质参数缺失或无效：<字段>」；独立材质包与自定义表面的规则不变。

`builtin-standard` 新增多套内置贴图变体（grass / leather / road-surface / snow-surface / blue-stone / corrosion / beige-tile，连同原有 white / dimian / heisedimian / roadfloorturn_roadfloorturn_color）；其中 leather 带粗糙度贴图。支持 `roughnessMap`：导出时写入 `textures/roughness.*`，作为 `resources.roughnessMap` 引用并在标准着色器里启用；上传复传时从包内回填。

### requirements.implementationRules（v2）

新版清单的 `requirements` 里都带 `implementationRules`（`version:2`、`configFormat:"nested-json"`、`configElementId:"game-config"`、`singleSourceOfTruth:true`、`prettyPrint:true`、`indentSpaces:2`、`allowMinification:false`、`lighting:{source:"active-scene",scope:"lit-materials",allowHardcodedLights:false,onMissing:"report-and-stop"}`、`preserveFieldNames / Hierarchy / Arrays / ShaderSource`、`allowFlattening:false`、`allowHardcodedOverrides:false`、`requireRuntimeBinding:true`、`requireValidation:true`、7 条 `instructions`、`validation.required:true` 与 6 条 `checks`）。它规定接入目标项目时的硬性要求：

- 最终 HTML 源码中的 `game-config` 必须等价于 `JSON.stringify(config, null, 2)`：多行、开闭标签单独占行、每级两空格缩进；发布压缩时排除该节点，禁止压成单行；
- 受光材质复用当前场景的环境光与方向光（应用灯光预设后以更新后的场景为准），同步方向、颜色和强度；禁止写死 `keyDirection / keyRadiance / ambientRadiance`，无光照材质不强加灯光；
- 最终 HTML 只能设一个 `type="application/json"`、`id="game-config"` 的 `<script>` 节点，根对象以预设名（优先 `effect.presetId`，其次 `effect.id`）为键；
- 保留七个顶层字段、嵌套对象、数组、类型与字段名，禁止用点号拼键或数字键替代数组；
- 用 `JSON.parse` 读取节点内容，按 `passes` 与 `bindings` 驱动实际渲染，不得用硬编码或副本覆盖；
- 原样复用随包 Shader 与资源，只做必要的适配；交付时报告配置节点、绑定位置、资源映射与验证结果。

前端在下载导出和上传回传时都会用 `checkAtlasManifest` 校验：顶层必须恰好七个键、`parameters` / `effect` / `requirements` / `passes` 中对象键不能含点号或纯数字、`passes[].bindings` 值必须为字符串路径数组、`passes[].resources` 必须已在 `resources` 声明、清单引用的资源必须在包内且非空（`preview-*` 允许空），并且 `requirements.implementationRules` 必须与网站规则一致。导出固定写 v2；导入接受**规则完整的 v1 包**（按 v1 的 13 个字段 / 5 条 instructions / 4 条 checks 精确比对），导入后再导出会自动升级为 v2。缺少规则或规则被改动的旧 manifest 会报「预设校验：requirements.implementationRules 缺失或与网站规则不一致，请重新导出。」；旧版 `scene.json` / `material.json` ZIP 与旧版裸 JSON 仍可提交。

上传入口兼容新版 `manifest.json`、旧版 `scene.json` / `material.json` 与旧版裸 JSON。客户端解包后还原成旧结构（`template` + `parameters` + `albedo`/`roughnessMap` data URL 等）再按普通预设提交，服务端结构不变；独立材质包还原时会把顶层 `parameters` 并回 `integration.parameters`。同一个 ZIP 里出现多份清单会被拒绝；单个 ZIP ≤4 MiB、解压后 ≤4 MiB 且 ≤40 个文件。

## 本地验收

```bash
node ../_scene-atlas-verify/cf-node-server.mjs   # 用内存 D1 跑 Worker 逻辑（8792 端口）
node ../_scene-atlas-verify/acceptance.mjs       # 38 项用例（BASE 指向本地或线上）
node ../scene-atlas-deploy/live-check.mjs https://<域名>  # 线上 16 项体检
```
