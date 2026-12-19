/** Screens with an unsaved bill/purchase register here so the Android back
 * button and leaving a screen never silently throws the work away. */
const dirty = new Set<string>();

export function setDirty(key: string, isDirty: boolean): void {
  if (isDirty) dirty.add(key);
  else dirty.delete(key);
}

export function hasUnsavedWork(): boolean {
  return dirty.size > 0;
}

export function confirmLeave(): boolean {
  if (!hasUnsavedWork()) return true;
  return window.confirm(
    "এই বিল/এন্ট্রি এখনো শেষ হয়নি। বের হলে লেখা মুছে যাবে। বের হবেন?",
  );
}
