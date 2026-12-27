# Source import status | 27 December 2026 IST

QA1 selected per canonical HQ engineering audit. Independently recovered QA1 and V2 Patched archives from authorized Library, verified ZIP CRC and 88/89 supplied SHA256 entries, respectively. QA1 local base 21/21, adversarial 36/36, scaling 5/5. V2 38/38 + 3 adversarial; repeat standalone workbook audit 5/5 (already included in 38). Three live gates remain untested per package.

Import source files, examples, blank workbook templates, generic documentation, mocks and tests. Exclude historical business/customer evidence, private workbook/account identifiers, live/configured client bundles, internal commercial documents, logs, and recovered legacy reference. The original archives remain preserved in HQ. SHA256SUMS in this repository is regenerated for imported source content, not the archive manifest. Verify before testing. No deployment approval.

QA1 and V2 differ: V2 has fleet/ops and schema migration additions, but its earlier independent audit flags security regressions. Keep QA1 canonical; do not replace with V2 until a reviewed reconciliation passes QA1 tests and native acceptance.
