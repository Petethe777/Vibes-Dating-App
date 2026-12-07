export function triggerHaptic(intensity: 'light' | 'medium' = 'light') {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    navigator.vibrate(intensity === 'medium' ? 16 : 8);
  }
}
