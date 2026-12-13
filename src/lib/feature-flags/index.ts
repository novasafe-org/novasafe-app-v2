export type { FeatureFlagKey, FeatureFlagsContextValue } from "./types";
export { buildProductionSafeDefaults, isFlagEnabled, FEATURE_FLAG_CATALOG_VERSION } from "./defaults";
export { FeatureFlagsProvider, useFeatureFlag, useFeatureFlags } from "./provider";
export { fetchPlatformFeatureFlagsAction } from "./server-actions";
export { featureFlagBeforeLoad, requireFeatureFlag, resolveFeatureFlagSnapshot } from "./guards";
export {
  DESKTOP_NAV,
  DESKTOP_NAV_PRIMARY,
  DESKTOP_NAV_SYSTEM,
  MOBILE_NAV,
  filterNavByFlags,
  type AppNavItem,
} from "./nav-config";
