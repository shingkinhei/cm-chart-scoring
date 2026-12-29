import AdminClient from "./AdminClient";

export default function AdminPage() {
  return (
    <main>
      <div className="page-head">
        <div>
          <h1 className="page-head-title">管理員工作台</h1>
          <p className="page-head-sub">
            集中審核榜主交榜、整理歌曲與歌手資料庫、管理榜單生效期，並快速前往 Social Media 出圖。
          </p>
        </div>
      </div>
      <AdminClient section="admin" />
    </main>
  );
}
