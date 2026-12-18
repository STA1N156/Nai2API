# Nai2API

Nai2API 是一个 Docker-ready 的 NovelAI 图片生成网关。它把 NovelAI 账号池封装成一个可管理的 Web/API 服务：管理员在后台添加 NovelAI Persistent API Token，发放 `STA1N-...` 用户密钥，用户可以在网页中生成图片，也可以把 `/generate` 图片直链接嵌入到脚本、网页或论坛模板里。

项目重点是“好部署、好管理、好嵌入”：支持卡密/密钥额度、账号负载、账号并发限制、排队、缓存、后台监控、迁移包导入导出，以及持久化。

## 功能

- 用户前台：`/`
- 管理后台：`/admin`
- 用户密钥：管理员直接生成 `STA1N-...`，无需用户二次开通
- 官方密钥：前台及 `/generate?token=pst-...` 支持用户自己的 NovelAI 密钥，仅使用该账号、不扣站内额度；前台显示 Anlas、V5 剩余额度和会员类型。同一官方密钥的任务依次生成，不会切换到公共账号池。
- 额度扣费：28 步以内的标准图为 V4.5 `1` 点、V5 `6` 点；超过 28 步或高分辨率按官方 Anlas 公式计费，失败退回该任务实际扣费，缓存命中仍扣 `0.1` 点
- NovelAI 账号池：V5 优先使用仍有免费额度的账号，免费账号忙满或耗尽后优先使用点数更多的账号
- 并发控制：每个 NovelAI 账号同时生成 `1` 张，多账号可并行分担请求
- 排队机制：网页生图可排队并显示状态；图片 URL 请求会等待，超过 60 秒返回“服务器繁忙”
- 图片缓存：同参数可命中缓存，避免重复扣费；后台可按分辨率及 V4.5/V5 版本筛选、预览、搜索和清理
- 生成尺寸：仅保留横图、竖图、方图三种常用规格
- 步数策略：仅网页生成支持 `1–50` 步；原任务接口 `/api/jobs`、`/generate` 图片 URL 仍最高 `28` 步，OpenAI 接口固定 `28` 步
- 高级设置：采样器、提示词引导强度、引导重缩放默认折叠；迭代步数、提示词引导强度、引导重缩放支持滑条调节；画师串与负面提示词可单独展开。
- 嵌入代码：前台可一键复制完整 HTML 代码，适合通用 AI 插图脚本
- OpenAI 兼容：支持 `/v1/models` 和 `/v1/chat/completions`，可用 `STA1N-...` 密钥作为 Bearer API Key
- 数据迁移：后台一键导出/导入配置包；迁移包不包含任务记录和图片缓存
- 持久化：所有数据写入 `DATA_DIR`，Docker/Zeabur 推荐挂载到 `/data`

官方密钥在前台仅保存于当前浏览器会话，服务端不将原始密钥写入数据库。带 `token` 的 URL 属于敏感链接，不要公开分享或放入公开网页；反向代理访问日志也应隐藏该参数。官方额度由 NovelAI 决定，页面查询时读取官方数据，不在本地估算扣除。

## 目录结构

```text
.
├─ public/              # 前台和后台静态页面
├─ server/              # Node.js 后端接口、NovelAI 适配、数据存储
├─ data/                # 本地持久化数据目录
├─ Dockerfile           # Zeabur / Docker 部署入口
├─ docker-compose.yml   # 本地 Docker Compose
├─ .env.example         # 环境变量示例
└─ README.md
```

