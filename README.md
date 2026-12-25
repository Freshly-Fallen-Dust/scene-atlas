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

## 资产清单 v3（当前导出格式）

场景卡片与场景编辑页导出 `.scene.zip`，模板材质与自定义表面导出 `.material.zip`；**自带 `preview` 的独立演示材质改为下载 `.preview.json`**（不打包、不是可移植 Shader，上传仍按独立材质包 JSON 接收）。ZIP 根目录 `manifest.json` 使用 `schemaVersion:3`，**恰好 6 个顶层键**（没有 `passes`、`requirements`、`implementationRules`）：

- `schemaVersion`：固定为 `3`；
- `kind`：`scene` 或 `material`；
- `effect`：`{ id, title, variant? }`——场景固定 `id:"scene-lighting"`；材质为模板名（`builtin-standard` / `outline` / `silhouette` / `ocean` / `glow` / `iridescent-metal` / `custom-surface`），仅带变体的模板多一个 `variant`；
- `parameters`：只导出该资产实际用到的字段——场景为 `ambient`（3 项）+ `directional`（4 项）+ `shadows`（`enabled`、`type`，开启时再加 `saturation` 与模式对应字段）；材质为该模板在 `assetValues` 里的字段集合；
- `resources`：逻辑名 → 包内路径——场景为 `lighting.vert|frag`（+ `depth.vert|frag` 或 `planar.vert|frag`）；材质为 `vertex` / `fragment`（+ `builtin-standard` 的 `albedo` / `roughnessMap`、`ocean` 的 `foam` / `distortion` / `caustics`、`custom-surface` 的 `expression`→`shader/expression.glsl`）；
- `constraints`：约束说明字符串数组（由 kind + 模板 + 参数生成）——场景 2 条（+ 阴影开启时 1 条），材质按模板 1–2 条，写明目标项目要提供的输入与公式（如 tint = linear(baseColor.rgb/255) × baseColorIntensity、方向公式、sunIntensity = illuminance/18000、局部扩张 0.042 等）。材质与灯光是独立资产，不规定项目执行顺序。

导出侧由 `readAsset` 自检：顶层恰好 6 键且 `schemaVersion=3`；`effect` 恰好 `{id,title}`（有变体才多 `variant`）；场景 `parameters` 三组恰好与模式匹配、材质参数恰好等于模板字段；`resources` 恰好是所需键、文件必须在包内且非空、路径必须是 `shader/<key>.glsl` 或 `textures/`，不能重复；`constraints` 必须与 `logicFor` 生成结果一致。任何不符报「资产字段或资源不匹配：<项>」，下载被拦下。

模板材质的参数现在按模板字段校验（`material-fields.js`）：缺字段、类型不对或越界会返回 400「材质参数缺失或无效：<字段>」；独立材质包与自定义表面的规则不变。

本版移除了 `toon`（卡通）模板：前端模板列表、`assetLogic`、`material-fields.js` 与 `material-package.js` 都不再包含它。提交 `template:"toon"` 会返回 400「无法识别内置材质模板。」；旧 v3 包若带 `effect.id:"toon"` 会在导入校验时报「资产字段或资源不匹配：effect.id」。库里现有条目未使用该模板。

材质模板预览（`Ll()` 挂载、Three.js）改为按视口进出管理生命周期：预览离开视口时立刻清理——断开 Resize / IntersectionObserver、停止动画循环、释放材质与 uniform 贴图、`renderer.dispose()` + `forceContextLoss()`、移除 canvas，并清空「换形」与「描边/水流开关」的点击回调；回到视口时重新创建渲染器，并用外部 `running` 状态恢复开关（`g.toggle?.(running)`）。整页卸载时同样执行该清理。修复了预览滚出后 WebGL 上下文/监听泄漏、重建后效果开关被重置的问题。

`builtin-standard` 新增多套内置贴图变体（grass / leather / road-surface / snow-surface / blue-stone / corrosion / beige-tile，连同原有 white / dimian / heisedimian / roadfloorturn_roadfloorturn_color）；其中 leather 带粗糙度贴图。支持 `roughnessMap`：导出时写入 `textures/roughness.*`，作为 `resources.roughnessMap` 引用并在标准着色器里启用；上传复传时从包内回填。

### 旧版清单（schemaVersion 1，规则 v1 / v2）仅用于导入

带 `manifest.json` 的旧包如果 `schemaVersion !== 3`，会走旧的 `checkAtlasManifest`：顶层必须恰好七个键（`schemaVersion` / `kind` / `effect` / `parameters` / `resources` / `passes` / `requirements`）、`schemaVersion=1`、对象键不能含点号或纯数字、`passes[].bindings` 为字符串路径数组、`passes[].resources` 已声明、引用资源在包内且非空（`preview-*` 允许空），并且 `requirements.implementationRules` 必须与旧规则对象一致（规则 **v1** 按 v1 的 13 个字段 / 5 条 instructions / 4 条 checks 精确比对；其余按规则 **v2** 比对，v2 多了 `prettyPrint` / `indentSpaces` / `allowMinification` / `lighting`、7 条 instructions、6 条 checks）。缺少或改动规则会报「预设校验：requirements.implementationRules 缺失或与网站规则不一致，请重新导出。」。

旧包导入后还原成旧结构再提交，**再次导出统一生成 v3 资产清单**（不再保证旧 `passes` 结构；旧版只识别 `passes` 的程序不要直接用）。旧版 `scene.json` / `material.json` ZIP 与旧版裸 JSON 仍可提交。

上传入口兼容 `schemaVersion:3` 资产清单、旧版 `manifest.json`（规则 v1/v2）、旧版 `scene.json` / `material.json` ZIP 与旧版裸 JSON / `.preview.json`。客户端解包后统一还原成旧结构（场景 `{title,description,parameters}`；模板材质 `template/templateVersion/variant/parameters` + `albedo`/`roughnessMap` data URL + `expression`；独立演示 `preview` + `integration.parameters`）再按普通预设提交，服务端结构不变。同一个 ZIP 里出现多份清单会被拒绝；单个 ZIP ≤4 MiB、解压后 ≤4 MiB 且 ≤40 个文件。

## 本地验收

```bash
node ../_scene-atlas-verify/cf-node-server.mjs   # 用内存 D1 跑 Worker 逻辑（8792 端口）
node ../_scene-atlas-verify/acceptance.mjs       # 39 项用例（BASE 指向本地或线上）
node ../scene-atlas-deploy/live-check.mjs https://<域名>  # 线上 16 项体检
```
