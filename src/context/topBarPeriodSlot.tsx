import { createContext, createSignal, onCleanup, onMount, type ParentProps, useContext } from "solid-js";

function createPeriodSlot() {
  const [desktop, setDesktop] = createSignal<HTMLDivElement>();
  const [mobile, setMobile] = createSignal<HTMLDivElement>();
  const [wide, setWide] = createSignal(false);

  onMount(() => {
    const media = window.matchMedia?.("(min-width: 64rem)");
    if (!media) return;
    const update = () => setWide(media.matches);
    update();
    media.addEventListener("change", update);
    onCleanup(() => media.removeEventListener("change", update));
  });

  return {
    target: () => wide() ? desktop() : mobile(),
    setDesktop,
    setMobile,
  };
}

const PeriodSlotContext = createContext<ReturnType<typeof createPeriodSlot>>();

export function TopBarPeriodSlotProvider(props: ParentProps) {
  const slot = createPeriodSlot();
  return <PeriodSlotContext.Provider value={slot}>{props.children}</PeriodSlotContext.Provider>;
}

export const useTopBarPeriodSlot = () => useContext(PeriodSlotContext);
