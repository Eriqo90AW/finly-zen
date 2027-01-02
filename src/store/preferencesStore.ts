import { createStore, reconcile } from "solid-js/store";
import {
  clearLegacyUnscopedPreferenceKeys,
  collectLegacyPreferences,
  fetchUserPreferences,
  initializeAndLoadUserPreferences,
  patchUserPreferences,
  readPendingDailySpendMode,
  readPreferencesCache,
  writePendingDailySpendMode,
  writePreferencesCache,
} from "../data/userPreferencesData";
import {
  createDefaultUserPreferences,
  mergeUiPreferences,
  mergeUiPreferencesPatch,
} from "../lib/preferencesValidation";
import type { UserPreferences, UserPreferencesPatch } from "../types/preferences";

export interface PreferencesStoreState {
  userId: string | null;
  prefs: UserPreferences;
  loading: boolean;
  ready: boolean;
  error: string | null;
  lastSyncedAt: number;
}

const DEFAULT_PREFERENCES_STORE: PreferencesStoreState = {
  userId: null,
  prefs: createDefaultUserPreferences(),
  loading: false,
  ready: false,
  error: null,
  lastSyncedAt: 0,
};

export const [preferencesState, setPreferencesState] =
  createStore<PreferencesStoreState>(DEFAULT_PREFERENCES_STORE);

let activeUserId: string | null = null;
let pendingPatch: UserPreferencesPatch | null = null;
let sessionPatchDuringLoad: UserPreferencesPatch | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let inFlightFlush: Promise<void> | null = null;
let loadSeq = 0;

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error) {
    const msg = (error as { message?: unknown }).message;
    if (typeof msg === "string" && msg.length > 0) return msg;
  }
  return String(error);
}

function applyPatchToPreferences(
  base: UserPreferences,
  patch: UserPreferencesPatch,
): UserPreferences {
  return {
    ...base,
    ...(patch.monthlyLimit !== undefined ? { monthlyLimit: patch.monthlyLimit } : {}),
    ...(patch.userName !== undefined ? { userName: patch.userName } : {}),
    ...(patch.datePeriod !== undefined ? { datePeriod: patch.datePeriod } : {}),
    ...(patch.currencyView !== undefined ? { currencyView: patch.currencyView } : {}),
    ...(patch.activePortfolioId !== undefined
      ? { activePortfolioId: patch.activePortfolioId }
      : {}),
    uiPrefs: mergeUiPreferences(base.uiPrefs, patch.uiPrefs),
  };
}

function resolveDailySpendMode(userId: string, prefs: UserPreferences): UserPreferences {
  const mode = readPendingDailySpendMode(userId);
  if (!mode) return prefs;
  if (mode === prefs.uiPrefs.dailySpendTargetMode) {
    writePendingDailySpendMode(userId);
    return prefs;
  }
  return applyPatchToPreferences(prefs, { uiPrefs: { dailySpendTargetMode: mode } });
}

function mergePreferencePatch(
  a: UserPreferencesPatch | null,
  b: UserPreferencesPatch | null,
): UserPreferencesPatch | null {
  if (!a) return b;
  if (!b) return a;
  const mergedUi = mergeUiPreferencesPatch(a.uiPrefs, b.uiPrefs);
  return {
    ...a,
    ...b,
    ...(mergedUi ? { uiPrefs: mergedUi } : {}),
  };
}

function clearFlushTimer() {
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
}

export async function flushPendingPreferences(): Promise<void> {
  clearFlushTimer();
  if (inFlightFlush) {
    await inFlightFlush;
  }
  if (!activeUserId || !pendingPatch) return;

  const targetUserId = activeUserId;
  const patchToSend = pendingPatch;
  pendingPatch = null;

  let run: Promise<void> | null = null;
  run = (async () => {
    try {
      const serverPrefs = await patchUserPreferences(patchToSend);
      if (activeUserId !== targetUserId) return;

      const confirmed = resolveDailySpendMode(targetUserId, serverPrefs);
      const resolved = pendingPatch
        ? applyPatchToPreferences(confirmed, pendingPatch)
        : confirmed;

      setPreferencesState("prefs", reconcile(resolved));
      setPreferencesState("error", null);
      setPreferencesState("lastSyncedAt", Date.now());
      writePreferencesCache(targetUserId, resolved);
    } catch (err) {
      if (activeUserId !== targetUserId) return;
      pendingPatch = mergePreferencePatch(patchToSend, pendingPatch);
      setPreferencesState("error", getErrorMessage(err));
    } finally {
      if (inFlightFlush === run) {
        inFlightFlush = null;
      }
    }
  })();

  inFlightFlush = run;
  await run;

  if (activeUserId === targetUserId && pendingPatch && flushTimer === null) {
    // Only auto-continue if a newer edit arrived during the completed flush and there is no error.
    if (!preferencesState.error) {
      await flushPendingPreferences();
    }
  }
}

