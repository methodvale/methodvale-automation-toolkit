# methodvale-automation-toolkit
Open-source automation toolkit for Google Sheets, Apps Script, CRM, lead management and business workflows.

## Current implementation (0.1.0 development)

Three dependency-free JavaScript modules: lead normalization and deduplication, spreadsheet text escaping, and sequential batch processing. No live Google Sheets, CRM or email integration yet.

## Run tests

Install Node.js 22 or newer, clone the repository, then run `npm test`. No package installation is required.

## Example

```js
import { deduplicateLeads } from './src/leads.mjs';
console.log(deduplicateLeads([{email:'demo@example.com'}]));
```

See SECURITY.md for limitations and CONTRIBUTING.md for contribution rules. Private development; public release pending security review. No external adoption claims.

## License

MIT. See [LICENSE](LICENSE). Run the synthetic demonstration with `node examples/demo.mjs`.
