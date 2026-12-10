# Production deployment

Mawter runs as two rootless Podman Quadlets on one Arch Linux host:

```text
Internet
  │  https://mawter.skrollr.com
  ▼
Nginx Proxy Manager (TLS) ── http://<host>:8088 ──► mawter-web (Caddy)
                                                      ├─ /             static PWA
                                                      └─ /api, /health,
                                                         /webhooks     mawter-api:8000
                                                                         │
                                                              $HOME/containers/mawter/data
                                                              ├─ mawter.db
                                                              └─ attachments/
```

Only the web container publishes a host port. The API stays on the private
`mawter` Podman network.

## Host prerequisites

```bash
sudo pacman -S --needed podman git sqlite curl
sudo loginctl enable-linger "$USER"
```

The deploy user must be able to run rootless Podman and `systemctl --user`.
The NPM instance keeps ownership of ports 80/443 and certificates.

Create the runtime paths and source checkout under your home. No `/srv` or
root-owned directory is required:

```bash
mkdir -p "$HOME/containers/mawter"/{src,data,backups}
mkdir -p "$HOME/containers/mawter/data/attachments"
mkdir -p "$HOME/.config/mawter"

git clone git@github.com:tvlpirb/mawter.git "$HOME/containers/mawter/src"
cd "$HOME/containers/mawter/src"
```

The scripts default to `$HOME/containers/mawter` for data and backups. If the
checkout lives elsewhere, run the deploy script from that checkout; the runtime
root stays under your home unless you override `MAWTER_ROOT`,
`MAWTER_DATA_DIR`, or `MAWTER_BACKUP_DIR`.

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
into the web image; if it changes, rebuild and redeploy.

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
curl http://127.0.0.1:8088/__health   # web container
curl http://127.0.0.1:8088/health     # web → API
```

If NPM cannot connect, test the same URL from inside the NPM container or use
the host's LAN IP instead of loopback. The web port must be reachable from NPM
but blocked from the public internet by the host firewall.

## First deploy

By default the script deploys the current `origin/master` head. The checkout
must contain this `deploy/` directory, so push the commit first:

```bash
cd "$HOME/containers/mawter/src"
./deploy/mawter-deploy
```

To pin a release instead:

```bash
./deploy/mawter-deploy vX.Y.Z
```

The script:

1. Refuses a dirty checkout, fetches origin, and checks out `origin/master`
   or the requested tag/SHA.
2. Builds tagged `mawter-api:<version>-<sha>` and `mawter-web:<version>-<sha>`
   images.
3. Stops the API, backs up SQLite and attachments to `$HOME/containers/mawter/backups`,
   and runs `alembic upgrade head` with the new API image.
4. Renders the Quadlets into `~/.config/containers/systemd`, reloads systemd,
   and restarts both services. Quadlet is a generator, so the `[Install]`
   sections create the boot-time wants links; do not run `systemctl enable` on
   the generated units.
5. Waits for the API through the web proxy at
   `http://127.0.0.1:8088/health`.

The Quadlet source files under the user config directory are the durable boot
configuration; combined with lingering, the stack returns after logout/reboot.

## Updates

```bash
cd "$HOME/containers/mawter/src"
./deploy/mawter-deploy
```

This deploys the latest `origin/master`. Pass a tag or commit SHA to deploy a
specific build; that is recommended for production releases and hotfixes. The
previous images remain available locally. Do not run a deploy from a dirty or
hand-edited checkout.

## Rollback

Re-deploy the previous tag or commit:

```bash
./deploy/mawter-deploy <previous-tag-or-sha>
```

This rebuilds the previous images and runs its migration history. If the new
release made an incompatible schema change, stop the API and restore the
pre-deploy database backup before starting the old version:

```bash
systemctl --user stop mawter-api
cp "$HOME/containers/mawter/backups/mawter-<stamp>.db" "$HOME/containers/mawter/data/mawter.db"
# Only if the attachments archive belongs to that same restore point:
# tar -xzf "$HOME/containers/mawter/backups/attachments-<stamp>.tar.gz" -C "$HOME/containers/mawter/data"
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
`$HOME/containers/mawter/backups` and prunes local copies after 14 days. Copy that
directory off the host with restic, borg, or your existing backup tool. Test a
restore on a scratch copy.

While there are no server-side attachment uploads, the SQLite backup is
consistent online. Once uploads are enabled, run the scheduled backup during a
quiet period or use a filesystem snapshot so database rows and files match.

## Logs and checks

```bash
systemctl --user status mawter-api mawter-web
journalctl --user -u mawter-api -f
journalctl --user -u mawter-web -f
podman logs mawter-api
podman logs mawter-web
```

Useful checks:

```bash
curl http://127.0.0.1:8088/__health
curl http://127.0.0.1:8088/health
curl https://mawter.skrollr.com/health
```

## Moving to a registry later

The Quadlet templates take the image name as a placeholder, and the deploy
script tags images by version and commit. To switch, build the same two images
in CI, push them to GHCR, and render `mawter-api`/`mawter-web` with the registry
prefix. The migration, backup, restart, and health-check flow stays the same.

## Notes and limits

- One API replica. SQLite and filesystem attachments are not safe for multiple
  writers; do not scale horizontally on this architecture.
- The web container serves the PWA shell and API from the same origin, which
  keeps Clerk and the service worker simple.
- Do not put runtime secrets or database files in the image or git.
- Files in `~/.config/mawter` must be readable only by the deploy user.
- If the host enables SELinux, append `:Z` to the API data volume in
  `mawter-api.container.in` and rebuild/redeploy.