export async function loadUserPreferences(
  userId: string,
  onHydrate?: (prefs: UserPreferences) => void,
): Promise<void> {
  const currentLoad = ++loadSeq;
  activeUserId = userId;
  sessionPatchDuringLoad = null;
  clearFlushTimer();
  pendingPatch = null;

  setPreferencesState("userId", userId);
  setPreferencesState("loading", true);
  setPreferencesState("ready", false);
  setPreferencesState("error", null);

  const cached = readPreferencesCache(userId);
  const pendingMode = readPendingDailySpendMode(userId);
  if (cached || pendingMode) {
    const base = cached ?? createDefaultUserPreferences();
    const restored = pendingMode
      ? applyPatchToPreferences(base, { uiPrefs: { dailySpendTargetMode: pendingMode } })
      : base;
    setPreferencesState("prefs", reconcile(restored));
    onHydrate?.(restored);
  }

  try {
    const legacySeed = collectLegacyPreferences(userId);
    const serverPrefs = await initializeAndLoadUserPreferences(userId, legacySeed);
    if (activeUserId !== userId || loadSeq !== currentLoad) return;

    clearLegacyUnscopedPreferenceKeys();

    const confirmed = resolveDailySpendMode(userId, serverPrefs);
    const merged = sessionPatchDuringLoad
      ? applyPatchToPreferences(confirmed, sessionPatchDuringLoad)
      : confirmed;
    sessionPatchDuringLoad = null;

    setPreferencesState("prefs", reconcile(merged));
    setPreferencesState("ready", true);
    setPreferencesState("error", null);
    setPreferencesState("lastSyncedAt", Date.now());
    writePreferencesCache(userId, merged);
    onHydrate?.(merged);
    if (pendingMode && readPendingDailySpendMode(userId) === pendingMode && !pendingPatch && !inFlightFlush) {
      pendingPatch = { uiPrefs: { dailySpendTargetMode: pendingMode } };
      void flushPendingPreferences();
    }
  } catch (err) {
    if (activeUserId !== userId || loadSeq !== currentLoad) return;
    sessionPatchDuringLoad = null;
    setPreferencesState("error", getErrorMessage(err));
  } finally {
    if (activeUserId === userId && loadSeq === currentLoad) {
      setPreferencesState("loading", false);
    }
  }
}

export async function refreshUserPreferences(
  userId: string,
  onHydrate?: (prefs: UserPreferences) => void,
  minAgeMs = 30_000,
): Promise<void> {
  if (
    activeUserId !== userId ||
    !preferencesState.ready ||
    preferencesState.loading ||
    pendingPatch !== null ||
    inFlightFlush !== null
  ) {
    return;
  }
  if (Date.now() - preferencesState.lastSyncedAt < minAgeMs) {
    return;
  }

  const currentLoad = loadSeq;
  try {
    const latest = await fetchUserPreferences(userId);
    if (
      activeUserId !== userId ||
      loadSeq !== currentLoad ||
      pendingPatch !== null ||
      inFlightFlush !== null
    ) {
      return;
    }

    const resolved = resolveDailySpendMode(userId, latest);
    setPreferencesState("prefs", reconcile(resolved));
    setPreferencesState("error", null);
    setPreferencesState("lastSyncedAt", Date.now());
    writePreferencesCache(userId, resolved);
    onHydrate?.(resolved);
  } catch (err) {
    if (activeUserId === userId) {
      setPreferencesState("error", getErrorMessage(err));
    }
  }
}

export function updateUserPreferences(patch: UserPreferencesPatch): void {
  const nextPrefs = applyPatchToPreferences(preferencesState.prefs, patch);
  setPreferencesState("prefs", reconcile(nextPrefs));

  if (!activeUserId) return;

  const mode = patch.uiPrefs?.dailySpendTargetMode;
  if (mode) writePendingDailySpendMode(activeUserId, mode);
  writePreferencesCache(activeUserId, nextPrefs);
  pendingPatch = mergePreferencePatch(pendingPatch, patch);
  if (preferencesState.loading) {
    sessionPatchDuringLoad = mergePreferencePatch(sessionPatchDuringLoad, patch);
  }

  clearFlushTimer();
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushPendingPreferences();
  }, 250);
}

export function resetPreferencesState(): void {
  loadSeq++;
  activeUserId = null;
  pendingPatch = null;
  sessionPatchDuringLoad = null;
  clearFlushTimer();
  inFlightFlush = null;

  setPreferencesState(
    reconcile({
      userId: null,
      prefs: createDefaultUserPreferences(),
      loading: false,
      ready: false,
      error: null,
      lastSyncedAt: 0,
    }),
  );
}
