import AdminClient from "./AdminClient";

export default function AdminPage() {
  return (
    <main>
      <h2>管理員</h2>
      <AdminClient section="admin" />
    </main>
  );
}
