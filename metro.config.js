const { getDefaultConfig } = require('expo/metro-config');
const { withUniwindConfig } = require('uniwind/metro');

const config = getDefaultConfig(__dirname);

// Reduce concurrent file handles on Windows to prevent EMFILE in metro-cache
config.maxWorkers = 2;

// Exclude build verification caches and non-app folders from Metro's watcher
const extraBlockList = [
  /node_modules[\\/]\.cache[\\/]vg-web-check[\\/].*/,
  /node_modules[\\/]\.cache[\\/]vidyagrid-tests[\\/].*/,
  /[\\/]supabase[\\/].*/,
  /[\\/]docs[\\/].*/,
];
const existingBlockList = config.resolver?.blockList;
config.resolver = {
  ...config.resolver,
  blockList: Array.isArray(existingBlockList)
    ? [...existingBlockList, ...extraBlockList]
    : existingBlockList
    ? [existingBlockList, ...extraBlockList]
    : extraBlockList,
};

module.exports = withUniwindConfig(config, {
  cssEntryFile: './global.css',
  dtsFile: './uniwind-types.d.ts',
});
