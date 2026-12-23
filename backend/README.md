# 营养记录统一后端（内测）

Python 标准库 + SQLite，零第三方依赖。lu 已拍板：内测部署 Oracle Always Free、
邮箱 + 邀请码注册、免费（2026-12-23）。**尚未部署**，部署步骤见
[DEPLOY-ORACLE.md](DEPLOY-ORACLE.md)；Always Free 实例是否已创建待 lu 确认。

## 本地运行与测试

```bash
ALLOW_DEV_CODE=1 python3 backend/server.py --host 127.0.0.1 --port 8765 --db /tmp/nutrition.db
python3 backend/test_backend.py   # 两轮：邀请码/邮箱验证/限流/登录退出/同步/墓碑/注销
```

`ALLOW_DEV_CODE=1` 仅本地测试：注册返回 `devCode` 且视为邮箱已验证。生产禁止开启。

## 配置（环境变量，密钥不入库）

| 变量 | 说明 |
|---|---|
| `INVITE_CODE_HASHES` | 邀请码 SHA-256，逗号分隔（优先用哈希；`echo -n '码' \| sha256sum`） |
| `INVITE_CODES` | 邀请码明文，逗号分隔（仅服务器环境变量，二选一） |
| `INVITE_MAX_USES` | 每码最多使用次数，默认 1，0 为不限 |
| `SMTP_HOST/PORT/USER/PASSWORD/FROM/TLS` | 邮箱验证码发信；未配置则验证码无法送达 |
| `AUTH_RATE_LIMIT` | 每 IP 每 10 分钟认证请求上限，默认 30 |
| `SYNC_RATE_LIMIT` | 每 IP 每分钟同步请求上限，默认 120 |

未配置邀请码时开放注册。生产必须置于 HTTPS 反向代理之后（见部署文档 Caddy 配置）。

## 接口

- `GET /health` → `{ok, service, version, inviteRequired}`
- `POST /v1/auth/register` `{email,password,inviteCode}` → 201，发送 6 位邮箱验证码
- `POST /v1/auth/verify-email` `{email,code}`
- `POST /v1/auth/resend-code` `{email}`（不泄露邮箱是否注册）
- `POST /v1/auth/login` `{email,password}` → `{token,expiresIn,email}`（未验证邮箱 403）
- `POST /v1/auth/logout`（Bearer 令牌，撤销会话）
- `GET /v1/me`（Bearer 令牌）
- `GET /v1/sync`（Bearer 令牌）→ `{records,deleted,updatedAt}`
- `POST /v1/sync`（Bearer 令牌）`{records,deleted}` → 合并后全量
- `POST /v1/account/delete`（Bearer 令牌）`{password}` → 删除账号与全部服务端数据

同步沿用 App 现有协议：记录 `id` 去重、`updatedAt` 新者胜、删除墓碑 `{id,at}`，
与 GitHub 私有仓库同步共用同一套合并规则，可并存。密码 PBKDF2-SHA256 加盐哈希，
登录令牌与验证码只存哈希，日志不记录请求内容。
