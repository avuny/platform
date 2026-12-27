#!/usr/bin/env node
// Bin entry for the migration-ledger guard. Logic lives in
// migration-ledger.ts; this only wires argv and the exit code.
import { runMigrationLedgerCli } from "./migration-ledger.js"

process.exit(runMigrationLedgerCli(process.argv.slice(2)))
