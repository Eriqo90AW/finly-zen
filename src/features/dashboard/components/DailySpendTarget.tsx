import { createSignal, For } from "solid-js";
import { preferencesState, updateUserPreferences } from "../../../store/preferencesStore";
import type { DailySpendTargetMode } from "../../../types/preferences";
import { formatRupiah } from "../../../utils/format";

const modes = [
  { value: "fixed-budget", label: "Fixed Budget" },
  { value: "remaining-balance", label: "Remaining Balance" },
] as const;

export function DailySpendTarget(props: {
  fixedRate: number;
  remainingRate: number;
  remainingDays: number;
  onEditBudget: (trigger: HTMLButtonElement) => void;
}) {
  const mode = () => preferencesState.prefs.uiPrefs.dailySpendTargetMode;
  const [dragOffset, setDragOffset] = createSignal(0);
  const [dragging, setDragging] = createSignal(false);
  let gesture: { id: number; x: number; y: number } | undefined;
  let suppressClick = false;

  function chooseMode(value: DailySpendTargetMode) {
    if (mode() !== value) updateUserPreferences({ uiPrefs: { dailySpendTargetMode: value } });
  }

  function startGesture(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0) return;
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY };
    suppressClick = false;
  }

  function moveGesture(event: PointerEvent & { currentTarget: HTMLElement }) {
    if (gesture?.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!dragging()) {
      if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) {
        gesture = undefined;
        return;
      }
      if (Math.abs(dx) < 8) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      setDragging(true);
      suppressClick = true;
    }
    const towardOtherMode = mode() === "fixed-budget" ? dx < 0 : dx > 0;
    const width = event.currentTarget.clientWidth;
    setDragOffset(towardOtherMode ? Math.max(-width, Math.min(width, dx)) : 0);
  }

  function finishGesture(event: PointerEvent) {
    if (gesture?.id !== event.pointerId) return;
    if (event.type === "pointerup" && dragging()) {
      const dx = event.clientX - gesture.x;
      if (Math.abs(dx) >= 36) chooseMode(dx < 0 ? "remaining-balance" : "fixed-budget");
    }
    gesture = undefined;
    setDragging(false);
    setDragOffset(0);
  }

  return (
    <section
      aria-label="Daily Spend Target"
      data-spend-target
      class="grid w-full min-w-0 touch-pan-y select-none grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-1 rounded-xl border border-forest/15 bg-sage/35 px-3.5 py-2.5 sm:w-64 sm:shrink-0 sm:rounded-2xl sm:bg-forest sm:px-4 sm:text-cream sm:shadow-sm"
      onPointerDown={startGesture}
      onPointerMove={moveGesture}
      onPointerUp={finishGesture}
      onPointerCancel={finishGesture}
      onLostPointerCapture={finishGesture}
    >
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label="Edit daily spend target"
        class="col-start-1 row-start-1 min-h-11 min-w-0 cursor-pointer rounded text-left focus-visible:ring-2 focus-visible:ring-spring"
        onClick={event => {
          if (!suppressClick || event.detail === 0) props.onEditBudget(event.currentTarget);
        }}
        onKeyDown={event => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          chooseMode(event.key === "ArrowRight" ? "remaining-balance" : "fixed-budget");
        }}
      >
        <span class="block text-[10px] font-bold uppercase tracking-wider text-forest/75 sm:text-sage/85">
          Daily Spend Target <span aria-hidden="true" class="material-icons !text-xs align-middle">edit</span>
        </span>
        <span class="block overflow-hidden">
          <span
            class="flex w-full"
            classList={{ "motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out": !dragging() }}
            style={{ transform: `translateX(calc(${mode() === "fixed-budget" ? "0%" : "-100%"} + ${dragOffset()}px))` }}
          >
            <For each={modes}>
              {item => (
                <span
                  class="w-full shrink-0 wrap-anywhere font-outfit text-xl font-bold leading-tight text-forest tabular-nums sm:text-white"
                  aria-hidden={mode() !== item.value}
                >
                  {formatRupiah(item.value === "fixed-budget" ? props.fixedRate : props.remainingRate)}
                  <span class="whitespace-nowrap text-xs font-medium text-forest/75 sm:text-sage/80"> /day</span>
                </span>
              )}
            </For>
          </span>
        </span>
      </button>
      <span class="col-start-2 row-start-1 whitespace-nowrap rounded-full bg-forest/10 px-2 py-1 font-outfit text-[11px] font-semibold text-forest tabular-nums sm:bg-white/15 sm:text-cream">
        {props.remainingDays} {props.remainingDays === 1 ? "day" : "days"} left
      </span>
      <div class="col-span-2 flex gap-1 rounded-lg bg-forest/5 p-0.5 sm:bg-white/10" role="group" aria-label="Daily spend target mode">
        <For each={modes}>
          {item => (
            <button
              type="button"
              aria-pressed={mode() === item.value}
              class="min-h-8 flex-1 cursor-pointer rounded-md px-1 text-[10px] font-semibold text-forest transition-colors aria-pressed:bg-white aria-pressed:shadow-xs focus-visible:ring-2 focus-visible:ring-spring sm:text-cream sm:aria-pressed:text-forest"
              onClick={event => {
                if (!suppressClick || event.detail === 0) chooseMode(item.value);
              }}
            >
              {item.label}
            </button>
          )}
        </For>
      </div>
    </section>
  );
}
