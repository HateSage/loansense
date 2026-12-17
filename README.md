# LoanSense — borrow with sense, clear your debt

An AI debt-escape agent for Nigerian loan-app borrowers, built for
**Zura Hack: Beta Edition** (AI and agents + Fintech tracks).

Nigerian loan apps publish APRs of roughly **195–360%**, deduct fees so
you receive far less than the headline, demand contacts/photos access,
and use 7-day tenors that force rollovers. Under the FCCPC's 2025
digital-lending (DEON) rules, lenders must not access contacts/photos
or harass/shame borrowers — yet the offers still ask. LoanSense stands on
the borrower's side, before and after the loan.

## What it does

**1. Before you borrow** — paste a loan offer (or load a sample). The
agent extracts amount offered, amount actually received after fees,
total repayable, tenor, late/rollover fees and permissions demanded,
then computes:

- true cost, and cost per ₦1,000 actually received
- effective annualised cost (simple annualisation over the tenor)
- repayment as a share of your monthly income
- trap flags with plain-English **and Pidgin** explanations: upfront
  "activation" fees (scam pattern), contacts/photos demands, shaming
  threats, tenor of 60 days or less, received ≪ advertised, daily
  late fees, rollover fees, missing APR/total, auto-debit
- verdict: **BORROW WITH SENSE / THINK WELL / NO BORROW**

**2. Payoff Plan** — enter your debts (nickname, balance, monthly rate,
minimum payment) and what you can pay monthly. The agent simulates
**avalanche** (highest rate first) vs **snowball** (smallest balance
first) vs **minimums only** (the rollover trap), and gives a debt-free
date, interest saved, payoff order, month-by-month payment split and a
balance chart. It then drafts a payment-plan message to a lender and,
if you are being harassed or contact-shamed, an FCCPC complaint with an
evidence checklist. LoanSense never advises evading a legitimate debt.

## Sample numbers (verified by tests)

- **Trap offer:** "₦50,000 in 5 minutes" → receive ₦42,500 after fees,
  repay ₦65,000 in 7 days + ₦3,000 upfront fee = **₦25,500 true cost,
  ₦600 per ₦1,000 received, ≈3,129% annualised → NO BORROW** (10 flags).
- **Fairer offer:** receive ₦99,000, repay ₦118,000 over 6 months →
  ₦19,000 cost, ₦192 per ₦1,000, ≈39% annualised → BORROW WITH SENSE.
- **Sample debts:** ₦265,000 across 3 debts, ₦45,000/month.
  Avalanche: debt-free in **8 months**, ₦67,411 interest.
  Snowball: 8 months, ₦76,093. Minimums only: **24 months**,
  ₦218,433 interest. The plan **saves ₦151,022** vs minimums.

## How the agent works

`parse → analyse → plan → draft`, all deterministic rules in
[`engine.js`](engine.js) — no LLM calls are faked, no API keys, no
backend, and no data leaves the device. The same engine runs in the
browser and under Node tests.

## Run it

```bash
cd loansense
python3 -m http.server 8000   # then open http://localhost:8000
# or just open index.html in a browser — it works offline
node --test tests/engine.test.js
```

Static files only, so it deploys as-is to GitHub Pages.

## 2-minute demo script

- **0:00** Hook: "This app says ₦50,000 in 5 minutes. LoanSense says NO BORROW."
- **0:10** Load trap offer → verdict, ₦42,500 received, ₦600 per ₦1,000, ≈3,129% annualised.
- **0:35** Scroll flags; tap Pidgin toggle — contacts ban, upfront-fee scam, 7-day tenor.
- **0:55** Load fairer offer → BORROW WITH SENSE, 39% annualised. "LoanSense is not anti-loan. It is anti-trap."
- **1:10** Payoff Plan tab, sample debts → debt-free in 8 months, saves ₦151,022 vs minimums; chart: gold bars refuse to fall.
- **1:40** Payoff order + month-by-month split; copy the lender payment-plan message; show FCCPC complaint draft.
- **1:55** Close: "Borrow with sense. Clear your debt." #zurahack

## Tech & credits

Vanilla HTML/CSS/JavaScript, zero dependencies. Built during Zura Hack
(7–20 Dec 2026) with AI assistance (Muse) for code and copy; all
financial maths is deterministic and covered by automated tests.
Sample lenders are fictional. Regulatory references: FCCPC digital
money lenders register (fccpc.gov.ng/registration-of-digital-money-lenders)
and its 2025 DEON digital-lending rules.

## Disclaimer

Educational tool, not financial or legal advice. Annualised cost is a
simple annualisation of total cost over the tenor. Confirm terms with
the lender and check the FCCPC register before borrowing.