## 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `8080` | 服务监听端口。Zeabur 会注入 `PORT`，本项目默认也使用 8080。 |
| `HOST` | `0.0.0.0` | 服务监听地址。容器部署时需要监听 `0.0.0.0`。 |
| `ADMIN_TOKEN` | `123456` | 管理后台密码。正式部署必须改成强密码。 |
| `DATA_DIR` | `/data` | 数据存储目录。Docker/Zeabur 持久化时挂载这个目录。 |
| `NOVELAI_API_URL` | `https://image.novelai.net` | NovelAI 图片接口地址，通常不用改。 |
| `NOVELAI_ACCOUNT_API_URL` | `https://image.novelai.net` | NovelAI account quota API URL, normally keep default. |
| `MOCK_WHEN_NO_ACCOUNT` | `true` | 没有账号时是否返回 mock 预览图。生产环境建议 `false`。 |
| `DIRECT_GENERATE_TIMEOUT_MS` | `60000` | `/generate` 图片 URL 请求最长等待时间，默认 60 秒。 |
| `OPENAI_CHAT_TIMEOUT_MS` | `600000` | OpenAI Chat Completions 兼容接口最长等待时间，默认 10 分钟。 |
| `ACCOUNT_INFLIGHT_TIMEOUT_MS` | `600000` | 账号并发占用超时保护，默认 10 分钟。 |

## 本地运行

### 方式一：Docker Compose

```bash
cp .env.example .env
docker compose up -d --build
```

访问：

```text
用户前台：http://localhost:8080/
管理后台：http://localhost:8080/admin
```

停止：

```bash
docker compose down
```

### 方式二：Node.js

需要 Node.js 20 或更高版本。

```bash
npm install
npm start
```

Windows 本地也可以直接运行：

```powershell
.\run-server.cmd
```

## 首次使用流程

1. 打开 `/admin`。
2. 输入 `ADMIN_TOKEN`，默认是 `123456`。
3. 在“NovelAI 账号池”中添加一个或多个 NovelAI Persistent API Token。
4. 在“发放 STA1N 密钥”里生成用户密钥，并设置额度。
5. 打开 `/`，填入 `STA1N-...` 用户密钥，点击“加载密钥”查看可用点数。
6. 填提示词和参数后生成图片。
7. 需要嵌入脚本时，复制前台生成的 HTML 嵌入代码。

## NovelAI 账号池

每个 NovelAI 账号都有自己的并发计数。V5 标准图优先选择仍有免费额度且空闲的账号；免费账号全部忙满或耗尽后，再按剩余 NovelAI 点数从高到低选择。V4.5 标准图仍按当前负载和最近使用时间轮换，2K/4K 会检查账号点数是否足够。

后台支持：

- 添加账号
- 启用/禁用账号
- 批量删除账号
- 导入/导出账号 token
- 查看成功/失败统计
- 最近 1 分钟出图按完成时间统计；出图量和每日请求数排除缓存命中，点数消耗仍保留实际扣费
- 手动刷新、进入后台时等待最新统计；普通自动刷新继续使用 30 秒统计缓存，过期后后台更新
- 重置监控数据
- 每 5 分钟自动刷新点数、会员和 V5 免费额度（单次查询超时 15 秒）

如果所有账号都达到并发上限：

- 网页生成会进入排队状态，并显示排队人数
- `/generate` 图片 URL 请求会挂起等待
- 图片 URL 请求超过 60 秒仍未生成，会返回“服务器繁忙，请稍后再试”的图片

## 尺寸

| 名称 | 分辨率 |
| --- | --- |
| 竖图 | `832 x 1216` |
| 横图 | `1216 x 832` |
| 方图 | `1024 x 1024` |

## 生成接口

### 网页生成步数与计费

网页使用 `POST /api/web/jobs`，任务查询、排队与预览仍复用 `/api/jobs` 的现有接口。服务端按实际步数计算价格，忽略客户端提交的 `cost`；多张图片逐张计费，失败退回该任务已扣的点数。

标准图 1–28 步按 V4.5 `1` 点、V5 `6` 点计费。超过 28 步或像素数超过 `1024 × 1024` 时，站内每点对应官方付费生成的 1 Anlas，不叠加基础费用。前台、URL、原任务 API 与 OpenAI 共用同一份公式：

```text
像素数 = 宽 × 高
基础费用 = ceil(0.000002951823174884865 × 像素数 + 0.0000005753298233447344 × 像素数 × 步数)
V4.5 = max(2, 基础费用)
V5   = max(2, ceil(基础费用 × 1.5))
```

