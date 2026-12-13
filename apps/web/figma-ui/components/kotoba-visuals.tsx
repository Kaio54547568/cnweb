'use client';

import { memo, useId, type CSSProperties } from 'react';

const ink = 'var(--md-sys-color-ink, #0b3c5d)';
const vermilion = 'var(--brand-primary, #d41511)';
const sky = 'var(--state-focus, #0f79ad)';
const glassBorder = 'var(--glass-border, rgb(11 60 93 / 14%))';
const paper = 'var(--md-sys-color-surface, #fff8ef)';
const mincho = '"Yu Mincho", "Hiragino Mincho ProN", "Noto Serif CJK JP", "Noto Serif JP", "MS Mincho", serif';

function VisualStyles() {
  return (
    <style href="kotoba-visuals" precedence="default">{`
      @layer components {
        .kotoba-poster {
          position: relative;
          isolation: isolate;
          container-type: inline-size;
          display: grid;
          align-items: end;
          width: 100%;
          aspect-ratio: 16 / 9;
          overflow: hidden;
        }
        .kotoba-poster-title {
          display: -webkit-box;
          -webkit-box-orient: vertical;
          -webkit-line-clamp: 2;
          overflow: hidden;
          overflow-wrap: anywhere;
          font: 800 clamp(13px, 7.5cqi, 48px)/1.19 var(--font-display, system-ui, sans-serif);
          letter-spacing: -.025em;
          padding-block-end: .06em;
        }
        .kotoba-poster-subtitle {
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          font-size: clamp(10px, 3.6cqi, 20px);
          line-height: 1.35;
        }
        .kotoba-poster-meta {
          display: flex;
          align-items: center;
          gap: .65em;
          min-width: 0;
          margin-block-end: .45em;
          font-size: clamp(9px, 2.8cqi, 13px);
          font-weight: 600;
          line-height: 1.35;
        }
        @container (max-width: 140px) {
          .kotoba-poster-title { -webkit-line-clamp: 1; }
          .kotoba-poster-meta { margin-block-end: .12em; }
        }
        .kotoba-hanko { color: #c92a2a; }
        .kotoba-screentone { opacity: .06; }
        .kotoba-puku-eyes { color: #121217; }
        [data-theme="dark"] .kotoba-hanko { color: #ff6b6b; }
        [data-theme="dark"] .kotoba-screentone { opacity: .09; }
        [data-theme="dark"] .kotoba-puku-eyes { color: #f2f4fb; }

        @media (prefers-reduced-motion: no-preference) {
          .kotoba-hanko-stamp {
            animation: kotoba-stamp-in var(--md-sys-motion-duration-long2, 450ms)
              var(--md-sys-motion-easing-emphasized-decelerate, ease-out) both;
          }
          .kotoba-puku-excited {
            transform-box: fill-box;
            transform-origin: center;
            animation: kotoba-excited-wiggle 900ms ease-in-out infinite;
          }
          .kotoba-puku-speak {
            transform-box: fill-box;
            transform-origin: center;
            animation: kotoba-speak-bounce 320ms ease-in-out infinite;
          }
          .kotoba-puku-blink {
            transform-box: fill-box;
            transform-origin: center;
            animation: kotoba-eye-blink 5s ease-in-out infinite;
          }
          .kotoba-puku-look { animation: kotoba-eye-look 3.4s ease-in-out infinite; }
          .kotoba-puku-thought { animation: kotoba-thought-pulse 1.1s ease-in-out infinite; }
        }
        @keyframes kotoba-stamp-in {
          0% { transform: scale(1.22); opacity: 0; }
          62% { transform: scale(.96); opacity: 1; }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes kotoba-eye-blink {
          0%, 94%, 100% { transform: scaleY(1); }
          96%, 97% { transform: scaleY(.16); }
        }
        @keyframes kotoba-eye-look {
          0%, 45%, 100% { transform: translateX(0); }
          22% { transform: translateX(-1.6px); }
          72% { transform: translateX(1.6px); }
        }
        @keyframes kotoba-thought-pulse {
          0%, 60%, 100% { opacity: .35; }
          30% { opacity: 1; }
        }
        @keyframes kotoba-excited-wiggle {
          0%, 100% { transform: scale(1) rotate(0deg); }
          30% { transform: scale(1.06) rotate(-3deg); }
          65% { transform: scale(1.06) rotate(3deg); }
        }
        @keyframes kotoba-speak-bounce {
          0%, 100% { transform: translateY(0) scaleY(1); }
          45% { transform: translateY(-1.2px) scaleY(1.06); }
        }
      }
    `}</style>
  );
}

const posterPalettes = [
  // Indigo twilight, vermilion paper, matcha mist, sky ukiyo, plum dusk.
  { base: '#142137', wash: '#304c6b', print: '#fff1db', accent: '#f5b18c' },
  { base: '#f5dbc5', wash: '#ffd8c8', print: '#5e201c', accent: '#a9251d' },
  { base: '#dce3d4', wash: '#f6efd9', print: '#1e402f', accent: '#476749' },
  { base: '#d3e7e8', wash: '#edf6f0', print: '#143e57', accent: '#216785' },
  { base: '#312238', wash: '#633d50', print: '#fff1e7', accent: '#efabac' },
];

const genreKanji: ReadonlyMap<string, string> = new Map([
  ['đời thường', '日'],
  ['hành động', '閃'],
  ['du lịch', '旅'],
  ['du lịch & đi lại', '旅'],
  ['trinh thám', '謎'],
  ['giáo dục', '学'],
  ['education', '学'],
  ['hài', '笑'],
  ['anime', '映'],
]);

