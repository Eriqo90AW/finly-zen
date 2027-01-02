import { type ParentProps, createEffect, createSignal, onCleanup, Show } from "solid-js";
import { useLocation } from "@solidjs/router";
import { TopBarPeriodSlotProvider } from "../../context/topBarPeriodSlot";
import Sidebar from "./Sidebar";
import TopBar from "./TopBar";
import { InsightsSidebar } from "../../features/intelligence";
import { AddExpenseSlideOver } from "../../features/transactions";
import TransactionToastRegion from "../common/TransactionToastRegion";

// Keep a map of pathnames to scroll positions
const scrollPositions: Record<string, number> = {};

const MainLayoutContent = (props: ParentProps) => {
  const location = useLocation();
  let mainRef: HTMLElement | undefined;
  const [sidebarOpen, setSidebarOpen] = createSignal(false);

  // Close mobile sidebar on route change
  createEffect(() => {
    location.pathname;
    setSidebarOpen(false);
  });

  // Track the scroll position of the main element per path
  const handleScroll = () => {
    if (mainRef) {
      scrollPositions[location.pathname] = mainRef.scrollTop;
    }
  };

  createEffect(() => {
    const path = location.pathname;
    const fragment = location.hash.slice(1);
    const main = mainRef;
    if (!main) return;

    let observer: MutationObserver | undefined;
    const scrollToTarget = () => {
      const target = document.getElementById(fragment);
      if (!target || !main.contains(target)) return false;
      target.scrollIntoView();
      observer?.disconnect();
      return true;
    };

    const frame = requestAnimationFrame(() => {
      if (!fragment) {
        main.scrollTop = scrollPositions[path] ?? 0;
      } else if (!scrollToTarget()) {
        // The lazy route can mount after navigation has already updated the URL.
        observer = new MutationObserver(scrollToTarget);
        observer.observe(main, { childList: true, subtree: true });
      }
    });

    onCleanup(() => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
    });
  });

  return (
    <div class="flex h-dvh overflow-hidden bg-page-bg relative">
      {/* Desktop Fixed Left Sidebar */}
      <div class="hidden lg:flex shrink-0">
        <Sidebar />
      </div>

      {/* Mobile Sidebar Drawer Modal */}
      <Show when={sidebarOpen()}>
        <div class="fixed inset-0 z-50 lg:hidden flex">
          {/* Backdrop */}
          <div 
            class="fixed inset-0 bg-forest/40 backdrop-blur-xs transition-opacity animate-fade-in"
            onClick={() => setSidebarOpen(false)}
          />
          {/* Drawer Content */}
          <div class="relative z-10 w-[280px] max-w-[80vw] h-dvh bg-white shadow-2xl animate-slide-in-left">
            <Sidebar onClose={() => setSidebarOpen(false)} />
          </div>
        </div>
      </Show>

      {/* Main Content Area */}
      <div class="flex flex-col flex-1 min-w-0 overflow-hidden relative">
        <TopBar onToggleSidebar={() => setSidebarOpen(!sidebarOpen())} />
        
        <main 
          ref={mainRef}
          onScroll={handleScroll}
          class="flex-1 p-3 sm:p-4 lg:p-6 custom-scrollbar overflow-y-auto"
        >
          <div class="max-w-[1400px] mx-auto w-full">
            {props.children}
          </div>
        </main>

        <AddExpenseSlideOver />
        <TransactionToastRegion />
      </div>

      {/* Right Insights Sidebar */}
      <InsightsSidebar />
    </div>
  );
};

export default function MainLayout(props: ParentProps) {
  return (
    <TopBarPeriodSlotProvider>
      <MainLayoutContent>{props.children}</MainLayoutContent>
    </TopBarPeriodSlotProvider>
  );
}
