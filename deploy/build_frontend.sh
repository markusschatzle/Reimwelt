#!/bin/bash
# ============================================================
# Reimwelt – frontend build + service start (run as root)
# ============================================================
set -euo pipefail

echo "=== Starting API service ==="
systemctl start reimwelt-api
sleep 3
systemctl status reimwelt-api --no-pager -l

echo ""
echo "Checking API health..."
curl -sf http://127.0.0.1:8000/docs > /dev/null && echo "API OK" || echo "WARNING: API not responding yet"

echo ""
echo "=== Building Next.js frontend ==="
sudo -u reimwelt bash << 'BUILDEOF'
set -e
cd /opt/reimwelt/web
echo "Running npm ci..."
npm ci
echo "Running npm run build..."
npm run build
echo "Frontend build complete."
BUILDEOF

echo ""
echo "=== Starting web service ==="
systemctl start reimwelt-web
sleep 3
systemctl status reimwelt-web --no-pager -l

echo ""
echo "Checking frontend..."
curl -sI http://127.0.0.1:3000 | head -5

echo ""
echo "Reloading nginx..."
systemctl reload nginx

echo ""
echo "============================================"
echo " ALL SERVICES RUNNING"
echo " Final step: certbot SSL"
echo " Run: certbot --nginx -d reimwelt.de -d www.reimwelt.de"
echo "============================================"