function posterPaletteIndex(key: string) {
  let hash = 2166136261;
  for (const character of key.normalize()) {
    hash = Math.imul(hash ^ (character.codePointAt(0) ?? 0), 16777619);
  }
  return (hash >>> 0) % posterPalettes.length;
}

type JapanesePosterProps = {
  title: string;
  subtitle?: string;
  genre?: string | null;
  level?: string | null;
  seed?: string;
  className?: string;
};

export function JapanesePoster({ title, subtitle, genre, level, seed, className }: JapanesePosterProps) {
  const textureId = `kotoba-paper-${useId()}`;
  const palette = posterPalettes[posterPaletteIndex(seed || title)] ?? posterPalettes[0];
  const kanji = genreKanji.get(genre?.normalize().trim().toLowerCase() ?? '') ?? '語';

  return (
    <div
      className={['kotoba-poster', className].filter(Boolean).join(' ')}
      style={{
        color: palette.print,
        backgroundColor: palette.base,
        backgroundImage: `radial-gradient(ellipse at 82% 12%, ${palette.wash}, transparent 74%)`,
      }}
    >
      <VisualStyles />
      <svg
        aria-hidden="true"
        viewBox="0 0 320 180"
        preserveAspectRatio="xMidYMid slice"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
      >
        <defs>
          <pattern id={textureId} width="7" height="7" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r=".46" fill="currentColor" />
            <circle cx="4.5" cy="4.5" r=".29" fill="currentColor" />
          </pattern>
        </defs>
        <circle cx="225" cy="66" r="58" fill={palette.accent} opacity=".13" />
        <circle cx="225" cy="66" r="63" fill="none" stroke={palette.accent} strokeWidth=".65" opacity=".25" />
        <rect width="320" height="180" fill={`url(#${textureId})`} opacity=".24" />
        <text
          x="222" y="104" textAnchor="middle" fill="currentColor" opacity=".15"
          fontFamily={mincho} fontSize="112" fontWeight="700" lang="ja"
        >
          {kanji}
        </text>
        <path d="M-9 136C71 118 99 154 168 141S259 91 329 117M-9 142C72 124 101 160 168 147S259 97 329 123" fill="none" stroke="currentColor" strokeWidth=".65" opacity=".19" />
      </svg>
      <span aria-hidden="true" style={{ position: 'absolute', inset: '5% 3%', border: '1px solid currentColor', opacity: .28, pointerEvents: 'none' }} />
      <span
        aria-hidden="true"
        lang="ja"
        style={{
          position: 'absolute', top: '5%', bottom: '5%', right: '3%',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: 'clamp(2px, 1.2cqi, 10px) clamp(3px, 1cqi, 8px)',
          borderLeft: `1.5px solid ${palette.accent}`, background: `${palette.print}12`,
          color: palette.print, writingMode: 'vertical-rl', whiteSpace: 'nowrap',
          fontFamily: mincho, fontSize: 'clamp(7px, 3cqi, 15px)', letterSpacing: '.16em',
        }}
      >
        ことば選集
      </span>
      <div style={{ position: 'relative', minWidth: 0, padding: '6% 18% 7% 6%' }}>
        {(level || genre) && (
          <div className="kotoba-poster-meta">
            {level && <span style={{ color: palette.accent, borderBlockEnd: '1px solid currentColor', flexShrink: 0 }}>{level}</span>}
            {genre && <span style={{ overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{genre}</span>}
          </div>
        )}
        <div className="kotoba-poster-title">{title}</div>
        {subtitle && <div className="kotoba-poster-subtitle">{subtitle}</div>}
      </div>
    </div>
  );
}

const sealLabels = { 合格: 'Đạt', 済: 'Hoàn thành', 秀: 'Xuất sắc', 極: 'Đỉnh cao' };

type HankoStampProps = {
  text?: keyof typeof sealLabels;
  size?: number;
  animated?: boolean;
  className?: string;
};

export function HankoStamp({ text = '合格', size = 64, animated = false, className }: HankoStampProps) {
  const grainId = `kotoba-seal-grain-${useId()}`;
  const maskId = `${grainId}-mask`;

  return (
    <span
      role="img"
      aria-label={sealLabels[text]}
      className={['kotoba-hanko', animated && 'kotoba-hanko-stamp', className].filter(Boolean).join(' ')}
      style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}
    >
      <VisualStyles />
      <svg aria-hidden="true" width={size} height={size} viewBox="0 0 80 80" style={{ display: 'block' }}>
        <defs>
          <pattern id={grainId} width="9" height="11" patternUnits="userSpaceOnUse">
            <path d="M1 3l1.3-.4M6 9l.8-.65" fill="none" stroke="#000" strokeWidth=".55" opacity=".48" />
            <circle cx="6.7" cy="4.7" r=".45" fill="#000" opacity=".37" />
          </pattern>
          <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="80" height="80" style={{ maskType: 'luminance' }}>
            <rect width="80" height="80" fill="#fff" />
            <rect width="80" height="80" fill={`url(#${grainId})`} />
          </mask>
        </defs>
        <g transform="rotate(-8 40 40)" mask={`url(#${maskId})`}>
          <g fill="none" stroke="currentColor" strokeLinejoin="round">
            <path d="M39 5C59 4 74 19 75 39C76 60 60 74 41 75C21 76 5 61 5 41C4 21 19 6 39 5Z" strokeWidth="3" />
            <path d="M40 11C56 10 69 23 69 39C70 56 57 69 40 69C23 70 11 57 11 41C10 24 23 12 40 11Z" strokeWidth="1.1" opacity=".86" />
          </g>
          <text x="40" textAnchor="middle" fontFamily={mincho} fontWeight="900" fill="currentColor" lang="ja">
            {text === '合格' ? (
              <>
                <tspan x="40" y="37" fontSize="23">合</tspan>
                <tspan x="40" y="61" fontSize="23">格</tspan>
              </>
            ) : <tspan x="40" y="54" fontSize="40">{text}</tspan>}
          </text>
        </g>
      </svg>
    </span>
  );
}

export const JLPT_KANJI_META: Record<string, { kanji: string; meaning: string; accent: string }> = {
  N5: { kanji: '初', meaning: 'Khởi đầu', accent: 'var(--state-success, #476749)' },
  N4: { kanji: '歩', meaning: 'Vững bước', accent: sky },
  N3: { kanji: '道', meaning: 'Thành thạo', accent: ink },
  N2: { kanji: '磨', meaning: 'Mài giũa', accent: vermilion },
  N1: { kanji: '極', meaning: 'Đỉnh cao', accent: 'var(--md-sys-color-tertiary, #794960)' },
};

type JlptKanjiWatermarkProps = { level: string; className?: string };

export function JlptKanjiWatermark({ level, className }: JlptKanjiWatermarkProps) {
  const key = level.trim().toUpperCase();
  if (!Object.hasOwn(JLPT_KANJI_META, key)) return null;
  const { kanji, accent } = JLPT_KANJI_META[key];

  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 160 136"
      preserveAspectRatio="xMaxYMid meet"
      style={{ position: 'absolute', insetBlockStart: 0, insetInlineEnd: 0, width: 'min(62%, 12rem)', height: '100%', pointerEvents: 'none', color: accent }}
    >
      <text x="101" y="105" textAnchor="middle" fill="currentColor" opacity=".10" fontFamily={mincho} fontWeight="700" fontSize="97" lang="ja">{kanji}</text>
      <path d="M129 21C104 7 63 16 41 42C16 71 27 106 55 119C72 127 96 126 117 118C86 136 50 132 31 111C9 87 16 55 41 34C65 14 103 7 129 21Z" fill="currentColor" opacity=".14" />
      <path d="M22 67C30 41 55 24 79 20M38 115c11 8 27 11 45 11" fill="none" stroke="currentColor" strokeWidth=".7" strokeLinecap="round" opacity=".17" />
    </svg>
  );
}

