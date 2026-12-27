import { BIN_GROUPS } from "../data/wasteConfig";
import "../styles/auth.css";

const BIN_EXAMPLES = {
  organic: "Vỏ trái cây, thức ăn thừa",
  recycle: "Giấy, nhựa, kim loại, thủy tinh",
  hazard: "Pin, bóng đèn, đồ điện tử",
  remain: "Vải, giày dép, rác khác",
};

/** Khung cho các màn hình trước khi vào trang quản trị. Bốn thùng cũng là bảng màu dùng trong biểu đồ và bản đồ. */
export default function AuthLayout({ children }) {
  return (
    <div className="eg-auth">
      <aside className="eg-auth-brand">
        <div className="eg-auth-logo">
          <img src={`${process.env.PUBLIC_URL || ""}/icon.svg`} alt="" />
          <strong>Eco-loop Campus</strong>
        </div>
        <div className="eg-auth-message">
          <strong>Rác đúng thùng,<br />điểm đúng người.</strong>
          <p>Duyệt lượt quét, theo dõi thùng rác và quản lý điểm thưởng của chương trình tái chế trong trường.</p>
        </div>
        <ul className="eg-auth-bins" aria-label="Bốn nhóm thùng rác">
          {BIN_GROUPS.map(group => (
            <li key={group.id} style={{ "--group-color": group.color }}>
              <i aria-hidden="true" />
              <strong>{group.label}</strong>
              <small>{BIN_EXAMPLES[group.id]}</small>
            </li>
          ))}
        </ul>
      </aside>
      <main className="eg-auth-main">{children}</main>
    </div>
  );
}
