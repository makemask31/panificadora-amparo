/** O padeiro da proposta (SVG de perfil com membros articulados para a caminhada). */
function Perna({ classe, calca, bota }: { classe: string; calca: string; bota: string }) {
  return (
    <g className={`pd-perna ${classe}`}>
      <rect x="27.6" y="78" width="8.8" height="25" rx="3.6" fill={calca} />
      <rect x="31.2" y="80" width="1.6" height="21" fill="#fff" opacity=".12" />
      <g className="pd-canela">
        <rect x="28.2" y="99" width="7.6" height="21" rx="3.2" fill={calca} />
        <rect x="31.2" y="100" width="1.5" height="17" fill="#fff" opacity=".12" />
        <path d="M27.6 117.5h8.6c4.6 0 7.4 2.6 7.6 5.6v1.9H27.6Z" fill={bota} />
      </g>
    </g>
  );
}

function Braco({ classe, cor }: { classe: string; cor: string }) {
  return (
    <g className={`pd-braco ${classe}`}>
      <rect x="27.4" y="47.5" width="7.4" height="18" rx="3.6" fill={cor} />
      <g className="pd-antebraco">
        <rect x="27.8" y="62.5" width="6.6" height="14" rx="3.2" fill={cor} />
        <rect x="27.8" y="72.6" width="6.6" height="1.8" fill="#CF9A45" />
        <circle cx="31.1" cy="78.4" r="3.4" fill="#E7B48F" />
      </g>
    </g>
  );
}

export function PadeiroSvg({ pose }: { pose: "parado" | "andando" | "acenando" }) {
  return (
    <svg
      className={`padeiro-svg padeiro-svg--${pose}`}
      viewBox="0 0 64 128"
      aria-hidden="true"
      focusable="false"
    >
      <g className="pd-corpo">
        <Perna classe="pd-perna--tras" calca="#141B38" bota="#2A1E17" />
        <Braco classe="pd-braco--tras" cor="#D9CDB4" />
        <path d="M23 50.5Q23.5 46 31 45.5Q39.5 46 40.5 51L41.4 84.5H21.8Z" fill="#F8F2E4" />
        <path d="M39.6 50 40.6 84.5H38.2L37.4 50Z" fill="#DDD0B6" opacity=".7" />
        <circle cx="38.6" cy="55" r=".95" fill="#CF9A45" />
        <circle cx="38.9" cy="60" r=".95" fill="#CF9A45" />
        <path d="M22.2 64H41.2L42 92H21.4Z" fill="#1A2342" />
        <rect x="22.1" y="64" width="19.2" height="1.7" fill="#CF9A45" />
        <rect
          x="27"
          y="71"
          width="9"
          height="6"
          rx="1.2"
          fill="none"
          stroke="#CF9A45"
          strokeWidth=".8"
          opacity=".8"
        />
        <rect x="27.4" y="43.2" width="9" height="4.6" rx="1.5" fill="#F8F2E4" />
        <rect x="27.4" y="46.4" width="9" height="1" fill="#CF9A45" />
        <path
          d="M26.6 31h11.2c2 0 2.9 1.6 2.9 3.6v.8l1.6 2.2-1.6.7v1.7c0 2.4-1.9 4.1-4.2 4.1h-6.1c-2.3 0-3.8-1.8-3.8-4Z"
          fill="#E7B48F"
        />
        <path d="M26.6 38.5c1.2 3.2 3 4.8 5.4 5.4" stroke="#B9784F" strokeWidth="1.1" fill="none" />
        <circle cx="36.6" cy="35.2" r=".75" fill="#2b1b12" />
        <path
          d="M20.4 35.4C17.6 30 17.2 24 21.4 21.2 18.8 14.6 24 8.8 29.4 10.6 31 4.4 40 4.2 41.6 10.2 47.4 11.2 47.6 20.4 42.6 22.8 44 27 44 31.6 43.6 35.6 40 34 36 33.4 31.6 33.6 27 33.8 23.6 34.4 20.4 35.4Z"
          fill="#FBF6EA"
        />
        <path
          d="M27.4 13c-1.6 5-1.5 12 0 20M34.2 9c1 8 1 18 0 25M40.4 12.5c1.2 6 .8 12-.4 19.6"
          stroke="#E2D6BC"
          strokeWidth="1"
          fill="none"
          strokeLinecap="round"
        />
        <path
          d="M20.6 30.8c4-1.2 8-1.7 11.4-1.6 4.2 0 8 .6 11.6 1.8l.1 3.2c-3.6-1.4-7.6-2-11.7-2.1-4 0-7.6.6-11.2 1.9Z"
          fill="#EADFC4"
        />
        <Perna classe="pd-perna--frente" calca="#1A2342" bota="#2A1E17" />
        <Braco classe="pd-braco--frente" cor="#F8F2E4" />
      </g>
    </svg>
  );
}
