"use strict";
const C = window.LoanSense;
const $ = (id) => document.getElementById(id);
let lang = "en";
let lastOffer = null, lastAnalysis = null, lastPlan = null, lastDebts = null;

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

/* language toggle */
function setLang(l) {
  lang = l;
  $("langEn").classList.toggle("on", l === "en");
  $("langPidgin").classList.toggle("on", l === "pidgin");
  if (lastAnalysis) renderBorrow();
}
$("langEn").onclick = () => setLang("en");
$("langPidgin").onclick = () => setLang("pidgin");

/* tabs */
function showMode(plan) {
  $("borrowMode").hidden = plan;
  $("planMode").hidden = !plan;
  $("tabBorrow").classList.toggle("on", !plan);
  $("tabPlan").classList.toggle("on", plan);
}
$("tabBorrow").onclick = () => showMode(false);
$("tabPlan").onclick = () => showMode(true);

/* ---------- Borrow mode ---------- */
$("sampleTrap").onclick = () => { $("offerText").value = C.SAMPLES.trap; analyse(); };
$("sampleFair").onclick = () => { $("offerText").value = C.SAMPLES.fair; analyse(); };
$("analyseBtn").onclick = analyse;

function analyse() {
  const text = $("offerText").value.trim();
  if (!text) { $("borrowResult").innerHTML = '<div class="card">Paste an offer or load a sample first.</div>'; return; }
  lastOffer = C.parseOffer(text);
  lastAnalysis = C.analyseOffer(lastOffer, { monthlyIncome: Number($("income").value) || 0 });
  renderBorrow();
  $("borrowResult").scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderBorrow() {
  const o = lastOffer, a = lastAnalysis;
  const cls = a.verdict === "NO BORROW" ? "red" : a.verdict === "THINK WELL" ? "amber" : "green";
  const gotPct = o.received && o.repayable ? Math.max(8, (o.received / (o.repayable + (o.upfrontFee || 0))) * 100) : 50;
  const flags = a.flags.map((f) => `
    <div class="flag ${f.severity}">
      <b>${f.severity === "red" ? "Red flag" : "Warning"} — ${esc(f.title)}</b>
      <p>${esc(lang === "pidgin" ? f.pidgin : f.en)}</p>
      <p class="act">${esc(f.action)}</p>
    </div>`).join("");
  $("borrowResult").innerHTML = `
    <div class="verdict ${cls}">
      <div class="big">${esc(a.verdict)}</div>
      <div class="why">${esc(lang === "pidgin" ? a.verdictPidgin :
        a.reds ? a.reds + " red flag(s) found. Read them before you tap accept."
               : a.ambers ? a.ambers + " warning(s) — decide with eyes open."
               : "No traps found in this offer. Still borrow only what you can repay.")}</div>
    </div>
    <div class="metrics">
      <div class="metric"><div class="k">You receive</div><div class="v">${C.fmtNaira(o.received)}</div><div class="s">advertised ${C.fmtNaira(o.offered)}</div></div>
      <div class="metric"><div class="k">You repay</div><div class="v">${C.fmtNaira(o.repayable)}</div><div class="s">in ${o.tenorDays ?? "—"} days${o.upfrontFee ? " + " + C.fmtNaira(o.upfrontFee) + " upfront fee" : ""}</div></div>
      <div class="metric"><div class="k">True cost</div><div class="v">${C.fmtNaira(a.totalCost)}</div><div class="s">${a.costPer1000 != null ? C.fmtNaira(a.costPer1000) + " per ₦1,000 received" : ""}</div></div>
      <div class="metric"><div class="k">Annualised cost</div><div class="v">${a.annualisedPct != null ? Math.round(a.annualisedPct).toLocaleString() + "%" : "—"}</div><div class="s">simple annualisation${o.disclosedApr ? "; lender states APR " + o.disclosedApr + "%" : "; no APR disclosed"}</div></div>
    </div>
    <div class="card">
      <h2>Where the money goes</h2>
      <div class="bar"><div class="got" style="width:${gotPct}%">You get ${C.fmtNaira(o.received)}</div><div class="cost" style="width:${100 - gotPct}%">Cost ${C.fmtNaira(a.totalCost)}</div></div>
      ${a.affordability ? `<p class="hint">Repayment is about <strong>${Math.round(a.affordability.pctOfIncome)}% of your monthly income</strong> (${C.fmtNaira(a.affordability.monthlyDue)}${o.tenorDays && o.tenorDays < 30 ? " due within the month" : " per month"}). Above 30–40% is danger zone.</p>` : ""}
      ${flags || '<p>No red flags or warnings detected. Check the lender on the FCCPC register anyway.</p>'}
    </div>`;
}

/* ---------- Plan mode ---------- */
function debtRow(d) {
  const div = document.createElement("div");
  div.className = "debtrow";
  div.innerHTML = `
    <label>Nickname<input class="d-name" value="${esc(d.name)}"></label>
    <label>Balance ₦<input class="d-bal" type="number" inputmode="numeric" value="${d.balance}"></label>
    <label>Rate %/month<input class="d-rate" type="number" inputmode="decimal" step="0.1" value="${d.monthlyRatePct}"></label>
    <label>Minimum ₦<input class="d-min" type="number" inputmode="numeric" value="${d.minPayment}"></label>
    <button class="rm" type="button" aria-label="Remove debt">Remove</button>`;
  div.querySelector(".rm").onclick = () => div.remove();
  return div;
}
function loadDebts(debts) {
  $("debtRows").innerHTML = "";
  debts.forEach((d) => $("debtRows").appendChild(debtRow(d)));
}
function readDebts() {
  return [...document.querySelectorAll(".debtrow")].map((r) => ({
    name: r.querySelector(".d-name").value.trim() || "Debt",
    balance: Number(r.querySelector(".d-bal").value) || 0,
    monthlyRatePct: Number(r.querySelector(".d-rate").value) || 0,
    minPayment: Number(r.querySelector(".d-min").value) || 0,
  })).filter((d) => d.balance > 0);
}
$("addDebt").onclick = () => $("debtRows").appendChild(debtRow({ name: "New debt", balance: 50000, monthlyRatePct: 10, minPayment: 5000 }));
$("sampleDebts").onclick = () => { loadDebts(C.SAMPLES.debts); $("budget").value = C.SAMPLES.monthlyBudget; buildPlan(); };
$("planBtn").onclick = buildPlan;

function strategyCard(title, s, best, note) {
  return `<div class="strategy ${best ? "best" : ""}">
    ${best ? '<span class="badge">Recommended</span>' : ""}
    <h3>${title}</h3>
    <div class="months">${s.debtFree ? s.months + " months" : "Not debt-free"}</div>
    <div>${s.debtFree ? "Debt-free by <strong>" + C.debtFreeDate(s.months) + "</strong>" : "Balance still " + C.fmtNaira(s.finalBalance) + " — the trap."}</div>
    <div>Interest/fees paid: <strong>${C.fmtNaira(s.totalInterest)}</strong></div>
    <div class="hint">${note}</div>
  </div>`;
}

function buildPlan() {
  lastDebts = readDebts();
  const budget = Number($("budget").value) || 0;
  if (!lastDebts.length || budget <= 0) {
    $("planResult").innerHTML = '<div class="card">Add at least one debt and a monthly amount.</div>';
    return;
  }
  const p = C.comparePlans(lastDebts, budget);
  lastPlan = p;
  const rec = p.recommended;
  const maxBal = Math.max(...rec.balanceSeries, ...p.minimums.balanceSeries.slice(0, rec.balanceSeries.length));
  const cols = rec.balanceSeries.map((b, i) => {
    const minBal = p.minimums.balanceSeries[Math.min(i, p.minimums.balanceSeries.length - 1)];
    return `<div class="col" title="Month ${i}: ${C.fmtNaira(b)}" style="height:${Math.max(2, (b / maxBal) * 100)}%"></div>` +
           `<div class="col min" title="Minimums month ${i}: ${C.fmtNaira(minBal)}" style="height:${Math.max(2, (minBal / maxBal) * 100)}%"></div>`;
  }).join("");
  const rows = rec.schedule.map((m) => `<tr><td>Month ${m.month}</td>` +
    lastDebts.map((d) => `<td>${m.payments[d.name] ? C.fmtNaira(m.payments[d.name]) : "—"}</td>`).join("") +
    `<td><strong>${C.fmtNaira(m.totalBalance)}</strong></td></tr>`).join("");
  $("planResult").innerHTML = `
    <div class="saved">
      <div>Total debt ${C.fmtNaira(p.totalDebt)} · minimums ${C.fmtNaira(p.totalMinimums)}/month · you pay ${C.fmtNaira(budget)}/month</div>
      <div class="big">${rec.debtFree ? "Debt-free in " + rec.months + " months — " + C.debtFreeDate(rec.months) : "This budget does not clear the debt"}</div>
      <div>${p.savedVsMinimums != null ? "Saves <strong>" + C.fmtNaira(p.savedVsMinimums) + "</strong> vs paying minimums only" : ""}
           ${p.savedVsOther != null && p.savedVsOther > 0 ? " · " + C.fmtNaira(p.savedVsOther) + " vs the other strategy" : ""}</div>
    </div>
    <div class="strategies">
      ${strategyCard("Avalanche", p.avalanche, rec === p.avalanche, "Highest rate first — cheapest overall.")}
      ${strategyCard("Snowball", p.snowball, rec === p.snowball, "Smallest balance first — quick wins, more interest.")}
      ${strategyCard("Minimums only", p.minimums, false, "The rollover trap: interest eats your payments.")}
    </div>
    <div class="card">
      <h2>Balance over time</h2>
      <div class="chart">${cols}</div>
      <p class="legend">Green = recommended plan · Gold = minimums only, same months. Watch gold refuse to fall.</p>
      <h3>Payoff order (${rec.strategy})</h3>
      <p>${rec.payoffOrder.map((x, i) => (i + 1) + ". " + esc(x.name) + " — cleared month " + x.month).join("<br>")}</p>
      <h3>Month-by-month payments</h3>
      <div class="scroll"><table><tr><th></th>${lastDebts.map((d) => "<th>" + esc(d.name) + "</th>").join("")}<th>Balance left</th></tr>${rows}</table></div>
    </div>`;
  // drafts: restructure for highest-rate debt, proposed = its month-1 payment in plan
  const worst = [...lastDebts].sort((a, b) => b.monthlyRatePct - a.monthlyRatePct)[0];
  const proposed = rec.schedule[0] && rec.schedule[0].payments[worst.name]
    ? Math.round(rec.schedule[0].payments[worst.name]) : worst.minPayment;
  const clearMonth = rec.payoffOrder.find((x) => x.name === worst.name);
  $("restructureText").value = C.restructureMessage(worst, proposed, clearMonth ? clearMonth.month : null);
  $("fccpcText").value = C.fccpcComplaint({ lender: worst.name });
  $("planResult").scrollIntoView({ behavior: "smooth", block: "start" });
}

/* copy buttons */
document.querySelectorAll("[data-copy]").forEach((btn) => {
  btn.onclick = async () => {
    const el = $(btn.dataset.copy);
    try { await navigator.clipboard.writeText(el.value); }
    catch { el.select(); document.execCommand("copy"); }
    btn.textContent = "Copied";
    setTimeout(() => (btn.textContent = btn.dataset.copy === "fccpcText" ? "Copy complaint" : "Copy message"), 1600);
  };
});

/* init with samples so the demo is one tap */
loadDebts(C.SAMPLES.debts);
$("offerText").value = C.SAMPLES.trap;
analyse();
buildPlan();
showMode(false);
window.scrollTo(0, 0);
