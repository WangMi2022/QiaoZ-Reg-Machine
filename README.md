# QiaoZ Reg Machine

QiaoZ Reg Machine 是一个基于 FastAPI、React 和 Electron 的账号注册与资源管理工作台。项目提供统一的 Web 界面，用于组织注册任务、账号资产、邮箱资源、代理资源、短信号码池和相关运行配置。

> 本项目仅用于合法的开发、测试与个人研究场景。使用者必须遵守目标平台服务条款、适用法律以及第三方服务规则。

## 主要功能

- 账号工作台：账号导入、手动新增、批量导出、状态检查和任务日志。
- 注册任务：按平台、身份来源与执行器创建注册任务。
- Plus 工作流：提供 PayPal、GoPay 和 Plus 账号管理相关操作入口。
- 邮箱中台：邮箱分组、裂变邮箱生成、邮箱测活与接码服务配置。
- 资源管理：工作空间 ID、代理池、短信号码黑名单和 BitBrowser Profile 池。
- 配置中心：注册策略、邮箱 Provider、验证码 Provider、短信 Provider 和 ChatGPT 对接配置。
- 多种执行方式：协议模式、后台浏览器自动化和可视浏览器自动化。
- 任务可观测性：任务历史、实时日志、取消控制和运行状态统计。

## 技术栈

| 层级 | 技术 |
| --- | --- |
| 后端 | Python 3.11+、FastAPI、Uvicorn、SQLModel |
| 前端 | React 19、TypeScript、Vite、Tailwind CSS |
| 自动化 | Playwright、Patchright、Camoufox |
| 桌面端 | Electron、electron-builder |
| 数据存储 | SQLite |

## 环境要求

- Python 3.11 或更高版本
- Node.js 18 或更高版本
- npm
- 可选：Docker 与 Docker Compose

部分浏览器自动化能力还需要安装 Chromium 运行时，或配置本地 BitBrowser。

## 本地启动

### Windows PowerShell

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt

Set-Location frontend
npm ci
npm run build
Set-Location ..

python -m uvicorn main:app --host 0.0.0.0 --port 8000
```

### macOS / Linux / WSL

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt

cd frontend
npm ci
npm run build
cd ..

python -m uvicorn main:app --host 0.0.0.0 --port 8000
```

启动完成后访问 [http://localhost:8000](http://localhost:8000)。前端构建产物会由 Vite 写入项目根目录的 `static/`。

安装浏览器运行时：

```bash
python -m playwright install chromium
python -m patchright install chromium
```

## 独立 ChatGPT 登录脚本

项目提供独立的浏览器 OAuth 登录入口：

```bash
python scripts/chatgpt_login.py --email user@example.com
```

该文件不依赖本项目的其他 Python 模块，可以单独复制使用。登录完成后，账号
信息、Token 和 Cookie 默认保存到 Git 已忽略的
`chatgpt_login_result.json`。独立依赖清单位于
`scripts/chatgpt_login.requirements.txt`。常用参数：

```bash
# 优先选择 Google 登录并使用代理
python scripts/chatgpt_login.py \
  --provider google \
  --proxy http://127.0.0.1:7890

# 连接已开启远程调试端口的 Chrome
python scripts/chatgpt_login.py \
  --chrome-cdp-url http://127.0.0.1:9222

# 将完整 JSON 输出到标准输出
python scripts/chatgpt_login.py --output - --quiet

# 登录后必须成功提取 ChatGPT Session
python scripts/chatgpt_login.py --require-session --session-timeout 60
```

账号密码登录、本地 TOTP 与引导改密：

```powershell
$env:CHATGPT_TOTP_SECRET="YOUR_BASE32_SECRET"
python scripts/chatgpt_login.py `
  --totp-secret-env CHATGPT_TOTP_SECRET `
  --guided-password-change `
  --require-session `
  --session-timeout 60
```

密码只在浏览器官方登录页中输入；TOTP 临时码由 `pyotp` 在本地生成。引导改密
模式只输出 Session 验证摘要，不保存原始 Token、Cookie 或密码。

批量账号文件可先进行本地预检。每行格式为
`邮箱|当前密码|TOTP_BASE32密钥`，统一新密码只从环境变量读取：

```powershell
$env:CHATGPT_NEW_PASSWORD="YOUR_NEW_PASSWORD"
python scripts/chatgpt_login.py `
  --accounts-file .\accounts.txt `
  --new-password-env CHATGPT_NEW_PASSWORD `
  --concurrency 4
```

该命令只并发执行本地格式校验与重复账号检查，生成脱敏的
`chatgpt_batch_plan.json`，不会在结果或日志中保存密码和 TOTP 密钥。

结果文件包含完整 `session`、`session_token`、`access_token`、Cookie 与过期时间。
这些内容属于登录凭证，请按敏感数据管理，不要提交到版本库。

## 前端开发模式

先在项目根目录启动后端：

```bash
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

再启动 Vite：

```bash
cd frontend
npm ci
npm run dev
```

开发页面默认位于 [http://localhost:5173](http://localhost:5173)，`/api` 请求会代理到后端 `8000` 端口。

## Docker 启动

```bash
docker compose up -d --build
```

默认端口：

- `8000`：Web UI 与 API
- `6080`：noVNC 浏览器预览
- `8889`：Turnstile Solver

## 配置

复制环境变量模板：

```bash
cp .env.example .env
```

常用配置：

| 变量 | 用途 |
| --- | --- |
| `APP_PASSWORD` | Web UI 与 API 访问密码 |
| `ACCOUNT_MANAGER_DATABASE_URL` | 数据库连接地址 |
| `VNC_PASSWORD` | noVNC 访问密码 |
| `BIT_API_URL` | BitBrowser 本地 API 地址 |
| `BIT_API_TOKEN` | BitBrowser 企业版 API Token |
| `OPAI_HEROSMS_API_KEY` | HeroSMS API Key |

完整配置项与说明请查看 [.env.example](.env.example)。也可以在 Web UI 的“设置”页面维护大部分 Provider 和注册策略。

## 项目结构

```text
.
├── api/                    # FastAPI 路由
├── application/            # 应用服务与任务编排
├── core/                   # 核心模型、注册框架与公共能力
├── domain/                 # 领域对象
├── infrastructure/         # 数据访问与运行时适配
├── platforms/              # 平台插件
├── providers/              # 邮箱、验证码、代理与短信 Provider
├── services/               # 后台任务与 Solver
├── frontend/               # React 前端
├── electron/               # Electron 桌面打包
├── tests/                  # 自动化测试
├── main.py                 # FastAPI 入口
└── docker-compose.yml      # Docker Compose 配置
```

## 测试与构建

```bash
pytest

cd frontend
npm run lint
npm run build
```

## 安全说明

- 不要提交真实账号、密码、Cookie、Token、API Key、代理凭证或短信验证码。
- 不要提交本地数据库、抓包文件、任务日志或账号导出结果。
- 公网部署必须设置 `APP_PASSWORD`，并通过反向代理启用 TLS。
- 发现安全问题时，请使用仓库的 Private vulnerability reporting，不要公开披露凭证或可利用细节。

更多信息请参阅 [SECURITY.md](SECURITY.md)。

## 仓库

[WangMi2022/QiaoZ-Reg-Machine](https://github.com/WangMi2022/QiaoZ-Reg-Machine)

## 许可证

本项目采用 [GNU Affero General Public License v3.0](LICENSE)。分发或部署修改版本时，请遵守 AGPL-3.0 的源代码开放义务。
