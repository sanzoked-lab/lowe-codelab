# www.loweweb.com/codelab deployment

Lowe CodeLab is live beside LOWE at **https://www.loweweb.com/codelab/**.

## What is running

| Piece | Location |
| --- | --- |
| Static app | `/srv/lowe-codelab/out` |
| Node API + classroom service | `/srv/lowe-codelab/server` |
| SQLite data | `/srv/lowe-codelab/data/lowe.db` |
| Environment (secrets) | `/srv/lowe-codelab/lowe.env` (mode 600) |
| Node 24 | `/opt/lowe-codelab/node/bin/node` |
| systemd unit | `/etc/systemd/system/lowe-codelab.service` |
| Caddy site | `/etc/caddy/Caddyfile` |
| Hosted AI | Ollama service, `qwen2.5:0.5b` |
| Health check | `https://www.loweweb.com/codelab/api/health` |

The service listens only on `127.0.0.1:4310`. Caddy terminates TLS and strips the `/codelab` prefix:

```caddyfile
loweweb.com, www.loweweb.com {
    encode gzip

    handle_path /codelab/* {
        reverse_proxy 127.0.0.1:4310 {
            flush_interval -1
        }
    }

    redir /codelab /codelab/ 308

    # existing /gpt, /searx and LOWE routes follow
}
```

`flush_interval -1` is required for Server-Sent Events (real-time class sync).

## Service

```ini
[Unit]
Description=Lowe CodeLab cloud classroom
After=network.target

[Service]
User=ubuntu
Group=ubuntu
WorkingDirectory=/srv/lowe-codelab
EnvironmentFile=/srv/lowe-codelab/lowe.env
ExecStart=/opt/lowe-codelab/node/bin/node /srv/lowe-codelab/server/server.mjs
Restart=always
RestartSec=2
NoNewPrivileges=true
PrivateTmp=true
ReadWritePaths=/srv/lowe-codelab/data

[Install]
WantedBy=multi-user.target
```

Useful commands:

```bash
sudo systemctl status lowe-codelab
sudo systemctl restart lowe-codelab
sudo journalctl -u lowe-codelab -n 100 --no-pager
sudo tail -f /var/log/caddy/lowe.log 2>/dev/null || sudo journalctl -u caddy -n 50 --no-pager
```

## Environment variables

`/srv/lowe-codelab/lowe.env` holds:

```env
PORT=4310
HOST=127.0.0.1
NODE_ENV=production
DATA_DIR=/srv/lowe-codelab/data
STATIC_DIR=/srv/lowe-codelab/out
AUTH_SECRET=<random, never printed>
CORS_ORIGINS=https://www.loweweb.com,https://loweweb.com
SERVE_STATIC=true
EXECUTOR=local
PYTHON_BIN=python3
AI_BASE_URL=http://127.0.0.1:11434/v1
AI_MODEL=qwen2.5:0.5b
```

## Deploying an update

1. Build the app for this base path:

   ```bash
   LOWE_BASE_PATH=/codelab npm run build
   npm run build:grader
   ```

2. Pack `out` and the server:

   ```bash
   tar -czf codelab-deploy.tar.gz out server package.json
   scp -i ~/.ssh/id_ed25519 codelab-deploy.tar.gz ubuntu@43.133.7.34:/tmp/
   ```

3. Extract and restart:

   ```bash
   ssh ubuntu@43.133.7.34 \
     'cd /srv/lowe-codelab && tar -xzf /tmp/codelab-deploy.tar.gz && sudo systemctl restart lowe-codelab'
   ```

4. Verify:

   ```bash
   curl -s https://www.loweweb.com/codelab/api/health
   ```

The client defaults the cloud server URL to the current origin plus the build base path. On this host, leaving the server URL blank in **Settings → Cloud classroom** works.

## Hosted AI

Ollama is installed system-wide and serves `qwen2.5:0.5b` on `127.0.0.1:11434`. It runs CPU-only on 2 cores; it is intentionally small for low latency. To upgrade:

```bash
ollama pull qwen2.5:3b
sudo systemctl edit ollama   # if you need to set OLLAMA_MODEL
```

Then set `AI_MODEL=qwen2.5:3b` in `/srv/lowe-codelab/lowe.env` and restart `lowe-codelab`. Larger models need more RAM; the host has 3.6 GB total.

## Backups

```bash
ssh ubuntu@43.133.7.34 \
  'cd /srv/lowe-codelab && /opt/lowe-codelab/node/bin/node server/backup.mjs'
```

Backups land in `/srv/lowe-codelab/data/backups/`. Copy them off the server regularly:

```bash
scp ubuntu@43.133.7.34:/srv/lowe-codelab/data/backups/<file>.db ./
```

Restore only while the service is stopped, and remove stale `lowe.db-wal`/`lowe.db-shm` files.

## Notes

- The existing LOWE app and `/gpt` route are unaffected; `/codelab/*` is a separate `handle_path` block.
- `CORS_ORIGINS` is restricted to the loweweb origins. Same-origin requests from `/codelab` do not require CORS.
- Keep `AUTH_SECRET` stable; changing it signs every user out.
- The default executor runs compilers in a private temp directory as the low-privilege `ubuntu` user and enforces timeouts. It is not a hostile-code container sandbox; use Docker mode if the host is exposed to untrusted code beyond this classroom.
- Verify a deployment with the live Playwright checks (`e2e/cloud.spec.ts`, `e2e/repair.spec.ts`) against `https://www.loweweb.com/codelab/`.

