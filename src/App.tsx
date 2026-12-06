import { type ParentProps, Show, Suspense, onCleanup, onMount, createSignal, createEffect } from "solid-js";
import MainLayout from "./components/layout/MainLayout";
import {
  state,
  setupPersistence,
  loadSyncedBudgets,
  clearBudgetSync,
  applySyncedAppPreferences,
} from "./store";
import {
  loadPortfolios,
  applySyncedPortfolioPreferences,
} from "./store/portfolioStore";
import { loadSyncedPriceAlerts, resetPriceAlertState } from "./store/priceAlertStore";
import {
  applySyncedIntelligenceProfile,
  setupIntelligencePersistence,
} from "./store/intelligenceStore";
import {
  flushPendingPreferences,
  loadUserPreferences,
  refreshUserPreferences,
  resetPreferencesState,
} from "./store/preferencesStore";
import type { UserPreferences } from "./types";
import { fetchUsdRate } from "./data/portfolioData";
import { resolveUserId } from "./lib/userSession";
import { setUsdRateOnce } from "./utils/format";
import AddIcon from "@suid/icons-material/Add";
import { useLocation } from "@solidjs/router";
import { AuthProvider, useAuth } from "./context/authContext";
import { getAccounts } from "./data/expenseData";
import { FirstTimeSetupModal } from "./features/auth";

import {
  openCreateTransaction,
  initializeTransactions,
  setupTransactionListener,
} from "./store/transactionStore";

const AppContent = (props: ParentProps) => {
  setupPersistence();
  setupIntelligencePersistence();

  const location = useLocation();
  const { user, isAuthenticated, isLoading } = useAuth();
  const [needsOnboarding, setNeedsOnboarding] = createSignal(false);

  const hydrateAccountPreferences = (prefs: UserPreferences) => {
    applySyncedAppPreferences(prefs);
    applySyncedPortfolioPreferences(prefs);
    applySyncedIntelligenceProfile(prefs.uiPrefs.activeHermesProfile);
  };

  onMount(async () => {
    const rate = await fetchUsdRate();
    setUsdRateOnce(rate);
  });

  onMount(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "hidden") {
        void flushPendingPreferences();
        return;
      }
      const uid = user()?.id;
      if (uid && !isLoading()) {
        void refreshUserPreferences(uid, hydrateAccountPreferences);
        void loadSyncedPriceAlerts(uid, 30_000);
      }
    };

    const handlePageHide = () => {
      void flushPendingPreferences();
    };

    window.addEventListener("focus", handleVisibilityOrFocus);
    window.addEventListener("pagehide", handlePageHide);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    onCleanup(() => {
      window.removeEventListener("focus", handleVisibilityOrFocus);
      window.removeEventListener("pagehide", handlePageHide);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    });
  });

  createEffect(() => {
    if (isAuthenticated() && !isLoading()) {
      initializeTransactions();
      setupTransactionListener();
    }
  });

  createEffect(() => {
    const u = user();
    if (u && !isLoading()) {
      checkUserAccounts(u.id);
      void loadSyncedBudgets(u.id);
      void loadUserPreferences(u.id, hydrateAccountPreferences);
      void loadSyncedPriceAlerts(u.id);
    } else {
      setNeedsOnboarding(false);
      clearBudgetSync();
      resetPreferencesState();
      resetPriceAlertState();
    }
  });

  const checkUserAccounts = async (uid: string) => {
    try {
      const accs = await getAccounts();
      if (accs.length === 0) {
        setNeedsOnboarding(true);
      } else {
        setNeedsOnboarding(false);
      }
    } catch (e) {
      console.error("Failed to check user accounts:", e);
    }
  };

  const handleOnboardingComplete = async () => {
    setNeedsOnboarding(false);
    await resolveUserId();
    await loadPortfolios();
    await initializeTransactions(true);
  };

  const shouldShowMainLayout = () => {
    const p = location.pathname;
    return isAuthenticated() && p !== "/login" && p !== "/register";
  };

  const shouldHideAddButton = () =>
    state.ui.insightsOpen ||
    location.pathname.startsWith("/planner") ||
    location.pathname.startsWith("/stock") ||
    location.pathname.startsWith("/markets") ||
    location.pathname.startsWith("/portfolio") ||
    location.pathname.startsWith("/quick-portfolio");

  const routeFallback = (fullScreen: boolean) => (
    <div
      class={
        fullScreen
          ? "min-h-dvh bg-page-bg flex items-center justify-center"
          : "min-h-[60vh] bg-page-bg flex items-center justify-center"
      }
    >
      <div class="w-8 h-8 border-2 border-forest/20 border-t-forest rounded-full animate-spin" />
    </div>
  );

  return (
    <div class="relative min-h-dvh bg-page-bg">
      <Show
        when={shouldShowMainLayout()}
        fallback={
          <main class="min-h-dvh">
            <Suspense fallback={routeFallback(true)}>
              {props.children}
            </Suspense>
          </main>
        }
      >
        <MainLayout>
          <Suspense fallback={routeFallback(false)}>
            {props.children}
          </Suspense>
        </MainLayout>

        {/* First Time Onboarding Wizard */}
        <Show when={needsOnboarding() && user()}>
          <FirstTimeSetupModal
            userId={user()!.id}
            onComplete={handleOnboardingComplete}
          />
        </Show>

        {/* Global Add Button - Hidden on Stock / Management pages */}
        <Show when={!shouldHideAddButton()}>
          <button
            onClick={() => openCreateTransaction()}
            class="fixed bottom-6 right-4 sm:bottom-8 sm:right-8 lg:bottom-10 lg:right-12 w-12 h-12 sm:w-14 sm:h-14 lg:w-16 lg:h-16 bg-spring text-white rounded-full flex items-center justify-center shadow-2xl transition-all z-40 group cursor-pointer hover:bg-forest duration-300 active:scale-95"
            classList={{
              "right-4 sm:right-8 lg:right-10": !state.ui.insightsOpen,
            }}
            aria-label="Add transaction"
          >
            <AddIcon class="text-2xl lg:text-3xl group-hover:rotate-90 transition-transform duration-500" />
          </button>
        </Show>
      </Show>
    </div>
  );
};

const App = (props: ParentProps) => {
  return (
    <AuthProvider>
      <AppContent>{props.children}</AppContent>
    </AuthProvider>
  );
};

export default App;
