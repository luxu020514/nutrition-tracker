# 营养记录

一个简体中文的安卓营养记录 App：记录餐食、水、咖啡、酒，看每日营养看板。数据保存在本机，离线可用。

- 应用名：营养记录
- 版本：v2.6.0（versionCode 22）
- 包名：`com.luxu.nutrition`
- 最低安卓版本：7.0（API 24）

## 功能

- **记录**：餐食 / 水 / 咖啡 / 酒四类新增、编辑、删除；主要字段（热量、蛋白质、碳水、脂肪、水分、咖啡因、酒精杯数）+ 可展开填写全部 40 项营养（与 Apple 健康营养项对应）。
- **看板**：今日总览、全 40 项当日累计、近 7 天热量/蛋白质趋势、每日记录列表，可按日期翻看。
- **历史搜索与复制昨天（v2.3.0）**：看板按名称搜索以前记过的餐食、水、咖啡、酒（最近 20 条），点「再记一遍」复制到看板所选日期并保留原时间；「复制昨天」列出前一天全部记录、默认全选可取消勾选，一键复制到所选日期，解决每天重复录入。
- **套餐模板（v2.4.0）**：看板勾选所选日期的几条常吃记录起名存成套餐（同名保存自动更新），卡片显示项数与合计热量/蛋白质/水，点「一键记套餐」整组记到所选日期（当前时间）；套餐随现有同步一起同步，模板本身不计入累计，删除模板不影响已记记录。
- **月报与 CSV 导出（v2.5.0）**：看板按所选日期所在月份汇总记录天数、条数、日均（按记录天数）热量/蛋白质/水、月总计与本月体重变化；可导出本月或全部记录为 CSV（日期/时间/类型/名称/体重/体脂 + 全部 40 项营养，中文表头带单位，Excel/WPS 不乱码），经系统分享保存或发送，设置 → 数据导入导出也可导出全部；收藏与套餐模板不导出，本机生成不上传。
- **常用收藏**：当日记录点「☆ 收藏」把常吃常喝的存进看板「常用收藏」卡片，点「再记一遍」按所选日期和当前时间一键生成新记录；同名同类型重复收藏自动更新，收藏可删除且随现有同步一起同步，不计入当日累计。
- **体重趋势**：看板记录体重（千克）与可选体脂率，同日重复记录自动更新；近 30 天趋势折线图、近 30 天变化、目标体重（本机保存）与距目标差值，翻看历史日期按所选日期计算。体重随现有同步一起同步，不计入营养累计。
- **每日目标**：设置页可设热量（千卡）、蛋白质（克）、水（毫升）三项每日目标（留空或填 0 不设），看板显示当日进度（已摄入 / 目标、百分比、进度条），超目标标红并提示超出量，未设目标不显示。目标只存本机，不参与同步。
- **拍照识别**：拍餐食/水/咖啡/酒照片，用你自己的 OpenAI 兼容视觉 API 估算营养并预填表单，核对后保存。Base URL、API Key 在「设置 → AI 识别」里填，点「测试连接并获取模型」验证接口并拉取模型下拉（默认选第一个，可改选，保存后使用选中的模型），Key 只保存在本机；测试连接与拍照识别在安卓 App 内走原生 HTTP 请求，不受 WebView 跨域（CORS）限制。没填 Key 时可手动记录。
- **自动同步（GitHub 私有仓库）**：设置页填 GitHub 用户名、私有仓库名、文件路径和你自己的 Token（只存本机），开启后记录新增/编辑/删除自动推送 `records.json` 到私有仓库；启动和手动「立即同步」也会拉取合并。去重按记录 id（无 id 时按日期+时间+名称+类型），`updatedAt` 新者胜，删除用墓碑同步。Muse 侧用 `sync/pull.py` 拉取合并（Token 走环境变量 `GITHUB_TOKEN`）。建议 Fine-grained token 只授权该私有仓库 Contents 读写。
- **账号同步（统一后端，内测）**：设置页填后端地址后可用邮箱 + 邀请码注册、邮箱验证、登录，记录自动同步、多设备互相同步，内测免费。后端地址待内测服务器部署后公布；未填地址不发送数据。与 GitHub 同步可并存、排队执行互不冲突。后端源码与部署文档见 `backend/`。
- **桌面小组件**：长按桌面添加「营养记录」小组件，看今日热量 / 蛋白质 / 水与每日目标进度（百分比+进度条），点开 App；记录变化、改目标、同步后立即刷新，跨天自动清零。
- **喝水 / 记餐提醒**：设置 → 提醒里开启喝水间隔提醒（30 分钟–2 小时、提醒时段可设，夜间不打扰）与早/午/晚记餐提醒，本地通知、点开 App 记录；含通知权限状态、一键授权、系统设置入口与测试提醒，重启后自动恢复。提醒设置只存本机。
- **条形码扫码与本地缓存（v2.6.0）**：快速记录里点「扫条形码」拍食品包装条码（EAN-8 / UPC-A / EAN-13，本机解码、照片不上传），也可手输条码；查过的商品自动存本机缓存（最多最近使用的 200 条），再扫同一条码直接命中预填、不联网秒出；没缓存才联网查询 Open Food Facts 公开食品库。按食用量（克/毫升，默认有每份量时用每份量）换算营养预填表单，核对后保存；包装改版可点「重新联网查询」刷新缓存，联网失败自动改用缓存，查不到转手动填写。设置 → 数据导入导出可查看/清空条码缓存，缓存不含照片与个人记录、不参与同步。
- **周报图**：看板按所选日期往前 7 天汇总记录天数、日均/总计热量、蛋白质、水、每日热量柱状图与体重变化，生成 1080×1350 图片预览并调起系统分享，也可长按保存；本机生成不上传。
- **液态玻璃 UI（v2.0.0）**：渐变背景、毛玻璃半透明卡片、大圆角浮动排布、悬浮胶囊导航，深色模式跟随系统。
- **设置目录**：设置页改为目录式，同步、AI 识别、每日目标、提醒、数据导入导出、关于与更新分项点进去，点「返回设置」回目录，不用长页下滑。
- **检查更新**：设置 → 关于与更新里显示当前版本并可手动检查更新，启动时每天最多静默检查一次；查 GitHub 最新正式 Release，有新版弹窗显示更新说明，可在 App 内下载 APK 并拉起系统安装（首次需授权「安装未知应用」）。
- **导入 / 导出 JSON**：导出全部记录为 JSON 数组；导入支持记录数组，或单条营养 JSON。每条记录可一键复制入账 JSON。

