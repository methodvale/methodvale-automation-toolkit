# Methodvale V2 candidate — NOT APPROVED
This development branch preserves the V2 Audit Patched engineering source and its fleet/ops additions. **Do not merge wholesale, deploy or provision customers from this branch.** QA1 is the security-preserving baseline under engineering-import. See docs/V2_INDEPENDENT_AUDIT.md for regression evidence and mandatory reconciliation.

Original V2 patched archive CRC and 89 SHA256 entries verified on 27 December 2026 IST. Reproduced 38/38 local checks, three additional adversarial checks; standalone XLSX 5/5 (included in 38). Three live gates remain untested.

Run at repository root, Node 18+ and Python 3/openpyxl:
```sh
python3 scripts/check_repository.py
sha256sum -c SHA256SUMS
node 07_Automated_Tests/run-all-tests.mjs
node 07_Automated_Tests/audit-v2.cjs
python3 07_Automated_Tests/suites/test-xlsx-integrity.py
```
No real credentials, native evidence, client data or generated configurations imported. Original archive remains in HQ. No CI workflow or deployment on this candidate branch.
