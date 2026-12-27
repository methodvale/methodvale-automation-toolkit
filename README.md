# Methodvale automation toolkit

Private engineering source of truth. **QA1 (MVCore/P01 1.2.1, P02–P05 1.0.1)** is the security-preserving baseline. Controlled demonstrations only; not approved for production or public distribution.

| Product | Folder | Status |
|---|---|---|
| P01 Lead capture | 01_Lead_Capture_Automation | Conditional pilot candidate |
| P02 Mini CRM | 02_Mini_CRM | Local demo |
| P03 Business reporting | 03_Business_Reporting | Local demo |
| P04 Customer onboarding | 04_Customer_Onboarding | Local demo |
| P05 Follow-up | 05_Follow_Up_Management | Local demo; external sending simulation-only |

Shared Apps Script modules and mock runtime: `06_Shared_Engineering`. Local tests: `07_Automated_Tests`. Provision isolated TEST-only bundles: `10_Scaling_Infrastructure`. Read [authentication](docs/AUTHENTICATION.md), [import status](docs/IMPORT.md), [security policy](SECURITY.md) and [release gates](docs/RELEASE_GATES.md) before use.

## Local QA
Run from the repository root using Node 18+ and Python 3:
```sh
python3 scripts/check_repository.py
sha256sum -c SHA256SUMS
node 07_Automated_Tests/run-all-tests.mjs
node 07_Automated_Tests/suites/audit-edge.js
node 07_Automated_Tests/suites/audit-scaling.mjs
```
Tests use a mock Google runtime and synthetic fixtures, not live Google OAuth, email, or a public endpoint. The base runner generates an ignored QA log. No deploy step exists.