function StudyDesk() {
  return (
    <>
      <path d="M27 119c31-10 119-13 191-2c-34 14-145 23-191 2Z" fill={sky} fillOpacity=".09" stroke="none" />
      <path d="M23 125c34-3 81 0 115-2m-95 8c35-1 57 1 83-1m44-5 41-1" stroke={glassBorder} />
      <path d="M40 68c24-7 50-5 71 4c17-14 41-21 67-15l9 49c-24-5-48 0-68 13c-25-11-50-13-76-6Z" fill={sky} fillOpacity=".14" />
      <path d="M42 63c23-7 47-4 69 7c19-14 40-20 64-16l7 46c-24-4-45 1-64 13c-23-10-47-12-71-6Z" fill={paper} />
      <path d="m111 70 7 43" />
      <path d="M51 73c17-5 38-2 53 5m-52 3c18-5 38-2 54 5m-53 3c19-5 39-1 54 5m-53 3c20-3 39 0 54 6" stroke={sky} strokeOpacity=".45" strokeWidth=".8" />
      <path d="M122 76c12-8 27-13 44-13m-43 21c13-8 29-13 44-13m-43 21c13-8 30-13 44-13m-42 21c14-8 30-13 43-13m-41-14 4 24m5-29 4 24m6-28 4 25m6-27 4 24" stroke={vermilion} strokeOpacity=".42" strokeWidth=".65" />
      <path d="m79 105 1 21 5-5 7 4-3-18" fill={vermilion} stroke="none" />
      <path d="M19 109l24 8 54 6c2.4.3 3 4 .3 4.7l-55-5.1-14-7.3Z" fill={ink} stroke="none" />
      <path d="m19 109 14 4.8 1.5 5.8-7-4.3Z" fill={sky} strokeWidth=".8" />
      <path d="m28 113 2.5 2.8m58 7.3-.4 3.5" stroke={paper} strokeWidth=".8" />
      <ellipse cx="196" cy="91" rx="28" ry="6" fill={sky} fillOpacity=".13" />
      <path d="M211 68c17-7 19 13 1 13" fill="none" />
      <path d="M175 66c1 15 6 25 20 25c14 0 20-9 21-25Z" fill={paper} />
      <path d="M181 73c2 9 6 15 14 16c12 0 16-6 18-16c-10 5-23 5-32 0Z" fill={sky} fillOpacity=".12" stroke="none" />
      <ellipse cx="195.5" cy="66" rx="20.5" ry="6" fill={paper} />
      <path d="M181 67c5-4 24-4 29 0c-5 4-24 4-29 0Z" fill={vermilion} fillOpacity=".25" stroke="none" />
      <path d="M189 55c-9-9 10-14 3-23m9 23c8-8-7-11-2-20c2-4 5-7 2-12" stroke={sky} strokeOpacity=".57" strokeWidth="1" />
    </>
  );
}

