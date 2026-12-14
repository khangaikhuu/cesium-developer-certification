# Deployment

Production runs on a single VPS (Hetzner / DigitalOcean) with Docker Compose:
**Caddy** (TLS + static) → **Django/gunicorn** → **PostgreSQL/PostGIS**.

## One-time VPS setup

```bash
# on the VPS
curl -fsSL https://get.docker.com | sh
git clone <your-repo-url> && cd cesium-developer-certification
```

## Configure secrets

```bash
cp .env.example .env       # fill in SECRET_KEY, DB password, DOMAIN, OPENAQ_API_KEY
cp frontend/.env.example frontend/.env   # set VITE_CESIUM_ION_TOKEN
```

Generate a secret key:
```bash
python3 -c "import secrets; print(secrets.token_urlsafe(50))"
```

## Point DNS

Create an `A` record for `yourdomain.com` → the VPS public IP (and optionally a
`CNAME` for `www`). Caddy auto-provisions the HTTPS cert once ports 80/443 are
reachable.

## Build the frontend (with the ion token)

```bash
cd frontend && npm install && npm run build && cd ..
```

## Start

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

## Load the data (once)

```bash
docker compose -f docker-compose.prod.yml exec web python manage.py import_districts
docker compose -f docker-compose.prod.yml exec web python manage.py fetch_openaq
```

The buildings are already committed (`frontend/public/buildings.geojson`), so no OSM download is needed on the server.

## Verify

- https://yourdomain.com → the CesiumJS app
- https://yourdomain.com/api/stations/ → JSON
- `docker compose -f docker-compose.prod.yml logs -f caddy web`

## Update

```bash
git pull
cd frontend && npm run build && cd ..
docker compose -f docker-compose.prod.yml up -d --build
```
