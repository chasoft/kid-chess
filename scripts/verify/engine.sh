# shellcheck shell=bash
# Engines: start on an iPad-like browser, OPFS storage and doctor, recovery, status bar.
# Run with: ./scripts/verify.sh engine

step engine-start node scripts/engine-start-check.mjs
step engine-doctor node scripts/engine-doctor-check.mjs
step engine-recovery node scripts/engine-recovery-check.mjs
step engine-status node scripts/engine-status-check.mjs