## 安装

到 [Releases](../../releases) 下载 `nutrition-tracker-v2.6.0.apk`，在安卓手机上打开安装。系统若提示未知来源，允许本次安装即可。自签名包，未上架应用商店。

## 给其他用户：开启自己的同步

同步不需要开发者服务器：每位用户用自己的 GitHub 账号和私有仓库同步，数据只进你自己的私有仓库，不会传给开发者或其他用户。不开启同步也能离线使用。

1. **建私有仓库**：打开 [github.com](https://github.com) 登录你自己的账号，点右上角 **+ → New repository**，仓库名建议填 `nutrition-data`，可见性必须选 **Private（私有）**，点 Create repository（不用添加任何文件）。
2. **生成令牌**：点 GitHub 头像 → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**。Repository access 选 **Only select repositories**，只勾刚建的 `nutrition-data`；Permissions 里把 **Contents** 设为 **Read and write**；生成后立刻复制令牌（只显示一次，过期后需重新生成）。
3. **在 App 里填写**：打开营养记录 → 设置 → 同步 → 自动同步，填你的 GitHub 用户名、仓库名 `nutrition-data`、文件路径保持 `records.json`、粘贴刚复制的 Token，勾选「开启自动同步」，点「保存同步设置」，再点「立即同步」验证。之后记录新增/编辑/删除会自动推送，打开 App 会自动拉取合并。
4. **多设备同步**：每台设备都填同一个你自己的仓库和 Token 即可互相同步；同一条记录以更新时间较新者为准，删除也会同步。

注意：不要填别人的仓库或 Token，否则你的记录会写进别人的仓库、别人的记录也会同步到你这里。Token 只保存在你的手机本机，不要发给任何人，也不要提交到任何公开仓库。

## JSON 格式

单条营养 JSON（键名带单位后缀，与 Apple 健康营养项对应，共 40 项）：

```json
{"kcal":500,"protein_g":25,"carbs_g":40,"fat_g":20,"water_ml":350,"caffeine_mg":0,"alcohol_drinks":0}
```

全部键名：`kcal, protein_g, carbs_g, fat_g, saturated_fat_g, monounsaturated_fat_g, polyunsaturated_fat_g, fiber_g, sugar_g, cholesterol_mg, sodium_mg, potassium_mg, water_ml, caffeine_mg, vitamin_a_mcg, vitamin_b6_mg, vitamin_b12_mcg, vitamin_c_mg, vitamin_d_mcg, vitamin_e_mg, vitamin_k_mcg, thiamin_mg, riboflavin_mg, niacin_mg, folate_mcg, biotin_mcg, pantothenic_acid_mg, calcium_mg, iron_mg, phosphorus_mg, iodine_mcg, magnesium_mg, zinc_mg, selenium_mcg, copper_mg, manganese_mg, chromium_mcg, molybdenum_mcg, chloride_mg, alcohol_drinks`

记录数组（导入/导出）每条包含 `type`（meal/water/coffee/alcohol）、`name`、`date`（YYYY-MM-DD）、`time`（HH:MM）、`nutrients`（上面的营养对象）。

## 构建

需要 JDK 17 和 Android SDK（platform 34、build-tools 34.0.0），无需 Gradle：

```bash
export JAVA_HOME=/path/to/jdk17
export ANDROID_HOME=/path/to/android-sdk
./build.sh seed-public.json nutrition-tracker-v2.6.0.apk
```

`build.sh` 第一个参数是初始数据 JSON（公开版为空数组），第二个参数是输出 APK 路径。签名 keystore 默认生成在 `~/workspace/android-toolchain/nutrition.keystore`，可用环境变量 `KEYSTORE` 指定；keystore 不入库。

## 说明

营养数值均为估算约数，不构成医疗建议。拍照识别需联网调用你自己配置的 API，照片会发送到你填写的 API 服务商。
