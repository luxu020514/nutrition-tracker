# 营养记录

一个简体中文的安卓营养记录 App：记录餐食、水、咖啡、酒，看每日营养看板。数据保存在本机，离线可用。

- 应用名：营养记录
- 版本：v1.1.0（versionCode 2）
- 包名：`com.luxu.nutrition`
- 最低安卓版本：7.0（API 24）

## 功能

- **记录**：餐食 / 水 / 咖啡 / 酒四类新增、编辑、删除；主要字段（热量、蛋白质、碳水、脂肪、水分、咖啡因、酒精杯数）+ 可展开填写全部 40 项营养（与 Apple 健康营养项对应）。
- **看板**：今日总览、全 40 项当日累计、近 7 天热量/蛋白质趋势、每日记录列表，可按日期翻看。
- **拍照识别**：拍餐食/水/咖啡/酒照片，用你自己的 OpenAI 兼容视觉 API 估算营养并预填表单，核对后保存。Base URL、API Key、模型名在「设置」里填，Key 只保存在本机。没填 Key 时可手动记录。
- **自动同步（GitHub 私有仓库）**：设置页填 GitHub 用户名、私有仓库名、文件路径和你自己的 Token（只存本机），开启后记录新增/编辑/删除自动推送 `records.json` 到私有仓库；启动和手动「立即同步」也会拉取合并。去重按记录 id（无 id 时按日期+时间+名称+类型），`updatedAt` 新者胜，删除用墓碑同步。Muse 侧用 `sync/pull.py` 拉取合并（Token 走环境变量 `GITHUB_TOKEN`）。建议 Fine-grained token 只授权该私有仓库 Contents 读写。
- **导入 / 导出 JSON**：导出全部记录为 JSON 数组；导入支持记录数组，或单条营养 JSON。每条记录可一键复制入账 JSON。

## 安装

到 [Releases](../../releases) 下载 `nutrition-tracker-v1.1.0.apk`，在安卓手机上打开安装。系统若提示未知来源，允许本次安装即可。自签名包，未上架应用商店。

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
./build.sh seed-public.json nutrition-tracker-v1.1.0.apk
```

`build.sh` 第一个参数是初始数据 JSON（公开版为空数组），第二个参数是输出 APK 路径。签名 keystore 默认生成在 `~/workspace/android-toolchain/nutrition.keystore`，可用环境变量 `KEYSTORE` 指定；keystore 不入库。

## 说明

营养数值均为估算约数，不构成医疗建议。拍照识别需联网调用你自己配置的 API，照片会发送到你填写的 API 服务商。
