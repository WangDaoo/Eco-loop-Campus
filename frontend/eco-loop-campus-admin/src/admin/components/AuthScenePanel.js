import { useEffect, useRef } from "react";
import { BIN_GROUPS } from "../data/wasteConfig";
import EcoMascot from "./EcoMascot";

/**
 * Cảnh đêm trong sân trường ở trang đăng nhập: đĩa sáng, vòng tái chế, bốn thùng rác và linh vật.
 * Chuyển động nằm hết trong styles/auth.css; ở đây chỉ vẽ hình và đưa hướng nhìn vào biến CSS.
 */

const GROUND = 566;
const BIN_SCALE = 1.28;

// Bốn món rác bay theo lượt, mỗi món từ tay linh vật vào đúng thùng của nó.
const BIN_ART = {
  organic: {
    x: 72, turn: 2, dark: "#1f8563", light: "#53c79f", example: "Vỏ quả, cơm thừa",
    glyph: "M-9 9C-14 -6 0 -14 13 -12 14 2 6 13 -7 9M-12 14C-8 4 -2 -2 5 -5",
  },
  recycle: {
    x: 214, turn: 0, dark: "#2f62d4", light: "#7aa4ff", example: "Chai nhựa, giấy",
    glyph: "M-11 3A11.5 11.5 0 0 1 4 -10.8M10 -5.6A11.5 11.5 0 0 1 7 9M2 11.4A11.5 11.5 0 0 1 -9.6 7M0 -15l5 4-4 5M12.5 3.8L6.6 9.6 1.6 4.6M-13.6 11.5l4-5.4 6 3",
  },
  hazard: { x: 686, turn: 1, dark: "#b96d00", light: "#ffad33", example: "Pin, bóng đèn", glyph: "M2 -14L-8 2H0L-2 14 8 -3H0Z" },
  remain: {
    x: 828, turn: 3, dark: "#4d5462", light: "#8d95a3", example: "Ly dính bẩn, túi",
    glyph: "M-8 -5C-13 3 -12 13 0 13S13 3 8 -5M-8 -5C-4 -3 4 -3 8 -5M-4 -5C-6 -9 -5 -12 -3 -13 -1 -11 1 -11 3 -13 5 -12 6 -9 4 -5",
  },
};

export const SCENE_BINS = BIN_GROUPS.map(group => ({ ...group, ...BIN_ART[group.id] }));

function TrashArt({ id }) {
  if (id === "organic") {
    return (
      <>
        <path d="M-3 -26C-1 -30 6 -30 7 -25 9 -14 26 2 30 16 31 21 26 23 22 20 14 14 8 8 6 0 6 12 4 22 -2 30 -5 34 -11 32 -11 27 -11 16 -10 8 -9 -1 -13 8 -20 14 -28 18 -33 20 -36 14 -32 11 -20 2 -6 -12 -3 -26z" fill="#ffd34d" stroke="#8a5a00" strokeWidth="3.5" strokeLinejoin="round" />
        <path d="M-3 -26C-1 -30 6 -30 7 -25L6 -19H-4z" fill="#8a5a00" />
        <path d="M-6 -10C-2 -6 2 -6 6 -10" stroke="#fff2b8" strokeWidth="4" fill="none" strokeLinecap="round" />
      </>
    );
  }
  if (id === "recycle") {
    return (
      <>
        <path d="M-7 -36H7V-28C7 -22 15 -18 15 -8V28C15 33 12 36 7 36H-7C-12 36 -15 33 -15 28V-8C-15 -18 -7 -22 -7 -28z" fill="#bfeaff" stroke="#2a6f96" strokeWidth="3.5" strokeLinejoin="round" />
        <rect x="-9" y="-41" width="18" height="10" rx="3" fill="#4680ff" stroke="#2a4f9e" strokeWidth="3" />
        <path d="M-15 -2H15V16H-15z" fill="#4680ff" />
        <path d="M-9 -10V-5M-9 21V28" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
      </>
    );
  }
  if (id === "hazard") {
    return (
      <>
        <rect x="-14" y="-26" width="28" height="56" rx="6" fill="#ffad33" stroke="#7a4300" strokeWidth="3.5" />
        <path d="M-14 6H14V24C14 28 12 30 8 30H-8C-12 30 -14 28 -14 24z" fill="#3a3f4a" />
        <rect x="-6" y="-34" width="12" height="9" rx="3" fill="#cfd6df" stroke="#7a4300" strokeWidth="3" />
        <path d="M0 -20V-6M-7 -13H7" stroke="#7a4300" strokeWidth="4" strokeLinecap="round" />
      </>
    );
  }
  return (
    <>
      <path d="M4 -28L10 -46" stroke="#f47c65" strokeWidth="5" strokeLinecap="round" />
      <path d="M-20 -20H20L14 30C13.5 33 12 34 9 34H-9C-12 34 -13.5 33 -14 30z" fill="#fff7eb" stroke="#5b4a40" strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M-18 -2H18L16 16H-16z" fill="#f47c65" />
      <rect x="-24" y="-28" width="48" height="10" rx="4" fill="#8d95a3" stroke="#4d5462" strokeWidth="3" />
    </>
  );
}

