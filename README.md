# DawaGhar

DawaGhar is a bilingual medicine finder. Search by the name and strength on a prescription, review a photo transcription, find a listed centre by PIN, or compare whole-pack costs using a participating pharmacy's reported inventory. The rehearsal uses fictional shops in isolated rooms.

**AI Kaushal submission.** Follow a Lucknow family’s ₹60 pharmacy trip in the [narrated film](docs/hackathon/submission/DawaGhar-submission.mp4), [seven-slide presentation](docs/hackathon/submission/DawaGhar-submission.pptx) or [PDF](docs/hackathon/submission/DawaGhar-submission.pdf). पूरी फ़िल्म हिन्दी में सुनने के लिए ऑडियो ट्रैक में हिन्दी चुनें। [हिन्दी प्रस्तुति](docs/hackathon/submission/DawaGhar-Hindi.pptx) · [हिन्दी पीडीएफ](docs/hackathon/submission/DawaGhar-Hindi.pdf). The [interactive case and evidence guide](docs/hackathon/submission/Production.md) includes the bilingual counter checks, the team’s PII model, the PgBouncer measurement and instructions for recording a new voiceover.

Install the [DawaGhar Android application](web/downloads/DawaGhar.apk) on Android 8 or newer. Its printed-prescription reader, medicine cabinet, refill estimates, source-linked guide and public UP directory work offline. For optional Gemini reading and live pharmacy inventory, enter the HTTPS address of your DawaGhar installation in **Server settings**. [Android setup and demonstration](docs/MOBILE_CARE.md)

## Run locally

Use Python 3.12. In PowerShell at the root of this repository run:

```powershell
.\start.ps1
```

The launcher installs the pinned Python packages in `.pilot/`, creates a private `.env` from `.env.example` on first use, and starts the app at **http://127.0.0.1:8766** by default. Open `/` for medicine search, `/partners.html` for partner stock, and `/judge.html` for the interactive walkthrough.

Edit `.env` and restart to change settings. Windows OCR works locally with an installed OCR language. Gemini needs a server-side `GEMINI_API_KEY` and opt-in for each photo. The shared demo login is optional and needs a password of at least eight characters. Host environment variables take precedence.

For each consenting pharmacy, run `.\.pilot\Scripts\python.exe invite_partner.py` on the server. The private edit link opens its inventory and enquiry inbox. Pharmacies can separately opt in to WhatsApp on their published business number. A private desk works as soon as its profile is published.

### Compare medicine and travel costs

Open **Compare my pharmacy trip** at `/plan` after selecting medicines, or open `/plan?example=1` for fictional stock. Enter quantities and a UP PIN. GPS provides a more precise starting point. The comparison prices enough whole packs at each shop, includes the outward and return journeys, and shows where to pick up each medicine. Change the planning rate of ₹5/km to your expected per-kilometre cost or enter zero. For a bus or auto with fixed fares, expand the fixed-fare comparison.

The lowest reported Jan Aushadhi price and the lowest published PMBI price are shown separately. Only exact matches can enter a basket with the citizen’s consent. Alternative pack sizes can be compared for the same requested number of tablets or capsules. Missing stock, unpriced medicines and medicines requiring pharmacist review are identified. With no local stock report, listed Kendras can still be compared at catalogue MRP plus estimated travel. Call before visiting.

### UP road routing

For private driving distances, prepare an OSRM graph on a machine with Docker, about 8 GiB of available memory and several GiB of free disk. Run the following from the repository root in PowerShell on a fresh installation. The download and graph stay in the ignored `.local` directory. For a future map update, build in a fresh directory and switch the routing service to the completed graph.

```powershell
$routeDir = (New-Item -ItemType Directory -Force .local/routing-up).FullName
$routeImage = 'ghcr.io/project-osrm/osrm-backend@sha256:e1929ae2818226284d7ef007329098a30851c11528ab3712bc9c8d68da78278b'
curl.exe --fail --location --retry 3 --output "$routeDir/roads.osm.pbf" https://download.openstreetmap.fr/extracts/asia/india/uttar_pradesh-latest.osm.pbf
docker run --rm --volume "${routeDir}:/data" $routeImage osrm-extract --threads 3 -p /opt/car.lua /data/roads.osm.pbf
docker run --rm --volume "${routeDir}:/data" $routeImage osrm-contract --threads 3 /data/roads.osrm
docker compose -f compose.yaml -f compose.routing.yaml up -d routing
```

