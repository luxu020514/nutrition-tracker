#!/bin/bash
# 营养记录后端内测部署脚本（Oracle Always Free / Ubuntu）。
# 只装系统包、建用户与 systemd 服务、放模板；不写任何密钥，不创建付费资源。
# 用法：在服务器上把 backend/ 目录传上来后 sudo bash deploy-oracle.sh
set -euo pipefail
cd "$(dirname "$0")"

if [ "$(id -u)" -ne 0 ]; then echo "请用 sudo 运行"; exit 1; fi

apt-get update
apt-get install -y python3 caddy sqlite3

id nutrition >/dev/null 2>&1 || useradd --system --home /var/lib/nutrition-backend --shell /usr/sbin/nologin nutrition
mkdir -p /opt/nutrition-backend /var/lib/nutrition-backend
cp server.py /opt/nutrition-backend/server.py
chown -R nutrition:nutrition /var/lib/nutrition-backend
chmod 750 /var/lib/nutrition-backend

if [ ! -f /etc/nutrition-backend.env ]; then
  cat > /etc/nutrition-backend.env <<'EOF'
# 营养记录后端环境变量（真实值只填服务器上，不要入库）
INVITE_CODE_HASHES=
INVITE_MAX_USES=1
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASSWORD=
SMTP_FROM=
SMTP_TLS=1
EOF
  chmod 600 /etc/nutrition-backend.env
  echo "已生成 /etc/nutrition-backend.env 模板，请填写邀请码哈希与 SMTP 后重启服务"
fi

cat > /etc/systemd/system/nutrition-backend.service <<'EOF'
[Unit]
Description=Nutrition Tracker backend (beta)
After=network.target

[Service]
User=nutrition
EnvironmentFile=/etc/nutrition-backend.env
ExecStart=/usr/bin/python3 /opt/nutrition-backend/server.py --host 127.0.0.1 --port 8765 --db /var/lib/nutrition-backend/nutrition.db
Restart=on-failure
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ReadWritePaths=/var/lib/nutrition-backend

[Install]
WantedBy=multi-user.target
EOF

if [ ! -f /etc/caddy/Caddyfile ] || ! grep -q nutrition /etc/caddy/Caddyfile; then
  cat >> /etc/caddy/Caddyfile <<'EOF'

# nutrition backend: 把 your-domain.example 换成你的域名后重启 caddy
# your-domain.example {
#     reverse_proxy 127.0.0.1:8765
# }
EOF
  echo "Caddyfile 已追加注释模板，请填域名并取消注释后 systemctl restart caddy"
fi

systemctl daemon-reload
systemctl enable --now nutrition-backend
sleep 1
curl -s http://127.0.0.1:8765/health || true
echo
echo "后端已启动（仅本机 8765）。下一步：填 /etc/nutrition-backend.env、配 Caddy 域名 HTTPS，见 DEPLOY-ORACLE.md"
