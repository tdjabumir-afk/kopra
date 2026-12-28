# 11N — Final desktop UAT (KOPRA standalone)

Only inspect the existing synthetic data on KOPRA loopback HTTP 3098 / PostgreSQL 5434.
No new transactions, reset, migration, or ARUshop access. Do not rerun the synthetic
writer. Use the V1 sandbox Owner through the existing browser; never share credentials.
Mobile UAT was explicitly waived; it is not a pass. The UAT is not a production launch.

## A. Excel actual export

In Pembelian > Data dan laporan select `purchase receipts` (not purchases).
1. Reset filter, load data, confirm two rows KPR-00001 (A, VALIDATED) and
   KPR-00002 (B, VOIDED). Click **Excel halaman**.
2. Apply Grade A (status all is fine, confirm exactly one row KPR-00001).
   Click **Excel semua hasil filter**. Confirm one row in Excel.
3. Keep the original downloads (do not save through Excel, because it rewrites
   the package). Rename the new files in Explorer if necessary:
   `kopra-uat-page.xlsx` and `kopra-uat-grade-a.xlsx` in Downloads.
   Open read-only for visual inspection; header visible, filters and freeze at A2,
   numeric columns work in Excel (not text). Ctrl+End should land at Q3 or Q2.
   Optional: select the outstanding column's data cells and check status-bar SUM,
   expected Rp7,614,000 in both. Do not edit/save the original file.
4. From KOPRA candidate checkout, run offline (no DB or network):
```powershell
node .\backend\src\build-v1\desktop-export-audit.js "$HOME\Downloads\kopra-uat-page.xlsx" "$HOME\Downloads\kopra-uat-grade-a.xlsx"
```
   Requires both untouched native downloads from the above actions. The validator
   only recognizes the KOPRA writer's specific uncompressed OpenXML package,
   checks local/central ZIP entries and CRC, exact header/range, filter/freeze,
   all 20/10 numeric cells, text ID/status, fixture values, and outstanding total.
   It is not a general XLSX parser, not a proof of download provenance, and does
   not replace opening in Excel. A resaved or different writer file can legitimately
   be rejected. No data rows, filenames or names printed; only result counts.
   PASS 01/02 plus completed=true and visual Excel confirmation are the gate.
   A screenshot of numeric formatting alone does not prove cell type.

## B. Report PDF retest

Existing issue: earlier two-record PDF had a second blank Portrait page; CSS fix
ce20d1e is already on the candidate. No additional code change unless retest fails.
In Chrome on desktop, select purchase receipts, clear filters, load two rows.
- **PDF semua hasil filter** (unfiltered): Save as PDF; A4 landscape,
  headers/footers off, normal scale, all pages, not just page 1.
  Save as `kopra-uat-report-all.pdf`. Expected 1 page with 2 receipts,
  identity/status, weights (kg), purchase amounts (Rp), no overflow/cut-off/blank page.
- Grade A filter, confirm one row. Use **PDF semua hasil filter** and
  **PDF halaman**, save separate PDFs (`kopra-uat-report-grade-a.pdf` and
  `kopra-uat-report-page.pdf`). Expected one A4 landscape page each, only
  KPR-00001, explicit Grade A filter and correct values.
- Return to workbench; open KPR-00001 via Lihat nota, use Cetak/PDF, A4 portrait
  with headers/footers off, all pages. Save `kopra-uat-receipt-a.pdf`.
  Repeat for KPR-00002 and SLS-00001 via sale invoices as needed to demonstrate
  unaffected individual receipt/faktur layout after CSS fix. Prior contents passed
  but Letter/header-footer formatting was not final. Save separate PDFs.
- Upload actual sandbox PDFs for page count, text and visual review, not just
  screenshots. If any document has overflow, missing value or blank page, STOP;
  do not mask by selecting particular pages. Do not print real business data.

Expected figures (not production receipts):
- KPR-00001: 1,000 kg bruto; 20 tara; 980 netto; 68.6 susut; 911.4 weight paid;
  Rp10,000/kg; total 9,114,000; paid 1,000,000; offset 500,000; payable 7,614,000.
- KPR-00002: 100 kg bruto/netto; 0 tara; 7 susut; 93 weight paid; Rp10,000/kg;
  historical total 930,000; paid/offset/payable 0; cancelled, not a bill.
- SLS-00001: 300 kg physical, 21 shrink, 279 billed, Rp12,000/kg,
  total 3,348,000, paid 1,000,000, outstanding 2,348,000.

## C. Final gate

Record exact checkout revision, original XLSX result, actual PDFs and visual acceptance
in main ROADMAP.md. Do not mark full 11N complete until remaining desktop workflow
acceptance and evidence review finish. 11A–11K and standalone stage 10 still require
review; no automatic production rollout. No new live evidence is implied by this
runbook or fixture unit tests.
