# 营养记录统一后端账号同步方案

状态：lu 已拍板**内测先用 Oracle Always Free、邮箱 + 邀请码注册、免费**（2026-12-23）。v1.3.0 已接入账号同步、后端补齐邀请码/邮箱验证/限流并本地测试两遍通过；**尚未部署到 Oracle、未花钱、未提交备案**，部署步骤见 `backend/DEPLOY-ORACLE.md`，Always Free 实例是否已创建待 lu 确认。

核查日期：2026-12-23。联网检索优先使用 Keenable。

## 结论先行（推荐）

**推荐：自建轻量后端（Python 标准库 + SQLite）+ 可迁移部署，分两阶段。**

1. **内测阶段（零新增成本）**：部署到 lu 现有 Oracle Always Free（us-sanjose-1，Ampere A1 2 OCPU / 12GB）。只给少量熟人内测，验证注册、登录、多设备同步。App 内同时保留 GitHub 私有仓库同步，互不破坏。
2. **正式国内上架阶段**：同一套后端代码迁到境内服务器（或腾讯云开发 CloudBase），配合 APP 备案、域名、隐私政策一起走。原因是国内应用商店上架需要 APP 备案，备案接入需要境内云资源与实名域名，境外服务器满足不了这一环。

不推荐把 Supabase 作为正式国内方案：免费额度够用，但其项目域名在国内大陆存在间歇性干扰的公开记录，且数据在境外、备案接入同样不匹配。Altare 只适合当备用/试验，不作主后端。

## 方案对比

| 方案 | 成本 | 国内访问 | 备案/上架 | 隐私与数据位置 | 维护 | 判断 |
|---|---|---|---|---|---|---|
| 自建 Python+SQLite @ Oracle Always Free（现有） | 0 元（已有账号；试用约至 2027-01-19，Always Free 规格内不升级不扣费，低利用率有回收风险需留意） | 境外节点，延迟与稳定性一般，需实测 | 不能作为境内 APP 备案接入资源 | 数据在境外（美国），隐私政策须明示跨境 | 自己维护系统、HTTPS、备份 | **内测推荐** |
| 自建同一代码 @ 境内轻量服务器（正式期） | 服务器+域名年费（待询价，未购买） | 最好 | 可配合 APP 备案与公安联网备案 | 数据在境内 | 自己维护 | **正式推荐** |
| 腾讯云开发 CloudBase（BaaS） | 免费体验版 3,000 资源点/月、单次续期 6 个月；个人版活动价 ¥19.9/月、40,000 资源点/月（2026-12-11 官方文档口径） | 境内，稳 | 境内服务，备案路径清晰 | 数据在境内腾讯云 | 免运维，但绑定平台计费与能力 | 正式期备选，适合不想运维时 |
| Supabase 免费版（BaaS） | 0 元：500MB 数据库、5GB 出站、50,000 MAU；一周无活动暂停、无自动备份；内置邮件仅 2 封/小时，需自配 SMTP | `*.supabase.co` 国内有间歇干扰记录 | 境外服务，不匹配境内备案接入 | 数据在境外 | 免运维 | 不推荐作正式国内后端 |
| Altare 免费服务器 | 0 元：约 4GB 内存、125% CPU、15GB 磁盘、1 个服务器位（官网口径，另有页面写新团队 40GB/2 位，以账号实际为准） | 境外，未实测 | 同境外问题 | 数据在境外 | 平台较新；lu 账号 Discord 未绑定、此前已暂停推进 | 仅备用/试验 |
| 继续 GitHub 私有仓库同步（现状 v1.2.0） | 0 元 | GitHub API 国内可用性一般 | 与上架备案无关 | 数据在用户自己仓库，隐私最好 | 零运维 | 保留为高级选项，不再是唯一同步 |

来源（2026-12-23 经 Keenable 核查）：
- Oracle Always Free：https://oracle.com/cn/cloud/free 、https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm
- Supabase 免费额度汇总：https://fastero.com/blog/supabase-free-tier（2026-12-14 核查口径）；国内干扰记录：https://zh.greatfire.org/domain/supabase.co
- CloudBase 计费：https://cloud.tencent.com/document/product/876/127357 、https://tcb.cloud.tencent.com/pricing
- Altare 免费额度：https://altare.gg/en/help/getting-started/free-package
- APP 备案：https://support.huaweicloud.com/icp_faq/icp_05_0253.html 、https://help.aliyun.com/zh/icp-filing/basic-icp-service/getting-started/quick-sta-rt-for-icp-filing-for-personal-app
- 短信价格：https://help.aliyun.com/zh/sms/product-overview/billing-of-messages-sent-to-chinese-mainland 、https://cloud.tencent.com/document/product/382/8414

