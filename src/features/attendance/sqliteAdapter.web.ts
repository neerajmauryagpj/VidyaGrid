// Web fallback: avoids bundling expo-sqlite WASM worker in web/static builds.
// Native Android & iOS use sqliteAdapter.ts backed by expo-sqlite.
export async function getOfflineSqliteDb(): Promise<null> {
  return null;
}
