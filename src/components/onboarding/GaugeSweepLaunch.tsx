import React, { useEffect, useRef, useState } from 'react';

interface GaugeSweepLaunchProps {
  forceFull?: boolean;
  onFinished: () => void;
}

const WORDMARK = ['C', 'A', 'N', 'o', 'p', 'y'];
const LAST_FULL_KEY = 'canopy_last_full_launch_day';

function shouldPlayFullLaunch(forceFull: boolean): boolean {
  if (forceFull) return true;
  const today = new Date().toISOString().slice(0, 10);
  try {
    const last = localStorage.getItem(LAST_FULL_KEY);
    if (last === today) return false;
    localStorage.setItem(LAST_FULL_KEY, today);
    return true;
  } catch {
    return true;
  }
}

export const GaugeSweepLaunch: React.FC<GaugeSweepLaunchProps> = ({
  forceFull = false,
  onFinished,
}) => {
  const [phase, setPhase] = useState<'sweep' | 'coalesce' | 'wordmark' | 'exit'>('sweep');
  const [needleDeg, setNeedleDeg] = useState(-135);
  const [arcProgress, setArcProgress] = useState(0);
  const [showWordmark, setShowWordmark] = useState(false);
  const doneRef = useRef(false);

  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    onFinished();
  };

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      setPhase('wordmark');
      setShowWordmark(true);
      const t1 = setTimeout(() => setPhase('exit'), 350);
      const t2 = setTimeout(finish, 650);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
      };
    }

    const full = shouldPlayFullLaunch(forceFull);
    if (!full) {
      setPhase('coalesce');
      setNeedleDeg(45);
      setShowWordmark(true);
      const t1 = setTimeout(() => setPhase('exit'), 650);
      const t2 = setTimeout(finish, 950);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
      };
    }

    // Full 2.4s gauge sweep animation
    const raf = requestAnimationFrame(() => {
      setArcProgress(1);
      setNeedleDeg(81);
    });

    const tCoalesce = setTimeout(() => {
      setPhase('coalesce');
      setNeedleDeg(45);
    }, 950);

    const tWordmark = setTimeout(() => {
      setPhase('wordmark');
      setShowWordmark(true);
    }, 1350);

    const tExit = setTimeout(() => {
      setPhase('exit');
    }, 1950);

    const tDone = setTimeout(finish, 2400);

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(tCoalesce);
      clearTimeout(tWordmark);
      clearTimeout(tExit);
      clearTimeout(tDone);
    };
  }, [forceFull]);

  const arcCircumference = 2 * Math.PI * 66;
  const maxArcLen = arcCircumference * 0.75;
  const strokeDashoffset = maxArcLen * (1 - arcProgress);

  return (
    <div
      onClick={finish}
      role="button"
      tabIndex={0}
      aria-label="CANopy launch animation. Click to skip."
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') finish();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100,
        backgroundColor: 'var(--bg)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: phase === 'exit' ? 0 : 1,
        transition: 'opacity 0.42s ease-in',
        cursor: 'pointer',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 16,
          transform: phase === 'exit' ? 'translateY(-120px) scale(0.95)' : 'translateY(0) scale(1)',
          transition: 'transform 0.42s ease-in',
        }}
      >
        <div
          style={{
            position: 'relative',
            width: 148,
            height: 148,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {/* 270° thin gauge arc */}
          <svg
            width={148}
            height={148}
            viewBox="0 0 148 148"
            style={{
              position: 'absolute',
              inset: 0,
              opacity: phase === 'sweep' ? 1 : 0,
              transform: `rotate(135deg) scale(${phase === 'sweep' ? 1 : 0.85})`,
              transition: 'opacity 0.35s ease, transform 0.35s ease',
            }}
          >
            <defs>
              <linearGradient id="canopy-launch-arc" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#BC9A70" />
                <stop offset="55%" stopColor="#DABF98" />
                <stop offset="100%" stopColor="#4C7A5A" />
              </linearGradient>
            </defs>
            <circle
              cx="74"
              cy="74"
              r="66"
              fill="none"
              stroke="url(#canopy-launch-arc)"
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray={`${maxArcLen} ${arcCircumference}`}
              strokeDashoffset={strokeDashoffset}
              style={{
                transition: 'stroke-dashoffset 0.9s cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            />
          </svg>

          {/* Rounded square icon */}
          <div
            style={{
              width: 92,
              height: 92,
              borderRadius: 92 * 0.28,
              backgroundColor: '#2A2420',
              boxShadow: '0 8px 20px rgba(0, 0, 0, 0.2)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              opacity: phase === 'sweep' ? 0.92 : 1,
              transform: phase === 'sweep' ? 'scale(0.86)' : 'scale(1)',
              transition: 'transform 0.45s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.35s ease',
            }}
          >
            <svg width={92} height={92} viewBox="0 0 32 32" fill="none">
              <path
                d="M7 21 C7 13, 13 8, 25 8 C25 16, 20 21, 12 21 Z"
                fill="#BC9A70"
                style={{
                  opacity: phase === 'sweep' ? 0.2 : 1,
                  transform: phase === 'sweep' ? 'translateY(2px)' : 'translateY(0)',
                  transition: 'opacity 0.4s ease, transform 0.4s ease',
                }}
              />
              <circle cx="16" cy="18" r="3" fill="#FFFFFF" />
              <g
                style={{
                  transformOrigin: '16px 18px',
                  transform: `rotate(${needleDeg}deg)`,
                  transition: 'transform 0.85s cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                <line
                  x1="16"
                  y1="18"
                  x2="16"
                  y2="10.2"
                  stroke="#FFFFFF"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              </g>
            </svg>
          </div>
        </div>

        {/* Letter-by-letter CANopy wordmark */}
        <div
          style={{
            display: 'flex',
            fontSize: 32,
            fontWeight: 600,
            color: 'var(--text-primary)',
            letterSpacing: showWordmark ? '0px' : '6px',
            transition: 'letter-spacing 0.45s ease-out',
          }}
        >
          {WORDMARK.map((ch, idx) => (
            <span
              key={idx}
              style={{
                opacity: showWordmark ? 1 : 0,
                transform: showWordmark ? 'translateY(0)' : 'translateY(4px)',
                transition: `opacity 0.28s ease ${idx * 45}ms, transform 0.28s ease ${idx * 45}ms`,
              }}
            >
              {ch}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
};
