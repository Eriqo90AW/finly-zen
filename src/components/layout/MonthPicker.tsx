import { createEffect, createSignal, For, untrack } from "solid-js";
import { selectMonth, state } from "../../store";

const months = Array.from({ length: 12 }, (_, month) => {
  const date = new Date(2000, month, 1);
  return {
    index: month,
    short: date.toLocaleDateString("en-US", { month: "short" }),
    full: date.toLocaleDateString("en-US", { month: "long" }),
  };
});

interface MonthPickerProps {
  trigger: HTMLButtonElement | undefined;
  onClose: () => void;
}

export default function MonthPicker(props: MonthPickerProps) {
  const selected = () => new Date(state.ui.currentMonth);
  const [year, setYear] = createSignal(selected().getFullYear());
  const validYear = () => Number.isInteger(year()) && year() >= 1 && year() <= 9999;
  let dialog!: HTMLDialogElement;
  let opener: HTMLButtonElement | undefined;

  createEffect(() => {
    const trigger = props.trigger;
    if (trigger) {
      opener = trigger;
      setYear(untrack(selected).getFullYear());
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  });

  const chooseMonth = (year: number, month: number) => {
    selectMonth(year, month);
    dialog.close();
  };

  return (
    <dialog
      ref={dialog}
      id="topbar-month-picker"
      aria-labelledby="topbar-month-picker-title"
      class="fixed inset-0 m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-sm overflow-auto rounded-2xl border border-forest/10 bg-white p-0 text-forest shadow-premium backdrop:bg-forest/35"
      onPointerDown={(event) => {
        if (event.target === dialog) dialog.close();
      }}
      onClose={() => {
        props.onClose();
        opener?.focus();
        opener = undefined;
      }}
    >
      <div class="space-y-4 p-4 sm:p-5">
        <div class="flex items-center justify-between gap-3">
          <h2 id="topbar-month-picker-title" class="text-lg font-bold">
            Choose month
          </h2>
          <button
            autofocus
            type="button"
            class="grid size-10 place-items-center rounded-xl hover:bg-sage/40"
            aria-label="Close month picker"
            onClick={() => dialog.close()}
          >
            <span class="material-icons" aria-hidden="true">
              close
            </span>
          </button>
        </div>
        <label class="flex items-center justify-between gap-3 text-sm font-semibold">
          Year
          <input
            type="number"
            min="1"
            max="9999"
            step="1"
            value={Number.isNaN(year()) ? "" : year()}
            onInput={(event) => setYear(event.currentTarget.valueAsNumber)}
            class="w-28 rounded-xl border border-forest/15 bg-sage/20 px-3 py-2 text-base tabular-nums"
          />
        </label>
        <div class="grid grid-cols-3 gap-2">
          <For each={months}>
            {(month) => {
              const active = () =>
                year() === selected().getFullYear() && month.index === selected().getMonth();
              return (
                <button
                  type="button"
                  aria-label={month.full}
                  aria-pressed={active()}
                  disabled={!validYear()}
                  onClick={() => chooseMonth(year(), month.index)}
                  class="min-h-11 rounded-xl border border-forest/10 px-2 text-sm font-semibold hover:bg-sage/50 disabled:opacity-40 aria-pressed:bg-forest aria-pressed:text-white"
                >
                  {month.short}
                </button>
              );
            }}
          </For>
        </div>
        <button
          type="button"
          class="min-h-10 rounded-xl bg-sage/30 px-3 text-sm font-semibold hover:bg-sage/50"
          onClick={() => {
            const now = new Date();
            chooseMonth(now.getFullYear(), now.getMonth());
          }}
        >
          Current month
        </button>
      </div>
    </dialog>
  );
}
