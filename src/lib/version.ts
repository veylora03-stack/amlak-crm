// ── Single source of truth for app build info ──
// Previously the version was duplicated: `/api` returned '0.2.1', `/healthz`
// returned '1.1.0', and package.json had '0.2.1'. Consolidate here so every
// endpoint reports the same value.
export const APP_NAME = 'amlak-crm';
export const APP_VERSION = '0.2.1';
export const APP_VERSION_LABEL = '1.1.0'; // feature parity label (v1.1 feature set)
