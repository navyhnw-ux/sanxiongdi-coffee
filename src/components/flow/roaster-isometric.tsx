/** 原创等距线稿：电热红外烘豆机（无曲线屏、非 Cropster/MineralSoft 素材） */
export function RoasterIsometric({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 280 200"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden
    >
      <g stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round">
        {/* floor plane */}
        <path d="M20 150 L140 190 L260 150 L140 110 Z" opacity="0.35" />
        {/* drum body */}
        <ellipse cx="140" cy="118" rx="58" ry="22" />
        <path d="M82 118 L82 78 C82 66 108 58 140 58 C172 58 198 66 198 78 L198 118" />
        <ellipse cx="140" cy="78" rx="58" ry="20" />
        {/* infrared heater bars above drum */}
        <path d="M96 52 L184 52" opacity="0.7" />
        <path d="M100 46 L180 46" opacity="0.55" />
        <path d="M104 40 L176 40" opacity="0.4" />
        {/* heater frame */}
        <path d="M92 40 L92 56 M188 40 L188 56" />
        <path d="M92 40 L188 40" />
        {/* front chute */}
        <path d="M198 100 L228 112 L228 132 L198 120 Z" />
        <path d="M228 112 L242 106 L242 126 L228 132" />
        {/* hopper */}
        <path d="M118 58 L118 36 L140 28 L162 36 L162 58" />
        <path d="M118 36 L140 28 L162 36" />
        {/* stand legs */}
        <path d="M100 130 L92 168 M180 130 L188 168" />
        <path d="M88 168 L120 178 M160 178 L192 168" opacity="0.8" />
        {/* bean sack accent (left) */}
        <path d="M36 128 C28 136 30 158 44 162 C58 166 70 152 66 138 C62 124 44 120 36 128 Z" />
        <path d="M40 134 L60 146" opacity="0.5" />
        <path d="M44 142 L56 150" opacity="0.5" />
      </g>
    </svg>
  );
}