function Toss({ bin }) {
  const fromLeft = bin.x < 450;
  const outer = Math.abs(bin.x - 450) > 300;
  const path = {
    "--turn": bin.turn,
    "--x0": `${fromLeft ? 300 : 632}px`,
    "--x1": `${bin.x}px`,
    "--y0": `${fromLeft ? 440 : 350}px`,
    "--y-top": `${outer ? 170 : 230}px`,
    "--y1": "480px",
    "--spin": `${fromLeft ? -330 : 330}deg`,
    // Vị trí đứng yên khi người dùng tắt chuyển động.
    "--x-still": `${fromLeft ? bin.x + 30 : bin.x - 16}px`,
    "--y-still": `${outer ? 250 : 200}px`,
  };
  return (
    <g className="eg-toss" style={path}>
      <g className="eg-toss-y"><g className="eg-toss-spin"><g transform="scale(1.15)"><TrashArt id={bin.id} /></g></g></g>
    </g>
  );
}

function Bin({ bin }) {
  // Hai thùng trong đứng sát linh vật nên dời nhãn ra ngoài để tay linh vật không che.
  const cheerX = { recycle: -24, hazard: 50 }[bin.id] || 0;
  return (
    <g transform={`translate(${bin.x} ${GROUND})`}>
      <g className="eg-bin" style={{ "--turn": bin.turn }}>
        <g transform={`scale(${BIN_SCALE}) translate(-50 -132)`}>
          <ellipse cx="50" cy="131" rx="44" ry="6" fill="#0a1a14" opacity=".22" />
          <path d="M11 34H89L82 120C81.3 127 77 131 70 131H30C23 131 18.7 127 18 120Z" fill={bin.color} />
          <path d="M66 34H89L82 120C81.3 127 77 131 70 131H60C64 128 65 124 65.5 118Z" fill={bin.dark} />
          <path d="M22 46L27 116" stroke={bin.light} strokeWidth="5" strokeLinecap="round" />
          <circle cx="48" cy="82" r="23" fill="#fff" />
          <path d={bin.glyph} transform="translate(48 82)" fill="none" stroke={bin.color} strokeWidth="3.8" strokeLinecap="round" strokeLinejoin="round" />
          <g className="eg-bin-lid">
            <path d="M38 14C38 6 62 6 62 14" fill="none" stroke={bin.dark} strokeWidth="6" />
            <rect x="3" y="14" width="94" height="20" rx="9" fill={bin.light} />
            <path d="M3 25H97C97 31 93 34 88 34H12C7 34 3 31 3 25z" fill={bin.color} />
          </g>
        </g>
      </g>
      <g className="eg-bin-label">
        <text y="35" fontSize="20" fontWeight="700" fill="#fff">{bin.label}</text>
        <text y="57" fontSize="14.5" fontWeight="500" fill="#d9f2df">{bin.example}</text>
      </g>
      <g transform={`translate(${cheerX} 0)`}>
        <g className="eg-bin-cheer" style={{ "--turn": bin.turn }}>
          <rect x="-62" y="-212" width="124" height="34" rx="17" fill="#fff" />
          <path d="M-46 -195l6 6 11-12" fill="none" stroke={bin.color} strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
          <text x="10" y="-189.5" fontSize="15.5" fontWeight="700" fill="#143126">Đúng thùng</text>
        </g>
      </g>
    </g>
  );
}

