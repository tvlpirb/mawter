# Production deployment

Mawter runs as one rootless Podman Quadlet on one Arch Linux host. A single
image contains the FastAPI API and the built PWA. Nginx Proxy Manager (NPM)
terminates TLS and forwards the domain to the container:

```text
Internet
  │  https://mawter.skrollr.com
  ▼
Nginx Proxy Manager (TLS) ── http://<host>:8088 ──► mawter-api (Uvicorn)
                                                      ├─ /              static PWA
                                                      ├─ /assets/*      hashed assets
                                                      ├─ /api, /health,
                                                      │  /webhooks      FastAPI
                                                      └─ /data          SQLite + attachments
```

The API serves the SPA fallback itself, so there is no Caddy or separate web
container. Everything defaults under the deploy user's home; no `/srv` access
is needed.

## Host prerequisites

```bash
sudo pacman -S --needed podman git sqlite curl
sudo loginctl enable-linger "$USER"
```

The deploy user must be able to run rootless Podman and `systemctl --user`.
NPM keeps ownership of ports 80/443 and certificates.

Create the home-based root and clone the source:

```bash
MAWTER_ROOT="$HOME/containers/mawter"
mkdir -p "$MAWTER_ROOT"/{src,data/attachments,backups}
mkdir -p "$HOME/.config/mawter"

git clone git@github.com:tvlpirb/mawter.git "$MAWTER_ROOT/src"
cd "$MAWTER_ROOT/src"
```

If you already have a clean checkout elsewhere, use it for deploys; only the
runtime data and backup paths depend on `MAWTER_ROOT`. The variables
`MAWTER_DATA_DIR` and `MAWTER_BACKUP_DIR` can point elsewhere.

## Configuration

Create the runtime environment file:

```bash
cp deploy/mawter.env.example "$HOME/.config/mawter/mawter.env"
chmod 600 "$HOME/.config/mawter/mawter.env"
$EDITOR "$HOME/.config/mawter/mawter.env"
```

At minimum set:

- `CLERK_ISSUER` or the production publishable key for the API.
- `CLERK_WEBHOOK_SECRET` from the Clerk webhook endpoint.
- `ADMIN_USER_IDS` with your Clerk user ID (Settings shows **Account ID**).
- `DATABASE_URL=sqlite:////data/mawter.db`.
- `ATTACHMENT_STORAGE_DIR=/data/attachments`.
- `CORS_ORIGINS=https://mawter.skrollr.com`.

Create the public web build file:

```bash
cp deploy/build.env.example "$HOME/.config/mawter/build.env"
chmod 600 "$HOME/.config/mawter/build.env"
$EDITOR "$HOME/.config/mawter/build.env"
```

`VITE_API_BASE_URL=/` must stay relative. The Clerk publishable key is baked
into the image; if it changes, rebuild and redeploy.

### Clerk production

1. Switch the Clerk application to a production instance and add
   `https://mawter.skrollr.com` as an allowed origin/redirect origin.
2. Configure the webhook endpoint:
   - URL: `https://mawter.skrollr.com/webhooks/clerk`
   - Events: `user.updated`, `user.deleted`
   - Copy the signing secret into `CLERK_WEBHOOK_SECRET`.
3. Put your Clerk user ID in `ADMIN_USER_IDS` in the runtime env file.
4. After first sign-in, use `/admin` to close registration or issue invites.

## Nginx Proxy Manager

1. Point `mawter.skrollr.com` DNS at the host.
2. Add a **Proxy Host**:
   - Domain: `mawter.skrollr.com`
   - Scheme: `http`
   - Forward hostname: the host's address as reachable from the NPM
     container. If NPM is in Docker on the same host, either use a host LAN
     address or add `host.docker.internal` with
     `--add-host=host.docker.internal:host-gateway` and use that name.
   - Forward port: `8088`
   - Block common exploits: on
   - Websockets: not required
3. SSL tab: request a Let's Encrypt certificate, enable **Force SSL**, HTTP/2,
   and HSTS.
4. Advanced tab, for future attachment uploads (20 MB source cap):

   ```nginx
   client_max_body_size 30m;
   ```

Verify from the host:

```bash
curl http://127.0.0.1:8088/health
curl http://127.0.0.1:8088/
```

