# DawaGhar

DawaGhar is a bilingual medicine finder. Search by the name and strength on a prescription, review a photo transcription, find a listed centre by PIN, or compare whole-pack costs using a participating pharmacy's reported inventory. The rehearsal uses fictional shops in isolated rooms.

Install the [DawaGhar Android application](web/downloads/DawaGhar.apk) on Android 8 or newer. Its printed-prescription reader, medicine cabinet, refill estimates, source-linked guide and public UP directory work offline. For optional Gemini reading and live pharmacy inventory, enter the HTTPS address of your DawaGhar installation in **Server settings**. [Android setup and demonstration](docs/MOBILE_CARE.md)

## Run locally

Use Python 3.12. In PowerShell at the root of this repository run:

```powershell
.\start.ps1
```

The launcher installs the pinned Python packages in `.pilot/`, creates a private `.env` from `.env.example` on first use, and starts the app at **http://127.0.0.1:8766** by default. Open `/` for medicine search, `/partners.html` for partner stock, and `/judge.html` for the interactive walkthrough.

Edit `.env` and restart to change settings. Windows OCR works locally with an installed OCR language. Gemini needs a server-side `GEMINI_API_KEY` and opt-in for each photo. The shared demo login is optional and needs a password of at least eight characters. Host environment variables take precedence.

For each consenting pharmacy, run `.\.pilot\Scripts\python.exe invite_partner.py` on the server. The private edit link lets that pharmacy maintain its listing and stock. The optional WhatsApp integration uses one consenting test handset. Its approved template takes the presentation, requested quantity and quoted pack price, with quick replies in available/sold-out order. Configure the `WA_*` settings in `.env` and the HTTPS callback at `/api/v1/webhooks/wa`.