function Windows({ x, y, cols, rows, shift }) {
  const cells = [];
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const lit = (col * 3 + row * 5 + shift) % 4 !== 0;
      cells.push(<rect key={`${row}-${col}`} x={x + col * 24} y={y + row * 26} width="13" height="16" rx="2.5" fill={lit ? "#ffd98a" : "#2f7a5a"} />);
    }
  }
  return <g>{cells}</g>;
}

function Tree({ x, y, scale, fill }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <rect x="-5" y="-30" width="10" height="34" rx="4" fill="#0f3125" />
      <path d="M0 -130C-34 -110 -48 -74 -40 -48 -34 -26 34 -26 40 -48 48 -74 34 -110 0 -130z" fill={fill} />
    </g>
  );
}

// Dãy số giả ngẫu nhiên cố định để sao không nhảy chỗ mỗi lần vẽ lại.
const STARS = (() => {
  let seed = 7;
  const next = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  return Array.from({ length: 70 }, (_, id) => ({
    id, x: Math.round(next() * 1600), y: Math.round(next() * 520), r: 0.7 + next() * 1.5, opacity: 0.25 + next() * 0.6,
  }));
})();

const FIREFLIES = [[118, 392], [262, 300], [388, 548], [548, 512], [742, 300], [880, 420], [-60, 470], [964, 500], [610, 120]];
const CONFETTI = ["#f47c65", "#ffd34d", "#4680ff", "#c3ee52", "#ffffff", "#53c79f", "#ffad33", "#7ce3fc", "#f47c65", "#ffd34d", "#4680ff", "#ffffff"];

// Ba cung mũi tên của vòng tái chế, tâm (0,0), bán kính 272.
const RING_ARC = "M269.4 37.9A272 272 0 0 1 -9.5 271.8";
const RING_HEAD = "M-10.2 292.1L-39.7 269.1 -8.8 251.6z";

/** Đưa hướng nhìn và độ lệch lớp nền vào biến CSS của cảnh; ngừng hẳn khi người dùng tắt chuyển động. */
function useSceneGaze(sceneRef, mood) {
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || typeof window.matchMedia !== "function") return undefined;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let pointer = null;

    const point = (x, y) => {
      const box = scene.getBoundingClientRect();
      const dx = Math.max(-1, Math.min(1, (x - (box.left + box.width / 2)) / (box.width / 2 || 1)));
      const dy = Math.max(-1, Math.min(1, (y - (box.top + box.height * 0.6)) / (box.height / 2 || 1)));
      return [dx, dy];
    };
    const apply = () => {
      frame = 0;
      if (calm.matches) {
        ["--gaze-x", "--gaze-y", "--drift-x", "--drift-y"].forEach(name => scene.style.removeProperty(name));
        return;
      }
      if (pointer) {
        const [dx, dy] = point(pointer.x, pointer.y);
        scene.style.setProperty("--drift-x", dx.toFixed(3));
        scene.style.setProperty("--drift-y", dy.toFixed(3));
        scene.style.setProperty("--gaze-x", dx.toFixed(3));
        scene.style.setProperty("--gaze-y", dy.toFixed(3));
      }
      if (mood === "looking" && document.activeElement?.tagName === "INPUT") {
        // Đang gõ email thì nhìn vào ô đang gõ, không nhìn theo chuột.
        const field = document.activeElement.getBoundingClientRect();
        const [dx, dy] = point(field.left + field.width / 2, field.top + field.height / 2);
        scene.style.setProperty("--gaze-x", dx.toFixed(3));
        scene.style.setProperty("--gaze-y", dy.toFixed(3));
      }
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(apply);
    };
    const onPointerMove = event => {
      if (event.pointerType === "touch") return;
      pointer = { x: event.clientX, y: event.clientY };
      schedule();
    };

    schedule();
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    calm.addEventListener("change", schedule);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      calm.removeEventListener("change", schedule);
      window.cancelAnimationFrame(frame);
    };
  }, [sceneRef, mood]);
}