function CinemaLogin() {
  return (
    <>
      <path d="M22 118c24-11 124-12 166 4c-29 10-130 13-166-4Z" fill={sky} fillOpacity=".11" stroke="none" />
      <path d="M27 37h145q7 0 7 7v67q0 8-7 8H27q-8 0-8-8V45q0-8 8-8Z" fill={paper} />
      <rect x="36" y="49" width="126" height="58" rx="3" fill={sky} fillOpacity=".14" strokeOpacity=".76" />
      <path d="M37 51h124v13c-41-10-83-7-124 18Z" fill={sky} fillOpacity=".12" stroke="none" />
      <path d="M37 50h24c-5 18-15 25-24 28Zm124 0h-24c5 18 15 25 24 28Z" fill={vermilion} fillOpacity=".19" stroke="none" />
      <path d="M45 53c0 7-3 12-6 15m113-15c0 7 3 12 6 15" stroke={vermilion} strokeOpacity=".45" strokeWidth=".8" />
      <path d="M27 49v58m144-58v58" stroke={ink} strokeOpacity=".39" strokeWidth="4" strokeDasharray="3 6" strokeLinecap="butt" />
      <circle cx="99" cy="78" r="17.5" fill={paper} stroke={sky} strokeOpacity=".65" />
      <path d="M95 70q-2-1-2 1v14q0 2 2 1l11-6.8q2-1.2 0-2.5Z" fill={vermilion} stroke="none" />
      <path d="M71 122c20 0 35 1 55 0m-50 5h42" stroke={glassBorder} />
      <path d="M183 54h30q9 0 9 9v18q0 9-9 9h-3l1 12-13-12h-15q-9 0-9-9V63q0-9 9-9Z" fill={paper} stroke={vermilion} />
      <path d="M189 87h20q8 0 9-7c-4 6-16 6-29 7Z" fill={vermilion} fillOpacity=".19" stroke="none" />
      <text x="202" y="82" textAnchor="middle" fill={vermilion} stroke="none" fontFamily="var(--font-display, system-ui, sans-serif)" fontWeight="700" fontSize="22">A</text>
      <path d="M157 21h37q10 0 10 9v21q0 9-10 9h-23l-13 11 2-11h-3q-10 0-10-9V30q0-9 10-9Z" fill={paper} stroke={sky} />
      <path d="M153 33c0-4 3-7 7-7h24" stroke={sky} strokeOpacity=".45" strokeWidth="1" />
      <text x="175" y="50" textAnchor="middle" fill={ink} stroke="none" fontFamily={mincho} fontSize="25" fontWeight="700" lang="ja">あ</text>
      <path d="m212 39 7-5m-6 11 10-1" stroke={vermilion} strokeOpacity=".65" />
    </>
  );
}

function Celebration() {
  return (
    <>
      <path d="M61 128c25-8 88-10 118-4c-21 9-87 12-118 4Z" fill={sky} fillOpacity=".10" stroke="none" />
      <path d="m112 29-2-12m18 11 4-11m-36 15-6-9m57 10 8-11M50 64l-13-3m155 4 13-5m-18 38 9 5m-151-1 12-6" stroke={ink} strokeOpacity=".43" strokeWidth="1" />
      <path d="M34 38q6 0 7-8q1 8 7 8q-6 1-7 8q-1-7-7-8ZM198 37q5 0 6-6q1 6 6 6q-5 1-6 7q-1-6-6-7ZM168 112q5-1 6-7q1 6 6 7q-5 1-6 7q-1-6-6-7Z" fill={sky} fillOpacity=".73" stroke="none" />
      <path d="M58 27c8-1 13 4 15 11c-7 1-14-3-15-11Zm126-9c1 8-3 13-10 14c0-6 4-13 10-14Zm28 59c-3 7-9 9-15 6c4-5 9-7 15-6ZM44 85c5-1 11 2 14 7c-7 2-13 0-14-7Zm32 25c-1 7-5 11-11 12c0-6 4-11 11-12Z" fill={vermilion} fillOpacity=".44" stroke="none" />
      <path d="M51 69C82 25 154 18 188 59L160 86c-22-24-60-22-79 6Z" fill={paper} />
      <path d="M51 69C82 25 154 18 188 59L160 86c-22-24-60-22-79 6Z" fill={vermilion} fillOpacity=".20" stroke="none" />
      <path d="M53 68c20-26 53-39 87-35c-31 2-59 13-79 41Z" fill={vermilion} fillOpacity=".27" stroke="none" />
      <path d="M57 74c27-36 93-49 126-10" stroke={vermilion} strokeOpacity=".64" strokeWidth="1.1" />
      <path d="M81 92l37 28q4 3 7-1l35-33c-22-24-60-22-79 6Z" fill={paper} />
      <path d="m70 51 51 69M94 38l27 82m-2-86 2 86m25-85-25 85m48-77-48 77" stroke={ink} strokeOpacity=".51" strokeWidth="1" />
      <path d="m81 92 37 28q4 3 7-1l35-33" strokeWidth="2" />
      <circle cx="121" cy="119" r="2.5" fill={vermilion} stroke="none" />
      <path d="M122 122c5 6 10 7 14 5c3-3 0-6-3-5c-4 2 0 9 8 10" stroke={vermilion} strokeWidth="1" />
    </>
  );
}

