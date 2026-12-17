/* LoanSense engine — deterministic agent: parse -> analyse -> plan -> draft.
   No LLM calls, no network. Works in browser (window.LoanSense) and Node. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.LoanSense = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const fmtNaira = (n) =>
    n == null || !isFinite(n) ? "—" : "₦" + Math.round(n).toLocaleString("en-NG");

  function parseAmount(s) {
    if (s == null) return null;
    const cleaned = String(s).replace(/[, ]/g, "");
    const m = cleaned.match(/(\d+(?:\.\d+)?)(k|m)?/i);
    if (!m) return null;
    let v = parseFloat(m[1]);
    if (m[2] && m[2].toLowerCase() === "k") v *= 1000;
    if (m[2] && m[2].toLowerCase() === "m") v *= 1000000;
    return v;
  }

  // Find an amount near keywords. Amounts look like ₦50,000 / N50k / NGN 50000.
  const AMT = "(?:₦|NGN|N)\\s*([0-9][0-9,]*(?:\\.[0-9]+)?\\s*[km]?)";
  function amountNear(text, keywordPattern) {
    const re = new RegExp(keywordPattern + "[^0-9₦]{0,40}?" + AMT, "i");
    const m = text.match(re);
    return m ? parseAmount(m[1]) : null;
  }
  function amountBefore(text, keywordPattern) {
    const re = new RegExp(AMT + "[^a-z0-9]{0,20}?" + keywordPattern, "i");
    const m = text.match(re);
    return m ? parseAmount(m[1]) : null;
  }

  function parseOffer(raw) {
    const text = String(raw || "");
    const t = text.toLowerCase();

    const offered =
      amountNear(text, "(?:get|borrow|loan of|approved for|qualify for|up to|credit of)") ||
      amountBefore(text, "(?:loan|credit)") ||
      null;

    let received = amountNear(
      text,
      "(?:you (?:will )?receive|receive|credited with|disbursed|sent to your account|lands in your account)"
    );

    const feeDeducted =
      amountNear(text, "(?:processing|service|origination|management) fee(?: of)?") ||
      amountBefore(text, "(?:processing|service) fee") ||
      null;
    const feeIsDeducted = /deduct/.test(t) && feeDeducted != null;

    const upfrontFee =
      amountNear(text, "(?:pay|send|transfer)[^0-9₦]{0,30}?(?:activation|upfront|unlock|release) fee") ||
      amountNear(text, "(?:activation|upfront|unlock|release) fee(?: of)?") ||
      amountBefore(text, "(?:activation|upfront|unlock|release) fee") ||
      null;
    const upfrontBefore =
      upfrontFee != null &&
      /(activation|upfront|unlock|release|before (?:disbursement|we (?:send|release))|pay first|fee first)/.test(t);

    let repayable =
      amountNear(text, "(?:total repayable|repay(?:able)?(?: total)?(?: of)?|pay back|payback|repayment of|return)") ||
      null;
    // "₦19,667 monthly for 6 months" style
    let monthlyPayment = amountNear(text, "(?:monthly (?:payment|repayment)(?: of)?|pay monthly)");
    if (!monthlyPayment) {
      const mm = text.match(new RegExp(AMT + "\\s*(?:monthly|per month|/month)", "i"));
      // ignore "late fee ₦500 per month"
      if (mm && !/late (?:fee|charge|penalty)[^₦]{0,20}$/i.test(text.slice(0, mm.index)))
        monthlyPayment = parseAmount(mm[1]);
    }

    // Tenor
    let tenorDays = null;
    let m = t.match(/(?:tenor|term|duration|repay(?:able)? in|pay back in|over|within|for)\D{0,12}?(\d+)\s*(day|week|month)s?/);
    if (!m) m = t.match(/(\d+)\s*(day|week|month)s?\s*(?:loan|tenor|term)/);
    if (!m) m = t.match(/in\s+(\d+)\s*(day|week|month)s?\b/);
    if (m) {
      const n = parseInt(m[1], 10);
      tenorDays = m[2] === "day" ? n : m[2] === "week" ? n * 7 : n * 30;
    }
    if (repayable == null && monthlyPayment != null && tenorDays) {
      repayable = monthlyPayment * Math.max(1, Math.round(tenorDays / 30));
    }

    const lateFeePerDay =
      amountNear(text, "(?:late (?:fee|charge|penalty)(?: of)?)") ||
      amountBefore(text, "(?:late fee|per day late)") ||
      null;
    const lateFeeIsDaily = lateFeePerDay != null && /(per day|\/day|daily|each day)/.test(t);

    const rolloverFee =
      amountNear(text, "(?:rollover|extension|renewal) fee(?: of)?") || null;
    const mentionsRollover = /(rollover|roll over|extend(?:ing)? (?:your )?loan|renewal fee)/.test(t);

    if (received == null && offered != null && feeIsDeducted) received = offered - feeDeducted;
    if (received == null && offered != null && feeDeducted == null) received = offered;

    // strip negations like "no contacts or photos permission needed"
    const tPerm = t.replace(/\b(?:no|not|never|without)\b[^.;]{0,40}?(?:contacts?|photos?|gallery|sms|location)[^.;]{0,20}/g, " ");
    const permissions = {
      contacts: /(contacts? (?:access|permission|list)|access (?:to )?(?:your )?contacts?|grant contacts)/.test(tPerm),
      photos: /(photos?|gallery|images? (?:access|permission))/.test(tPerm),
      sms: /(\bsms\b|text messages? (?:access|permission)|read (?:your )?messages)/.test(tPerm),
      location: /(location (?:access|permission)|gps)/.test(tPerm),
    };
    const threats =
      /(call (?:your|all your) contacts|message your contacts|shame|blacklist (?:your )?bvn|bvn (?:will be )?blacklist|publish your (?:photo|name)|defaulter list)/.test(t);
    const autoDebit = /(auto[- ]?debit|automatic(?:ally)? debit|debit your account (?:automatically|directly)|direct debit)/.test(t);
    const aprMention = t.match(/(\d+(?:\.\d+)?)\s*%\s*(?:apr|per annum|annual)/);
    const disclosedApr = aprMention ? parseFloat(aprMention[1]) : null;

    return {
      offered, received, repayable, monthlyPayment, tenorDays,
      feeDeducted: feeIsDeducted ? feeDeducted : null,
      upfrontFee: upfrontBefore ? upfrontFee : null,
      lateFeePerDay: lateFeeIsDaily ? lateFeePerDay : null,
      lateFee: lateFeePerDay,
      rolloverFee, mentionsRollover, permissions, threats, autoDebit, disclosedApr,
    };
  }

  function flag(id, severity, title, en, pidgin, action) {
    return { id, severity, title, en, pidgin, action };
  }

  function analyseOffer(o, opts) {
    opts = opts || {};
    const flags = [];
    const received = o.received, repayable = o.repayable, tenor = o.tenorDays;
    const upfront = o.upfrontFee || 0;
    let totalCost = null, costPer1000 = null, periodicPct = null, annualisedPct = null;
    if (received > 0 && repayable != null) {
      totalCost = repayable + upfront - received;
      costPer1000 = (totalCost / received) * 1000;
      periodicPct = (totalCost / received) * 100;
      if (tenor > 0) annualisedPct = periodicPct * (365 / tenor); // simple annualised
    }

    if (o.upfrontFee) flags.push(flag("upfront", "red", "Pay a fee before you get the loan",
      "A real lender deducts fees from the loan itself. Asking you to transfer an activation/unlock fee first is a classic scam pattern — you may pay and never receive anything.",
      "Real lender no go tell you make you send money first before loan land. Na scam pattern be this — you fit pay, loan no go ever come.",
      "Do not pay. Walk away and check the lender on the FCCPC register."));
    if (o.permissions.contacts || o.permissions.photos) flags.push(flag("contacts", "red", "Demands contacts / photos access",
      "Under the FCCPC's 2025 digital-lending (DEON) rules, lenders must not access your contacts or photos, and must not harass or shame you or your contacts. This permission is how contact-shaming happens.",
      "FCCPC don ban lenders from collecting your contacts and photos. Na through this permission dem dey shame person give family and friends.",
      "Refuse the permission. If the app will not lend without it, do not borrow there."));
    if (o.permissions.sms) flags.push(flag("sms", "amber", "Wants to read your SMS",
      "SMS access lets an app read bank alerts and one-time codes. A lender rarely needs it.",
      "If app fit read your SMS, e fit see your bank alert and OTP. Lender no really need am.",
      "Deny SMS permission if you can; never share OTPs with anyone."));
    if (o.threats) flags.push(flag("threats", "red", "Threats: shaming / BVN blacklist language",
      "Threatening to call your contacts, publish your photo or blacklist your BVN is harassment. Owing money does not remove your rights — this is reportable to the FCCPC.",
      "To dey threaten say dem go call your contacts or shame you na harassment. Even if you owe, you still get rights.",
      "Screenshot everything. You can report to the FCCPC (see Payoff Plan drafts)."));
    if (tenor != null && tenor <= 60) flags.push(flag("tenor", "red", "Tenor of 60 days or less",
      "Very short tenors are the debt-trap engine: the full amount falls due before most incomes arrive, forcing a rollover. Nigerian/Google Play guidance for personal-loan apps requires repayment periods longer than 60 days.",
      "Loan wey due in few days na trap — salary never land, you go roll over and pay again. Na so debt dey grow.",
      "Only take it if the repayment money is already certain before the due date."));
    if (annualisedPct != null && annualisedPct > 200) flags.push(flag("cost", "red", "Extremely expensive credit",
      "The true cost annualises to about " + Math.round(annualisedPct) + "% a year. Published APRs at major Nigerian loan apps already run roughly 195–360%; this is beyond even that range.",
      "This loan cost no be here — e pass even the big loan apps wey dey charge 195–360% per year.",
      "Compare the cost per ₦1,000 received with any alternative before deciding."));
    else if (annualisedPct != null && annualisedPct > 100) flags.push(flag("cost", "amber", "Very expensive credit",
      "The true cost annualises to about " + Math.round(annualisedPct) + "% a year. That is expensive money — fine only for a genuine emergency with a certain repayment source.",
      "This money cost well-well. No collect am unless na real emergency and you sure of repayment.",
      "Check cooperative, employer advance or family options first."));
    if (o.offered && received != null && received < o.offered * 0.9) flags.push(flag("received", received < o.offered * 0.8 ? "red" : "amber", "You receive far less than advertised",
      "Fees are deducted upfront, so you receive " + fmtNaira(received) + " but repay on the full " + fmtNaira(o.offered) + " headline. Judge the loan by what lands in your account.",
      "Dem advertise big amount, but small money na im land for your account — yet repayment na on the big amount.",
      "Always compare received vs repayable, not the advert headline."));
    if (o.lateFeePerDay && repayable && o.lateFeePerDay / repayable > 0.005)
      flags.push(flag("late", o.lateFeePerDay / repayable > 0.01 ? "red" : "amber", "Heavy late fee, charged daily",
        "Late fees of " + fmtNaira(o.lateFeePerDay) + " per day grow fast: one week late adds " + fmtNaira(o.lateFeePerDay * 7) + ".",
        "Late fee dey run every day. One week delay fit add serious money join the debt.",
        "Set a reminder 3 days before due date; if you will miss it, contact the lender early."));
    if (o.mentionsRollover) flags.push(flag("rollover", "amber", "Rollover / extension fees",
      "Paying a fee to extend only moves the due date — the debt itself stays. Repeated rollovers are how a small loan becomes a big one.",
      "Rollover no dey reduce debt, e just dey shift date and collect fee. Na so small loan dey turn big wahala.",
      "If you cannot repay, ask for a written payment plan instead of rolling over."));
    if (repayable == null) flags.push(flag("no-total", "amber", "Total repayable not stated",
      "The offer never says the full amount you will repay. A lender that hides the total is hiding the price.",
      "Dem no tell you total wey you go pay back. If price hide, wahala dey inside.",
      "Ask for the total repayable and APR in writing before accepting."));
    else if (o.disclosedApr == null) flags.push(flag("no-apr", "amber", "No APR disclosed",
      "No annual percentage rate is stated, so you cannot compare this offer with others. LoanSense estimated it from the numbers given.",
      "Dem no show APR, so you no fit compare. Na LoanSense calculate am from the numbers.",
      "Compare annualised cost across lenders, not just the fee."));
    if (o.autoDebit) flags.push(flag("autodebit", "amber", "Automatic debit from your account",
      "Auto-debit means repayment can leave your account without warning on the due date, possibly causing failed-payment charges elsewhere.",
      "Dem fit commot money from your account by themselves on due date. E fit scatter other payments.",
      "Keep the repayment amount ready before the due date, or ask to pay manually."));

    // Affordability
    let affordability = null;
    if (opts.monthlyIncome > 0 && repayable != null) {
      const months = Math.max(1, (tenor || 30) / 30);
      const monthlyDue = repayable / months;
      const pct = (monthlyDue / opts.monthlyIncome) * 100;
      affordability = { monthlyDue, pctOfIncome: pct };
      if (pct > 40) flags.push(flag("afford", "red", "Repayment eats over 40% of your income",
        "Repayment is about " + Math.round(pct) + "% of your monthly income. Above roughly 30–40%, one bad month pushes you into another loan.",
        "Repayment don chop pass 40% of your income. One bad month fit push you enter another loan.",
        "Borrow less, take a longer tenor, or do not borrow."));
      else if (pct > 30) flags.push(flag("afford", "amber", "Repayment is over 30% of your income",
        "Repayment is about " + Math.round(pct) + "% of your monthly income — tight. Leave room for food, transport and emergencies.",
        "Repayment tight small. Make sure money remain for food, transport and emergency.",
        "Check your budget honestly before accepting."));
    }

    const reds = flags.filter((f) => f.severity === "red").length;
    const ambers = flags.filter((f) => f.severity === "amber").length;
    let verdict, verdictPidgin;
    if (reds > 0) { verdict = "NO BORROW"; verdictPidgin = "No collect this one. The trap too plenty."; }
    else if (ambers > 0) { verdict = "THINK WELL"; verdictPidgin = "Think well before you collect — check the warnings."; }
    else { verdict = "BORROW WITH SENSE"; verdictPidgin = "This one clean pass most — still borrow only wetin you fit repay."; }

    return { flags, reds, ambers, verdict, verdictPidgin, totalCost, costPer1000, periodicPct, annualisedPct, affordability };
  }

  /* ---------- Debt payoff simulation ---------- */
  function simulate(debts, monthlyBudget, strategy, maxMonths) {
    maxMonths = maxMonths || 120;
    const state = debts.map((d, i) => ({
      idx: i, name: d.name || "Debt " + (i + 1),
      balance: Math.max(0, d.balance || 0),
      rate: (d.monthlyRatePct || 0) / 100,
      minPayment: Math.max(0, d.minPayment || 0),
      dueDay: d.dueDay || null,
    }));
    const initialTotal = state.reduce((s, d) => s + d.balance, 0);
    let totalInterest = 0, totalPaid = 0, month = 0;
    const schedule = [], payoffOrder = [], balanceSeries = [initialTotal];
    const cleared = new Set();

    while (state.some((d) => d.balance > 0.005) && month < maxMonths) {
      month++;
      let monthInterest = 0;
      for (const d of state) {
        if (d.balance > 0) {
          const interest = d.balance * d.rate;
          d.balance += interest; monthInterest += interest;
        }
      }
      totalInterest += monthInterest;
      let remaining = strategy === "minimums"
        ? state.reduce((s, d) => s + Math.min(d.minPayment, d.balance), 0)
        : monthlyBudget;
      const payments = {};
      // minimums first
      for (const d of state) {
        if (d.balance <= 0) continue;
        const pay = Math.min(d.minPayment, d.balance, remaining);
        d.balance -= pay; remaining -= pay; totalPaid += pay;
        payments[d.name] = (payments[d.name] || 0) + pay;
      }
      // extra to target(s)
      if (strategy !== "minimums") {
        let guard = 0;
        while (remaining > 0.005 && state.some((d) => d.balance > 0.005) && guard++ < 100) {
          const open = state.filter((d) => d.balance > 0.005);
          open.sort((a, b) =>
            strategy === "avalanche" ? b.rate - a.rate || a.balance - b.balance
                                     : a.balance - b.balance || b.rate - a.rate);
          const target = open[0];
          const pay = Math.min(target.balance, remaining);
          target.balance -= pay; remaining -= pay; totalPaid += pay;
          payments[target.name] = (payments[target.name] || 0) + pay;
        }
      }
      for (const d of state) {
        if (d.balance <= 0.005 && !cleared.has(d.idx) && initialTotal > 0) {
          if (debts[d.idx].balance > 0) { cleared.add(d.idx); payoffOrder.push({ name: d.name, month }); }
          d.balance = 0;
        }
      }
      const totalBalance = state.reduce((s, d) => s + d.balance, 0);
      balanceSeries.push(totalBalance);
      schedule.push({
        month, interest: monthInterest, payments,
        balances: Object.fromEntries(state.map((d) => [d.name, Math.max(0, d.balance)])),
        totalBalance,
      });
      // minimums-only trap: balance growing and no debt cleared recently -> will not finish
      if (strategy === "minimums" && month >= 24 && totalBalance >= initialTotal) break;
    }
    const debtFree = state.every((d) => d.balance <= 0.005);
    return {
      strategy, debtFree, months: debtFree ? month : null,
      totalInterest, totalPaid, initialTotal,
      finalBalance: state.reduce((s, d) => s + Math.max(0, d.balance), 0),
      payoffOrder, schedule, balanceSeries,
    };
  }

  function debtFreeDate(months, from) {
    if (months == null) return null;
    const d = from ? new Date(from) : new Date();
    d.setMonth(d.getMonth() + months);
    return d.toLocaleDateString("en-NG", { month: "long", year: "numeric" });
  }

  function comparePlans(debts, monthlyBudget) {
    const avalanche = simulate(debts, monthlyBudget, "avalanche");
    const snowball = simulate(debts, monthlyBudget, "snowball");
    const minimums = simulate(debts, monthlyBudget, "minimums");
    const recommended =
      avalanche.debtFree && (!snowball.debtFree || avalanche.totalInterest <= snowball.totalInterest)
        ? avalanche : snowball;
    const other = recommended === avalanche ? snowball : avalanche;
    return {
      avalanche, snowball, minimums, recommended,
      savedVsOther: other.debtFree && recommended.debtFree ? other.totalInterest - recommended.totalInterest : null,
      savedVsMinimums: minimums.debtFree && recommended.debtFree ? minimums.totalInterest - recommended.totalInterest : null,
      totalMinimums: debts.reduce((s, d) => s + (d.minPayment || 0), 0),
      totalDebt: debts.reduce((s, d) => s + (d.balance || 0), 0),
    };
  }

  /* ---------- Drafts ---------- */
  function restructureMessage(debt, proposedMonthly, months) {
    return [
      "Good day, I am writing about my loan with " + debt.name + " (balance " + fmtNaira(debt.balance) + ").",
      "I want to repay in full and I am not running away from the debt. My current income cannot carry the present schedule, so I am asking for a written payment plan:",
      "• I will pay " + fmtNaira(proposedMonthly) + " every month" + (months ? " for about " + months + " months" : "") + ", starting this month.",
      "• Please freeze further late fees/interest while I keep to the plan, and confirm the agreed total in writing.",
      "• Please communicate with me directly only — not my contacts.",
      "Kindly confirm if this is acceptable, or tell me the closest plan you can offer. Thank you.",
    ].join("\n");
  }

  function fccpcComplaint(details) {
    details = details || {};
    return [
      "To: Federal Competition and Consumer Protection Commission (FCCPC)",
      "Subject: Complaint — harassment / contact-shaming by a digital lender",
      "",
      "Lender/app name: " + (details.lender || "[app name]"),
      "My name / phone: " + (details.name || "[your name]") + " / " + (details.phone || "[your phone]"),
      "Loan date and amount: " + (details.loan || "[date, amount received, amount repaid so far]"),
      "",
      "What happened: " + (details.what || "[e.g. agents called/messaged my contacts, sent shaming messages/photos, threatened me — with dates]"),
      "",
      "I understand I must repay any legitimate debt, and I am willing to agree a payment plan. I am complaining about the harassment and contact-shaming, which the FCCPC's digital-lending rules prohibit.",
      "Evidence attached: screenshots of messages/calls, call logs, loan agreement/terms, repayment receipts.",
      "Please investigate and direct the lender to stop contacting third parties and to communicate with me directly.",
    ].join("\n");
  }

  const SAMPLES = {
    trap:
      "QuickCash app (sample): Get ₦50,000 in 5 minutes! Processing fee ₦7,500 deducted before disbursement. Repay ₦65,000 in 7 days. Grant contacts access to continue. Late fee ₦1,000 per day. Pay ₦3,000 activation fee first to unlock your loan. Rollover fee ₦5,000 to extend. We will auto-debit your account and call your contacts if you default.",
    fair:
      "CoopAdvance (sample): Borrow ₦100,000. You will receive ₦99,000 after a 1% processing fee of ₦1,000 deducted. Total repayable ₦118,000 over 6 months (APR 39% per annum). No contacts or photos permission needed. Late fee ₦500 per month after a 7-day grace period.",
    debts: [
      { name: "Store credit", balance: 30000, monthlyRatePct: 3, minPayment: 5000, dueDay: 5 },
      { name: "QuickCash app", balance: 85000, monthlyRatePct: 12, minPayment: 11000, dueDay: 12 },
      { name: "Cooperative loan", balance: 150000, monthlyRatePct: 4, minPayment: 15000, dueDay: 28 },
    ],
    monthlyBudget: 45000,
  };

  return {
    fmtNaira, parseAmount, parseOffer, analyseOffer,
    simulate, comparePlans, debtFreeDate,
    restructureMessage, fccpcComplaint, SAMPLES,
  };
});
