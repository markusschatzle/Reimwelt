#!/bin/bash
# ============================================================
# Reimwelt – full server setup (run as root on Debian 12)
# ============================================================
set -euo pipefail

# Ask for the database password up front, so the rest runs unattended.
# It is only stored in /opt/reimwelt/.env on the server, never in this file.
if [ ! -t 0 ]; then
    echo "Run this in a terminal (over ssh: ssh -t ...), it asks for a password." >&2
    exit 1
fi
echo "Password for the database user 'reimwelt' (an existing one is replaced)."
while true; do
    read -rsp "Password (letters and digits, at least 16): " DB_PASS; echo
    if [[ ! "$DB_PASS" =~ ^[A-Za-z0-9]{16,}$ ]]; then
        echo "Only letters and digits, at least 16 characters."
        continue
    fi
    read -rsp "Repeat: " DB_PASS_REPEAT; echo
    [ "$DB_PASS" = "$DB_PASS_REPEAT" ] && break
    echo "The two did not match."
done

echo "=== [1/11] System update ==="
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get upgrade -y -q

echo "=== [2/11] Base packages ==="
apt-get install -y -q \
    curl wget git gnupg2 lsb-release ca-certificates \
    nginx certbot python3-certbot-nginx \
    python3 python3-pip python3-venv python3-dev build-essential

echo "=== [3/11] PostgreSQL 17 ==="
if ! command -v pg_lsclusters &>/dev/null || ! pg_lsclusters 2>/dev/null | grep -q '^17'; then
    curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc \
        | gpg --dearmor -o /etc/apt/trusted.gpg.d/postgresql.gpg
    echo "deb http://apt.postgresql.org/pub/repos/apt $(lsb_release -cs)-pgdg main" \
        > /etc/apt/sources.list.d/pgdg.list
    apt-get update -q
    apt-get install -y -q postgresql-17
fi

# Stop any older clusters so ports don't clash
for ver in 14 15 16; do
    pg_lsclusters 2>/dev/null | grep -q "^$ver " && pg_ctlcluster $ver main stop 2>/dev/null || true
done
pg_ctlcluster 17 main start 2>/dev/null || true
echo "PostgreSQL 17 status:"
pg_lsclusters

echo "=== [4/11] Node.js 20 LTS ==="
if ! node --version 2>/dev/null | grep -qE '^v2[0-9]'; then
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
    apt-get install -y -q nodejs
fi
node --version
npm --version

echo "=== [5/11] Create reimwelt user ==="
if ! id reimwelt &>/dev/null; then
    useradd -r -m -d /opt/reimwelt -s /bin/bash reimwelt
    echo "User 'reimwelt' created."
else
    echo "User 'reimwelt' already exists."
fi

echo "=== [6/11] Clone repository ==="
if [ ! -d /opt/reimwelt/.git ]; then
    git clone https://github.com/markusschatzle/Reimwelt.git /opt/reimwelt
    chown -R reimwelt:reimwelt /opt/reimwelt
else
    echo "Repo already present, pulling latest..."
    sudo -u reimwelt git -C /opt/reimwelt pull
fi

echo "=== [7/11] PostgreSQL: database + user ==="
sudo -u postgres createdb rhymes 2>/dev/null && echo "Created DB 'rhymes'" || echo "DB 'rhymes' already exists"

sudo -u postgres psql << SQL
DO \$\$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'reimwelt') THEN
        CREATE USER reimwelt WITH PASSWORD '$DB_PASS';
        RAISE NOTICE 'User reimwelt created';
    ELSE
        ALTER USER reimwelt WITH PASSWORD '$DB_PASS';
        RAISE NOTICE 'User reimwelt password updated';
    END IF;
END
\$\$;
GRANT ALL PRIVILEGES ON DATABASE rhymes TO reimwelt;
SQL

sudo -u postgres psql -d rhymes << SQL
GRANT USAGE ON SCHEMA public TO reimwelt;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO reimwelt;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO reimwelt;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO reimwelt;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT USAGE, SELECT ON SEQUENCES TO reimwelt;
SQL

echo "=== [8/11] Write .env files ==="
install -m 600 /dev/null /opt/reimwelt/.env
cat > /opt/reimwelt/.env << ENVEOF
DATABASE_URL=postgresql://reimwelt:${DB_PASS}@localhost:5432/rhymes
ALLOWED_ORIGINS=https://reimwelt.de
ENVEOF

mkdir -p /opt/reimwelt/web
cat > /opt/reimwelt/web/.env.production << 'ENVEOF'
NEXT_PUBLIC_SITE_URL=https://reimwelt.de
INTERNAL_API_URL=http://127.0.0.1:8000
SSG_WORD_LIMIT=1000
SSG_ENDING_LIMIT=200
SSG_CROSS_LIMIT=300
ENVEOF

chown reimwelt:reimwelt /opt/reimwelt/.env /opt/reimwelt/web/.env.production
echo ".env files written."

echo "=== [9/11] Python venv + pip install ==="
sudo -u reimwelt bash << 'PYEOF'
set -e
cd /opt/reimwelt
python3 -m venv .venv
.venv/bin/pip install --upgrade pip -q
.venv/bin/pip install -r requirements.txt -q
echo "Python venv ready."
PYEOF

echo "=== [10/11] systemd services ==="
cp /opt/reimwelt/deploy/reimwelt-api.service /etc/systemd/system/
cp /opt/reimwelt/deploy/reimwelt-web.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable reimwelt-api reimwelt-web
echo "Services enabled (not started yet — DB restore comes first)."

echo "=== [11/11] nginx config ==="
cp /opt/reimwelt/deploy/nginx-reimwelt.conf /etc/nginx/sites-available/reimwelt
rm -f /etc/nginx/sites-enabled/default
ln -sf /etc/nginx/sites-available/reimwelt /etc/nginx/sites-enabled/reimwelt
nginx -t
systemctl reload nginx
echo "nginx configured."

echo ""
echo "============================================"
echo " SERVER SETUP COMPLETE"
echo " Next: run db_restore.sh, then build_frontend.sh"
echo "============================================"
