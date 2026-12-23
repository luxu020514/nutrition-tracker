# 营养记录后端内测部署（Oracle Always Free）

状态：**尚未部署**。lu 已拍板内测先用 Oracle、邮箱 + 邀请码、免费（2026-12-23）。
Always Free 实例是否已创建未知——先由 lu 确认；没有实例时按下面第 1 步创建
（Always Free 规格内不升级不扣费，不要开通付费升级）。

## 1. 创建实例（lu 操作，控制台）

- 区域：现有账号 us-sanjose-1。镜像选 Ubuntu 24.04（或 Oracle Linux）。
- 规格：Ampere A1，**2 OCPU / 12GB**（Always Free 上限口径，不要超规格、不要升级付费）。
- 保存 SSH 私钥；安全列表只放行 22（SSH，建议限自己 IP）、80、443。
- 注意：试用约至 2027-01-19；Always Free 实例 7 天低利用率可能被回收，内测期间留意。
- 域名：HTTPS 需要域名指向实例公网 IP。没有域名时先不要把明文 HTTP 地址发给用户用
  （密码与记录会明文传输）；可用免费子域名服务或等正式域名备案后一起配。

## 2. 服务器上部署（脚本）

把仓库 `backend/` 目录传到服务器后执行（脚本只装系统包、建用户与 systemd 服务，
不写任何密钥）：

```bash
sudo bash deploy-oracle.sh
```

脚本会：安装 python3 与 Caddy、创建 `nutrition` 系统用户、把 `server.py` 放到
`/opt/nutrition-backend/`、安装 systemd 服务 `nutrition-backend`（只监听
127.0.0.1:8765）、生成环境文件模板 `/etc/nutrition-backend.env`（权限 600）。

## 3. 配置环境变量（lu 填写，不入库）

编辑 `/etc/nutrition-backend.env`，填真实值后 `sudo systemctl restart nutrition-backend`：

```ini
# 邀请码：优先填哈希（echo -n '你的邀请码' | sha256sum），多个逗号分隔
INVITE_CODE_HASHES=
INVITE_MAX_USES=1
# 邮箱验证码发信（SMTP 服务商处申请，密码只放这里）
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASSWORD=
SMTP_FROM=
SMTP_TLS=1
# 生产禁止开启 ALLOW_DEV_CODE
```

邀请码明文只通过私下渠道发给内测用户，不要写进仓库、Release 或公开页面。

## 4. HTTPS 反向代理

编辑 `/etc/caddy/Caddyfile`（脚本已放模板），把域名换成你的域名后
`sudo systemctl restart caddy`。Caddy 自动申请 Let's Encrypt 证书，
把 `https://你的域名` 反代到 `127.0.0.1:8765`。

## 5. 验证

```bash
curl https://你的域名/health
# 期望 {"ok": true, "service": "nutrition-backend", "version": "0.2.0", "inviteRequired": true}
```

然后在 App 设置页「账号同步」填后端地址 `https://你的域名`，
用邀请码注册、收邮箱验证码、登录，双设备各记一条验证互相同步。

## 6. 备份与运维

- 数据库 `/var/lib/nutrition-backend/nutrition.db`，定期备份（cron 拷贝到异地）。
- 日志 `journalctl -u nutrition-backend`，服务本身不记录请求内容与令牌。
- 更新后端：替换 `/opt/nutrition-backend/server.py` 后重启服务即可，SQLite 表结构自动兼容。
- 正式上架前：迁境内服务器 + APP 备案 + 更新隐私政策（内测期数据在境外须明示）。