## 账号注册方式

**推荐：邮箱 + 密码 + 邮箱验证，内测期加邀请码。**

- 邮箱验证成本接近 0：需要一个发信域名与 SMTP（正式期随备案域名一起配）。注意 Supabase 等平台内置邮件限流，自建后端也要自配 SMTP 才能稳定发验证邮件。
- 手机号短信验证码暂不做：国内验证码短信约 ¥0.041–0.050/条（阿里云/腾讯云 2026 年口径），还要申请签名与模板审核，个人主体受限；被刷短信还会产生费用与风险。等用户量上来、且决定收费或实名时再评估。
- 密码只存加盐哈希（骨架已用 PBKDF2-SHA256、210,000 轮）；登录令牌只存哈希，30 天过期。
- 内测邀请码可防陌生人注册刷接口；正式开放后可关闭。

## 数据模型

```text
users(id, email UNIQUE, salt, password_hash, email_verified, created_at)
sessions(token_hash PK, user_id, expires_at)
records(user_id, record_id, payload JSON, updated_at, deleted_at, server_seq)
  UNIQUE(user_id, record_id)
```

- `payload` 直接存现有记录对象（type/name/date/time/nutrients/updatedAt），与 v1.2.0 导入导出、GitHub `records.json` 完全兼容，迁移零转换。
- 营养记录量级很小（每人每天几条），SQLite 足够；用户量到万级或要多实例时再迁 PostgreSQL，接口不变。

## 同步协议（沿用现有）

- `POST /v1/auth/register`、`POST /v1/auth/login` → Bearer token。
- `POST /v1/sync` 上传 `{records, deleted}`，服务端按 `id` 去重、`updatedAt` 新者胜、墓碑 `{id, at}` 删除，返回合并后全量；`GET /v1/sync` 拉取全量。
- 与现有 GitHub 同步同一套合并规则，App 端只需换传输层；两种同步可并存，用户二选一，避免双写冲突（同一设备同一时间只启用一种自动同步）。
- 后续优化（不在骨架内）：增量同步游标 `server_seq`、分页、设备 ID、冲突日志。墓碑建议保留 180 天后清理。

## 隐私政策要点（正式版须写入）

- 收集范围最小化：邮箱、密码哈希、营养记录；**不上传餐食照片**（拍照识别仍走用户自填 API，照片不进统一后端）。
- 健康相关数据按敏感个人信息对待：单独同意、明示用途（仅同步与看板）、不用于广告与画像、不出售。
- 数据位置明示：内测期若用 Oracle（美国）必须明示跨境存储并取得同意；正式期迁境内后更新政策。
- 用户权利：导出全部数据、删除单条、注销账号并删除服务端数据（骨架下一步补注销接口）。
- 安全：全程 HTTPS、密码/令牌哈希存储、接口限流、日志脱敏（不记记录内容与令牌）、数据库定期备份与恢复演练。
- 第三方清单：服务器/云厂商、邮件服务商；无统计 SDK 时明示无。

## 已落地的第一步（本地）

- `backend/server.py`：Python 标准库 + SQLite 零依赖后端，注册/登录/同步接口、密码与令牌哈希、墓碑合并。
- `backend/test_backend.py`：本地起服务跑两轮，覆盖注册、重复注册拒绝、登录、同步写入、旧版本不覆盖、墓碑删除、墓碑后旧记录不复活、未登录拒绝。2026-12-23 实测两轮 PASS。
- `backend/README.md`：本地运行与接口说明。`ALLOW_DEV_CODE=1` 仅本地测试跳过邮箱验证，生产禁用。
- App 设置页已预留「账号同步（下一版预留）」入口（禁用占位，不发送数据），GitHub 同步保留不变。未构建、未发布新 APK。

## 需要 lu 拍板

1. **服务器放哪**：内测先用现有 Oracle（零成本、数据在美国、需明示跨境），还是直接等境内服务器+备案一步到位？
2. **注册方式**：邮箱+密码+邀请码（推荐、近零成本），还是要手机号短信（约 5 分钱/条+签名模板审核）？
3. **是否收费**：免费（靠免费额度/自有服务器）、还是后续做付费版覆盖服务器与短信成本？收费会牵动支付、发票与商店内购规则。
4. 正式期运维方式：自建迁境内（自己维护）还是 CloudBase 个人版 ¥19.9/月免运维？

已拍板并完成 App 接入与 v1.3.0 打包；下一步：lu 确认/创建 Oracle Always Free 实例后按 `backend/DEPLOY-ORACLE.md` 部署（HTTPS+域名），公布后端地址与邀请码，真机双设备实测。
