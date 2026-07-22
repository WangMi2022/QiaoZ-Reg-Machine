# 独立 ChatGPT 登录脚本

该目录中的 `chatgpt_login.py` 是单文件版本，不依赖 QiaoZ Reg Machine 的
其他源码，可复制到任意 Python 项目中使用。

## 安装

```bash
python -m venv .venv
python -m pip install -r chatgpt_login.requirements.txt
python -m playwright install chromium
```

## 使用

```bash
python chatgpt_login.py --email user@example.com
```

可选参数：

```bash
# 优先选择 Google 登录
python chatgpt_login.py --provider google

# 使用代理
python chatgpt_login.py --proxy http://127.0.0.1:7890

# 复用已开启远程调试的 Chrome
python chatgpt_login.py --chrome-cdp-url http://127.0.0.1:9222

# 输出 JSON 到标准输出
python chatgpt_login.py --output - --quiet
```

默认输出 `chatgpt_login_result.json`，其中包含访问凭证和 Cookie，应作为敏感
文件保存。

登录成功后脚本会自动请求 `https://chatgpt.com/api/auth/session`，结果中的关键
字段包括：

- `session`：完整且标准化后的 Session JSON
- `session_token`：NextAuth Session Cookie
- `access_token`：Session 中的访问令牌
- `expires_at`：Session 过期时间
- `cookies` / `cookie_items`：Cookie Header 与结构化 Cookie 列表
- `session_extracted`：是否成功提取 Session

严格要求 Session 时使用：

```bash
python chatgpt_login.py --require-session --session-timeout 60
```

## 账号密码 + 本地 TOTP + 引导改密

密码始终在浏览器登录页中手动输入。TOTP 密钥通过环境变量传入，临时码由
`pyotp` 在本机生成并自动填入，不会发送给第三方取码网站。

PowerShell：

```powershell
$env:CHATGPT_TOTP_SECRET="YOUR_BASE32_SECRET"
python chatgpt_login.py `
  --totp-secret-env CHATGPT_TOTP_SECRET `
  --guided-password-change `
  --require-session `
  --session-timeout 60
```

流程为：账号密码首次登录 → 本地生成并填入 TOTP → 打开官方安全设置手动改密
→ 终端确认 → 清除旧登录态 → 使用新密码重新登录 → 验证新 Session。该模式
输出的 JSON 只包含 Session 是否有效、邮箱、账号 ID 和过期时间，不包含原始
Token、Cookie 或密码。

## 批量账号文件预检

账号文件每行使用以下三个字段，空行和以 `#` 开头的注释行会被忽略：

```text
user@example.com|CURRENT_PASSWORD|TOTP_BASE32_SECRET
```

统一新密码通过环境变量配置，避免出现在命令历史中。`--concurrency` 仅用于
本地解析和格式校验，不会并发提交登录、改密或 Session 请求：

```powershell
$env:CHATGPT_NEW_PASSWORD="YOUR_NEW_PASSWORD"
python chatgpt_login.py `
  --accounts-file .\accounts.txt `
  --new-password-env CHATGPT_NEW_PASSWORD `
  --concurrency 4
```

默认生成 `chatgpt_batch_plan.json`，其中只有记录数、并发配置、脱敏邮箱和
预检状态。当前密码、统一新密码和 TOTP 密钥均不会写入结果或日志。重复邮箱、
字段缺失和无效 Base32 密钥会按行号报告。
