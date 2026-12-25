// Platform runtime is provided by the sandbox; exported projects use standard Expo locally.
const fs = require('node:fs');
const runtime = '/app/sdk/lib/src/builtin-skills/expo-native-preview/metro-config.cjs';
const config = fs.existsSync(runtime)
  ? require(runtime).createMetroConfig(__dirname)
  : require('expo/metro-config').getDefaultConfig(__dirname);

// expo-sqlite Web 会导入 wa-sqlite.wasm；文件随依赖提供，但默认 assetExts 未包含 wasm。
if (!config.resolver.assetExts.includes('wasm')) config.resolver.assetExts.push('wasm');

module.exports = config;