function EmptyVideo() {
  return (
    <>
      <path d="M22 125c26-12 160-14 197-3c-39 13-158 17-197 3Z" fill={sky} fillOpacity=".10" stroke="none" />
      <path d="M26 132c34-2 70 1 105-1m27-2 42-1" stroke={glassBorder} />
      <path d="M49 65h126v49q0 7-7 7H56q-7 0-7-7Z" fill={paper} />
      <path d="M51 89c23-13 78-10 122 8v17q0 5-6 5H57q-6 0-6-6Z" fill={sky} fillOpacity=".13" stroke="none" />
      <path d="M49 64h126v17H49Z" fill={ink} fillOpacity=".12" />
      <path d="m63 65 12 16m9-16 12 16m9-16 12 16m9-16 12 16m9-16 12 16" stroke={ink} strokeOpacity=".62" strokeWidth="2" />
      <path d="M47 52l117-30q5-1 6 4l3 10L51 68Z" fill={paper} />
      <path d="m47 52 117-30q5-1 6 4l3 10L51 68Z" fill={ink} fillOpacity=".15" stroke="none" />
      <path d="m58 50 16 12m5-17 16 11m4-16 16 11m4-16 16 11m4-16 16 11" stroke={ink} strokeOpacity=".62" strokeWidth="2" />
      <circle cx="54" cy="64" r="3" fill={vermilion} stroke="none" />
      <path d="M62 101h100" stroke={glassBorder} strokeDasharray="1 3" />
      <path d="M75 99v4m9-7v10m9-14v18m9-15v12m9-17v22m9-18v14m9-11v8m9-13v18m9-12v6" stroke={sky} strokeOpacity=".65" strokeWidth="1.8" />
      <path d="M177 77c5-9 11-9 17-4c4 4 5 8 4 11" stroke={vermilion} strokeOpacity=".59" />
      <g transform="rotate(9 194 101)">
        <path d="M180 87l8-7h20v36h-28Z" fill={paper} stroke={vermilion} />
        <path d="M185 112h18" stroke={vermilion} strokeOpacity=".38" />
        <circle cx="189" cy="85" r="1.35" fill={vermilion} stroke="none" />
        <text x="194" y="106" textAnchor="middle" fill={vermilion} stroke="none" fontFamily={mincho} fontSize="17" lang="ja">音</text>
      </g>
    </>
  );
}

const editorialScenes = {
  'study-desk': StudyDesk,
  'cinema-login': CinemaLogin,
  celebration: Celebration,
  'empty-video': EmptyVideo,
};

type EditorialIllustrationProps = {
  variant: keyof typeof editorialScenes;
  className?: string;
};

export function EditorialIllustration({ variant, className }: EditorialIllustrationProps) {
  const Scene = editorialScenes[variant];

  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 240 150" fill="none" stroke={ink} strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
      <Scene />
    </svg>
  );
}

export function ScreentoneAccent({ className }: { className?: string }) {
  const dotsId = `kotoba-screentone-${useId()}`;
  const fadeId = `${dotsId}-fade`;
  const maskId = `${dotsId}-mask`;

  return (
    <>
      <VisualStyles />
      <svg
        aria-hidden="true"
        className={['kotoba-screentone', 'opacity-[0.06] dark:opacity-[0.09]', className].filter(Boolean).join(' ')}
        viewBox="0 0 120 90"
        style={{ color: ink, pointerEvents: 'none' }}
      >
        <defs>
          <pattern id={dotsId} width="6" height="6" patternUnits="userSpaceOnUse">
            <circle cx="1.5" cy="1.5" r="1.1" fill="currentColor" />
            <circle cx="4.5" cy="4.5" r="1.1" fill="currentColor" />
          </pattern>
          <radialGradient id={fadeId} cx="1" cy="0" r="1">
            <stop offset="8%" stopColor="#fff" />
            <stop offset="100%" stopColor="#fff" stopOpacity="0" />
          </radialGradient>
          <mask id={maskId}>
            <rect width="120" height="90" fill={`url(#${fadeId})`} />
          </mask>
        </defs>
        <rect width="120" height="90" fill={`url(#${dotsId})`} mask={`url(#${maskId})`} />
      </svg>
    </>
  );
}

export type PukuMood = 'idle' | 'thinking' | 'happy' | 'curious' | 'wink' | 'excited' | 'speaking';

type PukuEyesProps = {
  mood?: PukuMood;
  compact?: boolean;
  scale?: number;
};

export function PukuEyes({ mood = 'idle', compact = false, scale = 1 }: PukuEyesProps) {
  const eyeWidth = mood === 'curious' ? 8.4 : 7.2;
  const baseW = compact ? 16 : 28;
  const baseH = compact ? 14 : 24;

  return (
    <>
      <VisualStyles />
      <svg
        aria-hidden="true"
        className="puku-face kotoba-puku-eyes"
        data-mood={mood}
        width={Math.round(baseW * scale)}
        height={Math.round(baseH * scale)}
        viewBox="0 0 28 24"
        fill="currentColor"
      >
        {mood === 'happy' ? (
          <>
            <path
              d="M2.5 14Q6.5 5.5 10.5 14m7 0q4-8.5 8 0"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <circle cx="3" cy="18.2" r="1.7" fill="#ff7d99" opacity=".55" />
            <circle cx="25" cy="18.2" r="1.7" fill="#ff7d99" opacity=".55" />
          </>
        ) : mood === 'wink' ? (
          <>
            <rect x="2.5" y="2.5" width="7.2" height="17" rx="3.6" />
            <circle cx="5.2" cy="6.2" r="1.25" fill={paper} />
            <path
              d="M17.5 11.5L24.5 8.2M17.5 11.5L24.5 14.8"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="3.2" cy="20.4" r="1.5" fill="#ff7d99" opacity=".48" />
            <circle cx="24.8" cy="20.4" r="1.5" fill="#ff7d99" opacity=".48" />
          </>
        ) : mood === 'excited' ? (
          <g className="kotoba-puku-excited">
            <path
              d="M3 6.5L10.5 11.5L3 16.5M25 6.5L17.5 11.5L25 16.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="3.5" cy="20.5" r="1.8" fill="#ff7d99" opacity=".62" />
            <circle cx="24.5" cy="20.5" r="1.8" fill="#ff7d99" opacity=".62" />
          </g>
        ) : mood === 'speaking' ? (
          <g className="kotoba-puku-speak">
            {[2.5, 18.3].map((x) => (
              <rect key={x} x={x} y="2" width="7.2" height="16.5" rx="3.6" />
            ))}
            <circle cx="5.2" cy="5.8" r="1.25" fill={paper} />
            <circle cx="21" cy="5.8" r="1.25" fill={paper} />
            <path
              d="M11.6 19.2q2.4 2.8 4.8 0"
              fill="none"
              stroke="#d4382c"
              strokeWidth="1.9"
              strokeLinecap="round"
            />
            <circle cx="3" cy="19.5" r="1.6" fill="#ff7d99" opacity=".52" />
            <circle cx="25" cy="19.5" r="1.6" fill="#ff7d99" opacity=".52" />
          </g>
        ) : (
          <g className={mood === 'thinking' ? 'kotoba-puku-look' : undefined}>
            {[6.1, 21.9].map((center) => (
              <rect
                key={center}
                className={mood === 'idle' ? 'kotoba-puku-blink' : undefined}
                x={center - eyeWidth / 2}
                y="2.5"
                width={eyeWidth}
                height="17"
                rx={eyeWidth / 2}
              />
            ))}
            {mood === 'curious' && (
              <>
                <circle cx="5.4" cy="6.4" r="1.45" fill={paper} />
                <circle cx="21.2" cy="6.4" r="1.45" fill={paper} />
              </>
            )}
          </g>
        )}
        {mood === 'thinking' && (
          <g fill={sky}>
            {[10, 14, 18].map((cx, i) => (
              <circle key={cx} className="kotoba-puku-thought" cx={cx} cy="22" r="1.25"
                style={{ animationDelay: `${i * 130}ms` }} />
            ))}
          </g>
        )}
      </svg>
    </>
  );
}