export default function AuthScenePanel({ mood = "idle", backdropOnly = false }) {
  const sceneRef = useRef(null);
  useSceneGaze(sceneRef, mood);

  return (
    <div ref={sceneRef} className="eg-scene" data-mood={mood} aria-hidden="true">
      <svg className="eg-scene-stars" viewBox="0 0 1600 520" preserveAspectRatio="xMidYMin slice" focusable="false">
        {STARS.map(star => <circle key={star.id} className={star.id % 6 ? undefined : "eg-star-twinkle"} cx={star.x} cy={star.y} r={star.r} opacity={star.opacity} fill="#dff6c0" />)}
      </svg>
      <div className="eg-scene-light">
        <div className="eg-scene-rays" />
        <div className="eg-scene-glow" />
      </div>
      <svg className="eg-scene-hills" viewBox="0 0 1440 320" preserveAspectRatio="none" focusable="false">
        <path d="M0 120C200 40 360 90 620 70S1080 20 1440 96V320H0z" fill="#1b5e45" />
        <path d="M0 190C240 120 480 170 760 150S1200 130 1440 176V320H0z" fill="#237656" />
        <path d="M0 240C300 190 560 226 820 212S1260 206 1440 236V320H0z" fill="#2f9067" />
      </svg>
      {backdropOnly ? null : (
        <div className="eg-scene-stage">
          <div className="eg-scene-disc" />
          <svg className="eg-scene-ring" viewBox="-310 -310 620 620" focusable="false">
            {[0, 120, 240].map(angle => (
              <g key={angle} transform={`rotate(${angle})`} fill="#eaffc0" stroke="#eaffc0" strokeLinejoin="round">
                <path d={RING_ARC} fill="none" strokeWidth="15" strokeLinecap="round" />
                <path d={RING_HEAD} strokeWidth="5" />
              </g>
            ))}
          </svg>
          <svg className="eg-scene-campus" viewBox="0 0 900 660" focusable="false">
            <g fill="#164a38">
              <path d="M-40 520V330H60V296H92V330H170V520z" />
              <path d="M730 520V348H800L850 306 900 348H970V520z" />
            </g>
            <Windows x={-22} y={350} cols={8} rows={5} shift={1} />
            <Windows x={748} y={368} cols={9} rows={4} shift={2} />
            <circle cx="850" cy="338" r="10" fill="#ffd98a" />
            <Tree x={205} y={540} scale={1.05} fill="#1d6a4d" />
            <Tree x={700} y={540} scale={1.1} fill="#1d6a4d" />
            <Tree x={-60} y={560} scale={1.3} fill="#1a5a43" />
            <Tree x={975} y={556} scale={1.3} fill="#1a5a43" />
            <path d="M-900 560C-500 470 -200 516 100 502S420 480 640 498 1100 480 1900 560V700H-900z" fill="#2f9067" />
            <path d="M-900 640C-300 560 120 590 450 578S1200 570 1900 640V700H-900z" fill="#277b58" />
          </svg>
          <svg className="eg-scene-front" viewBox="0 0 900 660" focusable="false">
            {FIREFLIES.map(([cx, cy], index) => <circle key={`${cx}-${cy}`} className="eg-firefly" style={{ "--turn": index }} cx={cx} cy={cy} r="3.2" fill="#eaffc0" />)}
            <g className="eg-tosses">{SCENE_BINS.map(bin => <Toss key={bin.id} bin={bin} />)}</g>
            {SCENE_BINS.map(bin => <Bin key={bin.id} bin={bin} />)}
            <ellipse cx="450" cy="590" rx="170" ry="16" fill="#0a1a14" opacity=".28" />
            <g className="eg-confetti">
              {CONFETTI.map((fill, index) => (
                <rect key={`${fill}-${index}`} style={{ "--angle": `${index * 30 + 15}deg` }} x="443" y="330" width="14" height="22" rx="4" fill={fill} />
              ))}
            </g>
            <g transform="translate(450 590) scale(.62) translate(-374 -640)"><EcoMascot /></g>
          </svg>
        </div>
      )}
    </div>
  );
}
