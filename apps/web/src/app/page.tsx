/**
 * [VI] Trang tạm khi monorepo vừa dựng xong: chứng minh app web dùng được gói @ttt/shared.
 *      Trang đăng nhập thay thế trang này ở G1-07.
 * [EN] Placeholder page for the fresh monorepo: proves the web app can use @ttt/shared.
 *      The sign-in page replaces it in G1-07.
 * @req 2
 */
import { ROLES, ROLE_LABEL_VI } from "@ttt/shared";

/**
 * [VI] Hiện tên hệ thống và 4 vai trò. / [EN] Show the system name and the four roles.
 * @req 2
 */
export default function HomePage() {
  return (
    <main className="shell">
      <h1>Trung tâm tiếng Trung</h1>
      <p>Hệ thống đang được xây dựng. Các vai trò:</p>
      <ul>
        {ROLES.map((role) => (
          <li key={role}>{ROLE_LABEL_VI[role]}</li>
        ))}
      </ul>
    </main>
  );
}
