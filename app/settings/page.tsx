import AdminClient from "../admin/AdminClient";

export default function SettingsPage() {
  return (
    <main>
      <h2>設定</h2>
      <AdminClient section="settings" />
    </main>
  );
}
