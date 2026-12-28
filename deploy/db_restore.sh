#!/bin/bash
# ============================================================
# Reimwelt – DB restore (run as root after dump is uploaded)
# ============================================================
set -euo pipefail

DUMP=/opt/reimwelt/rhymes_full_backup.dump

if [ ! -f "$DUMP" ]; then
    echo "ERROR: Dump file not found at $DUMP"
    echo "Upload it first with:"
    echo "  scp F:\\Reimmaschine_v3\\rhymes_full_backup.dump root@46.38.232.66:/opt/reimwelt/"
    exit 1
fi

echo "Dump found: $(du -sh $DUMP | cut -f1)"
echo "Starting pg_restore (this can take several minutes for a large dump)..."

sudo -u postgres pg_restore \
    --no-owner \
    --no-privileges \
    --dbname=rhymes \
    --verbose \
    "$DUMP" 2>&1 | tail -20

echo ""
echo "Refreshing grants for reimwelt user..."
sudo -u postgres psql -d rhymes << 'SQL'
GRANT USAGE ON SCHEMA public TO reimwelt;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO reimwelt;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO reimwelt;
SQL

echo ""
echo "Verifying row counts..."
sudo -u postgres psql -d rhymes -c "SELECT language, COUNT(*) FROM words GROUP BY language ORDER BY language;"

echo ""
echo "============================================"
echo " DB RESTORE COMPLETE"
echo " Next: run build_frontend.sh"
echo "============================================"
