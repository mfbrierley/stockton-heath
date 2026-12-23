import * as Updates from "expo-updates";
import { dateKey } from "./whatsOn";

// What's on is being previewed, not released. The tab only shows in
// development and in the test copy: a TestFlight build on the `preview`
// update channel (`npm run test-copy`, see PROJECT_CONTEXT.md). Every copy
// of the app from the App Store or Google Play is on `production`, so
// residents never see it, even once this code goes out in an update.
//
// To launch it, make `whatsOnVisible` return true and move the events in
// `whatsOnEvents.ts` to the backend.
export const whatsOnVisible = (): boolean =>
  __DEV__ || (Boolean(Updates.channel) && Updates.channel !== "production");

// Until it launches in January the preview shows the list as it will look on
// its first day, so it isn't judged on the quiet week after Christmas. After
// that date it uses the real one.
export const WHATS_ON_PREVIEW_DAY = "2027-01-04";

export const whatsOnToday = (): string => {
  const real = dateKey(new Date());
  return real < WHATS_ON_PREVIEW_DAY ? WHATS_ON_PREVIEW_DAY : real;
};

/** True while the preview is showing a later day than today. */
export const whatsOnShowsLaterDay = (): boolean =>
  dateKey(new Date()) < WHATS_ON_PREVIEW_DAY;
