import React, { useEffect, useRef } from 'react';

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [0, 9], [9, 10], [10, 11], [11, 12],
  [0, 13], [13, 14], [14, 15], [15, 16],
  [0, 17], [17, 18], [18, 19], [19, 20],
  [5, 9], [9, 13], [13, 17],
];

// Compact local fallback 21-point poses if sign clip landmarks haven't loaded yet
function buildFallbackPose(word = 'PAIN') {
  const w = (word || 'PAIN').toUpperCase();
  const ext =
    w.includes('PAIN') || w.includes('HURT')
      ? [0, 1, 0, 0, 0]
      : w.includes('DOCTOR') || w.includes('WHERE')
      ? [0.4, 1, 1, 0, 0]
      : w.includes('WAIT') || w.includes('SIT') || w.includes('STOP')
      ? [0.8, 1, 1, 1, 1]
      : w.includes('MEDICINE') || w.includes('PLEASE')
      ? [0.9, 0.6, 0.2, 0.2, 0.8]
      : [0.5, 1, 1, 1, 0.3];

  const pts = [[0, 0, 0]];
  const te = ext[0];
  pts.push([-0.15, 0.05, 0]);
  pts.push([-0.25 - te * 0.05, 0.1 + te * 0.08, 0]);
  pts.push([-0.3 - te * 0.1, 0.18 + te * 0.1, 0]);
  pts.push([-0.33 - te * 0.14, 0.26 + te * 0.12, 0]);

  const bases = [
    [0.06, 0.2],
    [0.0, 0.22],
    [-0.06, 0.2],
    [-0.12, 0.17],
  ];
  bases.forEach(([xb, my], fi) => {
    const fext = ext[fi + 1];
    pts.push([xb, my, 0]);
    pts.push([xb, my + 0.08 + fext * 0.06, 0]);
    pts.push([xb, my + 0.15 + fext * 0.1, 0]);
    pts.push([
      fext > 0.5 ? xb : xb + 0.04,
      fext > 0.5 ? my + 0.22 + fext * 0.1 : my + 0.06,
      0,
    ]);
  });
  return pts;
}

export default function IslSignAvatarCanvas({
  clips = [],
  glosses = [],
  activeClipIndex = -1,
}) {
  const canvasRef = useRef(null);
  const currentPtsRef = useRef(buildFallbackPose('WAIT'));
  const targetPtsRef = useRef(buildFallbackPose('WAIT'));
  const rafRef = useRef(null);

  const activeWord =
    activeClipIndex >= 0
      ? glosses[activeClipIndex] || clips[activeClipIndex]?.word || 'WAIT'
      : glosses[0] || 'WAIT';

  useEffect(() => {
    const clip = activeClipIndex >= 0 ? clips[activeClipIndex] : clips[0];
    if (clip && Array.isArray(clip.hand_landmarks) && clip.hand_landmarks.length === 21) {
      targetPtsRef.current = clip.hand_landmarks;
    } else {
      targetPtsRef.current = buildFallbackPose(activeWord);
    }
  }, [activeClipIndex, clips, activeWord]);

  useEffect(() => {
    let running = true;

    const renderFrame = (time) => {
      if (!running) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      const w = canvas.width;
      const h = canvas.height;

      const cur = currentPtsRef.current;
      const tgt = targetPtsRef.current;
      for (let i = 0; i < 21; i++) {
        cur[i] = [
          cur[i][0] + (tgt[i][0] - cur[i][0]) * 0.18,
          cur[i][1] + (tgt[i][1] - cur[i][1]) * 0.18,
          cur[i][2] + (tgt[i][2] - cur[i][2]) * 0.18,
        ];
      }

      ctx.clearRect(0, 0, w, h);

      // Subtle clinical grid
      ctx.strokeStyle = 'rgba(15, 118, 110, 0.08)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < w; gx += 28) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      for (let gy = 0; gy < h; gy += 28) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }

      // Gentle breathing bob so hand looks organic
      const bobY = Math.sin(time / 420) * 3;
      const cx = w * 0.54;
      const cy = h * 0.78 + bobY;
      const scale = Math.min(w, h) * 0.72;

      const mapPt = (pt) => ({
        x: cx - pt[0] * scale,
        y: cy - pt[1] * scale,
      });

      // Palm fill
      const palmIdxs = [0, 5, 9, 13, 17];
      ctx.fillStyle = 'rgba(15, 118, 110, 0.12)';
      ctx.beginPath();
      palmIdxs.forEach((idx, k) => {
        const p = mapPt(cur[idx]);
        if (k === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.closePath();
      ctx.fill();

      // Bone connections
      ctx.strokeStyle = '#0F766E';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      HAND_CONNECTIONS.forEach(([a, b]) => {
        const p1 = mapPt(cur[a]);
        const p2 = mapPt(cur[b]);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      });

      // Landmarks & tips
      cur.forEach((pt, idx) => {
        const p = mapPt(pt);
        const isTip = idx === 4 || idx === 8 || idx === 12 || idx === 16 || idx === 20;
        ctx.fillStyle = idx === 0 ? '#B45309' : isTip ? '#D97706' : '#0F766E';
        ctx.beginPath();
        ctx.arc(p.x, p.y, isTip ? 5 : 3.5, 0, Math.PI * 2);
        ctx.fill();
        if (isTip) {
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      });

      rafRef.current = requestAnimationFrame(renderFrame);
    };

    rafRef.current = requestAnimationFrame(renderFrame);
    return () => {
      running = false;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '14px',
        padding: '10px 12px',
        borderRadius: '10px',
        background: '#FFFFFF',
        border: '1px solid var(--border-hairline)',
      }}
    >
      <canvas
        ref={canvasRef}
        width={210}
        height={130}
        style={{
          borderRadius: '8px',
          background: 'var(--bg-canvas)',
          border: '1px solid var(--border-hairline)',
          flexShrink: 0,
        }}
      />
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <span style={{ fontSize: '10px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)' }}>
          21-Joint ISL Hand Avatar
        </span>
        <div style={{ fontSize: '18px', fontWeight: '800', color: 'var(--brand-amber)' }}>
          {activeWord}
        </div>
        <div style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
          {activeClipIndex >= 0
            ? `Animating step ${activeClipIndex + 1} of ${Math.max(glosses.length, 1)} (60 FPS smooth joint interpolation)`
            : 'Press Play Sequence or tap any sign chip above to preview ISL hand posture.'}
        </div>
      </div>
    </div>
  );
}