公式于 2026-10-05 对照 [NovelAI 官网计费实现](https://novelai.net/_next/static/chunks/1601-6ba10aad6d763f0c.js) 核对，适用于本项目的单张文生图、SMEA/DYN 关闭参数。V5 必须先算基础费用并向上取整，再乘 1.5 后向上取整。

| 分辨率 | 28 步 V4.5 / V5 | 35 步 V4.5 / V5 | 50 步 V4.5 / V5 |
| --- | --- | --- | --- |
| 标准竖/横图 832 × 1216 | 1 / 6 | 24 / 36 | 33 / 50 |
| 标准方图 1024 × 1024 | 1 / 6 | 25 / 38 | 34 / 51 |
| 2K 竖/横图 1088 × 1600 | 34 / 51 | 41 / 62 | 56 / 84 |
| 2K 方图 1344 × 1344 | 35 / 53 | 42 / 63 | 58 / 87 |
| 4K 竖/横图 1344 × 1984 | 51 / 77 | 62 / 93 | 85 / 128 |
| 4K 方图 1728 × 1728 | 57 / 86 | 69 / 104 | 95 / 143 |

2K/4K 沿用现有尺寸名称和分辨率，不做放大或尺寸调整。按实际像素逐步计算，不再使用 29–35、36–45、46–50 的固定价位。

上述是站内用户密钥扣费；NovelAI 账号余额仍只以官方额度刷新结果为准，本地不扣减。官方 `pst-` 密钥不扣站内额度，会员免费额度由 NovelAI 判断。超过 28 步和高分辨率请求优先分配给有点数且余额较多的账号；上游提示点数不足后，等额度刷新再判断。旧任务失败仍退回原先实际扣除的点数，不按新价重算。

官方密钥的前台按钮和尺寸选项显示「预计 X Anlas」。连接后结合有效 Opus 会员与 V5 免费额度，符合免费条件的标准图显示 `0 Anlas`；其他情况使用官方公式，不套用站内 `1/6` 点优惠。多张图片依次单张生成，按钮显示预计合计；最终消耗以官方实际扣除和余额刷新为准。

URL 和原任务 API 仍最高 28 步，OpenAI 固定 28 步；这些入口的高分辨率价格也按上表更新。

### 图生图与角色参考

先上传图片换图片 ID，出图时只传 ID：

```bash
curl https://your-domain.com/api/inputs \
  -H "Content-Type: application/json" \
  -d '{ "token": "STA1N-xxxxxx", "image": "<PNG 的 base64，可带 data:image/png;base64, 前缀>" }'
```

返回 `{ "id": "<32 位图片 ID>" }`，`token` 也可以填官方 `pst-` 密钥。只收 PNG，最大 8MB；同一张图得到同一个 ID。图片 30 天没被用到会自动删除，过期后出图会提示重新上传。不提供下载。

`POST /api/web/jobs`、`POST /api/jobs` 和 `GET /generate` 都支持下面的参数，OpenAI 兼容接口放在 `nai` 对象里传（列表参数可传数组，也可用逗号分隔，按位置对应 `ref`）：

| 参数 | 说明 |
| --- | --- |
| `image` | 图生图底图 ID |
| `strength` | 图生图重绘强度，默认 `0.7`，范围 0.01–0.99 |
| `noise` | 图生图噪声，默认 `0`，范围 0–0.99 |
| `ref` | 角色参考图 ID，最多 4 张（站内限制），仅 V4.5 / V5 |
| `ref_type` | `character`（默认）、`style`、`character_style`、`costume`（仅 V5） |
| `ref_strength` | 参考强度，默认 `1`；V4.5 范围 0–1，V5 范围 -5–5 |
| `ref_fidelity` | 保真度，默认 `1`，范围 0–1，仅 V4.5 |
| `ref_outfit` | 保持同一套服装，`1`/`true` 为开，仅 V5 的 `character`、`character_style`；不传时 `character_style` 默认开、`character` 默认关 |

计费：按公式计价的图生图在取整前再乘强度，即 V4.5 = `max(2, ceil(基础费用 × 强度))`，V5 = `max(2, ceil(基础费用 × 1.5 × 强度))`；站内标准图仍是 1/6 点。每张参考图每出一张图另加 5 点，官方密钥同样按 5 Anlas 预计。底图尺寸可以和出图尺寸不同（网页会先裁成出图尺寸）；参考图要由调用方自己处理成官方尺寸（网页会自动处理）。

### 图片直链

```text
GET /generate?token=STA1N-xxx&tag=1girl&model=nai-diffusion-4-5-full&size=竖图&steps=28&scale=6&cfg=0&sampler=k_dpmpp_2m_sde&negative=bad anatomy&nocache=0&noise_schedule=karras
```

常用参数：

| 参数 | 说明 |
| --- | --- |
| `token` | 用户密钥，必须是后台生成的 `STA1N-...` |
| `tag` | 用户提示词 |
| `model` | `nai-diffusion-4-5-full`（默认，1 点）或 `nai-diffusion-5-full`（8 点） |
| `artist` | 质量前缀或画师前缀 |
| `size` | `竖图`、`横图`、`方图` |
| `steps` | 生成步数。图片 URL 请求最高按 28 路由。 |
| `scale` | Prompt guidance scale |
| `cfg` | NovelAI rescale/cfg 相关参数 |
| `sampler` | 采样器 |
| `negative` | 负面提示词 |
| `nocache` | `0` 命中缓存，`1` 强制重画 |
| `noise_schedule` | 噪声调度，例如 `karras` |

### 嵌入 HTML 示例

```html
<div style="width: auto; height: auto; max-width: 100%; border: 8px solid transparent; background-image: linear-gradient(45deg, #FFC9D9, #CCE5FF); position: relative; border-radius: 16px; overflow: hidden; display: flex; justify-content: center; align-items: center; animation: gradientBG 3s ease infinite; box-shadow: 0 4px 15px rgba(204,229,255,0.3);"><div style="background: rgba(255,255,255,0.85); backdrop-filter: blur(5px); width: 100%; height: 100%; position: absolute; top: 0; left: 0;"></div><img src="https://your-domain.com/generate?tag=$1&token=STA1N-xxxxxx&model=nai-diffusion-4-5-full&artist=artist:ningen_mame,, noyu_(noyu23386566),, toosaka asagi,, location,\n20::best quality, absurdres, very aesthetic, detailed, masterpiece::,:,, very aesthetic, masterpiece, no text,&size=竖图&steps=28&scale=6&cfg=0&sampler=k_dpmpp_2m_sde&negative={{{{bad anatomy}}}},{bad feet},bad hands,{{{bad proportions}}},{blurry},cloned face,cropped,{{{deformed}}},{{{disfigured}}},error,{{{extra arms}}},{extra digit},{{{extra legs}}},extra limbs,{{extra limbs}},{fewer digits},{{{fused fingers}}},gross proportions,jpeg artifacts,{{{{long neck}}}},low quality,{malformed limbs},{{missing arms}},{missing fingers},{{missing legs}},mutated hands,{{{mutation}}},normal quality,poorly drawn face,poorly drawn hands,signature,text,{{too many fingers}},{{{ugly}}},username,watermark,worst quality&nocache=0&noise_schedule=karras" alt="生成图片" style="max-width: 100%; height: auto; width: auto; display: block; object-fit: contain; transition: transform 0.3s ease; position: relative; z-index: 1;"></div><style>@keyframes gradientBG {0% {background-image: linear-gradient(45deg, #FFC9D9, #CCE5FF);}50% {background-image: linear-gradient(225deg, #FFC9D9, #CCE5FF);}100% {background-image: linear-gradient(45deg, #FFC9D9, #CCE5FF);}}</style>
```

把 `https://your-domain.com` 换成你的域名，把 `STA1N-xxxxxx` 换成用户密钥即可。

### OpenAI Chat Completions 兼容

模型列表：

```text
GET /v1/models
```

请求头使用后台生成的用户密钥：

```text
Authorization: Bearer STA1N-xxxxxx
Content-Type: application/json
```

模型 ID 使用分辨率前缀、固定模型和采样器后缀，例如：

```text
[2K]nai-diffusion-4-5-full:k_dpmpp_2m_sde
[2K]nai-diffusion-5-full:k_dpmpp_2m_sde
[4K]nai-diffusion-4-5-full:k_dpmpp_2m_sde
[4K]nai-diffusion-5-full:k_dpmpp_2m_sde
```

OpenAI 兼容接口可用以下两档高分辨率（固定 28 步，计费不随网页步数设置变化）：

| 模型 | 前缀 | 扣费 | 竖图 | 横图 | 方图 |
| --- | --- | ---: | --- | --- | --- |
| V4.5 Full | 无前缀 | `1` 点 | `832 x 1216` | `1216 x 832` | `1024 x 1024` |
| V5 Full | 无前缀 | `6` 点 | `832 x 1216` | `1216 x 832` | `1024 x 1024` |
| V4.5 Full | `[2K]` | 竖/横 `34`，方 `35` 点 | `1088 x 1600` | `1600 x 1088` | `1344 x 1344` |
| V5 Full | `[2K]` | 竖/横 `51`，方 `53` 点 | `1088 x 1600` | `1600 x 1088` | `1344 x 1344` |
| V4.5 Full | `[4K]` | 竖/横 `51`，方 `57` 点 | `1344 x 1984` | `1984 x 1344` | `1728 x 1728` |
| V5 Full | `[4K]` | 竖/横 `77`，方 `86` 点 | `1344 x 1984` | `1984 x 1344` | `1728 x 1728` |

`/v1/models` 的 `cost` 表示 28 步竖/横图价格；高分辨率模型同时返回 `cost_by_size`，列出竖图、横图、方图各自的点数。

非流式示例：

```bash
curl https://your-domain.com/v1/chat/completions \
  -H "Authorization: Bearer STA1N-xxxxxx" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "[2K]nai-diffusion-4-5-full:k_dpmpp_2m_sde",
    "messages": [
      {
        "role": "user",
        "content": "提示词:1girl, silver hair\n画师串:ningen_mame,, noyu_(noyu23386566),,\n尺寸:竖图\n提示词引导值:6\n缩放引导值:0\n负面提示词:bad anatomy, bad hands, text, watermark, worst quality"
      }
    ]
  }'
```

流式请求加上 `"stream": true`。服务会按 OpenAI SSE 格式输出文本进度，例如“排队中”“已路由账号 #1，正在生成”，完成后返回一段 Markdown 图片链接。

OpenAI 兼容接口会严格校验最后一条 `user` 消息。必须按下面字段格式填写，缺字段或只写普通文本会返回 `400`：“请求格式错误，请参考群内使用指南”。其中 `画师串` 和 `负面提示词` 可以留空，但字段行仍要保留；`负面提示词` 留空时会自动使用网站默认负面提示词。步数由后端固定为 `28`，请求里即使出现步数字段也不会改变实际步数。

支持的中文字段：

| 字段 | 映射参数 |
| --- | --- |
| `提示词` | `tag` |
| `画师串` | `artist` |
| `尺寸` | `size` |
| `提示词引导值` | `scale` |
| `缩放引导值` | `cfg` |
| `负面提示词` | `negative` |
| `采样器` | `sampler` |

也可以在 JSON 里传 `nai` 对象覆盖参数：

```json
{
  "model": "[2K]nai-diffusion-4-5-full:k_dpmpp_2m_sde",
  "messages": [{ "role": "user", "content": "提示词:1girl\n负面提示词:bad anatomy, bad hands, text, watermark" }],
  "nai": {
    "size": "竖图",
    "scale": 6,
    "cfg": 0,
    "negative": "bad anatomy, bad hands, text, watermark"
  }
}
```

## 管理 API

所有管理接口都需要请求头：

```text
x-admin-token: ADMIN_TOKEN
```

常用接口：

```text
GET    /api/health
GET    /api/settings
PUT    /api/settings
GET    /api/admin/summary
POST   /api/admin/users
PATCH  /api/admin/users
DELETE /api/admin/users
POST   /api/admin/accounts
PATCH  /api/admin/accounts/:id
DELETE /api/admin/accounts
POST   /api/admin/accounts/reset-stats
GET    /api/admin/accounts/export
POST   /api/admin/accounts/import
GET    /api/admin/images
DELETE /api/admin/images
GET    /api/admin/export
POST   /api/admin/import
POST   /api/jobs
GET    /api/jobs/:id
```

### 任务进度兼容说明

`GET /api/jobs/{任务ID}?token={生图密钥}` 的路径、鉴权和原有返回字段保持不变。

- `queuePosition / queuedCount` 表示递增的排队进展，例如 `1/300 → 2/300`，不是当前排位或生成百分比。分母在入队时确定，后来加入的任务不会把它变大。
- 数字按真实队列更新，不播放模拟进度动画；等待账号时不会提前显示 `300/300`，真正进入 `running` 才到满值。无需排长队的 `1/1` 仍须检查 `status`。
- `generationProgress.percent` 是上游生成进度。即使达到 100%，也只在 `status === 'done'` 时读取 `imageUrl`；`failed` 才代表任务失败。
- 同一任务建议串行轮询，上一条请求结束后再发下一条，避免较旧的响应覆盖较新的状态。

## 数据存储

Nai2API 使用 SQLite 元数据 + 图片文件的方式存储，默认路径：

```text
/data/library.sqlite
/data/images/
/data/inputs/
```

`library.sqlite` 包含：

- 系统设置
- 用户密钥和余额
- 卡密
- NovelAI 账号池
- 最近任务
- 图片缓存元数据
- 操作流水

真实图片文件存放在 `/data/images/`。图生图底图和角色参考图存放在 `/data/inputs/`，30 天没用过的会自动清理。旧版本的 `/data/library.json` 会在第一次启动时自动导入到 `/data/library.sqlite`；迁移成功后，旧的 `library.json` / `library.json.bak` 会被删除来腾出空间。

SQLite 会按记录写入数据，不再每次改余额、任务或图片缓存时重写整个 `library.json`，高并发生成时更稳。数据库内部会把用户、账号、任务、图片、流水等拆到独立表里；图片缓存列表会直接用 SQLite 分页和筛选，不再扫描全部图片记录。

启动时会打印带 `[runtime]` 前缀的关键日志，包括 SQLite 打开、建表、旧 JSON 读取、迁移写入、旧 JSON 删除、旧版 SQLite 泛用表升级等耗时；后台总览和图片分页如果超过 500ms，也会打印慢日志，方便定位卡点。

Docker Compose 已经挂载：

```yaml
volumes:
  - ./data:/data
```

所以本地重建容器不会丢失数据。

## 数据迁移包

后台“一键打包导出”用于迁移配置，不用于备份图片缓存。

迁移包包含：

- 系统设置
- 卡密
- 用户密钥和余额
- NovelAI 账号池

迁移包不包含：

- 最近任务记录
- 图片缓存
- 操作流水

如果你要完整备份图片缓存，需要直接备份整个 `/data` 目录，或者在服务器层面对 `/data` Volume 做备份。

## 部署到 Zeabur

Zeabur 官方文档说明：GitHub 集成可以直接从 GitHub 部署代码，并且 push 后会自动重新部署；项目根目录存在 `Dockerfile` 时，Zeabur 会按 Dockerfile 构建；环境变量在服务的 Variables 页面设置；需要持久化数据时，在服务的 Volumes 页面挂载目录。

### 1. 准备仓库

把本项目推送到 GitHub。仓库根目录需要包含：

```text
Dockerfile
package.json
server/
public/
```

`data/` 可以保留空目录，也可以不上传真实生产数据。不要把你的 NovelAI token 或 `.env` 提交到 GitHub。

Docker 镜像不会复制本地 `data/` 目录。Zeabur 构建阶段只需要代码，运行阶段再把 Volume 挂载到 `/data`。

### 2. 创建 Zeabur 服务

1. 登录 Zeabur。
2. 创建 Project。
3. 添加 Service。
4. 选择 GitHub。
5. 授权并选择你的 Nai2API 仓库。
6. Zeabur 检测到 `Dockerfile` 后会用 Dockerfile 构建。
7. 等待构建完成。

### 3. 配置环境变量

进入服务的 Variables 页面，添加：

```env
ADMIN_TOKEN=换成强密码
DATA_DIR=/data
HOST=0.0.0.0
NOVELAI_API_URL=https://image.novelai.net
NOVELAI_ACCOUNT_API_URL=https://image.novelai.net
MOCK_WHEN_NO_ACCOUNT=false
DIRECT_GENERATE_TIMEOUT_MS=60000
```

`PORT` 通常不需要手动设置，Zeabur 会为服务注入端口变量；本项目 Dockerfile 默认暴露 `8080`。

### 4. 挂载持久化 Volume

进入服务的 Volumes 页面：

```text
Volume ID: data
Mount Directory: /data
```

这一步很重要。Nai2API 的数据库文件在 `/data/library.sqlite`，图片缓存文件在 `/data/images/`，不挂载 Volume 的话，服务重启或重新部署后数据可能回到初始状态。

注意：Zeabur 官方文档提示，挂载 Volume 后服务会变成有状态服务，重启时不能使用零停机切换，会有短暂中断；另外，挂载时目标目录会被清空，所以如果里面已有重要数据，需要先导出或备份。

### 5. 绑定域名

在 Zeabur 服务的 Domains / Networking 页面添加域名。拿到域名后：

```text
用户前台：https://你的域名/
管理后台：https://你的域名/admin
图片接口：https://你的域名/generate
```

如果你在前台复制嵌入代码，记得确认生成 URL 使用的是公网域名，而不是 `localhost:8080`。

### 6. 迁移本地数据到 Zeabur

推荐方式：

1. 本地打开 `/admin`。
2. 点击“一键打包导出”。
3. Zeabur 部署完成后，打开线上 `/admin`。
4. 在数据迁移区域导入这个 JSON。

这种方式会迁移密钥、余额、卡密、账号池和设置，但不会迁移图片缓存。

如果你确实要迁移图片缓存：

1. 停止本地服务，确保 `data/` 不再写入。
2. 备份本地整个 `data/` 目录。
3. 通过 Zeabur 文件管理或其他服务器文件方式上传到 `/data/library.sqlite` 和 `/data/images/`。如果你手里是旧版 `/data/library.json`，也可以上传它，服务第一次启动会自动导入。
4. 重启服务。

### 7. 上线后检查

打开：

```text
https://你的域名/api/health
```

正常会返回类似：

```json
{
  "ok": true,
  "service": "Nai2API",
  "users": 0,
  "enabledAccounts": 0,
  "cards": 0,
  "adminConfigured": true
}
```

然后进入 `/admin` 添加 NovelAI 账号，生成 `STA1N-...` 用户密钥，再到前台测试生成。

## 安全建议

- 生产环境一定要修改 `ADMIN_TOKEN`。
- 不要把 `.env`、`data/library.sqlite`、`data/library.json`、NovelAI token 提交到公开仓库。
- Zeabur 上把敏感配置放在 Variables，不写进代码。
- 定期导出迁移包，或备份整个 `/data` 目录。
- `MOCK_WHEN_NO_ACCOUNT=false`，避免线上没有账号时仍返回 mock 图。

## Zeabur 参考文档

- Dockerfile 部署：https://zeabur.com/docs/zh-CN/deploy/methods/dockerfile
- GitHub 集成：https://zeabur.com/docs/en-US/deploy/methods/github-integration
- 环境变量：https://zeabur.com/docs/en-US/deploy/config/environment-variables
- Volumes 持久化：https://zeabur.com/docs/en-US/data-management/volumes
