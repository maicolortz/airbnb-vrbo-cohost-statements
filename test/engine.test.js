"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const engine = require("../src/index.js");
const CLI_PATH = path.resolve(__dirname, "..", "bin", "cli.js");

test("splitNightsByMonth accurately prorates cross-month stays by nights", () => {
  const split = engine.splitNightsByMonth("2026-10-29", "2026-11-03");
  assert.equal(split.totalNights, 5);
  assert.equal(split.byMonth["2026-10"], 3);
  assert.equal(split.byMonth["2026-11"], 2);
});

test("calculateStatement reconciles October 2026 Airbnb + Vrbo demo CSVs to exact cents", () => {
  const ab = engine.parsePayoutCsv(engine.DEMO_AIRBNB_CSV, "demo-airbnb.csv");
  const vr = engine.parsePayoutCsv(engine.DEMO_VRBO_CSV, "demo-vrbo.csv");
  assert.equal(ab.schema, "airbnb");
  assert.equal(vr.schema, "vrbo");

  const bookings = ab.bookings.concat(vr.bookings);
  const rules = engine.createDefaultRules();
  const stmt = engine.calculateStatement(bookings, rules, { month: "2026-10" });

  assert.equal(stmt.month, "2026-10");
  assert.equal(stmt.totals.bookingCount, 14);
  assert.equal(stmt.totals.nights, 48);
  assert.equal(stmt.totals.accommodationRent, 13935);
  assert.equal(stmt.totals.cohostCommission, 2779.4);
  assert.equal(stmt.totals.ownerExpenses, 347.5);
  assert.equal(stmt.totals.netOwnerPayout, 10292.9);
  assert.equal(stmt.totals.cohostInvoiceTotal, 4791.9);
  assert.ok(stmt.prorationNotes.length >= 1, "Cross-month stay should generate proration note");
});

test("statementToCsv neutralizes spreadsheet formula injection prefixes", () => {
  const csv = [
    "Confirmation Code,Start Date,End Date,Nights,Guest,Listing,Amount,Cleaning Fee,Host Service Fee,Occupancy Taxes",
    'HM1111,2026-10-05,2026-10-08,3,"=CMD|calc",Cabin Alpha,"$600.00 USD","$100.00 USD","$18.00 USD","$30.00 USD"'
  ].join("\n");
  const parsed = engine.parsePayoutCsv(csv, "inject.csv");
  const stmt = engine.calculateStatement(parsed.bookings, engine.createBlankRules(), { month: "2026-10" });
  const exported = engine.statementToCsv(stmt);
  assert.ok(exported.includes("\"'=CMD|calc\""), "Formula cell must be prefixed with apostrophe");
});

test("CLI --demo, --demo --json, and CSV file input execute cleanly", () => {
  const out = execFileSync(process.execPath, [CLI_PATH, "--demo"], { encoding: "utf8" });
  assert.match(out, /2026-10/);
  assert.match(out, /\$10,292\.90 USD/);

  const parsedJson = JSON.parse(
    execFileSync(process.execPath, [CLI_PATH, "--demo", "--json"], { encoding: "utf8" })
  );
  assert.equal(parsedJson.statement.totals.netOwnerPayout, 10292.9);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cohost-cli-test-"));
  const csvPath = path.join(tmpDir, "airbnb.csv");
  try {
    fs.writeFileSync(csvPath, engine.DEMO_AIRBNB_CSV, "utf8");
    const fileJson = JSON.parse(
      execFileSync(process.execPath, [CLI_PATH, csvPath, "--month", "2026-10", "--rate", "15", "--json"], {
        encoding: "utf8"
      })
    );
    assert.equal(fileJson.mode, "file");
    assert.equal(fileJson.statement.month, "2026-10");
    assert.ok(fileJson.statement.totals.bookingCount > 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