type SakuraItem = {
  kind: 'petal' | 'blossom';
  left: string;
  top: string;
  size: number;
  duration: string;
  delay: string;
  rotate: string;
  spin: string;
  opacity: number;
  color: string;
};

const SAKURA_ITEMS: readonly SakuraItem[] = [
  // Top-entry lanes (26 items: dense diagonal shower across top edge)
  { kind: 'blossom', left: '-10%', top: '-8%', size: 46, duration: '34s', delay: '-2s', rotate: '-18deg', spin: '165deg', opacity: 0.64, color: '#f472b6' },
  { kind: 'petal', left: '-5%', top: '-10%', size: 22, duration: '20s', delay: '-15s', rotate: '34deg', spin: '275deg', opacity: 0.8, color: '#fb7185' },
  { kind: 'petal', left: '0%', top: '-9%', size: 29, duration: '24s', delay: '-11s', rotate: '22deg', spin: '240deg', opacity: 0.78, color: '#f43f5e' },
  { kind: 'petal', left: '4%', top: '-12%', size: 19, duration: '19s', delay: '-4s', rotate: '-28deg', spin: '290deg', opacity: 0.82, color: '#e11d74' },
  { kind: 'petal', left: '8%', top: '-9%', size: 34, duration: '29s', delay: '-20s', rotate: '-14deg', spin: '210deg', opacity: 0.72, color: '#ec4899' },
  { kind: 'petal', left: '12%', top: '-11%', size: 24, duration: '22s', delay: '-6s', rotate: '35deg', spin: '270deg', opacity: 0.8, color: '#fb7185' },
  { kind: 'petal', left: '16%', top: '-12%', size: 21, duration: '20s', delay: '-13s', rotate: '-22deg', spin: '280deg', opacity: 0.82, color: '#e11d74' },
  { kind: 'blossom', left: '20%', top: '-10%', size: 40, duration: '36s', delay: '-27s', rotate: '-25deg', spin: '150deg', opacity: 0.62, color: '#f472b6' },
  { kind: 'petal', left: '24%', top: '-8%', size: 28, duration: '25s', delay: '-1s', rotate: '16deg', spin: '230deg', opacity: 0.76, color: '#f472b6' },
  { kind: 'petal', left: '28%', top: '-11%', size: 32, duration: '27s', delay: '-15s', rotate: '12deg', spin: '225deg', opacity: 0.76, color: '#ec4899' },
  { kind: 'petal', left: '32%', top: '-10%', size: 20, duration: '18s', delay: '-8s', rotate: '-36deg', spin: '295deg', opacity: 0.82, color: '#f43f5e' },
  { kind: 'blossom', left: '36%', top: '-9%', size: 34, duration: '32s', delay: '-16s', rotate: '20deg', spin: '165deg', opacity: 0.64, color: '#fb7185' },
  { kind: 'petal', left: '40%', top: '-11%', size: 23, duration: '21s', delay: '-3s', rotate: '-30deg', spin: '260deg', opacity: 0.8, color: '#f43f5e' },
  { kind: 'petal', left: '44%', top: '-12%', size: 27, duration: '24s', delay: '-17s', rotate: '-28deg', spin: '255deg', opacity: 0.76, color: '#fb7185' },
  { kind: 'petal', left: '48%', top: '-9%', size: 38, duration: '31s', delay: '-23s', rotate: '28deg', spin: '195deg', opacity: 0.7, color: '#fda4af' },
  { kind: 'petal', left: '52%', top: '-11%', size: 25, duration: '23s', delay: '-9s', rotate: '-32deg', spin: '255deg', opacity: 0.78, color: '#e11d74' },
  { kind: 'blossom', left: '56%', top: '-10%', size: 44, duration: '38s', delay: '-10s', rotate: '-10deg', spin: '145deg', opacity: 0.62, color: '#f472b6' },
  { kind: 'petal', left: '60%', top: '-12%', size: 35, duration: '30s', delay: '-22s', rotate: '24deg', spin: '205deg', opacity: 0.72, color: '#ec4899' },
  { kind: 'petal', left: '64%', top: '-8%', size: 26, duration: '25s', delay: '-18s', rotate: '40deg', spin: '250deg', opacity: 0.78, color: '#ec4899' },
  { kind: 'petal', left: '68%', top: '-10%', size: 29, duration: '25s', delay: '-6s', rotate: '22deg', spin: '240deg', opacity: 0.76, color: '#fb7185' },
  { kind: 'petal', left: '72%', top: '-11%', size: 31, duration: '28s', delay: '-14s', rotate: '-16deg', spin: '215deg', opacity: 0.74, color: '#fb7185' },
  { kind: 'petal', left: '76%', top: '-12%', size: 22, duration: '21s', delay: '-19s', rotate: '-8deg', spin: '265deg', opacity: 0.8, color: '#f43f5e' },
  { kind: 'petal', left: '80%', top: '-9%', size: 25, duration: '23s', delay: '-5s', rotate: '18deg', spin: '245deg', opacity: 0.78, color: '#f43f5e' },
  { kind: 'blossom', left: '84%', top: '-10%', size: 38, duration: '35s', delay: '-26s', rotate: '8deg', spin: '160deg', opacity: 0.64, color: '#f472b6' },
  { kind: 'petal', left: '88%', top: '-11%', size: 20, duration: '19s', delay: '-11s', rotate: '26deg', spin: '285deg', opacity: 0.8, color: '#ec4899' },
  { kind: 'petal', left: '18%', top: '-10%', size: 27, duration: '26s', delay: '-22s', rotate: '15deg', spin: '235deg', opacity: 0.74, color: '#fda4af' },

  // Left-entry lanes (22 items: dense diagonal stream across left edge)
  { kind: 'petal', left: '-8%', top: '2%', size: 33, duration: '28s', delay: '-9s', rotate: '14deg', spin: '220deg', opacity: 0.76, color: '#fb7185' },
  { kind: 'petal', left: '-9%', top: '7%', size: 20, duration: '19s', delay: '-3s', rotate: '-20deg', spin: '290deg', opacity: 0.82, color: '#f43f5e' },
  { kind: 'petal', left: '-9%', top: '12%', size: 24, duration: '23s', delay: '-18s', rotate: '-24deg', spin: '260deg', opacity: 0.8, color: '#ec4899' },
  { kind: 'blossom', left: '-10%', top: '17%', size: 36, duration: '33s', delay: '-25s', rotate: '-26deg', spin: '170deg', opacity: 0.64, color: '#ec4899' },
  { kind: 'blossom', left: '-10%', top: '22%', size: 50, duration: '39s', delay: '-4s', rotate: '-12deg', spin: '140deg', opacity: 0.6, color: '#f472b6' },
  { kind: 'petal', left: '-8%', top: '27%', size: 29, duration: '26s', delay: '-21s', rotate: '32deg', spin: '235deg', opacity: 0.76, color: '#f43f5e' },
  { kind: 'petal', left: '-8%', top: '32%', size: 21, duration: '20s', delay: '-15s', rotate: '42deg', spin: '285deg', opacity: 0.82, color: '#f43f5e' },
  { kind: 'petal', left: '-9%', top: '36%', size: 36, duration: '32s', delay: '-12s', rotate: '-18deg', spin: '200deg', opacity: 0.72, color: '#f472b6' },
  { kind: 'petal', left: '-8%', top: '41%', size: 25, duration: '22s', delay: '-2s', rotate: '26deg', spin: '275deg', opacity: 0.82, color: '#e11d74' },
  { kind: 'petal', left: '-9%', top: '46%', size: 30, duration: '26s', delay: '-16s', rotate: '-14deg', spin: '230deg', opacity: 0.76, color: '#f472b6' },
  { kind: 'blossom', left: '-10%', top: '51%', size: 42, duration: '36s', delay: '-28s', rotate: '10deg', spin: '155deg', opacity: 0.62, color: '#fb7185' },
  { kind: 'petal', left: '-8%', top: '56%', size: 19, duration: '18s', delay: '-7s', rotate: '-32deg', spin: '295deg', opacity: 0.82, color: '#ec4899' },
  { kind: 'petal', left: '-8%', top: '60%', size: 31, duration: '27s', delay: '-20s', rotate: '-20deg', spin: '225deg', opacity: 0.74, color: '#ec4899' },
  { kind: 'petal', left: '-8%', top: '65%', size: 27, duration: '25s', delay: '-11s', rotate: '16deg', spin: '240deg', opacity: 0.78, color: '#fb7185' },
  { kind: 'petal', left: '-9%', top: '70%', size: 26, duration: '24s', delay: '-4s', rotate: '36deg', spin: '245deg', opacity: 0.78, color: '#f43f5e' },
  { kind: 'blossom', left: '-10%', top: '75%', size: 36, duration: '34s', delay: '-17s', rotate: '-16deg', spin: '160deg', opacity: 0.64, color: '#f472b6' },
  { kind: 'petal', left: '-8%', top: '79%', size: 35, duration: '31s', delay: '-24s', rotate: '-10deg', spin: '205deg', opacity: 0.72, color: '#fda4af' },
  { kind: 'petal', left: '-9%', top: '84%', size: 24, duration: '22s', delay: '-13s', rotate: '20deg', spin: '260deg', opacity: 0.8, color: '#fb7185' },
  { kind: 'petal', left: '-8%', top: '14%', size: 22, duration: '21s', delay: '-8s', rotate: '28deg', spin: '270deg', opacity: 0.8, color: '#fda4af' },
  { kind: 'petal', left: '-8%', top: '38%', size: 23, duration: '21s', delay: '-19s', rotate: '-22deg', spin: '265deg', opacity: 0.78, color: '#fb7185' },
  { kind: 'blossom', left: '-10%', top: '62%', size: 32, duration: '31s', delay: '-6s', rotate: '18deg', spin: '175deg', opacity: 0.64, color: '#fb7185' },
  { kind: 'petal', left: '-9%', top: '88%', size: 21, duration: '20s', delay: '-15s', rotate: '-26deg', spin: '280deg', opacity: 0.8, color: '#e11d74' },

  // Extra mid-diagonal fill lanes (keeps entire viewport lively without extra filter cost)
  { kind: 'petal', left: '6%', top: '-8%', size: 26, duration: '23s', delay: '-17s', rotate: '25deg', spin: '255deg', opacity: 0.78, color: '#f472b6' },
  { kind: 'petal', left: '22%', top: '-8%', size: 22, duration: '21s', delay: '-9s', rotate: '-18deg', spin: '270deg', opacity: 0.8, color: '#f43f5e' },
  { kind: 'petal', left: '38%', top: '-8%', size: 30, duration: '26s', delay: '-21s', rotate: '14deg', spin: '235deg', opacity: 0.76, color: '#ec4899' },
  { kind: 'blossom', left: '50%', top: '-8%', size: 36, duration: '33s', delay: '-5s', rotate: '-12deg', spin: '160deg', opacity: 0.64, color: '#fb7185' },
  { kind: 'petal', left: '-7%', top: '10%', size: 27, duration: '24s', delay: '-14s', rotate: '30deg', spin: '250deg', opacity: 0.78, color: '#f472b6' },
  { kind: 'petal', left: '-7%', top: '24%', size: 23, duration: '22s', delay: '-6s', rotate: '-26deg', spin: '275deg', opacity: 0.8, color: '#e11d74' },
  { kind: 'petal', left: '-7%', top: '44%', size: 28, duration: '25s', delay: '-18s', rotate: '18deg', spin: '240deg', opacity: 0.76, color: '#f43f5e' },
  { kind: 'petal', left: '-7%', top: '58%', size: 24, duration: '23s', delay: '-10s', rotate: '-15deg', spin: '260deg', opacity: 0.78, color: '#fda4af' },
];

