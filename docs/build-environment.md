# 本地编译环境

记录本机构建「有所闻X」实测可用的工具链版本与路径。换机器或重装系统时按此复现；通用构建/签名/CI 流程见 [`android-build.md`](./android-build.md)。

## 实测版本

| 组件 | 版本 | 位置 / 备注 |
|---|---|---|
| Node.js | v22.22.3 | 系统默认 |
| npm | 10.9.8 | 随 Node |
| JDK | 21 | `/usr/lib/jvm/java-21-openjdk-amd64` |
| Android SDK | API 36 / Build Tools 36.0.0 | `/data/android-sdk` |
| Gradle | 8.14.3 | 由 `android/gradle/wrapper/gradle-wrapper.properties` 拉取 |
| Git | 2.34.1 | 系统默认 |

## 构建前设置

SDK 不在默认位置、且 JDK 21 需显式指定，构建 Android 前先导出：

```bash
export ANDROID_HOME=/data/android-sdk
export ANDROID_SDK_ROOT=/data/android-sdk
export JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64
```

不设 `JAVA_HOME` 时系统会用默认 JDK 21，但构建脚本的版本校验仍要求显式指向 21；低于 21 会在 Gradle 配置阶段报 toolchain 错误。

## 依赖来源

- JDK 21 若缺失：`sudo apt-get install -y openjdk-21-jdk-headless`（apt 源可用）。
- Android SDK 使用现成的 `/data/android-sdk`，无需重新安装。
- Gradle 版本由 wrapper 固定，不要手动升级，以免与 Capacitor 插件的 `sourceCompatibility` 不匹配。

## 常用构建命令

```bash
cd /data/repos/newsnook
npm run build                 # Web：字体子集 + tsc + vite build
npm run android:apk:debug:cloud   # Android 轻量版 debug APK
```

产物路径：

- Web：`dist/`，同步到 `android/app/src/main/assets/public/`
- APK：`artifacts/android/newsnook-<版本>-cloud-debug.apk`

release 签名 APK 需要 `.env.android.local` 中的 keystore 配置；本机尚未配置签名材料，发版前需先初始化，见 [`android-build.md`](./android-build.md) 的「初始化」节。

## 已知环境坑

- 本机曾缺 JDK 21，导致 Gradle toolchain 校验失败；安装后解决。
- 系统默认 `java` 指向 JDK 21，但 `/home/wdj/tools/` 下另有较旧 JDK，若误设为 `JAVA_HOME` 会编译失败——始终显式指向 `/usr/lib/jvm/java-21-openjdk-amd64`。
