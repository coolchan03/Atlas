# Atlas 0.0.249: Accounting workspace and GnuCash snapshots

## Accounting workflow

- Open **Multi-step helpers > Bank statement to CSV > Companies, accounts and GnuCash books**.
- Create separate company records, then bank, cash and credit-card accounts. Choose the account and statement year before starting the existing statement helper.
- New categorization suggestions in a scoped run must be explicitly confirmed. Approved exact-description rules are retained only for the originating company/account; unassigned legacy runs remain independent. Scoped model calls use local shaped inference.
- Company metadata, categorization rules and imported book snapshots use Android device-key encrypted files. They are not portable backups or individual PIN locks. Existing workflow run history retains its previous storage policy.

## GnuCash support

Import a user-selected GnuCash v2 XML, gzip XML or closed non-WAL SQLite snapshot. The Android reader recognizes file content instead of trusting the suffix. It reads posted accounts, transactions and splits; scheduled template postings are excluded. It copies a bounded input into the application cache, opens SQLite read-only, and removes its temporary copy on normal exit. Import does not edit the source or automatically post anything. Limits: 32 MiB input, 64 MiB decompressed XML, 8 MiB normalized ledger, 10,000 accounts, 25,000 transactions, 100,000 splits. Oversize or structurally invalid inputs fail explicitly, not silently truncate.

Accounts and transaction IDs, hierarchy, referenced accounts, date validity, rational values and reconciliation markers are checked. Amounts retain their exact rational values, including GnuCash negative-denominator semantics. Ledger value (transaction currency) and quantity (account commodity) are distinct. Reports show signed opening/closing balances, debit and credit activity, period income and expense movement by posting currency, account registers with running quantity, and CSV exports. No FX aggregation or market valuation is inferred. A balanced book is not proof that transactions are accurate or complete. Local AI review receives bounded report excerpts rather than inventing balances. Original source documents and reports should remain available for review.

Not a full GnuCash editor: customer/vendor records, invoice and bill objects, budgets, lots, prices, tax tables, scheduled instructions, and SQL server backends are not reconstructed. No direct write-back, posting, cash-basis conversion, or accounting assurance. Physical Android file-picker, native XML/gzip/SQLite and encryption tests are required before calling this production-verified.

References: GnuCash XML format and v2 schema (https://wiki.gnucash.org/wiki/GnuCash_XML_format), SQL schema (https://wiki.gnucash.org/wiki/SQL), and numeric semantics (https://code.gnucash.org/docs/STABLE/classGncNumeric.html). The reader is implemented independently.

## Next workstation development scope

Retain and extend the existing task center, support reports, storage monitoring, Roundtable, schedules, custom helpers, study and project tools rather than duplicating them. The broader new-feature request still includes the artifact workspace, validated extraction, model routing and profiles, research notebooks, guarded automations, file organization, simulations, sharing, knowledge graph, memory and reasoning improvements, and conversation/UI/backup refinements. This accounting implementation is the first focused branch, not a claim those additions have all shipped.