/** Cánh hoa anh đào trôi chéo từ góc trên-trái xuống dưới-phải trong vùng nội dung chính (không hiện ở sidebar).
 *  Tối ưu hiệu năng: dùng 1 SVG <symbol> dùng chung, thuần GPU transform/opacity (không filter blur), React.memo, và giảm mật độ trên màn hình nhỏ. */
export const SakuraDriftBackdrop = memo(function SakuraDriftBackdrop() {
  const uid = useId();
  const petalId = `${uid}-sakura-petal`;
  const blossomId = `${uid}-sakura-blossom`;

  return (
    <div
      aria-hidden="true"
      data-glass-skip=""
      className="kotoba-sakura-stage pointer-events-none select-none sticky top-0 h-[100dvh] -mb-[100dvh] w-full overflow-hidden z-0"
    >
      <svg width="0" height="0" className="absolute" aria-hidden="true" focusable="false">
        <defs>
          <symbol id={petalId} viewBox="0 0 32 36">
            <path
              d="M16 34C6.5 26 2.5 14.5 7.4 5.8C9.2 2.6 12.6 3.2 14.7 6.8L16 9.2L17.3 6.8C19.4 3.2 22.8 2.6 24.6 5.8C29.5 14.5 25.5 26 16 34Z"
              fill="currentColor"
              fillOpacity="0.92"
            />
            <path
              d="M16 30.5C10.5 24 8.2 15.5 11.2 9.4C12.8 11.4 14.6 13.8 16 17.5C17.4 13.8 19.2 11.4 20.8 9.4C23.8 15.5 21.5 24 16 30.5Z"
              fill="#fff5f7"
              fillOpacity="0.52"
            />
          </symbol>
          <symbol id={blossomId} viewBox="0 0 64 64">
            {[0, 72, 144, 216, 288].map((angle) => (
              <g key={angle} transform={`rotate(${angle} 32 32)`}>
                <path
                  d="M32 30C25 22 23 11 28.2 5.4C29.8 3.7 31 6.4 32 9C33 6.4 34.2 3.7 35.8 5.4C41 11 39 22 32 30Z"
                  fill="currentColor"
                  fillOpacity="0.88"
                />
                <path
                  d="M32 27C28.5 21 27.6 14 30.2 10.2C31.2 12.2 31.8 14 32 16C32.2 14 32.8 12.2 33.8 10.2C36.4 14 35.5 21 32 27Z"
                  fill="#fff5f7"
                  fillOpacity="0.48"
                />
              </g>
            ))}
            <circle cx="32" cy="32" r="4.2" fill="#f59e0b" fillOpacity="0.88" />
            <circle cx="32" cy="32" r="1.9" fill="#fef3c7" />
          </symbol>
        </defs>
      </svg>
      {SAKURA_ITEMS.filter((_, i) => i % 4 === 0).map((item, idx) => (
        <span
          key={`${item.kind}-${idx}`}
          className="kotoba-sakura-petal"
          style={
            {
              left: item.left,
              top: item.top,
              color: item.color,
              '--s-dur': item.duration,
              '--s-delay': item.delay,
              '--s-rot': item.rotate,
              '--s-spin': item.spin,
              '--s-op': item.opacity * 0.52,
            } as CSSProperties
          }
        >
          <svg
            aria-hidden="true"
            width={item.size}
            height={item.kind === 'blossom' ? item.size : Math.round(item.size * 1.15)}
            viewBox={item.kind === 'blossom' ? '0 0 64 64' : '0 0 32 36'}
            fill="none"
          >
            <use href={`#${item.kind === 'blossom' ? blossomId : petalId}`} />
          </svg>
        </span>
      ))}
    </div>
  );
});

/** Giữ alias tương thích cũ. */
export const KanjiDriftBackdrop = SakuraDriftBackdrop;
