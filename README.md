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

Run the synthetic demonstration with `node examples/demo.mjs`. Both `rejected` and
`results` use zero-based positions in the original input. The demo rejects the
empty record at 0 and the duplicate at 2, then reports completion for 1.

`deduplicateLeads` returns `acceptedIndexes` alongside `accepted`. Each
`acceptedIndexes[i]` gives the original position of `accepted[i]`. Since
`runBatch` indexes the items passed to it, the [example](examples/process-leads.mjs)
maps each batch index back through `acceptedIndexes` while preserving row order.

See SECURITY.md for limitations and CONTRIBUTING.md for contribution rules. Private development; public release pending security review. No external adoption claims.

## License

MIT. See [LICENSE](LICENSE).
