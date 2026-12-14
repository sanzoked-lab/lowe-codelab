# Deploying the cloud classroom

The static app runs on GitHub Pages. The optional cloud classroom is one Node/Docker process that serves both the app and the API.

## Image

GitHub Actions publishes `ghcr.io/sanzoked-lab/lowe-codelab` (linux/amd64 + linux/arm64) on `main` and version tags.

```bash
docker pull ghcr.io/sanzoked-lab/lowe-codelab:latest
```

GitHub creates the package **private** by default. Set it to **Public** under the package settings for anonymous pulls, or authenticate first:

```bash
echo "$GHCR_TOKEN" | docker login ghcr.io -u sanzoked-lab --password-stdin
```

## One-command VPS run

```bash
docker run -d \
  --name lowe-codelab \
  --restart unless-stopped \
  -p 4310:4310 \
  -v lowe-data:/app/server/data \
  -e AUTH_SECRET="$(openssl rand -hex 48)" \
  -e CORS_ORIGINS="https://your-frontend.example" \
  -e AI_BASE_URL="http://host.docker.internal:11434/v1" \
  -e AI_MODEL="qwen2.5:3b" \
  --add-host=host.docker.internal:host-gateway \
  ghcr.io/sanzoked-lab/lowe-codelab:latest
```

- `AUTH_SECRET` must be stable and unique. Changing it signs everyone out.
- `CORS_ORIGINS` should be the exact frontend origin, not `*`, in production.
- Omit `AI_BASE_URL`/`AI_MODEL` to run without classroom AI; the Tutor falls back to on-device.
- Back up the `lowe-data` volume.

With Compose (build from source):

```bash
AUTH_SECRET="$(openssl rand -hex 48)" docker compose up --build -d
```

## Platforms

### Render

1. Create a Blueprint from this repository; `render.yaml` defines the service and disk.
2. Set `CORS_ORIGINS` and, optionally, `AI_BASE_URL`/`AI_API_KEY`.
3. Render provides HTTPS. Use the service URL in **Settings → Cloud classroom**.

The persistent disk is required; an ephemeral filesystem loses accounts and classes on redeploy.

### Fly.io

```bash
fly launch --no-deploy
fly volumes create lowe_data --size 1
fly secrets set AUTH_SECRET="$(openssl rand -hex 48)"
fly secrets set CORS_ORIGINS="https://your-frontend.example"
fly deploy
```

Edit `app`/`primary_region` in `fly.toml` first. Fly mounts `lowe_data` at `/app/server/data` and terminates HTTPS.

### Railway

1. New project → Deploy from repo. `railway.json` uses `server/Dockerfile`.
2. Add a volume mounted at `/app/server/data`.
3. Set `AUTH_SECRET`, `CORS_ORIGINS`, and AI variables.
4. Generate a domain under Networking.

### Any VPS

Use `docker compose` behind Caddy/nginx:

```caddyfile
classroom.example.com {
  reverse_proxy 127.0.0.1:4310
}
```

Caddy obtains TLS automatically. Do not expose port 4310 directly to the internet without HTTPS.

## Frontend

- **Same origin:** if the server serves the app, leave the server URL blank in Cloud settings.
- **GitHub Pages + separate server:** enter the HTTPS server URL and set `CORS_ORIGINS` to `https://sanzoked-lab.github.io`.
- **Custom domain:** point a DNS record at GitHub Pages (for the static app) and a separate `classroom` subdomain at the cloud host. DNS and the domain are controlled by you; this repository cannot create them.

GitHub Pages custom domain:

1. Add the domain in repository **Settings → Pages**.
2. Create the DNS records GitHub shows (usually `CNAME` to `sanzoked-lab.github.io`).
3. Wait for the certificate, then verify the app over HTTPS.

Cloud custom domain:

1. Create an `A`/`AAAA` or `CNAME` record for `classroom.example.com` pointing at the host.
2. Configure the reverse proxy for that hostname.
3. Set `CORS_ORIGINS` to the app origin and update the server URL in Cloud settings.

## Updates

```bash
docker pull ghcr.io/sanzoked-lab/lowe-codelab:latest
docker stop lowe-codelab && docker rm lowe-codelab
# re-run the docker run command, keeping the same volume and AUTH_SECRET
```

Or with Compose: `docker compose pull && docker compose up -d`.

## Backups and restores

```bash
docker exec lowe-codelab npm run backup:server
docker cp lowe-codelab:/app/server/data/backups/<file>.db ./lowe-backup.db
```

Restore:

```bash
docker stop lowe-codelab
docker run --rm -v lowe-data:/data -v "$PWD:/backup" alpine \
  sh -c 'cp /backup/lowe-backup.db /data/lowe.db && rm -f /data/lowe.db-wal /data/lowe.db-shm'
docker start lowe-codelab
```

Test a restore before a pilot.

## Operations

- Health: `GET /api/health`
- Logs: `docker logs -f lowe-codelab`
- Audit log: `GET /api/classes/:id/audit` as the teacher
- Rate limits are in-memory; restarting clears them.
- The `local` executor is process isolation, not a hostile-code sandbox. For untrusted code, use `EXECUTOR=docker` on a host with Docker and restricted images.
- `AUTH_SECRET` rotation invalidates every session; communicate before doing it.

