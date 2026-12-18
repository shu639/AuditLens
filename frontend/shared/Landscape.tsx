function Turbine({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <g
      transform={"translate(" + x + " " + y + ") scale(" + scale + ")"}
      fill="#287e78"
    >
      <path d="M-1 -1H1L3 93H-3Z" />
      {[15, 135, 255].map((a) => (
        <path
          key={a}
          transform={"rotate(" + a + ")"}
          d="M0 0Q-6 -5 0 -54Q4 -32 2 -6Z"
        />
      ))}
      <circle r="4" stroke="#def6e8" strokeWidth="1.2" />
    </g>
  );
}

export function Landscape({ carbon }: { carbon: boolean }) {
  return (
    <svg
      className="landscape"
      aria-hidden="true"
      viewBox="0 0 800 260"
      preserveAspectRatio="xMaxYMax meet"
    >
      <defs>
        <linearGradient id="valley" x2=".15" y2="1">
          <stop stopColor="#6ac5af" />
          <stop offset="1" stopColor="#269889" />
        </linearGradient>
        <pattern
          id="windows"
          width="7"
          height="9"
          patternUnits="userSpaceOnUse"
        >
          <path stroke="#e3fcf3" strokeWidth="2" d="M2 3h3" />
        </pattern>
      </defs>
      <circle cx="554" cy="117" r="76" fill="#fffbea" opacity=".94" />
      {[92, 113, 135].map((r) => (
        <circle
          key={r}
          cx="554"
          cy="117"
          r={r}
          stroke="white"
          strokeOpacity=".55"
          fill="none"
        />
      ))}
      <path
        fill="white"
        opacity=".76"
        d="M214 100q45-5 57-15 18-20 46 0 10-5 26 8l48 7Z M620 73l55-7q26-26 51 0l74 7Z"
      />
      <path
        fill="#b3e1d7"
        d="M48 252Q145 218 257 171T450 165Q525 209 645 145T800 105V260H48Z"
      />
      <g fill="#327875" opacity=".82">
        {[0, 1, 2].map((i) => (
          <path
            key={i}
            transform={
              [
                "translate(405 71)",
                "translate(431 51) scale(.75)",
                "translate(379 57) scale(.5)",
              ][i]
            }
            d="M0 0Q8 -1 11 4Q15 -2 25 -2Q15 0 11 7Q6 1 0 0"
          />
        ))}
      </g>
      <g
        transform={
          carbon ? "translate(365 120) scale(.43)" : "translate(440 20)"
        }
      >
        {[74, 96, 110, 85, 139, 171, 116, 102, 135, 86, 62].map((height, i) => (
          <g
            key={i}
            transform={"translate(" + i * 28 + " " + (200 - height) + ")"}
          >
            <path
              fill={i % 2 ? "#469e99" : "#7cc2b8"}
              d={"M0 0L22 -6V" + height + "H0Z"}
            />
            <path fill="#369287" d={"M22 -6L30 0V" + height + "H22Z"} />
            <rect
              width="20"
              height={height}
              fill="url(#windows)"
              opacity=".58"
            />
          </g>
        ))}
      </g>
      <path
        fill="#8bcebd"
        d="M91 260Q227 145 370 198T650 160Q708 121 800 148V260Z"
      />
      {carbon && (
        <>
          <Turbine x={513} y={134} scale={0.72} />
          <Turbine x={705} y={95} scale={0.8} />
          <Turbine x={617} y={72} scale={1.24} />
        </>
      )}
      <path
        fill="url(#valley)"
        d="M136 260Q230 175 395 214C567 257 620 120 800 144V260Z"
      />
      <path fill="#118578" d="M225 260C500 161 520 265 800 169V260Z" />
      <path fill="#106b67" d="M436 260Q545 246 653 210T800 206V260Z" />
      <g stroke="#c9ffdb" strokeWidth=".95" fill="none" opacity=".56">
        {Array.from({ length: 17 }, (_, i) => (
          <path
            key={i}
            transform={"translate(0 " + i * 6 + ")"}
            d={
              "M60 262 C335 " +
              (128 - i * 4) +
              " 403 " +
              (331 - i * 6) +
              " 621 222 Q755 " +
              (155 - i * 2) +
              " 821 205"
            }
          />
        ))}
      </g>
    </svg>
  );
}
