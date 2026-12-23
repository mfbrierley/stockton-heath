import type { ConfigContext, ExpoConfig } from "expo/config";

// The app's settings are in app.json. This file changes one thing, and only
// for the What's on test copy (`npm run test-copy`, which sets
// APP_VARIANT=preview): its version is the next one up, 1.0.12 while 1.0.11
// is in the store. App Store Connect won't take another build of a version
// that is already live, and the test copy's updates are matched to it by
// that version (runtimeVersion "appVersion"), so `npm run test-copy:update`
// sets APP_VARIANT too. Every other build and update is unchanged.
const nextVersion = (version: string): string => {
  const parts = version.split(".").map(Number);
  parts[parts.length - 1] += 1;
  return parts.join(".");
};

export default ({ config }: ConfigContext): ExpoConfig => {
  const appConfig = config as ExpoConfig;
  if (process.env.APP_VARIANT !== "preview") return appConfig;
  return { ...appConfig, version: nextVersion(appConfig.version ?? "1.0.0") };
};
