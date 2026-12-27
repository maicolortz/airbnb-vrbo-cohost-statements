# airbnb-vrbo-cohost-statements

![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)
![Node.js >=18](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)
![Dependencies: 0](https://img.shields.io/badge/dependencies-0-informational.svg)
![Network: Offline](https://img.shields.io/badge/network-offline%20local-black.svg)

Zero-dependency Node.js CLI and pure-JavaScript accounting engine for short-term rental co-hosts. Parses Airbnb and Vrbo payout CSV exports offline, prorates cross-month reservations by exact night count, computes co-host commissions (`rent_only`, `gross`, or `net_payout`), allocates cleaning fees and owner expenses, and outputs penny-reconciled owner payout statements and formula-safe CSV ledgers.

- **Interactive Browser Generator (`$0.00 USD`):** [Co-Host Statements — Offline Airbnb & Vrbo Owner Payout Generator](https://tools.universomaoai.com/tools/cohost-statements/)

## Quickstart

```bash
git clone https://github.com/maicolortz/airbnb-vrbo-cohost-statements.git
cd airbnb-vrbo-cohost-statements
node --test

# Run bundled October 2026 Airbnb + Vrbo demo payout CSVs
node bin/cli.js --demo

# Export machine-readable JSON or formula-safe CSV ledger
node bin/cli.js --demo --json
node bin/cli.js --demo --csv > statement-2026-10.csv

# Process your own Airbnb and Vrbo payout CSV exports
node bin/cli.js ./airbnb-payouts.csv ./vrbo-payouts.csv --month 2026-10 --rate 20 --basis rent_only
```

## Worked Output (`node bin/cli.js --demo` — `2026-10` Cross-Month Prorated)

| Property | Bookings | Nights | Accommodation Rent | Co-Host Commission | Owner Expenses | Net Owner Payout |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| **Pine Ridge Cabin** *(cross-month 3/5 nights prorated)* | `5` | `13` | `$3,935.00 USD` | `$787.00 USD` | `$185.00 USD` | `$2,746.50 USD` |
| **Harbor Loft 4B** | `5` | `18` | `$5,190.00 USD` | `$934.20 USD` | `$94.50 USD` | `$3,852.60 USD` |
| **Desert Palms Casita** | `4` | `17` | `$4,810.00 USD` | `$1,058.20 USD` | `$68.00 USD` | `$3,693.80 USD` |
| **Portfolio Total (`2026-10`)** | **`14`** | **`48`** | **`$13,935.00 USD`** | **`$2,779.40 USD`** | **`$347.50 USD`** | **`$10,292.90 USD`** |

- Gross Booking Total: `$15,920.00 USD`
- Cleaning Fee Allocation: `$1,665.00 USD` (co-host) / `$320.00 USD` (owner)
- Co-Host Invoice Total: `$4,791.90 USD`
- Pass-Through Lodging Tax (excluded from commission): `$680.10 USD`

## Programmatic Node.js API

```javascript
const cohost = require("./src/index.js");

const ab = cohost.parsePayoutCsv(cohost.DEMO_AIRBNB_CSV, "airbnb.csv");
const vr = cohost.parsePayoutCsv(cohost.DEMO_VRBO_CSV, "vrbo.csv");
const stmt = cohost.calculateStatement(
  ab.bookings.concat(vr.bookings),
  cohost.createDefaultRules(),
  { month: "2026-10" }
);
console.log(stmt.totals.netOwnerPayout); // 10292.9
```

## Browser Tool & Offline Pack (Explicit USD)

| Edition | Pricing (One-Time USD) | Included Capabilities |
| :--- | :--- | :--- |
| **MIT Open-Source CLI (`this repo`)** | `$0.00 USD` | Multi-CSV Airbnb/Vrbo parser, cross-month proration, commission engine, formula-safe CSV/JSON export |
| **Local Browser Generator** | `$0.00 USD` | Offline branded print/PDF owner statement sheet (`connect-src 'none'`, zero file upload) |
| **Co-Host Pro Offline Pack** | `$49.00 USD` | 12-month multi-owner roll-up workbook, 1099-NEC year-end summary pack, and offline templates |

- Launch the browser generator or view the Co-Host Pro Pack: [https://tools.universomaoai.com/tools/cohost-statements/](https://tools.universomaoai.com/tools/cohost-statements/)

## License

MIT License. See [LICENSE](./LICENSE).
