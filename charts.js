export function renderProgressChartsHTML(state, days) {
  const total = state.chapters.length;
  const doneChapters = state.chapters.filter(c => c.done);
  const doneCount = doneChapters.length;
  const remaining = total - doneCount;

  const studyDates = days.map(d => d.date);
  const dailyDone = {};
  const dailyPlanned = {};
  studyDates.forEach(d => { dailyDone[d] = 0; dailyPlanned[d] = 0; });

  const slotToDate = {};
  days.forEach(d => d.slots.forEach(s => { slotToDate[s.index] = d.date; }));

  state.chapters.forEach(ch => {
    const pDate = slotToDate[ch.slotIndex] || studyDates[0];
    if (dailyPlanned[pDate] !== undefined) dailyPlanned[pDate]++;
    if (ch.done) {
      const cDate = ch.completedAt || pDate;
      if (dailyDone[cDate] !== undefined) dailyDone[cDate]++;
      else dailyDone[studyDates[0]] = (dailyDone[studyDates[0]] || 0) + 1;
    }
  });

  const bestDayCount = Math.max(0, ...Object.values(dailyDone));
  const activeDays = Object.values(dailyDone).filter(v => v > 0).length || 1;
  const pace = (doneCount / activeDays).toFixed(1);

  // Cumulative SVG points
  const W = 320, H = 140, pad = 22;
  const stepX = studyDates.length > 1 ? (W - pad * 2) / (studyDates.length - 1) : 0;
  let cumActual = 0, cumPlan = 0;
  const actualPts = [], planPts = [];

  studyDates.forEach((d, i) => {
    cumActual += dailyDone[d] || 0;
    cumPlan += dailyPlanned[d] || 0;
    const x = pad + i * stepX;
    const yAct = H - pad - ((total ? cumActual / total : 0) * (H - pad * 2));
    const yPln = H - pad - ((total ? cumPlan / total : 0) * (H - pad * 2));
    actualPts.push(`${x.toFixed(1)},${yAct.toFixed(1)}`);
    planPts.push(`${x.toFixed(1)},${yPln.toFixed(1)}`);
  });

  const maxBar = Math.max(1, ...Object.values(dailyDone));
  const barsHTML = studyDates.map(d => {
    const val = dailyDone[d] || 0;
    const pct = Math.round((val / maxBar) * 100);
    const short = d.slice(5);
    return `
      <div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;">
        <span style="font-size:0.72rem;color:var(--emerald);font-weight:700;">${val}</span>
        <div style="width:100%;max-width:28px;height:90px;background:#161b26;border-radius:6px;display:flex;align-items:flex-end;overflow:hidden;">
          <div style="width:100%;height:${pct}%;background:linear-gradient(180deg,#34d399,#059669);border-radius:6px;"></div>
        </div>
        <span style="font-size:0.68rem;color:var(--muted);">${short}</span>
      </div>`;
  }).join("");

  return `
    <div class="charts-section">
      <h3>Progress Over Time</h3>
      <div class="stats-grid">
        <div class="stat-box"><div class="stat-val">${doneCount}</div><div class="stat-lbl">Completed</div></div>
        <div class="stat-box"><div class="stat-val" style="color:var(--indigo)">${remaining}</div><div class="stat-lbl">Remaining</div></div>
        <div class="stat-box"><div class="stat-val" style="color:var(--amber)">${bestDayCount}</div><div class="stat-lbl">Best Day</div></div>
        <div class="stat-box"><div class="stat-val">${pace}/d</div><div class="stat-lbl">Active Pace</div></div>
      </div>

      <div class="charts-grid">
        <div class="chart-card">
          <h4>Cumulative Completion (%) — Actual vs. Planned</h4>
          <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:150px;">
            <polyline fill="none" stroke="#4b5563" stroke-width="2" stroke-dasharray="4 4" points="${planPts.join(" ")}" />
            <polyline fill="none" stroke="#34d399" stroke-width="3" points="${actualPts.join(" ")}" />
          </svg>
        </div>
        <div class="chart-card">
          <h4>Daily Chapters Finished</h4>
          <div style="display:flex;align-items:flex-end;gap:6px;height:140px;padding-top:10px;">
            ${barsHTML}
          </div>
        </div>
      </div>
    </div>`;
}
