/* L2F-12 Offline Airbnb & Vrbo Co-Host Payout Statement Generator
 * Pure browser-side accounting engine + DOM controller. Zero network calls.
 * UMD exports: window.CohostEngine and module.exports for automated verification. */
(function (root) {
  "use strict";

  var RULES_STORAGE_KEY = "mao_cohost_rules_v1";

  var COMMISSION_BASIS_LABELS = {
    gross_before_cleaning: "Gross Revenue (Rent + Cleaning)",
    net_after_cleaning: "Net After Cleaning (Rent Only)",
    net_after_platform_fee: "Net After Cleaning & Platform Fee"
  };

  var PRORATION_LABELS = {
    prorate_by_nights: "Prorate Cross-Month Stays by Nights",
    checkin_month: "Full Stay in Check-In Month"
  };

  var CLEANING_RECIPIENT_LABELS = {
    cohost: "Co-Host / Cleaner",
    owner: "Property Owner",
    split_50_50: "50 / 50 Split"
  };

  /* Two authentic raw CSVs (Airbnb + Vrbo) with BOM, quoted commas, currency symbols,
   * negative parenthetical adjustment, US & ISO dates, blank lines, and a cross-month stay. */
  var DEMO_AIRBNB_CSV = [
    "\uFEFFConfirmation Code,Start Date,End Date,Nights,Guest,Listing,Amount,Cleaning Fee,Host Fee,Type",
    "HM8K2P9Q1A,2026-10-02,2026-10-05,3,\"Kim, Rachel\",Pine Ridge Cabin,\"$1,042.75 USD\",\"$175.00 USD\",\"$32.25 USD\",Reservation",
    "HM9T4L7W2C,2026-10-15,2026-10-18,3,Devon Patel,Pine Ridge Cabin,\"$1,100.95 USD\",\"$175.00 USD\",\"$34.05 USD\",Reservation",
    "HM3X8N2K9R,2026-10-21,2026-10-21,0,Devon Patel (Early Checkout Adj.),Pine Ridge Cabin,\"($145.00 USD)\",\"$0.00 USD\",\"$0.00 USD\",Cancellation Adjustment",
    "HM7W5Q1D8Z,2026-10-29,2026-11-03,5,Sofia Lindholm,Pine Ridge Cabin,\"$1,649.00 USD\",\"$200.00 USD\",\"$51.00 USD\",Reservation",
    "",
    "HM2D6V4M1B,2026-10-01,2026-10-04,3,Trevor Holloway,Harbor Loft 4B,\"$950.60 USD\",\"$140.00 USD\",\"$29.40 USD\",Reservation",
    "HM5R9C3J6K,2026-10-13,2026-10-17,4,Liam Callahan,Harbor Loft 4B,\"$1,222.20 USD\",\"$140.00 USD\",\"$37.80 USD\",Reservation",
    "HM8P1Z4X7Y,2026-10-26,2026-10-29,3,Owen Gallagher,Harbor Loft 4B,\"$979.70 USD\",\"$140.00 USD\",\"$30.30 USD\",Reservation",
    "HM4F8S2N9L,2026-10-03,2026-10-07,4,Gabe Santoro,Desert Palms Casita,\"$1,202.80 USD\",\"$160.00 USD\",\"$37.20 USD\",Reservation",
    "HM6J2K9V4T,2026-10-18,2026-10-22,4,\"Foster, Caleb & Maya\",Desert Palms Casita,\"$1,241.60 USD\",\"$160.00 USD\",\"$38.40 USD\",Reservation"
  ].join("\n");

  var DEMO_VRBO_CSV = [
    "Reservation ID,Property,Check-in,Check-out,Guest,Rent,Cleaning,Commission,Tax,Status",
    "VRBO-441028,Pine Ridge Cabin,10/08/2026,10/12/2026,Marcus & Elena Brooks,\"$1,320.00 USD\",\"$175.00 USD\",\"$119.60 USD\",\"$149.50 USD\",Completed",
    "VRBO-441195,Harbor Loft 4B,10/06/2026,10/10/2026,Nadia Okafor,\"$1,160.00 USD\",\"$140.00 USD\",\"$104.00 USD\",\"$117.00 USD\",Completed",
    "VRBO-441377,Harbor Loft 4B,10/20/2026,10/24/2026,Priya Nair,\"$1,200.00 USD\",\"$140.00 USD\",\"$107.20 USD\",\"$120.60 USD\",Completed",
    "",
    "VRBO-441502,Desert Palms Casita,10/10/2026,10/15/2026,Audrey Beaumont,\"$1,450.00 USD\",\"$160.00 USD\",\"$128.80 USD\",\"$161.00 USD\",Completed",
    "VRBO-441689,Desert Palms Casita,10/24/2026,10/28/2026,Hannah Al-Mansoor,\"$1,160.00 USD\",\"$160.00 USD\",\"$105.60 USD\",\"$132.00 USD\",Completed"
  ].join("\n");

  function roundCents(value) {
    var n = Number(value);
    if (!isFinite(n)) return 0;
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  function formatUsd(value) {
    var n = roundCents(value);
    if (Object.is(n, -0)) n = 0;
    var parts = Math.abs(n).toFixed(2).split(".");
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return (n < 0 ? "-" : "") + "$" + parts[0] + "." + parts[1] + " USD";
  }

  function createBlankRules() {
    return {
      schemaVersion: 1,
      cohostBrand: {
        companyName: "Summit Horizon Co-Hosting LLC",
        contactEmail: "statements@summithorizon.example",
        statementNote: "Owner net payout settles via ACH within 3 business days after written statement confirmation."
      },
      globalSettings: {
        commissionBasis: "net_after_cleaning",
        prorationMode: "prorate_by_nights"
      },
      properties: {},
      expenses: []
    };
  }

  function createDefaultRules() {
    var base = createBlankRules();
    base.properties = {
      "Pine Ridge Cabin": {
        ownerName: "Hannah & David Morales",
        cohostFeePct: 20,
        cleaningRecipient: "cohost"
      },
      "Harbor Loft 4B": {
        ownerName: "Kenji Takahashi",
        cohostFeePct: 18,
        cleaningRecipient: "cohost"
      },
      "Desert Palms Casita": {
        ownerName: "Claire & Robert Vance",
        cohostFeePct: 22,
        cleaningRecipient: "split_50_50"
      }
    };
    base.expenses = [
      {
        id: "exp-demo-1",
        property: "Pine Ridge Cabin",
        month: "2026-10",
        date: "2026-10-14",
        receiptRef: "PL-882",
        description: "Emergency water-heater valve replacement (Valley Plumbing)",
        amount: 185.00
      },
      {
        id: "exp-demo-2",
        property: "Harbor Loft 4B",
        month: "2026-10",
        date: "2026-10-19",
        receiptRef: "LN-310",
        description: "Replacement queen linen set and smart-lock batteries",
        amount: 94.50
      },
      {
        id: "exp-demo-3",
        property: "Desert Palms Casita",
        month: "2026-10",
        date: "2026-10-22",
        receiptRef: "PL-904",
        description: "Pool chemical rebalance and patio bulb kit",
        amount: 68.00
      }
    ];
    return base;
  }

  function cloneDeep(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function normalizeRules(raw) {
    var base = createDefaultRules();
    if (!raw || typeof raw !== "object") return base;

    var out = {
      schemaVersion: 1,
      cohostBrand: {
        companyName: String((raw.cohostBrand && raw.cohostBrand.companyName) || base.cohostBrand.companyName).trim(),
        contactEmail: String((raw.cohostBrand && raw.cohostBrand.contactEmail) || base.cohostBrand.contactEmail).trim(),
        statementNote: String((raw.cohostBrand && raw.cohostBrand.statementNote) || base.cohostBrand.statementNote).trim()
      },
      globalSettings: {
        commissionBasis: COMMISSION_BASIS_LABELS[raw.globalSettings && raw.globalSettings.commissionBasis]
          ? raw.globalSettings.commissionBasis
          : base.globalSettings.commissionBasis,
        prorationMode: PRORATION_LABELS[raw.globalSettings && raw.globalSettings.prorationMode]
          ? raw.globalSettings.prorationMode
          : base.globalSettings.prorationMode
      },
      properties: {},
      expenses: []
    };

    var srcProps = raw.properties && typeof raw.properties === "object" ? raw.properties : {};
    Object.keys(srcProps).forEach(function (propName) {
      var cleanName = String(propName || "").trim();
      if (!cleanName) return;
      var cfg = srcProps[propName] || {};
      var pct = Number(cfg.cohostFeePct);
      if (!isFinite(pct) || pct < 0) pct = 20;
      if (pct > 100) pct = 100;
      var recip = CLEANING_RECIPIENT_LABELS[cfg.cleaningRecipient] ? cfg.cleaningRecipient : "cohost";
      out.properties[cleanName] = {
        ownerName: String(cfg.ownerName || (cleanName + " Owner")).trim(),
        cohostFeePct: roundCents(pct),
        cleaningRecipient: recip
      };
    });

    var srcExpenses = Array.isArray(raw.expenses) ? raw.expenses : [];
    srcExpenses.forEach(function (exp, idx) {
      if (!exp || typeof exp !== "object") return;
      var prop = String(exp.property || "").trim();
      var amt = parseMoney(exp.amount);
      if (!prop || amt === null || amt === 0) return;
      var iso = parseDateIso(exp.date) || (typeof exp.month === "string" && /^\d{4}-\d{2}$/.test(exp.month) ? exp.month + "-01" : "");
      var month = (typeof exp.month === "string" && /^\d{4}-\d{2}$/.test(exp.month))
        ? exp.month
        : (iso ? iso.slice(0, 7) : "");
      if (!month) return;
      out.expenses.push({
        id: String(exp.id || ("exp-" + (idx + 1) + "-" + Date.now())),
        property: prop,
        month: month,
        date: iso || (month + "-01"),
        receiptRef: String(exp.receiptRef || "").trim(),
        description: String(exp.description || "Owner expense deduction").trim(),
        amount: roundCents(Math.abs(amt))
      });
    });

    return out;
  }

  /* RFC-4180 tolerant CSV parser with UTF-8 BOM stripping and blank line filtering. */
  function parseCsvRows(text) {
    var src = String(text || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    var rows = [];
    var row = [];
    var cur = "";
    var inQuotes = false;
    var i, ch;

    for (i = 0; i < src.length; i++) {
      ch = src[i];
      if (inQuotes) {
        if (ch === '"' && src[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cur += ch;
        }
      } else if (ch === '"' && cur.trim() === "") {
        inQuotes = true;
        cur = "";
      } else if (ch === ",") {
        row.push(cur.trim());
        cur = "";
      } else if (ch === "\n") {
        row.push(cur.trim());
        rows.push(row);
        row = [];
        cur = "";
      } else {
        cur += ch;
      }
    }
    if (cur.length > 0 || row.length > 0) {
      row.push(cur.trim());
      rows.push(row);
    }

    return rows.filter(function (r) {
      return r.some(function (cell) { return String(cell || "").trim() !== ""; });
    });
  }

  /* Parses dirty currency values: quoted amounts with commas, parens, minus signs, or USD suffix. */
  function parseMoney(raw) {
    if (typeof raw === "number") return isFinite(raw) ? roundCents(raw) : null;
    var s = String(raw === undefined || raw === null ? "" : raw).trim();
    if (!s || s === "-" || s === "--" || /^n\/?a$/i.test(s)) return null;

    var negative = false;
    if (/^\(.*\)$/.test(s)) {
      negative = true;
      s = s.slice(1, -1).trim();
    }
    s = s.replace(/\bUSD\b/gi, "").replace(/\$/g, "").replace(/\s+/g, "");
    if (s.charAt(0) === "-") {
      negative = !negative;
      s = s.slice(1);
    } else if (s.charAt(0) === "+") {
      s = s.slice(1);
    }
    s = s.replace(/,/g, "");
    if (!/^\d+(?:\.\d+)?$/.test(s)) return null;
    var num = parseFloat(s);
    if (!isFinite(num)) return null;
    return roundCents(negative ? -num : num);
  }

  var MONTH_NAMES = {
    jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3,
    apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7,
    aug: 8, august: 8, sep: 9, sept: 9, september: 9,
    oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12
  };

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function makeValidIso(y, m, d) {
    if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
    var dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) return null;
    return y + "-" + pad2(m) + "-" + pad2(d);
  }

  /* Parses ISO (YYYY-MM-DD), slash ISO (YYYY/MM/DD), US (MM/DD/YYYY), and "Oct 03, 2026". */
  function parseDateIso(raw) {
    var s = String(raw || "").trim();
    if (!s) return null;
    var m;

    m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
    if (m) return makeValidIso(parseInt(m[1], 10), parseInt(m[2], 10), parseInt(m[3], 10));

    m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
    if (m) {
      var yr = parseInt(m[3], 10);
      if (yr < 100) yr += 2000;
      return makeValidIso(yr, parseInt(m[1], 10), parseInt(m[2], 10));
    }

    m = s.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/);
    if (m && MONTH_NAMES[m[1].toLowerCase()]) {
      return makeValidIso(parseInt(m[3], 10), MONTH_NAMES[m[1].toLowerCase()], parseInt(m[2], 10));
    }

    return null;
  }

  function daysBetweenIso(startIso, endIso) {
    var a = Date.parse(startIso + "T00:00:00Z");
    var b = Date.parse(endIso + "T00:00:00Z");
    if (isNaN(a) || isNaN(b)) return 0;
    return Math.max(0, Math.round((b - a) / 86400000));
  }

  function addDaysIso(iso, days) {
    var t = Date.parse(iso + "T00:00:00Z");
    if (isNaN(t)) return iso;
    return new Date(t + days * 86400000).toISOString().slice(0, 10);
  }

  /* Splits stay nights night-by-night across calendar months (YYYY-MM -> nightCount). */
  function splitNightsByMonth(startIso, endIso) {
    var map = {};
    var total = 0;
    var startMs = Date.parse(startIso + "T00:00:00Z");
    var endMs = Date.parse(endIso + "T00:00:00Z");
    if (isNaN(startMs) || isNaN(endMs) || endMs <= startMs) {
      return { byMonth: map, totalNights: 0 };
    }
    var cur = startMs;
    var guard = 0;
    while (cur < endMs && guard < 400) {
      var ym = new Date(cur).toISOString().slice(0, 7);
      map[ym] = (map[ym] || 0) + 1;
      total++;
      cur += 86400000;
      guard++;
    }
    return { byMonth: map, totalNights: total };
  }

  function normalizeHeaderKey(h) {
    return String(h || "")
      .replace(/^\uFEFF/, "")
      .toLowerCase()
      .replace(/[_-]+/g, " ")
      .replace(/[^a-z0-9 ]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  var HEADER_ALIASES = {
    code: ["confirmation code", "reservation id", "booking id", "booking code", "confirmation", "res id", "reference code", "code"],
    property: ["listing", "property", "property name", "listing name", "unit", "unit name", "home"],
    startDate: ["start date", "check in", "checkin", "check in date", "arrival", "arrival date", "stay start"],
    endDate: ["end date", "check out", "checkout", "check out date", "departure", "departure date", "stay end"],
    nights: ["nights", "night count", "num nights", "stay nights", "total nights"],
    guest: ["guest", "guest name", "traveler", "traveler name", "renter", "customer"],
    amount: ["amount", "paid out", "payout", "net payout", "total payout", "payout amount"],
    rent: ["rent", "accommodation", "accommodation fare", "base rent", "nightly rent", "rental amount", "gross rent", "lodging"],
    grossEarnings: ["gross earnings", "gross revenue", "gross total", "total revenue"],
    cleaningFee: ["cleaning fee", "cleaning", "housekeeping fee", "housekeeping"],
    hostFee: ["host fee", "service fee", "host service fee", "commission", "vrbo commission", "platform fee", "channel fee", "ota fee", "booking fee"],
    tax: ["tax", "taxes", "occupancy tax", "lodging tax", "stay tax", "sales tax"],
    rowType: ["type", "status", "transaction type", "booking status", "row type"],
    platform: ["platform", "channel", "source", "ota"]
  };

  function detectColumnMap(headerRow) {
    var normHeaders = headerRow.map(normalizeHeaderKey);
    var map = {};
    Object.keys(HEADER_ALIASES).forEach(function (field) {
      var aliases = HEADER_ALIASES[field];
      var foundIdx = -1;
      for (var a = 0; a < aliases.length; a++) {
        var idx = normHeaders.indexOf(aliases[a]);
        if (idx !== -1) {
          foundIdx = idx;
          break;
        }
      }
      if (foundIdx !== -1) map[field] = foundIdx;
    });

    var schema = "generic";
    var hasVrboCols = (map.rent !== undefined) || (normHeaders.indexOf("reservation id") !== -1) || (normHeaders.indexOf("commission") !== -1);
    var hasAirbnbCols = (normHeaders.indexOf("confirmation code") !== -1) || (normHeaders.indexOf("listing") !== -1) || (normHeaders.indexOf("host fee") !== -1);
    if (hasVrboCols && !hasAirbnbCols) schema = "vrbo";
    else if (hasAirbnbCols && !hasVrboCols) schema = "airbnb";
    else if (hasVrboCols && hasAirbnbCols) schema = "mixed";

    return { map: map, schema: schema, headers: normHeaders };
  }

  function cellAt(row, idx) {
    if (idx === undefined || idx < 0 || idx >= row.length) return "";
    return String(row[idx] === undefined ? "" : row[idx]).trim();
  }

  function inferPlatform(explicitPlatform, code, schema) {
    var p = String(explicitPlatform || "").trim().toLowerCase();
    if (p.indexOf("airbnb") !== -1) return "Airbnb";
    if (p.indexOf("vrbo") !== -1 || p.indexOf("homeaway") !== -1) return "Vrbo";
    if (p.indexOf("direct") !== -1) return "Direct";
    if (/^(vrbo|ha)[-_0-9]/i.test(code)) return "Vrbo";
    if (/^hm[a-z0-9]{6,}$/i.test(code)) return "Airbnb";
    if (schema === "vrbo") return "Vrbo";
    if (schema === "airbnb") return "Airbnb";
    return "Direct";
  }

  /* Parses a single Airbnb, Vrbo, or mixed payout CSV string into canonical bookings + skip log. */
  function parsePayoutCsv(csvText, sourceLabel) {
    var rawRows = parseCsvRows(csvText);
    var result = {
      schema: "unknown",
      sourceLabel: sourceLabel || "CSV",
      bookings: [],
      skipped: [],
      errors: []
    };

    if (rawRows.length < 2) {
      result.errors.push("CSV needs a header row and at least one booking row.");
      return result;
    }

    var detected = detectColumnMap(rawRows[0]);
    var col = detected.map;
    result.schema = detected.schema;

    if (col.property === undefined) {
      result.errors.push("Missing Listing / Property column in CSV header.");
      return result;
    }
    if (col.startDate === undefined) {
      result.errors.push("Missing Start Date / Check-in column in CSV header.");
      return result;
    }
    if (col.amount === undefined && col.rent === undefined && col.grossEarnings === undefined) {
      result.errors.push("Missing Amount, Rent, or Gross Earnings column in CSV header.");
      return result;
    }

    for (var r = 1; r < rawRows.length; r++) {
      var row = rawRows[r];
      var lineNo = r + 1;
      var rawType = cellAt(row, col.rowType) || "Reservation";
      var property = cellAt(row, col.property);
      var code = cellAt(row, col.code) || ("ROW-" + lineNo);

      if (/^payout$/i.test(rawType) && !property) {
        result.skipped.push({
          line: lineNo,
          code: code,
          reason: "Skipped bank-transfer Payout summary row to prevent double counting."
        });
        continue;
      }

      if (!property) {
        result.skipped.push({ line: lineNo, code: code, reason: "Missing property / listing name." });
        continue;
      }

      var startIso = parseDateIso(cellAt(row, col.startDate));
      if (!startIso) {
        result.skipped.push({ line: lineNo, code: code, reason: "Unrecognized start / check-in date." });
        continue;
      }

      var endIso = parseDateIso(cellAt(row, col.endDate));
      var rawNightsStr = cellAt(row, col.nights);
      var parsedNights = rawNightsStr !== "" && /^\d+$/.test(rawNightsStr) ? parseInt(rawNightsStr, 10) : null;

      if (!endIso && parsedNights !== null) {
        endIso = addDaysIso(startIso, parsedNights);
      } else if (!endIso) {
        endIso = startIso;
      }

      var calcNights = daysBetweenIso(startIso, endIso);
      var isAdjustment = /cancel|adjust|resolution|alteration|refund|penalty/i.test(rawType);
      var nights = parsedNights !== null ? parsedNights : calcNights;
      if (isAdjustment && calcNights === 0 && parsedNights === null) {
        nights = 0;
      }

      var rawAmount = parseMoney(cellAt(row, col.amount));
      var rawRent = parseMoney(cellAt(row, col.rent));
      var rawGross = parseMoney(cellAt(row, col.grossEarnings));
      var rawCleaning = parseMoney(cellAt(row, col.cleaningFee));
      var rawHostFee = parseMoney(cellAt(row, col.hostFee));
      var rawTax = parseMoney(cellAt(row, col.tax));

      var cleaningFee = rawCleaning !== null ? rawCleaning : 0;
      var tax = rawTax !== null ? rawTax : 0;
      var accommodationRent = 0;
      var platformFee = 0;
      var grossTotal = 0;
      var netFromPlatform = 0;

      if (rawRent !== null) {
        /* Vrbo or explicit-rent format */
        accommodationRent = rawRent;
        grossTotal = roundCents(accommodationRent + cleaningFee);
        if (rawHostFee !== null) {
          platformFee = grossTotal >= 0 ? Math.abs(rawHostFee) : rawHostFee;
        } else if (rawAmount !== null) {
          platformFee = roundCents(grossTotal - rawAmount);
        }
        netFromPlatform = roundCents(grossTotal - platformFee);
      } else if (rawGross !== null) {
        /* Explicit Gross Earnings format */
        grossTotal = rawGross;
        accommodationRent = roundCents(grossTotal - cleaningFee);
        if (rawHostFee !== null) {
          platformFee = grossTotal >= 0 ? Math.abs(rawHostFee) : rawHostFee;
        } else if (rawAmount !== null) {
          platformFee = roundCents(grossTotal - rawAmount);
        }
        netFromPlatform = roundCents(grossTotal - platformFee);
      } else if (rawAmount !== null) {
        /* Airbnb Payout CSV format: Amount is net payout after Host Fee */
        netFromPlatform = rawAmount;
        if (rawHostFee !== null) {
          platformFee = netFromPlatform >= 0 ? Math.abs(rawHostFee) : rawHostFee;
        }
        grossTotal = roundCents(netFromPlatform + platformFee);
        accommodationRent = roundCents(grossTotal - cleaningFee);
      } else {
        result.skipped.push({ line: lineNo, code: code, reason: "Missing valid numeric Amount or Rent." });
        continue;
      }

      if (netFromPlatform < 0) {
        isAdjustment = true;
      }

      var guest = cellAt(row, col.guest) || (isAdjustment ? "Adjustment" : "Guest");
      var platform = inferPlatform(cellAt(row, col.platform), code, detected.schema);

      result.bookings.push({
        id: code,
        platform: platform,
        property: property,
        guest: guest,
        startDate: startIso,
        endDate: endIso,
        nights: nights,
        rowType: rawType,
        isAdjustment: isAdjustment,
        accommodationRent: roundCents(accommodationRent),
        cleaningFee: roundCents(cleaningFee),
        grossTotal: roundCents(grossTotal),
        platformFee: roundCents(platformFee),
        tax: roundCents(tax),
        netFromPlatform: roundCents(netFromPlatform)
      });
    }

    return result;
  }

  /* Discovers all available YYYY-MM statement months for the current bookings, expenses, and proration mode. */
  function collectAvailableMonths(bookings, expenses, prorationMode) {
    var set = {};
    (bookings || []).forEach(function (b) {
      if (prorationMode === "prorate_by_nights" && b.nights > 0 && b.endDate > b.startDate) {
        var split = splitNightsByMonth(b.startDate, b.endDate);
        Object.keys(split.byMonth).forEach(function (ym) { set[ym] = true; });
      } else if (b.startDate) {
        set[b.startDate.slice(0, 7)] = true;
      }
    });
    (expenses || []).forEach(function (e) {
      if (e.month) set[e.month] = true;
    });
    return Object.keys(set).sort();
  }

  /* Core Owner Payout Statement calculator (deterministic, penny-reconciled). */
  function calculateStatement(bookings, rulesInput, options) {
    var rules = normalizeRules(rulesInput);
    var opts = options || {};
    var targetMonth = opts.month || "ALL";
    var targetProperty = opts.property || "ALL";
    var basis = rules.globalSettings.commissionBasis;
    var prorationMode = rules.globalSettings.prorationMode;

    var lineItems = [];
    var prorationNotes = [];
    var propertyTotals = {};

    function ensurePropertyConfig(propName) {
      if (!rules.properties[propName]) {
        rules.properties[propName] = {
          ownerName: propName + " Owner",
          cohostFeePct: 20,
          cleaningRecipient: "cohost"
        };
      }
      return rules.properties[propName];
    }

    function ensurePropSummary(propName, propCfg) {
      if (!propertyTotals[propName]) {
        propertyTotals[propName] = {
          property: propName,
          ownerName: propCfg.ownerName,
          cohostFeePct: propCfg.cohostFeePct,
          cleaningRecipient: propCfg.cleaningRecipient,
          bookingCount: 0,
          nights: 0,
          accommodationRent: 0,
          cleaningFee: 0,
          grossTotal: 0,
          platformFee: 0,
          tax: 0,
          netFromPlatform: 0,
          commissionBase: 0,
          cohostCommission: 0,
          cohostCleaningShare: 0,
          ownerCleaningShare: 0,
          cohostRetained: 0,
          ownerBookingNet: 0,
          ownerExpenses: 0,
          netOwnerPayout: 0,
          cohostInvoiceTotal: 0
        };
      }
      return propertyTotals[propName];
    }

    (bookings || []).forEach(function (b) {
      if (targetProperty !== "ALL" && b.property !== targetProperty) return;

      var propCfg = ensurePropertyConfig(b.property);
      var split = splitNightsByMonth(b.startDate, b.endDate);
      var monthsInStay = Object.keys(split.byMonth).sort();
      var crossesMonth = monthsInStay.length > 1;
      var checkinMonth = b.startDate.slice(0, 7);

      var ratio = 1;
      var effectiveNights = b.nights;
      var prorationNote = "";

      if (targetMonth !== "ALL") {
        if (prorationMode === "prorate_by_nights" && split.totalNights > 0 && crossesMonth) {
          var nightsInTarget = split.byMonth[targetMonth] || 0;
          if (nightsInTarget <= 0) return;
          ratio = nightsInTarget / split.totalNights;
          effectiveNights = nightsInTarget;
          prorationNote = "Prorated " + nightsInTarget + "/" + split.totalNights +
            " nights in " + targetMonth + " (" + b.startDate + " to " + b.endDate + ")";
        } else {
          if (checkinMonth !== targetMonth) return;
          if (crossesMonth) {
            prorationNote = "Cross-month stay (" + b.startDate + " to " + b.endDate + ") — full stay in check-in month";
          }
        }
      } else if (crossesMonth) {
        prorationNote = "Cross-month stay (" + b.startDate + " to " + b.endDate + ")";
      }

      var rent = roundCents(b.accommodationRent * ratio);
      var cleaning = roundCents(b.cleaningFee * ratio);
      var gross = roundCents(rent + cleaning);
      var platformFee = roundCents(b.platformFee * ratio);
      var tax = roundCents(b.tax * ratio);
      var netFromPlatform = roundCents(gross - platformFee);

      var commissionBase = 0;
      if (basis === "gross_before_cleaning") {
        commissionBase = gross;
      } else if (basis === "net_after_platform_fee") {
        commissionBase = roundCents(rent - platformFee);
      } else {
        commissionBase = rent;
      }

      var cohostCommission = roundCents(commissionBase * (propCfg.cohostFeePct / 100));

      var cohostCleaningShare = 0;
      var ownerCleaningShare = 0;
      if (propCfg.cleaningRecipient === "cohost") {
        cohostCleaningShare = cleaning;
        ownerCleaningShare = 0;
      } else if (propCfg.cleaningRecipient === "owner") {
        cohostCleaningShare = 0;
        ownerCleaningShare = cleaning;
      } else {
        cohostCleaningShare = roundCents(cleaning * 0.5);
        ownerCleaningShare = roundCents(cleaning - cohostCleaningShare);
      }

      var cohostRetained = roundCents(cohostCommission + cohostCleaningShare);
      var ownerBookingNet = roundCents(netFromPlatform - cohostRetained);

      var item = {
        id: b.id,
        platform: b.platform,
        property: b.property,
        ownerName: propCfg.ownerName,
        guest: b.guest,
        startDate: b.startDate,
        endDate: b.endDate,
        totalStayNights: b.nights,
        nights: effectiveNights,
        ratio: ratio,
        isProrated: ratio < 0.9999,
        crossesMonth: crossesMonth,
        prorationNote: prorationNote,
        rowType: b.rowType,
        isAdjustment: b.isAdjustment,
        cohostFeePct: propCfg.cohostFeePct,
        cleaningRecipient: propCfg.cleaningRecipient,
        accommodationRent: rent,
        cleaningFee: cleaning,
        grossTotal: gross,
        platformFee: platformFee,
        tax: tax,
        netFromPlatform: netFromPlatform,
        commissionBase: commissionBase,
        cohostCommission: cohostCommission,
        cohostCleaningShare: cohostCleaningShare,
        ownerCleaningShare: ownerCleaningShare,
        cohostRetained: cohostRetained,
        ownerBookingNet: ownerBookingNet
      };

      lineItems.push(item);
      if (prorationNote) {
        prorationNotes.push(b.id + " (" + b.property + "): " + prorationNote);
      }

      var ps = ensurePropSummary(b.property, propCfg);
      ps.bookingCount += 1;
      ps.nights += effectiveNights;
      ps.accommodationRent = roundCents(ps.accommodationRent + rent);
      ps.cleaningFee = roundCents(ps.cleaningFee + cleaning);
      ps.grossTotal = roundCents(ps.grossTotal + gross);
      ps.platformFee = roundCents(ps.platformFee + platformFee);
      ps.tax = roundCents(ps.tax + tax);
      ps.netFromPlatform = roundCents(ps.netFromPlatform + netFromPlatform);
      ps.commissionBase = roundCents(ps.commissionBase + commissionBase);
      ps.cohostCommission = roundCents(ps.cohostCommission + cohostCommission);
      ps.cohostCleaningShare = roundCents(ps.cohostCleaningShare + cohostCleaningShare);
      ps.ownerCleaningShare = roundCents(ps.ownerCleaningShare + ownerCleaningShare);
      ps.cohostRetained = roundCents(ps.cohostRetained + cohostRetained);
      ps.ownerBookingNet = roundCents(ps.ownerBookingNet + ownerBookingNet);
    });

    /* Filter and apply itemized owner expense deductions */
    var matchedExpenses = (rules.expenses || []).filter(function (exp) {
      if (targetProperty !== "ALL" && exp.property !== targetProperty) return false;
      if (targetMonth !== "ALL" && exp.month !== targetMonth) return false;
      return true;
    });

    matchedExpenses.forEach(function (exp) {
      var propCfg = ensurePropertyConfig(exp.property);
      var ps = ensurePropSummary(exp.property, propCfg);
      ps.ownerExpenses = roundCents(ps.ownerExpenses + exp.amount);
    });

    var totals = {
      bookingCount: 0,
      nights: 0,
      accommodationRent: 0,
      cleaningFee: 0,
      grossTotal: 0,
      platformFee: 0,
      tax: 0,
      netFromPlatform: 0,
      commissionBase: 0,
      cohostCommission: 0,
      cohostCleaningShare: 0,
      ownerCleaningShare: 0,
      cohostRetained: 0,
      ownerBookingNet: 0,
      ownerExpenses: 0,
      netOwnerPayout: 0,
      cohostInvoiceTotal: 0
    };

    Object.keys(propertyTotals).forEach(function (pName) {
      var ps = propertyTotals[pName];
      ps.netOwnerPayout = roundCents(ps.ownerBookingNet - ps.ownerExpenses);
      ps.cohostInvoiceTotal = roundCents(ps.cohostCommission + ps.cohostCleaningShare + ps.ownerExpenses);

      totals.bookingCount += ps.bookingCount;
      totals.nights += ps.nights;
      totals.accommodationRent = roundCents(totals.accommodationRent + ps.accommodationRent);
      totals.cleaningFee = roundCents(totals.cleaningFee + ps.cleaningFee);
      totals.grossTotal = roundCents(totals.grossTotal + ps.grossTotal);
      totals.platformFee = roundCents(totals.platformFee + ps.platformFee);
      totals.tax = roundCents(totals.tax + ps.tax);
      totals.netFromPlatform = roundCents(totals.netFromPlatform + ps.netFromPlatform);
      totals.commissionBase = roundCents(totals.commissionBase + ps.commissionBase);
      totals.cohostCommission = roundCents(totals.cohostCommission + ps.cohostCommission);
      totals.cohostCleaningShare = roundCents(totals.cohostCleaningShare + ps.cohostCleaningShare);
      totals.ownerCleaningShare = roundCents(totals.ownerCleaningShare + ps.ownerCleaningShare);
      totals.cohostRetained = roundCents(totals.cohostRetained + ps.cohostRetained);
      totals.ownerBookingNet = roundCents(totals.ownerBookingNet + ps.ownerBookingNet);
      totals.ownerExpenses = roundCents(totals.ownerExpenses + ps.ownerExpenses);
      totals.netOwnerPayout = roundCents(totals.netOwnerPayout + ps.netOwnerPayout);
      totals.cohostInvoiceTotal = roundCents(totals.cohostInvoiceTotal + ps.cohostInvoiceTotal);
    });

    lineItems.sort(function (a, b) {
      if (a.property !== b.property) return a.property.localeCompare(b.property);
      if (a.startDate !== b.startDate) return a.startDate.localeCompare(b.startDate);
      return a.id.localeCompare(b.id);
    });

    return {
      month: targetMonth,
      property: targetProperty,
      commissionBasis: basis,
      prorationMode: prorationMode,
      cohostBrand: rules.cohostBrand,
      lineItems: lineItems,
      expenses: matchedExpenses,
      prorationNotes: prorationNotes,
      propertyTotals: propertyTotals,
      totals: totals
    };
  }

  /* CSV-injection safe cell formatter for accounting exports. */
  function csvSafeText(val) {
    var s = String(val === undefined || val === null ? "" : val);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function csvNumber(val) {
    return roundCents(val).toFixed(2);
  }

  function statementToCsv(statement) {
    var header = [
      "Statement_Month", "Row_Category", "Code_Or_Receipt", "Platform", "Property", "Owner",
      "Guest_Or_Description", "Check_In", "Check_Out", "Nights", "Proration_Note",
      "Rent_USD", "Cleaning_USD", "Gross_USD", "Platform_Fee_USD", "Pass_Through_Tax_USD",
      "Net_Platform_Payout_USD", "CoHost_Fee_Pct", "Commission_Base_USD",
      "CoHost_Commission_USD", "CoHost_Cleaning_USD", "Owner_Expense_USD", "Owner_Net_USD"
    ];
    var lines = [header.join(",")];

    (statement.lineItems || []).forEach(function (it) {
      lines.push([
        csvSafeText(statement.month),
        csvSafeText(it.isAdjustment ? "Adjustment" : "Booking"),
        csvSafeText(it.id),
        csvSafeText(it.platform),
        csvSafeText(it.property),
        csvSafeText(it.ownerName),
        csvSafeText(it.guest),
        csvSafeText(it.startDate),
        csvSafeText(it.endDate),
        String(it.nights),
        csvSafeText(it.prorationNote || ""),
        csvNumber(it.accommodationRent),
        csvNumber(it.cleaningFee),
        csvNumber(it.grossTotal),
        csvNumber(it.platformFee),
        csvNumber(it.tax),
        csvNumber(it.netFromPlatform),
        csvNumber(it.cohostFeePct),
        csvNumber(it.commissionBase),
        csvNumber(it.cohostCommission),
        csvNumber(it.cohostCleaningShare),
        "0.00",
        csvNumber(it.ownerBookingNet)
      ].join(","));
    });

    (statement.expenses || []).forEach(function (exp) {
      var pTot = statement.propertyTotals[exp.property];
      var ownerName = pTot ? pTot.ownerName : "";
      lines.push([
        csvSafeText(exp.month),
        csvSafeText("Owner Expense"),
        csvSafeText(exp.receiptRef || exp.id),
        csvSafeText("Receipt"),
        csvSafeText(exp.property),
        csvSafeText(ownerName),
        csvSafeText(exp.description),
        csvSafeText(exp.date),
        csvSafeText(exp.date),
        "0",
        csvSafeText(""),
        "0.00",
        "0.00",
        "0.00",
        "0.00",
        "0.00",
        "0.00",
        "0.00",
        "0.00",
        "0.00",
        "0.00",
        csvNumber(-exp.amount),
        csvNumber(-exp.amount)
      ].join(","));
    });

    var t = statement.totals;
    lines.push([
      csvSafeText(statement.month),
      csvSafeText("TOTAL"),
      csvSafeText("SUMMARY"),
      csvSafeText("ALL"),
      csvSafeText(statement.property),
      csvSafeText(""),
      csvSafeText("Statement Period Totals"),
      csvSafeText(""),
      csvSafeText(""),
      String(t.nights),
      csvSafeText(COMMISSION_BASIS_LABELS[statement.commissionBasis] || statement.commissionBasis),
      csvNumber(t.accommodationRent),
      csvNumber(t.cleaningFee),
      csvNumber(t.grossTotal),
      csvNumber(t.platformFee),
      csvNumber(t.tax),
      csvNumber(t.netFromPlatform),
      "",
      csvNumber(t.commissionBase),
      csvNumber(t.cohostCommission),
      csvNumber(t.cohostCleaningShare),
      csvNumber(-t.ownerExpenses),
      csvNumber(t.netOwnerPayout)
    ].join(","));

    return lines.join("\r\n") + "\r\n";
  }

  function buildPlainTextSummary(statement) {
    var t = statement.totals;
    var scope = statement.property === "ALL" ? "All Properties (Portfolio)" : statement.property;
    var lines = [
      statement.cohostBrand.companyName + " — Monthly Owner Payout Statement",
      "Period: " + statement.month + " | Property: " + scope,
      "Commission Basis: " + (COMMISSION_BASIS_LABELS[statement.commissionBasis] || statement.commissionBasis),
      "Cross-Month Policy: " + (PRORATION_LABELS[statement.prorationMode] || statement.prorationMode),
      "------------------------------------------------------------",
      "Bookings / Entries: " + t.bookingCount + " (" + t.nights + " nights)",
      "Accommodation Rent:          " + formatUsd(t.accommodationRent),
      "Cleaning Fees Collected:     " + formatUsd(t.cleaningFee),
      "Gross Booking Revenue:       " + formatUsd(t.grossTotal),
      "Less Platform Host Fees:     " + formatUsd(-t.platformFee),
      "Net Platform Payouts:        " + formatUsd(t.netFromPlatform),
      "Less Co-Host Management Fee: " + formatUsd(-t.cohostCommission),
      "Less Co-Host Cleaning Share: " + formatUsd(-t.cohostCleaningShare),
      "Less Owner Expenses:         " + formatUsd(-t.ownerExpenses),
      "============================================================",
      "NET OWNER PAYOUT DUE:        " + formatUsd(t.netOwnerPayout),
      "Co-Host Invoice Subtotal:    " + formatUsd(t.cohostInvoiceTotal)
    ];
    if (t.tax !== 0) {
      lines.push("Pass-Through Lodging Tax (excluded from commission): " + formatUsd(t.tax));
    }
    if (statement.prorationNotes.length) {
      lines.push("", "Proration Notes:");
      statement.prorationNotes.forEach(function (n) { lines.push(" - " + n); });
    }
    if (statement.cohostBrand.statementNote) {
      lines.push("", statement.cohostBrand.statementNote);
    }
    return lines.join("\n");
  }


  var api = {
    RULES_STORAGE_KEY: RULES_STORAGE_KEY,
    DEMO_AIRBNB_CSV: DEMO_AIRBNB_CSV,
    DEMO_VRBO_CSV: DEMO_VRBO_CSV,
    COMMISSION_BASIS_LABELS: COMMISSION_BASIS_LABELS,
    PRORATION_LABELS: PRORATION_LABELS,
    CLEANING_RECIPIENT_LABELS: CLEANING_RECIPIENT_LABELS,
    roundCents: roundCents,
    formatUsd: formatUsd,
    createBlankRules: createBlankRules,
    createDefaultRules: createDefaultRules,
    normalizeRules: normalizeRules,
    parseCsvRows: parseCsvRows,
    parseMoney: parseMoney,
    parseDateIso: parseDateIso,
    splitNightsByMonth: splitNightsByMonth,
    detectColumnMap: detectColumnMap,
    parsePayoutCsv: parsePayoutCsv,
    collectAvailableMonths: collectAvailableMonths,
    calculateStatement: calculateStatement,
    statementToCsv: statementToCsv,
    buildPlainTextSummary: buildPlainTextSummary,
    cloneDeep: cloneDeep
  };

  root.CohostEngine = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;

})(typeof globalThis !== "undefined" ? globalThis : this);
