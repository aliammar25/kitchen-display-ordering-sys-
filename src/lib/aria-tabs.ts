/** Shared keyboard behavior for automatically activated ARIA tablists. */
export function handleTabListKeyDown(
  event: React.KeyboardEvent<HTMLElement>,
  selectedIndex: number,
  tabCount: number,
  isAr: boolean,
  onSelect: (index: number) => void,
): void {
  if (tabCount < 1) {
    return;
  }
  const forwardKey = isAr ? "ArrowLeft" : "ArrowRight";
  const backwardKey = isAr ? "ArrowRight" : "ArrowLeft";
  let nextIndex: number | null = null;
  if (event.key === forwardKey) {
    nextIndex = (selectedIndex + 1) % tabCount;
  }
  if (event.key === backwardKey) {
    nextIndex = (selectedIndex - 1 + tabCount) % tabCount;
  }
  if (event.key === "Home") {
    nextIndex = 0;
  }
  if (event.key === "End") {
    nextIndex = tabCount - 1;
  }
  if (nextIndex === null) {
    return;
  }
  event.preventDefault();
  const tabs = event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]');
  tabs[nextIndex]?.focus();
  onSelect(nextIndex);
}
