import { useId } from 'react';

interface StudioLimaLogoProps {
  compact?: boolean;
  showTagline?: boolean;
  glow?: boolean;
  className?: string;
}

/**
 * Vector SVG emblem & wordmark faithfully reproducing Studio Lima — Pilates & Fisioterapia.
 */
export function StudioLimaLogo({
  compact = false,
  showTagline = true,
  glow = true,
  className = '',
}: StudioLimaLogoProps) {
  const uid = useId().replace(/:/g, '');
  const gradId = `sl-gold-${uid}`;
  const glowId = `sl-glow-${uid}`;

  return (
    <div className={`inline-flex flex-col items-center select-none ${className}`}>
      <svg
        viewBox="0 0 220 175"
        className={compact ? 'h-16 w-auto' : 'h-32 w-auto'}
        role="img"
        aria-label="Logo Studio Lima Pilates e Fisioterapia"
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F5DC96" />
            <stop offset="45%" stopColor="#D4AA56" />
            <stop offset="100%" stopColor="#A67C2E" />
          </linearGradient>
          {glow && (
            <filter id={glowId} x="-25%" y="-25%" width="150%" height="150%">
              <feDropShadow dx="0" dy="0" stdDeviation="4" floodColor="#D4AA56" floodOpacity="0.45" />
            </filter>
          )}
        </defs>

        <g filter={glow ? `url(#${glowId})` : undefined}>
          {/* Outer open golden crescent */}
          <path
            d="M 148 36 A 76 76 0 1 0 105 165 A 74 74 0 0 1 146 39 Z"
            fill={`url(#${gradId})`}
          />

          {/* Stylized 'S' ribbon with spine dots */}
          <path
            d="M 110 38 C 90 32 72 44 74 60 C 76 76 102 82 104 99 C 106 112 96 124 81 132 C 98 127 115 114 114 96 C 113 78 86 72 85 56 C 84 44 96 38 110 42 Z"
            fill={`url(#${gradId})`}
          />
          <path
            d="M 73 72 C 72 95 86 110 83 134 C 95 123 99 107 90 92 C 84 82 78 78 73 72 Z"
            fill={`url(#${gradId})`}
            opacity="0.92"
          />
          {/* Spine curve dots inside S */}
          <circle cx="81" cy="87" r="2.1" fill="#141312" />
          <circle cx="85" cy="95" r="2.2" fill="#141312" />
          <circle cx="88" cy="104" r="2.2" fill="#141312" />
          <circle cx="89" cy="113" r="2.1" fill="#141312" />
          <circle cx="87" cy="121" r="1.9" fill="#141312" />

          {/* 'L' forming graceful figure with head dot */}
          <circle cx="129" cy="54" r="5.5" fill={`url(#${gradId})`} />
          <path
            d="M 114 68 C 122 72 127 72 135 66 C 143 60 150 51 153 39 C 154 53 147 67 137 76 L 137 134 L 154 134 C 162 134 166 130 170 124 L 166 141 L 114 141 L 114 137 C 120 137 122 134 122 128 L 122 78 C 122 73 119 70 114 68 Z"
            fill={`url(#${gradId})`}
          />

          {/* Botanical leaf sprig on the right of L */}
          <path
            d="M 144 133 C 161 122 174 102 180 74"
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          {/* Leaves */}
          <path
            d="M 176 89 C 175 76 181 64 190 58 C 191 71 185 83 176 89 Z"
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth="2"
          />
          <path
            d="M 164 108 C 160 97 162 85 169 78 C 172 89 170 100 164 108 Z"
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth="2"
          />
          <path
            d="M 168 109 C 177 101 189 98 198 101 C 190 110 179 113 168 109 Z"
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth="2"
          />
          <path
            d="M 157 123 C 167 119 178 120 185 125 C 176 130 165 129 157 123 Z"
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth="1.9"
          />
        </g>
      </svg>

      {!compact && (
        <div className="text-center -mt-2">
          <p className="font-serif tracking-[0.18em] text-2xl font-medium bg-gradient-to-r from-[#F3D991] via-[#D4AA56] to-[#B78B35] bg-clip-text text-transparent">
            STUDIO LIMA
          </p>
          <div className="mt-1 flex items-center justify-center gap-2.5 text-[11px] tracking-[0.22em] text-[#D8B467] font-medium">
            <span className="h-[1px] w-6 bg-[#C99E48]/70" />
            <span>PILATES &amp; FISIOTERAPIA</span>
            <span className="h-[1px] w-6 bg-[#C99E48]/70" />
          </div>
          {showTagline && (
            <>
              <div className="mx-auto mt-2 h-[1px] w-44 bg-gradient-to-r from-transparent via-[#C99E48]/60 to-transparent" />
              <p className="mt-1.5 text-[10px] tracking-[0.28em] text-[#C8A152]/90">
                CORPO • MENTE • EQUILÍBRIO
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
