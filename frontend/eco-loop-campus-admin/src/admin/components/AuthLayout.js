import AuthScenePanel, { SCENE_BINS } from "./AuthScenePanel";
import "../styles/auth.css";

/**
 * Khung cho các màn hình trước khi vào trang quản trị.
 * mood: "idle" | "looking" | "hiding" | "peeking" | "sad" | "happy" (tư thế của linh vật)
 * backdropOnly: chỉ hiện nền, dùng lúc đang kiểm tra phiên để linh vật không vào cảnh hai lần.
 */
export default function AuthLayout({ children, mood = "idle", backdropOnly = false }) {
  return (
    <div className="eg-auth">
      <AuthScenePanel mood={mood} backdropOnly={backdropOnly} />
      <aside className="eg-auth-brand">
        <div className="eg-auth-logo">
          <img src={`${process.env.PUBLIC_URL || ""}/icon.svg`} alt="" width="34" height="34" />
          <strong>Eco-loop Campus</strong>
        </div>
        {backdropOnly ? null : (
          <>
            <p className="eg-auth-tagline"><span>Rác đúng thùng,</span> <em>điểm đúng người.</em></p>
            {/* Cảnh vẽ ẩn với trình đọc màn hình nên bốn nhóm thùng có danh sách chữ riêng. */}
            <ul className="eg-auth-bins" aria-label="Bốn nhóm thùng rác">
              {SCENE_BINS.map(bin => <li key={bin.id}>{bin.label}: {bin.example}</li>)}
            </ul>
          </>
        )}
      </aside>
      <main className="eg-auth-main">{children}</main>
    </div>
  );
}
