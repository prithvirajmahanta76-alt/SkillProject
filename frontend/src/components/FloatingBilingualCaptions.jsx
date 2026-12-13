import React, { useState, useEffect } from 'react';
import { Volume2, X, Languages } from 'lucide-react';

/**
 * FloatingBilingualCaptions
 * Clean bottom-right subtitle toast shown during active audio playback.
 */
export default function FloatingBilingualCaptions({
  primaryText,
  secondaryText,
  language = 'Hindi',
  isPlaying = false,
  onReplayAudio,
  onDismiss,
}) {
  const [hiddenForCurrentPlay, setHiddenForCurrentPlay] = useState(false);

  useEffect(() => {
    if (!isPlaying) {
      const t = setTimeout(() => setHiddenForCurrentPlay(false), 0);
      return () => clearTimeout(t);
    }
  }, [isPlaying]);

  if (!isPlaying || !primaryText || hiddenForCurrentPlay) return null;

  return (
    <div
      role="region"
      aria-label="Live bilingual audio captions"
      style={{
        position: 'fixed',
        bottom: '20px',
        right: '24px',
        zIndex: 9999,
        maxWidth: '420px',
        width: 'calc(100vw - 48px)',
        background: '#18181B',
        borderRadius: '14px',
        border: '1px solid #3F3F46',
        boxShadow: '0 16px 36px rgba(0, 0, 0, 0.28)',
        padding: '14px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: '6px',
        color: '#FAFAFA',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', fontWeight: '700', color: '#5EEAD4' }}>
          <Languages size={13} />
          <span>{language} Audio Output</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {onReplayAudio && (
            <button
              type="button"
              onClick={onReplayAudio}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                padding: '3px 8px',
                borderRadius: '6px',
                background: 'rgba(255, 255, 255, 0.1)',
                color: '#E4E4E7',
                fontSize: '11px',
                fontWeight: '600',
                cursor: 'pointer',
              }}
            >
              <Volume2 size={12} /> Replay
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setHiddenForCurrentPlay(true);
              if (onDismiss) onDismiss();
            }}
            aria-label="Close captions"
            style={{
              background: 'transparent',
              color: '#A1A1AA',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              padding: '2px',
            }}
          >
            <X size={15} />
          </button>
        </div>
      </div>

      <div style={{ fontSize: '14px', fontWeight: '600', color: '#FFFFFF', lineHeight: 1.4 }}>
        {primaryText}
      </div>
      {secondaryText && (
        <div style={{ fontSize: '12px', color: '#A1A1AA', lineHeight: 1.35 }}>
          {secondaryText}
        </div>
      )}
    </div>
  );
}
