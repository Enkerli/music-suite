import { useEffect } from 'react';
import { singleKeyShortcutAllowed, usesOwnKeys } from '@enkerli/ui/keyboard';

interface ShortcutHandlers {
  onDownload?: () => void;
  onGenerateVariants?: () => void;
  onGenerateSingle?: () => void;
  onDelete?: () => void;
  onTogglePlayback?: () => void;
  /** Toggle the triage flag on the current clip ('x' key). */
  onFlag?: () => void;
}

/**
 * Can Delete act on the selected clip from where focus is? From the page
 * itself, or from the selected clip's own card. Never from another control:
 * Backspace on a focused button used to delete the clip.
 */
export function deleteAllowedFrom(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || el === document.body || el === document.documentElement) return true;
  const card = el.closest?.('.mc-clip-card');
  if (card) return card.getAttribute('aria-pressed') === 'true';
  return !usesOwnKeys(el);
}

/**
 * App-wide shortcuts for the selected clip.
 *
 * Letters (D, G, V, X) are single-key shortcuts, so they follow the suite's
 * on/off switch (WCAG 2.1.4) and never fire while typing or with Ctrl, Alt
 * or Cmd held. Space plays or pauses only when focus isn't on a control that
 * Space presses. Delete removes the clip only from the page or from that
 * clip's own card; Backspace no longer deletes anything, since it's the key
 * people press to fix a typo and a focused button catches it.
 */
export function useKeyboardShortcuts(handlers: ShortcutHandlers) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const letters = singleKeyShortcutAllowed(e);

      if (letters && e.key === 'd' && handlers.onDownload) {
        e.preventDefault();
        handlers.onDownload();
      }

      if (letters && e.key === 'g' && handlers.onGenerateVariants) {
        e.preventDefault();
        handlers.onGenerateVariants();
      }

      if (letters && e.key === 'v' && handlers.onGenerateSingle) {
        e.preventDefault();
        handlers.onGenerateSingle();
      }

      if (letters && e.key === 'x' && handlers.onFlag) {
        e.preventDefault();
        handlers.onFlag();
      }

      if (e.key === 'Delete' && handlers.onDelete && !e.metaKey && !e.ctrlKey && !e.altKey
          && deleteAllowedFrom(e.target)) {
        e.preventDefault();
        handlers.onDelete();
      }

      if (e.key === ' ' && handlers.onTogglePlayback && !usesOwnKeys(e.target)) {
        e.preventDefault();
        handlers.onTogglePlayback();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handlers.onDownload, handlers.onGenerateVariants, handlers.onGenerateSingle, handlers.onDelete, handlers.onTogglePlayback, handlers.onFlag]);
}
