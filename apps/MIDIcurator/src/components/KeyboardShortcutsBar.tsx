import { useEffect, useState } from 'react';
import { setSingleKeyShortcuts, singleKeyShortcutsEnabled } from '@enkerli/ui/keyboard';

/**
 * The shortcut legend, with the switch for letter shortcuts (WCAG 2.1.4).
 * Letters can fire by accident under speech input or a stray key, so anyone
 * can turn them off; the switch is shared by every suite app on the device.
 */
export function KeyboardShortcutsBar() {
  const [letters, setLetters] = useState(singleKeyShortcutsEnabled);
  useEffect(() => {
    const sync = () => setLetters(singleKeyShortcutsEnabled());
    window.addEventListener('enkerli:prefs', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('enkerli:prefs', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  const off = letters ? undefined : { opacity: 0.5, textDecoration: 'line-through' as const };
  return (
    <div className="mc-shortcuts-bar">
      <span><kbd className="mc-kbd">&uarr;&darr;</kbd> Clips</span>
      <span><kbd className="mc-kbd">&larr;&rarr;</kbd> Segments</span>
      <span><kbd className="mc-kbd">Space</kbd> Play/Pause</span>
      <span><kbd className="mc-kbd">Enter</kbd> Set chord</span>
      <span><kbd className="mc-kbd">Delete</kbd> Delete clip</span>
      <span style={off}><kbd className="mc-kbd">S</kbd> Scissors</span>
      <span style={off}><kbd className="mc-kbd">D</kbd> Download</span>
      <span style={off}><kbd className="mc-kbd">G</kbd> Generate 5</span>
      <span style={off}><kbd className="mc-kbd">V</kbd> Generate 1</span>
      <span style={off}><kbd className="mc-kbd">X</kbd> Flag</span>
      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
        <input
          type="checkbox"
          checked={letters}
          onChange={(e) => { setSingleKeyShortcuts(e.target.checked); setLetters(e.target.checked); }}
        />
        Letter shortcuts
      </label>
      <span className="mc-storage-note">All data stored locally in your browser</span>
    </div>
  );
}
