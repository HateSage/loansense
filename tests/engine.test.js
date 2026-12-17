const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../engine.js");

test("trap sample extraction", () => {
  const o = C.parseOffer(C.SAMPLES.trap);
  assert.equal(o.offered, 50000);
  assert.equal(o.feeDeducted, 7500);
  assert.equal(o.received, 42500);
  assert.equal(o.repayable, 65000);
  assert.equal(o.tenorDays, 7);
  assert.equal(o.upfrontFee, 3000);
  assert.equal(o.lateFeePerDay, 1000);
  assert.equal(o.rolloverFee, 5000);
  assert.equal(o.permissions.contacts, true);
  assert.equal(o.threats, true);
  assert.equal(o.autoDebit, true);
  assert.equal(o.disclosedApr, null);
});

test("trap sample true cost and verdict", () => {
  const a = C.analyseOffer(C.parseOffer(C.SAMPLES.trap), { monthlyIncome: 150000 });
  assert.equal(a.totalCost, 25500); // 65,000 repay + 3,000 upfront - 42,500 received
  assert.equal(Math.round(a.costPer1000), 600);
  assert.equal(Math.round(a.annualisedPct), 3129); // 60% in 7 days, simple annualised
  assert.equal(a.verdict, "NO BORROW");
  const ids = a.flags.map((f) => f.id);
  for (const id of ["upfront", "contacts", "threats", "tenor", "cost", "late", "rollover", "no-apr", "autodebit", "afford"])
    assert.ok(ids.includes(id), "missing flag " + id);
  assert.ok(a.flags.every((f) => f.en && f.pidgin && f.action));
});

test("fair sample extraction, cost and verdict", () => {
  const o = C.parseOffer(C.SAMPLES.fair);
  assert.equal(o.offered, 100000);
  assert.equal(o.received, 99000);
  assert.equal(o.repayable, 118000);
  assert.equal(o.tenorDays, 180);
  assert.equal(o.disclosedApr, 39);
  assert.equal(o.permissions.contacts, false);
  assert.equal(o.permissions.photos, false);
  const a = C.analyseOffer(o, { monthlyIncome: 150000 });
  assert.equal(a.totalCost, 19000);
  assert.equal(Math.round(a.costPer1000), 192);
  assert.equal(Math.round(a.annualisedPct), 39);
  assert.equal(a.flags.length, 0);
  assert.equal(a.verdict, "BORROW WITH SENSE");
  assert.ok(Math.abs(a.affordability.pctOfIncome - 13.1) < 0.2);
});

test("affordability warning tiers", () => {
  const o = C.parseOffer(C.SAMPLES.fair);
  const tight = C.analyseOffer(o, { monthlyIncome: 60000 }); // 19,667/60,000 = 32.8%
  assert.ok(tight.flags.some((f) => f.id === "afford" && f.severity === "amber"));
  assert.equal(tight.verdict, "THINK WELL");
});

test("monthly payment offer computes total repayable", () => {
  const o = C.parseOffer("Borrow ₦60,000, you will receive ₦60,000, pay ₦11,000 monthly for 6 months, APR 40% per annum");
  assert.equal(o.monthlyPayment, 11000);
  assert.equal(o.repayable, 66000);
  assert.equal(o.tenorDays, 180);
});

test("sample debts: avalanche beats snowball beats minimums", () => {
  const p = C.comparePlans(C.SAMPLES.debts, C.SAMPLES.monthlyBudget);
  assert.equal(p.totalDebt, 265000);
  assert.equal(p.totalMinimums, 31000);
  assert.equal(p.avalanche.debtFree, true);
  assert.equal(p.avalanche.months, 8);
  assert.equal(Math.round(p.avalanche.totalInterest), 67411);
  assert.equal(Math.round(p.avalanche.totalPaid), 332411);
  assert.equal(p.snowball.months, 8);
  assert.equal(Math.round(p.snowball.totalInterest), 76093);
  assert.equal(p.minimums.months, 24);
  assert.equal(Math.round(p.minimums.totalInterest), 218433);
  assert.equal(p.recommended.strategy, "avalanche");
  assert.equal(Math.round(p.savedVsOther), 8682);
  assert.equal(Math.round(p.savedVsMinimums), 151022);
  assert.deepEqual(p.avalanche.payoffOrder.map((x) => x.name),
    ["QuickCash app", "Store credit", "Cooperative loan"]);
  assert.deepEqual(p.avalanche.payoffOrder.map((x) => x.month), [5, 7, 8]);
  assert.deepEqual(p.snowball.payoffOrder.map((x) => x.name),
    ["Store credit", "QuickCash app", "Cooperative loan"]);
});

test("schedule is internally consistent", () => {
  const s = C.simulate(C.SAMPLES.debts, 45000, "avalanche");
  assert.equal(s.schedule.length, 8);
  assert.equal(s.balanceSeries[0], 265000);
  assert.equal(Math.round(s.balanceSeries.at(-1)), 0);
  for (const row of s.schedule.slice(0, -1)) {
    const paid = Object.values(row.payments).reduce((a, b) => a + b, 0);
    assert.equal(Math.round(paid), 45000);
  }
  // month 1: minimums 5k+11k+15k, extra 14k to highest-rate QuickCash
  assert.equal(Math.round(s.schedule[0].payments["QuickCash app"]), 25000);
});

test("minimums-only trap when minimum below interest", () => {
  const s = C.simulate([{ name: "Trap app", balance: 50000, monthlyRatePct: 25, minPayment: 5000 }], 5000, "minimums");
  assert.equal(s.debtFree, false);
  assert.ok(s.finalBalance > 50000);
});

test("debt-free date", () => {
  assert.equal(C.debtFreeDate(8, new Date("2026-12-20T12:00:00")), "August 2027");
  assert.equal(C.debtFreeDate(null), null);
});

test("drafts mention paying, not evading", () => {
  const r = C.restructureMessage(C.SAMPLES.debts[1], 25000, 5);
  assert.match(r, /QuickCash app/);
  assert.match(r, /repay in full/);
  assert.match(r, /₦25,000/);
  const f = C.fccpcComplaint({ lender: "QuickCash app" });
  assert.match(f, /FCCPC/);
  assert.match(f, /must repay any legitimate debt/);
  assert.match(f, /Evidence attached/);
});
