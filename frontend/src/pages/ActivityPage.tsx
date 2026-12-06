export function ActivityPage() {
  return (
    <section className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Logbook</p>
          <h1>Activity</h1>
        </div>
      </header>
      <div className="empty-state">
        <h2>No activity yet</h2>
        <p>
          Fill-ups, maintenance, and trips will appear here once those features
          land.
        </p>
      </div>
    </section>
  )
}
