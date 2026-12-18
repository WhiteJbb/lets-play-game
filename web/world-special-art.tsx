import "./world-special-art.css";

export type WorldSpecialKind =
  "bank" | "cruise" | "airport" | "travel_card" | "transfer";

/** Original illustration in the same cream, brass and green as the printed game. */
export function WorldSpecialArt({
  kind,
  compact = false,
}: {
  kind: WorldSpecialKind;
  compact?: boolean;
}) {
  return (
    <span
      className="worldSpecialArt"
      data-special-art={kind}
      data-compact={compact || undefined}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 200 132"
        role="presentation"
        fill="none"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        {kind === "bank" ? (
          <>
            <ellipse
              cx="100"
              cy="117"
              rx="73"
              ry="8"
              fill="#13241f"
              opacity=".25"
            />
            <path
              d="M29 111H171L183 120H17Z"
              fill="#a38250"
              stroke="#6d5b3e"
              strokeWidth="2"
            />
            <path
              d="M38 102H162L171 111H29Z"
              fill="#dfc999"
              stroke="#a99161"
              strokeWidth="2"
            />
            <path
              d="M44 56H156V102H44Z"
              fill="#dbc69a"
              stroke="#b19560"
              strokeWidth="2"
            />
            <path
              d="M82 77Q100 62 118 77V102H82Z"
              fill="#34594e"
              stroke="#a08855"
              strokeWidth="3"
            />
            <path
              d="M100 76V102M88 89H95M105 89H112"
              stroke="#d5ba80"
              strokeWidth="2"
            />
            {[51, 75, 125, 149].map((x) => (
              <g key={x}>
                <path
                  d={`M${x - 6} 65H${x + 6}L${x + 8} 99H${x - 8}Z`}
                  fill="#fff0cb"
                  stroke="#ac9465"
                  strokeWidth="2"
                />
                <path
                  d={`M${x - 10} 64H${x + 10}M${x - 11} 100H${x + 11}`}
                  stroke="#ad8d54"
                  strokeWidth="4"
                />
              </g>
            ))}
            <path
              d="M34 53H166V65H34Z"
              fill="#b9975c"
              stroke="#765f3c"
              strokeWidth="1.5"
            />
            <path
              d="M29 42L100 12L171 42Z"
              fill="#ead7ac"
              stroke="#a2814b"
              strokeWidth="3"
            />
            <path d="M49 38L100 20L151 38" stroke="#9a7848" strokeWidth="2" />
            <circle cx="100" cy="30" r="6" fill="#a2814b" />
            <rect
              x="37"
              y="44"
              width="126"
              height="18"
              rx="1"
              fill="#28463c"
              stroke="#b89b61"
            />
            <text
              x="100"
              y="57"
              fontFamily="Georgia, serif"
              fontSize="13"
              fontWeight="bold"
              fill="#f4dfaf"
              textAnchor="middle"
              letterSpacing="3"
            >
              BANK
            </text>
          </>
        ) : kind === "cruise" ? (
          <>
            <path
              d="M17 113Q37 106 57 113T97 113T137 113T177 113M25 122Q45 115 65 122T105 122T145 122T185 122"
              stroke="#7eaaa2"
              strokeWidth="3"
            />
            <path
              d="M24 86H185L161 107H45Z"
              fill="#365b55"
              stroke="#183831"
              strokeWidth="2"
            />
            <path d="M37 86H174L158 95H46Z" fill="#cfaa69" />
            <path
              d="M50 60H150L165 86H44Z"
              fill="#eee0bc"
              stroke="#967b4e"
              strokeWidth="2"
            />
            <path
              d="M59 42H139L149 60H52Z"
              fill="#fff0d0"
              stroke="#967b4e"
              strokeWidth="2"
            />
            <path
              d="M95 22H114V42H95Z"
              fill="#ac784d"
              stroke="#805438"
              strokeWidth="2"
            />
            <path d="M92 22H118V31H92Z" fill="#28483e" />
            <path
              d="M76 37V18L88 23L76 28"
              fill="#d2ad70"
              stroke="#6c8d7c"
              strokeWidth="2"
            />
            {[63, 77, 91, 105, 119, 133].map((x) => (
              <rect
                key={x}
                x={x}
                y="49"
                width="8"
                height="6"
                fill="#365b55"
                rx="1"
              />
            ))}
            {[59, 78, 97, 116, 135, 154].map((x) => (
              <circle
                key={x}
                cx={x}
                cy="73"
                r="4.5"
                fill="#2e5046"
                stroke="#bda66f"
                strokeWidth="1.5"
              />
            ))}
          </>
        ) : kind === "airport" ? (
          <>
            <ellipse
              cx="99"
              cy="112"
              rx="65"
              ry="9"
              fill="#142b27"
              opacity=".2"
            />
            <g transform="rotate(-23 100 65)">
              <path
                d="M99 12Q108 18 108 30L109 50L171 75L171 84L108 69L105 94L126 109L126 115L100 108L74 115L74 109L95 94L92 69L29 84L29 75L91 50L92 30Q92 18 99 12Z"
                fill="#e4d4ab"
                stroke="#a58e5f"
                strokeWidth="2.5"
              />
              <path
                d="M99 14Q105 27 105 50L103 98L100 108L97 98L95 50Q95 27 99 14"
                fill="#f7edcf"
              />
              <path d="M94 34Q100 28 106 34" stroke="#365b55" strokeWidth="4" />
              <path
                d="M30 79L91 61M109 61L170 79"
                stroke="#47685d"
                strokeWidth="4"
              />
              <path
                d="M84 66H91M109 66H116"
                stroke="#b98e58"
                strokeWidth="2.5"
              />
            </g>
          </>
        ) : kind === "travel_card" ? (
          <>
            <g transform="rotate(-14 92 68)">
              <rect
                x="42"
                y="17"
                width="73"
                height="101"
                rx="6"
                fill="#a98950"
                stroke="#735838"
                strokeWidth="2"
              />
              <rect
                x="49"
                y="24"
                width="59"
                height="87"
                rx="3"
                fill="#d3b981"
                stroke="#f3dfac"
                strokeWidth="1.5"
              />
            </g>
            <g transform="rotate(9 114 65)">
              <rect
                x="75"
                y="12"
                width="77"
                height="108"
                rx="6"
                fill="#f0e1b6"
                stroke="#9a7849"
                strokeWidth="2.5"
              />
              <rect
                x="81"
                y="19"
                width="65"
                height="94"
                rx="3"
                stroke="#bca16b"
                strokeWidth="1.5"
              />
              <circle
                cx="113"
                cy="60"
                r="23"
                fill="#3e6351"
                stroke="#a88a50"
                strokeWidth="2"
              />
              <path
                d="M90 60H136M113 37V83M113 37Q95 60 113 83M113 37Q131 60 113 83M93 51H133M93 69H133"
                stroke="#eddfb2"
                strokeWidth="1.25"
              />
              <text
                x="113"
                y="101"
                fontSize="9"
                fontWeight="bold"
                fill="#365344"
                textAnchor="middle"
                letterSpacing="1.1"
              >
                TRAVEL
              </text>
            </g>
          </>
        ) : (
          <>
            <g transform="rotate(-9 100 66)">
              <path
                d="M25 35H175V51Q159 51 159 66T175 81V97H25V81Q41 81 41 66T25 51Z"
                fill="#dbca9c"
                stroke="#927344"
                strokeWidth="2.5"
              />
              <path d="M35 42H165M35 90H165" stroke="#b09662" />
              <path
                d="M130 41V91"
                stroke="#9a8152"
                strokeWidth="1.6"
                strokeDasharray="3 4"
              />
              <path
                d="M53 56H106L96 46M106 76H53L63 86"
                stroke="#325c4f"
                strokeWidth="4"
              />
              <text
                x="151"
                y="72"
                textAnchor="middle"
                fontSize="21"
                fontWeight="bold"
                fill="#426451"
              >
                1
              </text>
            </g>
          </>
        )}
      </svg>
    </span>
  );
}
