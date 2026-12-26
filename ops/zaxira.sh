#!/bin/bash
# Har kecha baza nusxasi, oxirgi 14 tasi saqlanadi.
set -euo pipefail
d=/var/backups/ideaton; mkdir -p "$d"; chmod 700 "$d"
f="$d/ideaton-$(date +%Y%m%d-%H%M).dump"
runuser -u postgres -- pg_dump -Fc ideaton > "$f.tmp" && mv "$f.tmp" "$f"
ls -1t "$d"/*.dump | tail -n +15 | xargs -r rm --
