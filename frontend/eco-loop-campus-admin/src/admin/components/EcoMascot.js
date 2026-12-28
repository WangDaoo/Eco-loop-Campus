/**
 * Linh vật quả chanh của Eco-loop Campus, vẽ lại từ ảnh gốc bằng SVG để co giãn sắc nét.
 * Cùng toạ độ với bản trong app (ecoloop-campus-mobile/src/components/mascotArt.ts):
 * sửa hình ở một nơi thì sửa cả nơi kia.
 *
 * Mỗi bộ phận là một nhóm riêng; tư thế do CSS quyết định qua data-mood của cảnh (styles/auth.css).
 */
export const MASCOT_COLORS = {
  outline: "#3f7a2a",
  ink: "#2e6166",
  skin: "#f3fffd",
  shade: "#c8ecdf",
  cheek: "#c5e6ab",
  leaf: "#aee765",
  leafLight: "#c9f58d",
  vein: "#3d7d4e",
};

const BODY =
  "M360 163C430 160 500 165 540 195 580 225 595 260 605 298 640 315 661 340 661 368c0 28-16 47-39 56 0 46-22 86-62 126-40 40-110 57-185 57S230 590 190 548C150 505 130 470 127 424 100 412 87 392 87 368c0-33 23-56 56-71 17-42 47-82 87-105 35-20 80-26 130-29z";
const FEET =
  "M236 610C236 580 346 580 346 612 346 648 318 656 292 656S236 646 236 610zM402 612C402 580 512 580 512 610 512 646 482 656 456 656S402 648 402 612z";
const LEAF_LEFT = "M362 172C352 128 322 84 272 78 244 75 232 96 240 118 254 156 312 172 362 172z";
const LEAF_RIGHT = "M362 172C366 118 396 66 452 56 484 51 500 74 490 100 472 146 412 170 362 172z";
// Tay trái ở tư thế che mắt: một nét tròn trơn, để hở ở cổ tay nên tay liền với thân.
const ARM = "M-60 47C-61 22 -61 7 -58 -10C-52 -41 -31 -58.5 -3 -58.5C32 -58.5 58 -34 58 -4C58 22 40 39 22 55C15 62 9 69 4.5 76";
const PORES = [
  [196, 452, 7, 5], [222, 492, 5, 4], [548, 440, 7, 5], [520, 480, 5, 4],
  [560, 250, 6, 5], [532, 222, 5, 4], [616, 372, 6, 5], [130, 356, 6, 5],
];

function Arm({ side }) {
  const { outline, skin } = MASCOT_COLORS;
  return (
    <g className={`eg-arm eg-arm-${side}`}>
      <g className="eg-arm-in">
        <g transform={side === "r" ? "scale(-1 1)" : undefined}>
          <path d={ARM} fill={skin} stroke={outline} strokeWidth="20" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M-25 -34C-12 -43 5 -43 16 -37" fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round" />
        </g>
      </g>
    </g>
  );
}

function Eye({ cx, tilt }) {
  const near = tilt > 0;
  return (
    <g transform={`translate(${cx} 304)`}>
      <ellipse rx="19" ry="27" transform={`rotate(${tilt})`} fill={MASCOT_COLORS.ink} />
      <circle cx={near ? 5 : -3} cy="-11" r="6.5" fill="#fff" />
      <circle cx={near ? -4 : 5} cy="9" r="3.4" fill="#fff" opacity="0.75" />
    </g>
  );
}

export default function EcoMascot() {
  const { outline, ink, skin, shade, cheek, leaf, leafLight, vein } = MASCOT_COLORS;
  return (
    <g className="eg-mascot">
      <defs>
        <radialGradient id="eg-mascot-skin" cx=".42" cy=".3" r=".8">
          <stop offset="0" stopColor="#fff" />
          <stop offset=".55" stopColor={skin} />
          <stop offset="1" stopColor="#d9f5ec" />
        </radialGradient>
        <clipPath id="eg-mascot-clip"><path d={BODY} /></clipPath>
      </defs>
      <g className="eg-mascot-act">
        <path d={FEET} fill={skin} stroke={outline} strokeWidth="22" />
        <g className="eg-mascot-breathe">
          <g className="eg-mascot-leaves">
            <g fill="none" stroke={outline} strokeWidth="38" strokeLinejoin="round"><path d={LEAF_LEFT} /><path d={LEAF_RIGHT} /></g>
            <path d={LEAF_LEFT} fill={leaf} />
            <path d={LEAF_RIGHT} fill={leaf} />
            <path d="M362 172C366 118 396 66 452 56 440 92 404 142 362 172zM362 172C352 128 322 84 272 78 290 112 324 150 362 172z" fill={leafLight} />
            <path d="M362 170C376 134 402 100 440 84M362 170C344 140 316 114 282 104" fill="none" stroke={vein} strokeWidth="7" strokeLinecap="round" />
          </g>
          <path d={BODY} fill="none" stroke={outline} strokeWidth="42" strokeLinejoin="round" />
          <path d={BODY} fill="url(#eg-mascot-skin)" />
          <g clipPath="url(#eg-mascot-clip)">
            <path d="M60 380C90 560 250 600 380 596 520 592 640 520 680 330L720 660H40z" fill={shade} opacity=".75" />
            <path d="M196 236C222 206 258 192 292 188" stroke="#fff" strokeWidth="16" strokeLinecap="round" fill="none" />
            <g fill={shade}>{PORES.map(([cx, cy, rx, ry]) => <ellipse key={`${cx}-${cy}`} cx={cx} cy={cy} rx={rx} ry={ry} />)}</g>
          </g>
          <g transform="translate(374 338) scale(1.14) translate(-374 -322)">
            <g className="eg-mascot-face">
              <g fill={cheek}>
                <ellipse cx="254" cy="344" rx="42" ry="27" transform="rotate(-6 254 344)" />
                <ellipse cx="494" cy="344" rx="42" ry="27" transform="rotate(6 494 344)" />
              </g>
              <g className="eg-eyes-open"><g className="eg-eyes-blink"><Eye cx={297} tilt={24} /><Eye cx={451} tilt={-24} /></g></g>
              <path className="eg-eyes-happy" d="M272 312Q297 276 322 312M426 312Q451 276 476 312" fill="none" stroke={ink} strokeWidth="12" strokeLinecap="round" />
              <path className="eg-brows-sad" d="M262 262Q286 250 304 246M486 262Q462 250 444 246" fill="none" stroke={ink} strokeWidth="9" strokeLinecap="round" />
              <path className="eg-mouth eg-mouth-smile" d="M342 312Q374 344 406 312" fill="none" stroke={ink} strokeWidth="10" strokeLinecap="round" />
              <path className="eg-mouth eg-mouth-wavy" d="M338 322c17 2 25-10 36-13 11 4 17 14 32 12" fill="none" stroke={ink} strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
              <path className="eg-mouth eg-mouth-sad" d="M344 336Q374 304 404 336" fill="none" stroke={ink} strokeWidth="10" strokeLinecap="round" />
              <ellipse className="eg-mouth eg-mouth-oh" cx="374" cy="330" rx="13" ry="16" fill={ink} />
              <g className="eg-mouth eg-mouth-open">
                <path d="M332 306Q374 318 416 306C418 346 400 368 374 368S330 346 332 306z" fill={ink} />
                <path d="M350 353C356 340 392 340 398 353 392 363 384 368 374 368S356 363 350 353z" fill="#f47c65" />
              </g>
            </g>
          </g>
          <Arm side="l" />
          <Arm side="r" />
        </g>
      </g>
    </g>
  );
}
