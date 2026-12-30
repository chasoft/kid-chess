# shellcheck shell=bash
# Library: shelves, books, reader, comments, variations, offline, broken files.
# Run with: ./scripts/verify.sh library

browser_start library
	axe_pages "library|/library?game=chess&lang=vi"
	browser_end

step library env -u KC_CPU node scripts/library-check.mjs
