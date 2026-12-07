# DawaGhar

DawaGhar is a bilingual medicine finder. Search by the name and strength on a prescription, review a photo transcription, find a listed centre by PIN, or compare whole-pack costs using a participating pharmacy's reported inventory. The rehearsal uses fictional shops in isolated rooms.

## Run locally

Use Python 3.12. In PowerShell at the root of this repository run:

```powershell
.\start.ps1
```

The launcher installs the pinned Python packages in `.pilot/`, creates a private `.env` from `.env.example` on first use, and starts the app at **http://127.0.0.1:8766** by default. Open `/` for medicine search, `/partners.html` for partner stock, and `/judge.html` for the interactive walkthrough.

Edit `.env` and restart to change settings. Windows OCR works locally with an installed OCR language. Gemini needs a server-side `GEMINI_API_KEY` and opt-in for each photo. The shared demo login is optional and needs a password of at least eight characters. Host environment variables take precedence.

For each consenting pharmacy, run `.\.pilot\Scripts\python.exe invite_partner.py` on the server. The private edit link lets that pharmacy maintain its listing and stock. The optional WhatsApp integration uses one consenting test handset. Its approved template takes the presentation, requested quantity and quoted pack price, with quick replies in available/sold-out order. Configure the `WA_*` settings in `.env` and the HTTPS callback at `/api/v1/webhooks/wa`.

## Deployment

For a single-instance deployment, copy `.env.example` to `.env` on the host if the private file does not yet exist. Set `DAWAGHAR_PUBLIC_URL` to the HTTPS origin for partner invitations and `DAWAGHAR_SECURE_COOKIE=1` behind the HTTPS proxy. Keep the default loopback binding when the proxy runs on the same host. Set the published port with `PORT`. The image includes English and Hindi Tesseract OCR.

```sh
docker compose up --build -d --wait
docker compose ps
docker compose exec app python invite_partner.py
```

The health endpoint at `/healthz` reads from SQLite. Native installations use `DAWAGHAR_DB`, which accepts a file path. Compose stores `/data/pilot.sqlite3` in the named volume selected by `DAWAGHAR_VOLUME`. Keep the same volume across releases. A fresh volume starts empty. To migrate an existing native database, take a consistent SQLite backup and restore it into that volume with the app stopped and the database writable by the container's app user. Keep private backups before updates. Removing the volume removes its records. [Docker volume lifecycle](https://docs.docker.com/engine/storage/volumes/)

## Develop and verify

Read [AGENTS.md](AGENTS.md) before making changes. Edit React in `frontend/` and regenerate the shipped bundles in `web/` with `npm.cmd ci` and `npm.cmd run build`. The server runs the prebuilt frontend. Use Git to share the project. The working directory also contains private settings and local operational data.

```powershell
npm.cmd ci
npx.cmd playwright-core install chromium
.\.pilot\Scripts\python.exe tests/verify.py
.\.pilot\Scripts\python.exe tests/verify_deployment.py
```

| Purpose | Reference |
|---|---|
| Tests, independent review, live checks and measured results | [Testing guide](tests/README.md) |
| Architecture, walkthrough and worked basket example | [Owner guide](docs/OWNER_GUIDE.md) |
| OCR evidence, source papers and reproduction | [Handwriting evaluation](docs/HANDWRITING_INDIA.md) |
| Provenance and licences for the medicine and directory data | [Data sources](data/SOURCES.md) |
| Provider setup, historical acceptance and field trials | [Live acceptance](docs/LIVE_ACCEPTANCE.md) and [pilot checklist](docs/PILOT_CHECKLIST.md) |
| Event deliverables and proposed versus implemented features | [Event guide](docs/JUDGING.md) and [submission map](docs/SUBMISSION_MAP.md) |
