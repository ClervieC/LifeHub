const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Migrations Drizzle importées comme chaînes.
config.resolver.sourceExts.push('sql');

// Web : expo-sqlite tourne en WebAssembly. On n'utilise que l'API async,
// donc pas besoin d'en-têtes COOP/COEP (SharedArrayBuffer).
if (!config.resolver.assetExts.includes('wasm')) {
  config.resolver.assetExts.push('wasm');
}

module.exports = config;