For the Windows app set `DAWAGHAR_OSRM_URL=http://127.0.0.1:5501` in the private `.env` and restart the app. For a containerised app include `-f compose.routing.yaml` in its Compose command. Only coordinates go to the configured router. OSRM measures the distance of the driving route in each direction. When routing is unavailable or a coordinate is outside map coverage, the planner marks a fallback of 1.3 times straight-line distance. A known disconnected road or a missing location leaves the fare unknown. The separate nearby-directory distance is a straight-line radius. [OSRM Table service](https://project-osrm.org/docs/v5.24.0/api/#table-service) · [Map attribution and licence](https://www.openstreetmap.org/copyright)

### Whisper voice search

Install the multilingual CPU reader once in the same Python environment as the app. The installer verifies the pinned small model (about 485 MB). Microphone recording requires localhost or HTTPS. Citizens can also choose an audio file, transcribe up to 20 seconds and edit the names. Inference runs on your server and discards the audio after the request. Each worker handles one transcription at a time. Device speech synthesis reads the result aloud when requested.

```powershell
.\.pilot\Scripts\python.exe -m pip install -r requirements-voice.txt
.\.pilot\Scripts\python.exe tools/prepare_whisper.py
```

For a container with Whisper use `docker compose build --build-arg WITH_WHISPER=1 app` before `docker compose up -d`. The lightweight image supports text, photo and browser voice search.

The larger multilingual Whisper large-v3-turbo weights (about 1.62 GB) are also supported. Run `python tools/prepare_whisper.py --model turbo` to use them on a native installation. The server prefers the installed turbo model. An explicit `DAWAGHAR_WHISPER_MODEL` directory overrides that choice. For Docker, add `--build-arg WHISPER_VARIANT=turbo`. All recognition results are editable before lookup.

### WhatsApp Business setup

1. In the Meta App Dashboard, create an app with the **Connect with customers through WhatsApp** use case. Open **Quickstart → API Setup** and select a sender. Copy its **Phone Number ID** into `WA_NUMBER_ID`, the test access token into `WA_ACCESS_TOKEN`, and the Graph API version shown in the example into `WA_GRAPH_VERSION`. The messaging account and the sender have different IDs. [Meta setup](https://developers.facebook.com/documentation/business-messaging/whatsapp/get-started)
2. Copy **App settings → Basic → App secret** into `WA_APP_SECRET`. Choose a private random `WA_VERIFY_TOKEN`. Set the callback on the WhatsApp Configuration screen to `https://YOUR-HOST/api/v1/webhooks/wa`, enter that same verification token and subscribe to the `messages` field. Set `DAWAGHAR_PUBLIC_URL` to your public HTTPS origin.
3. In WhatsApp Manager, request a utility template with three positional body parameters for the exact medicine, requested quantity and offered pack price or price enquiry. State that pressing the first quick reply confirms availability and any displayed price. Add two quick replies in the order **Available**, **Sold out**. Copy the approved name and language into `WA_TEMPLATE` and `WA_TEMPLATE_LANG`.
4. Before serving participants, assign the app and business messaging assets to a system user and replace the temporary token with its system-user access token. Keep these values in the private server environment. Restart the server after editing settings. [Meta access-token guide](https://developers.facebook.com/documentation/business-messaging/whatsapp/access-tokens)

## Citizen and pharmacy workflows

Start at `/` to type, speak or scan medicine names. Confirm each pack, choose a quantity and enter your pickup PIN. Live comparisons show partner-reported stock and public centre contacts. **Try sample stock** opens a two-medicine exercise. All 1,644 listed UP PINs have three fictional shops generated on demand. Their prices and locations are for demonstration. Real enquiries and district reports use participating pharmacies.

* `/illness` searches 28 bilingual illness and symptom topics when you press **Search** or Enter. Open a topic to read its NHS guide, prepare a clinic note on your device or find a medicine already on your prescription.
* Selecting an Indian brand opens its ingredient comparison. Each match shows how many of five catalogue fields agree. Exact presentations can have locally reported price comparisons. Related strengths and overlapping combinations show their differences for professional review. For Solvin Cold Tablet the comparison uses the NPPA formulation and identifies the abbreviated salt names in PMBI pack 1753. Programme links use the selected ingredients to search the UP essential-drug list.
* Live stock includes participating pharmacies within 25 km of the estimated PIN location or the supplied GPS location, plus participating shops in the PIN. An unpriced pharmacist reply applies to the requested quantity. Areas without reports show public counter contacts for a stock enquiry.
* **Verify live stock nearby** asks up to five participating pharmacies within 3 km about an unresolved medicine. A two-hour cooldown covers the same exact formulation at one pharmacy. The private ticket receives stock replies while the trip stays open. A price joins the trip only when a pharmacist affirms it or publishes inventory. A programme entry identifies a facility to ask. A pickup hold requires a separate confirmation.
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

Compose runs an internal Redis cache with a 96 MB memory limit. Native deployments can set `DAWAGHAR_REDIS_URL` to a private Redis endpoint. Redis caches search results, public directory lookups, versioned stock and enquiry cooldowns, and publishes events between workers. Stock answers and tickets are durable in the operational database. If Redis is offline, the database still enforces cooldowns and connected clients reconcile their state on a timer. Nearby positive confirmations last 12 hours and sold-out confirmations last six. Private review crops in the operational database expire after 15 minutes and rehearsal rooms after 24 hours. `DAWAGHAR_OCR_HOURLY_LIMIT` defaults to 30 Gemini calls per IP and reader session.

The health endpoint at `/healthz` reads from the configured operational database. Native installations use `DAWAGHAR_DB`, which accepts a file path. Compose stores `/data/pilot.sqlite3` in the named volume selected by `DAWAGHAR_VOLUME`. Keep the same volume across releases. A fresh volume starts empty. To migrate an existing native database, take a consistent SQLite backup and restore it into that volume with the app stopped and the database writable by the container's app user. Keep private backups before updates. Removing the volume removes its records. [Docker volume lifecycle](https://docs.docker.com/engine/storage/volumes/)

### PostgreSQL deployments

Set **DAWAGHAR_DATABASE_URL** in the private `.env` to a PostgreSQL connection URL, for example `postgresql://USER:PASSWORD@HOST:5432/DBNAME?sslmode=verify-full`. Point it at a database where the application role can create and own the `dawaghar` schema, and configure the provider's CA for TLS. Size the provider's connection limit for the worker count times `DAWAGHAR_DB_POOL_SIZE` (default 8). All operational tables, including account records, stock, photos, holds and quotas use this database. The shipped read-only medicine index and public guide embeddings remain available locally.

For an existing SQLite installation, stop application writers, take a consistent backup and configure the destination URL. From the repository root, run `python migrate_storage.py --from-sqlite PATH_TO_BACKUP` with the project environment. The importer takes a consistent read, checks columns and row counts, preserves IDs and sequence positions, and commits all rows together. A nonempty destination is refused. Start the app on the destination and verify an existing account, its records and a partner listing before allowing writes. Keep the backup. A rollback after new writes requires reconciliation.

To move an existing PostgreSQL installation into Docker, start Docker Desktop and use the project Python environment. The following commands provision a dedicated PostgreSQL 16 service with pgvector on loopback port 55432. Pause DawaGhar writers before the second command. It saves a private dump, restores the two DawaGhar schemas and checks every table's contents and every sequence before switching the host and container connections in `.env`. The copy requires PostgreSQL 16 client tools. An existing destination with records is protected against accidental overwrite.

```powershell
.\.pilot\Scripts\python.exe tools/docker_postgres.py start
.\.pilot\Scripts\python.exe tools/docker_postgres.py migrate
.\.pilot\Scripts\python.exe public_catalogue.py --enable-trigram --enable-pgvector
.\start.ps1
```

The database persists in the `dawaghar-postgres16` volume and restarts with Docker. Existing vector columns and spelling indexes retain their extension schemas. The regular application login has no PostgreSQL administrator privileges. To run the app and Redis in Docker as well, stop the desktop server to free its port, then use `docker compose -f compose.yaml -f compose.postgres.yaml up --build -d --wait`. Password files and the dated migration archive stay under the ignored `.local/postgres/` directory. Its `previous.env` restores the connection settings used before the copy. Reconcile any subsequent writes before rolling back.

[Citizen journey and example-stock contract](docs/CITIZEN_JOURNEY.md)

Run `python public_catalogue.py` to load the dated public brand formulary, PMBI packs, UP essential-drug entries and bilingual scheme passages into a separate `dawaghar_public` schema. Import is transactional and repeatable. LangGraph routes confirmed inputs to deterministic stock, strip and scheme services. Trace uploads are disabled for this workflow. The bundled name index, local vector ranking and geographic distance calculation keep discovery available on installations without database extensions. [Reference sources](data/SOURCES.md)

Use `python public_catalogue.py --enable-trigram --enable-pgvector` to enable the database-local extensions when the server provides them and the database role can install them. On the Docker installation the extensions are preinstalled. The importer publishes 34 medicine passages and eight programme guides as 12-dimensional pgvector values. At search time the database filters by ingredient and age, or care setting and cover, then scores eligible passages by exact cosine distance. A composite index scopes each search, and the bilingual term match keeps answers tied to source text. Re-importing the same evidence edition is safe. Installations with PostGIS can also use its distance functions.

An optional private S3 bucket can hold the crops that citizens explicitly share with a pharmacist. Set `DAWAGHAR_REVIEW_BUCKET` to a dedicated unversioned bucket and configure the server role for bucket-version inspection and get, put and delete on `dawaghar/reviews/*`. Block public access and configure a one-day expiration rule as a backstop. Access through DawaGhar expires after 15 minutes, and an answered crop is immediately closed and queued for erasure. Installations without this setting keep temporary crops in the operational database.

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