If NPM cannot connect, test the same URL from inside the NPM container or use
the host's LAN IP instead of loopback. The API port must be reachable from NPM
but blocked from the public internet by the host firewall.

## First deploy

Deploy a release tag (or commit) that contains this `deploy/` directory:

```bash
cd "$HOME/containers/mawter/src"
./deploy/mawter-deploy vX.Y.Z
```

The script:

1. Refuses a dirty checkout and fetches the requested ref.
2. Builds `mawter-api:<version>-<sha>` from `deploy/Containerfile.api`,
   including the PWA and the API.
3. Stops the API, backs up SQLite and attachments to
   `~/containers/mawter/backups`, and runs `alembic upgrade head` with the new
   image.
4. Renders `mawter-api.container` into `~/.config/containers/systemd`, reloads
   systemd, and restarts the service. Quadlet's `[Install]` section creates
   the boot-time wants link; do not run `systemctl enable` on the generated
   unit.
5. Waits for `http://127.0.0.1:8088/health`.

The Quadlet source file under the user config directory is the durable boot
configuration; combined with lingering, the service returns after
logout/reboot.

## Updates

```bash
cd "$HOME/containers/mawter/src"
git fetch --tags
./deploy/mawter-deploy vX.Y.Z
```

Use a commit SHA for a hotfix. The previous image remains available locally.
Do not run a deploy from a dirty or hand-edited checkout.

## Rollback

Re-deploy the previous tag or commit:

```bash
./deploy/mawter-deploy <previous-tag-or-sha>
```

This rebuilds the previous image and runs its migration history. If the new
release made an incompatible schema change, stop the API and restore the
pre-deploy database backup before starting the old version:

```bash
systemctl --user stop mawter-api
cp "$HOME/containers/mawter/backups/mawter-<stamp>.db" \
  "$HOME/containers/mawter/data/mawter.db"
# Only if the attachments archive belongs to that same restore point:
# tar -xzf "$HOME/containers/mawter/backups/attachments-<stamp>.tar.gz" \
#   -C "$HOME/containers/mawter/data"
systemctl --user start mawter-api
```

Keep the backup until the release is accepted. Do not restore attachments
unless the release changed them.

## Backups

Install the local backup script and daily timer:

```bash
mkdir -p "$HOME/.local/bin" "$HOME/.config/systemd/user"
install -m 755 deploy/mawter-backup "$HOME/.local/bin/mawter-backup"
install -m 644 deploy/systemd/mawter-backup.service \
  "$HOME/.config/systemd/user/mawter-backup.service"
install -m 644 deploy/systemd/mawter-backup.timer \
  "$HOME/.config/systemd/user/mawter-backup.timer"
systemctl --user daemon-reload
systemctl --user enable --now mawter-backup.timer
```

The script writes a SQLite `.backup` and an attachments tarball to
`~/containers/mawter/backups` and prunes local copies after 14 days. Copy that
directory off the host with restic, borg, or your existing backup tool. Test a
restore on a scratch copy.

While there are no server-side attachment uploads, the SQLite backup is
consistent online. Once uploads are enabled, run the scheduled backup during a
quiet period or use a filesystem snapshot so database rows and files match.

## Logs and checks

```bash
systemctl --user status mawter-api
journalctl --user -u mawter-api -f
podman logs mawter-api
```

Useful checks:

```bash
curl http://127.0.0.1:8088/health
curl https://mawter.skrollr.com/health
curl -I https://mawter.skrollr.com/
```

`/` and `/sw.js` should return `Cache-Control: no-cache`; hashed files under
`/assets/` should be immutable.

## Moving to a registry later

The Quadlet template takes the image name as a placeholder, and the deploy
script tags the image by version and commit. To switch, build the same image in
CI, push it to GHCR, and render `mawter-api` with the registry prefix. The
migration, backup, restart, and health-check flow stays the same.

## Notes and limits

- One API replica. SQLite and filesystem attachments are not safe for multiple
  writers; do not scale horizontally on this architecture.
- NPM is the only public edge. The API container publishes 8088 for NPM; block
  that port from the internet at the firewall.
- Runtime secrets and the SQLite database never belong in the image or git.
- Files in `~/.config/mawter` must be readable only by the deploy user.
- If the host enables SELinux, append `:Z` to the API data volume in
  `mawter-api.container.in` and redeploy.