For optional Bhashini Hindi voice-clip transcription set `BHASHINI_INFERENCE_KEY` and `BHASHINI_HINDI_ASR_SERVICE`. The browser prepares a mono recording of up to 20 seconds and asks the citizen to send it. [Bhashini ASR integration](https://bhashini-developer-portal.bhashini.co.in/docs/developer-guide/asr/quickstart)

## Citizen and pharmacy workflows

Start at `/` to type, speak or scan medicine names. Confirm each pack, choose a quantity and enter your pickup PIN. Live comparisons show partner-reported stock and public centre contacts. **Try sample stock** opens a two-medicine exercise. All 1,644 listed UP PINs have three fictional shops generated on demand. Their prices and locations are for demonstration. Real enquiries and district reports use participating pharmacies.

* `/illness` searches 28 bilingual illness and symptom topics when you press **Search** or Enter. Open a topic to read its NHS guide, prepare a clinic note on your device or find a medicine already on your prescription.
* Selecting an Indian brand opens its ingredient comparison. Each match shows how many of five catalogue fields agree. Exact presentations can have locally reported price comparisons. Related strengths and overlapping combinations show their differences for professional review. For Solvin Cold Tablet the comparison uses the NPPA formulation and identifies the abbreviated salt names in PMBI pack 1753. Programme links use the selected ingredients to search the UP essential-drug list.
* Live stock includes participating pharmacies within 25 km of the estimated PIN location or the supplied GPS location, plus participating shops in the PIN. An unpriced pharmacist reply applies to the requested quantity. Areas without reports show public counter contacts for a stock enquiry.
* `/account` manages sign-in. `/medicines` keeps saved names. `/refills` updates stock counts and estimates days left from existing daily use. A patient can sign in on the prescription screen and continue the current draft.
* `/guide` groups the reviewed ingredients by use. A named medicine and optional age range narrow the source passages before bilingual embedding search. Each result identifies its publisher and links to the evidence. [Guide coverage and model](docs/knowledge-contract.md)
* `/records` saves confirmed medicine lines in a signed-in citizen's account. The patient can add an age band, a reason in their own words and stock counts. The service includes each optional photo only on explicit consent. [Account records and refill calculations](docs/patient-records-contract.md)

* `/plan` checks each confirmed medicine using a PIN or optional GPS. Enter the requested units or whole packs. Partner reports in the PIN and within 25 km of the origin are eligible. The exact combined-trip comparison supports eight distinct items and per-item results support forty. A voluntary same-presentation comparison uses explicit oral-solid ingredients, units, strength, form and release. Pharmacist review flags apply to narrow-therapeutic-index medicines. Lower-priced Indian brands require active partner observations and comparable unit prices.
* `/directory` locates PMBI Kendras, including offline after the directory has downloaded. Online map tiles come from OpenStreetMap on opening the map. Distances are straight-line estimates. Share an enquiry using WhatsApp after reviewing the text.
* `/programmes` guides users to government programme contacts and the 767-row UP NHM master list. `/medicines` supports optional accounts and whole-pack refill estimates from user-entered quantities.
* `/partners.html` with an invitation supports shelf-card photos, manual reports, catalogue-code CSVs, a standard percentage discount and a pharmacist inbox. CSV columns for catalogue stock are `code,tablets_per_pack,packs_available,pack_price_inr`. Use a PMBI code or an Indian `in:` reference. The partner confirms each photo row before publication. Stale revisions reject the entire update. The server validates known pack counts and published PMBI MRPs. Pickup holds require a pharmacist to physically set aside the medicine and confirm.
* `/shortages.html` shows participating facility reports and the number of requested medicine lines without a fresh offer for each district. Coverage varies with pharmacy participation. The judge walkthrough remains an explicitly isolated rehearsal.

Recover or revoke a pharmacy edit link on the server with `python invite_partner.py --recover SHOP_ID` or `--revoke SHOP_ID`. Confirm the operator's identity before sharing the replacement privately. Replacing a link invalidates its predecessor immediately. For live WhatsApp stock checks, configure the approved template and business credentials, then have each partner enable delivery for its published business number.

## Deployment

For a single-instance deployment, copy `.env.example` to `.env` on the host if the private file does not yet exist. Set `DAWAGHAR_PUBLIC_URL` to the HTTPS origin for partner invitations and `DAWAGHAR_SECURE_COOKIE=1` behind the HTTPS proxy. Keep the default loopback binding when the proxy runs on the same host. Set the published port with `PORT`. The image includes English and Hindi Tesseract OCR.

```sh
docker compose up --build -d --wait
docker compose ps
docker compose exec app python invite_partner.py
```

Compose also runs an internal Redis cache with a 96 MB memory limit. Native deployments can set `DAWAGHAR_REDIS_URL` to a private redis:// or rediss:// endpoint. Search results and public directory lookups expire. Accounts, quoted inventory, reservations and review crops use SQLite WAL in the persistent volume. Cache failures fall back to the local index. Workers sharing this host can use the same SQLite database. For multiple application hosts, configure the shared PostgreSQL backend below. Room events wake local listeners immediately and reconcile across workers every 12 seconds. Reviews expire after 15 minutes, rehearsal rooms after 24 hours. `DAWAGHAR_OCR_HOURLY_LIMIT` defaults to 30 Gemini calls per IP and reader session.

The health endpoint at `/healthz` reads from the configured operational database. Native installations use `DAWAGHAR_DB`, which accepts a file path. Compose stores `/data/pilot.sqlite3` in the named volume selected by `DAWAGHAR_VOLUME`. Keep the same volume across releases. A fresh volume starts empty. To migrate an existing native database, take a consistent SQLite backup and restore it into that volume with the app stopped and the database writable by the container's app user. Keep private backups before updates. Removing the volume removes its records. [Docker volume lifecycle](https://docs.docker.com/engine/storage/volumes/)

### PostgreSQL deployments

Set **DAWAGHAR_DATABASE_URL** in the private `.env` to a PostgreSQL connection URL, for example `postgresql://USER:PASSWORD@HOST:5432/DBNAME?sslmode=verify-full`. Point it at a database where the application role can create and own the `dawaghar` schema, and configure the provider's CA for TLS. Size the provider's connection limit for the worker count times `DAWAGHAR_DB_POOL_SIZE` (default 8). All operational tables, including account records, stock, photos, holds and quotas use this database. The shipped read-only medicine index and public guide embeddings remain available locally.

For an existing SQLite installation, stop application writers, take a consistent backup and configure the destination URL. From the repository root, run `python migrate_storage.py --from-sqlite PATH_TO_BACKUP` with the project environment. The importer takes a consistent read, checks columns and row counts, preserves IDs and sequence positions, and commits all rows together. A nonempty destination is refused. Start the app on the destination and verify an existing account, its records and a partner listing before allowing writes. Keep the backup. A rollback after new writes requires reconciliation.

[Citizen journey and example-stock contract](docs/CITIZEN_JOURNEY.md)

## Develop and verify

Read [AGENTS.md](AGENTS.md) before making changes. Edit React in `frontend/` and regenerate the shipped bundles in `web/` with `npm.cmd ci` and `npm.cmd run build`. The server runs the prebuilt frontend. Use Git to share the project. The working directory also contains private settings and local operational data.

```powershell
npm.cmd ci
npx.cmd playwright-core install chromium
.\.pilot\Scripts\python.exe -m pip install -r tests/requirements.txt
.\.pilot\Scripts\python.exe tests/verify.py
.\.pilot\Scripts\python.exe tests/verify_deployment.py
```

The full verifier tests two printed labels and 13 published handwritten prescription regions. On the first run it downloads the three checksum-verified source PDFs into the local `.local/handwriting-papers/` cache. Use `--papers PATH_TO_PDFS` for an existing offline copy. Handwriting results include separate name, strength and dosage-form scores.

| Purpose | Reference |
|---|---|
| Full-catalogue release, measured checks and slide evidence | [Citizen and partner workflow results](docs/FINDER_CONTRACT.md) |
| Tests, independent review, live checks and measured results | [Testing guide](tests/README.md) |
| Architecture, walkthrough and worked basket example | [Owner guide](docs/OWNER_GUIDE.md) |
| OCR evidence, source papers and reproduction | [Handwriting evaluation](docs/HANDWRITING_INDIA.md) |
| Provenance and licences for the medicine and directory data | [Data sources](data/SOURCES.md) |
| Provider setup, historical acceptance and field trials | [Live acceptance](docs/LIVE_ACCEPTANCE.md) and [pilot checklist](docs/PILOT_CHECKLIST.md) |
| Event deliverables and proposed versus implemented features | [Event guide](docs/JUDGING.md) and [submission map](docs/SUBMISSION_MAP.md) |
