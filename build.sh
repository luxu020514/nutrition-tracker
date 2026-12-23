#!/bin/bash
# 构建营养记录 APK（无需 Gradle，直接用 Android SDK build-tools）
# 用法: ./build.sh [seed.json] [输出.apk]
# 需要: JDK 17, Android SDK platform 34 + build-tools 34.0.0
# 环境变量: JAVA_HOME, ANDROID_HOME（默认 ~/workspace/android-toolchain 下）
set -e
cd "$(dirname "$0")"
export JAVA_HOME="${JAVA_HOME:-$HOME/workspace/android-toolchain/jdk17}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/workspace/android-toolchain/sdk}"
export PATH="$JAVA_HOME/bin:$PATH"
BT="$ANDROID_HOME/build-tools/34.0.0"
AJAR="$ANDROID_HOME/platforms/android-34/android.jar"
SEED="${1:-seed-public.json}"
OUT="${2:-nutrition.apk}"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

mkdir -p "$WORK/assets" "$WORK/classes" "$WORK/dex" "$WORK/gen"
cp -r app/src/main/assets/* "$WORK/assets/"
# 注入初始数据
python3 - "$SEED" "$WORK/assets/index.html" <<'PY'
import json,sys
seed=open(sys.argv[1],encoding="utf-8").read()
html=open(sys.argv[2],encoding="utf-8").read()
html=html.replace("const seed=window.__SEED__||[];",
  "const seed="+json.dumps(json.loads(seed),ensure_ascii=False)+";")
open(sys.argv[2],"w",encoding="utf-8").write(html)
PY

# 编译资源
"$BT/aapt2" compile --dir app/src/main/res -o "$WORK/res.zip"
"$BT/aapt2" link -o "$WORK/base.apk" -I "$AJAR" --manifest app/src/main/AndroidManifest.xml \
  -A "$WORK/assets" "$WORK/res.zip" --auto-add-overlay --java "$WORK/gen"

# 编译 Java -> dex
find app/src/main/java "$WORK/gen" -name "*.java" > "$WORK/sources.txt"
"$JAVA_HOME/bin/javac" -encoding UTF-8 -source 8 -target 8 -cp "$AJAR" -d "$WORK/classes" @"$WORK/sources.txt"
"$BT/d8" --lib "$AJAR" --output "$WORK/dex" $(find "$WORK/classes" -name "*.class")

# 合并 dex 进 apk
cp "$WORK/base.apk" "$WORK/app.apk"
(cd "$WORK/dex" && zip -q "$WORK/app.apk" classes.dex)

# 签名（自签名，本地 keystore，不入库）
KS="${KEYSTORE:-$HOME/workspace/android-toolchain/nutrition.keystore}"
if [ ! -f "$KS" ]; then
  "$JAVA_HOME/bin/keytool" -genkeypair -keystore "$KS" -alias nutrition \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass android -keypass android -dname "CN=Nutrition Tracker, O=Personal, C=CN"
fi
"$BT/zipalign" -f 4 "$WORK/app.apk" "$WORK/aligned.apk"
"$BT/apksigner" sign --ks "$KS" --ks-pass pass:android --key-pass pass:android \
  --out "$OUT" "$WORK/aligned.apk"
"$BT/apksigner" verify --verbose "$OUT" | head -5
"$BT/aapt" dump badging "$OUT" | head -3
ls -lh "$OUT"
