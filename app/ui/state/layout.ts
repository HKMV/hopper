import { computed, effect, platform, signal, windowSize } from "nsgo";

export function createLayout() {
  const sidebarOpen = signal(windowSize().width >= 1100);
  const sidebarWidth = signal(226);
  const availableWidth = computed(() => windowSize().width - (sidebarOpen() ? sidebarWidth() + 10 : 0));
  const wide = computed(() => windowSize().width >= 1100);
  let previousWide = wide();
  effect(() => {
    const next = wide();
    if (previousWide !== next) {
      previousWide = next;
      sidebarOpen.set(next);
    }
  });
  const phone = computed(() => platform.idiom === "phone" || windowSize().width < 820);
  const touch = computed(() => phone() || platform.idiom === "pad");
  const medium = computed(() => phone() && windowSize().width >= 600);
  return { sidebarOpen, sidebarWidth, availableWidth, phone, touch, medium };
}
