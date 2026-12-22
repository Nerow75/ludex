#!/bin/sh
set -u
umask 077
while true; do
  stamp=$(date +%Y-%m-%d)
  if psql -qtAc 'select ludex.purge()' >/dev/null && pg_dump -n ludex -Fc -f "/backups/.ludex-$stamp.tmp" && pg_restore -l "/backups/.ludex-$stamp.tmp" >/dev/null; then
    mv "/backups/.ludex-$stamp.tmp" "/backups/ludex-$stamp.dump"
    find /backups -name 'ludex-*.dump' -mtime +"$KEEP_DAYS" -delete
    echo "copie du $stamp faite"
  else
    rm -f "/backups/.ludex-$stamp.tmp"
    echo "copie du $stamp ratee" >&2
  fi
  sleep 86400
done
