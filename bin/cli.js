#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const engine = require("../src/index.js");

function printHelp() {
  console.log([
    "airbnb-vrbo-cohost-statements — Offline Airbnb & Vrbo co-host payout statement engine",
    "",
    "Usage:",
    "  airbnb-vrbo-cohost-statements --demo [--month 2026-10] [--csv] [--json]",
    "  airbnb-vrbo-cohost-statements <file1.csv> [file2.csv ...] [--month YYYY-MM] [--rate 20] [--basis rent_only|gross|net_payout] [--csv] [--json]",
    "",
    "Options:",
    "  --demo                Run bundled Airbnb + Vrbo October 2026 demo payout CSVs",
    "  --month <YYYY-MM>     Target statement month (defaults to first available month)",
    "  --rate <pct>          Override default co-host commission percentage (e.g. 20)",
    "  --basis <mode>        Commission basis: rent_only, gross, or net_payout",
    "  --csv                 Output formula-safe CSV ledger instead of text table",
    "  --json                Emit machine-readable JSON to stdout",
    "  -h, --help            Show this help message",
    "",
    "Browser UI ($0.00 USD) & Co-Host Pro Offline Pack ($49.00 USD):",
    "  https://tools.universomaoai.com/tools/cohost-statements/"
  ].join("\n"));
}

function parseArgs(argv) {
  const opts = { demo: false, json: false, csv: false, help: false, month: null, rate: null, basis: null, files: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--demo") opts.demo = true;
    else if (a === "--json") opts.json = true;
    else if (a === "--csv") opts.csv = true;
    else if (a === "-h" || a === "--help") opts.help = true;
    else if (a === "--month" && argv[i + 1]) opts.month = argv[++i];
    else if (a === "--rate" && argv[i + 1]) opts.rate = Number(argv[++i]);
    else if (a === "--basis" && argv[i + 1]) opts.basis = argv[++i];
    else if (!a.startsWith("-")) opts.files.push(a);
    else throw new Error("Unknown argument: " + a);
  }
  return opts;
}

function formatStatementTable(stmt) {
  const lines = [
    "airbnb-vrbo-cohost-statements — Owner Payout Statement (" + stmt.month + ")",
    "============================================================================",
    "Commission Basis: " + (engine.COMMISSION_BASIS_LABELS[stmt.commissionBasis] || stmt.commissionBasis),
    "Proration Mode:   " + (engine.PRORATION_LABELS[stmt.prorationMode] || stmt.prorationMode),
    "",
    "Property                 | Bookings | Nights | Rent (USD)     | Co-Host Fee    | Net Owner Payout",
    "-------------------------+----------+--------+----------------+----------------+-----------------"
  ];
  for (const p of Object.values(stmt.propertyTotals)) {
    lines.push(
      String(p.property).slice(0, 24).padEnd(24) + " | " +
      String(p.bookingCount).padStart(8) + " | " +
      String(p.nights).padStart(6) + " | " +
      engine.formatUsd(p.accommodationRent).padStart(14) + " | " +
      engine.formatUsd(p.cohostCommission).padStart(14) + " | " +
      engine.formatUsd(p.netOwnerPayout).padStart(16)
    );
  }
  const t = stmt.totals;
  lines.push(
    "-------------------------+----------+--------+----------------+----------------+-----------------",
    "TOTAL".padEnd(24) + " | " +
      String(t.bookingCount).padStart(8) + " | " +
      String(t.nights).padStart(6) + " | " +
      engine.formatUsd(t.accommodationRent).padStart(14) + " | " +
      engine.formatUsd(t.cohostCommission).padStart(14) + " | " +
      engine.formatUsd(t.netOwnerPayout).padStart(16),
    "",
    "Gross Booking Total:     " + engine.formatUsd(t.grossTotal),
    "Cleaning Fee Share:      " + engine.formatUsd(t.cohostCleaningShare) + " (co-host) / " + engine.formatUsd(t.ownerCleaningShare) + " (owner)",
    "Owner Expenses Deducted: " + engine.formatUsd(t.ownerExpenses),
    "Co-Host Invoice Total:   " + engine.formatUsd(t.cohostInvoiceTotal),
    "Net Owner Payout Due:    " + engine.formatUsd(t.netOwnerPayout),
    "Pass-Through Tax:        " + engine.formatUsd(t.tax),
    "",
    "Browser UI ($0.00 USD) & Co-Host Pro Offline Pack ($49.00 USD):",
    "  https://tools.universomaoai.com/tools/cohost-statements/"
  );
  return lines.join("\n");
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || (!opts.demo && opts.files.length === 0)) {
    printHelp();
    process.exit(opts.help ? 0 : 1);
  }

  let bookings = [];
  let rules = engine.createDefaultRules();
  const sources = [];

  if (opts.demo) {
    const ab = engine.parsePayoutCsv(engine.DEMO_AIRBNB_CSV, "demo-airbnb.csv");
    const vr = engine.parsePayoutCsv(engine.DEMO_VRBO_CSV, "demo-vrbo.csv");
    bookings = bookings.concat(ab.bookings, vr.bookings);
    sources.push({ file: "demo-airbnb.csv", schema: ab.schema, bookings: ab.bookings.length });
    sources.push({ file: "demo-vrbo.csv", schema: vr.schema, bookings: vr.bookings.length });
  } else {
    rules = engine.createBlankRules();
    for (const f of opts.files) {
      const abs = path.resolve(f);
      const raw = fs.readFileSync(abs, "utf8");
      const parsed = engine.parsePayoutCsv(raw, path.basename(abs));
      bookings = bookings.concat(parsed.bookings);
      sources.push({ file: abs, schema: parsed.schema, bookings: parsed.bookings.length, skipped: parsed.skipped.length });
    }
  }

  if (opts.rate !== null && isFinite(opts.rate)) {
    for (const b of bookings) {
      if (!rules.properties[b.property]) {
        rules.properties[b.property] = { ownerName: b.property + " Owner", cohostFeePct: opts.rate, cleaningRecipient: "cohost" };
      }
    }
    for (const k of Object.keys(rules.properties || {})) {
      rules.properties[k].cohostFeePct = opts.rate;
    }
  }
  if (opts.basis) {
    rules.globalSettings.commissionBasis = opts.basis;
  }

  const months = engine.collectAvailableMonths(bookings, rules.expenses);
  const targetMonth = opts.month || months[0];
  if (!targetMonth) {
    throw new Error("No valid booking dates found in CSV input.");
  }

  const stmt = engine.calculateStatement(bookings, rules, { month: targetMonth });

  if (opts.csv) {
    process.stdout.write(engine.statementToCsv(stmt));
  } else if (opts.json) {
    console.log(JSON.stringify({
      mode: opts.demo ? "demo" : "file",
      availableMonths: months,
      sources,
      statement: stmt
    }, null, 2));
  } else {
    console.log(formatStatementTable(stmt));
  }
}

try {
  main();
} catch (err) {
  console.error("Error:", err && err.message ? err.message : String(err));
  process.exit(1);
}
