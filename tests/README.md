# DawaGhar release verification

`python tests/verify_routing.py` starts the shipping OSRM service on a disposable three-street map. It checks that a one-way street produces different outward and return distances and that a successful lookup leaves no location in the routing access log.

`python tests/verify_docker_database.py` creates a disposable Docker project and runs the PostgreSQL-to-Docker migration with synthetic private records. It checks the preserved connection backup, file bytes, Hindi text, sequence positions, a restricted runtime role and isolation from unrelated schemas. The test requires Docker Compose and client tools matching PostgreSQL 16. The public-reference verifier also covers native pgvector medicine and scheme retrieval with age filters.

## Run from the repository root

The multi-pharmacy workflow regression is included in `python tests/verify.py`. It covers the 3 km boundary, distinct fresh and unknown shops, cross-quantity and exact-formulation cooldown, signed-in partner answers, expiry, a 90-minute hold, district coverage, private review crops and editable Whisper text. Run `python tests/verify_reference_storage.py` and `python tests/verify_reference_storage.py --spatial` to exercise full public-catalogue ingestion and re-import against disposable pgvector and PostGIS databases, respectively. Each command includes a real HTTP lookup.

Use Python 3.12, Node 20 or newer, and Chromium. The Windows launcher installs the app in `.pilot`. The test requirements add PyMuPDF for cropping the published prescriptions. On Linux install Tesseract with its English and Hindi language packs. On Windows enable a supported Windows OCR language.

```powershell
.\.pilot\Scripts\python.exe -m pip install -r tests/requirements.txt
npm.cmd ci
npx.cmd playwright-core install chromium
.\.pilot\Scripts\python.exe tests/verify.py
.\.pilot\Scripts\python.exe tests/verify_deployment.py
```

Every full release run exercises both printed controls (500 mg and 650 mg) and 13 actual handwritten prescription regions from four hospitals in India. On first use, the verifier downloads the three published editions into the ignored `.local/handwriting-papers/` folder and verifies their SHA-256 hashes. Subsequent runs can use those files offline. To use another local copy, pass `--papers PATH_TO_PDFS`. A missing or changed edition fails the handwriting check. The output reports draft counts and the number of annotated names, strengths and forms recovered. Browser checks verify that the citizen reviews the reading before it can enter a trip.

The local verifier starts its own servers on OS-assigned ports, creates disposable SQLite files, disables project secrets and exits nonzero if a required check fails. It rebuilds both shipped frontend bundles. The deployment verifier requires Docker Compose, builds the shipping image, uses loopback and a unique disposable volume, recreates the container and checks its previous inventory and OCR. Neither verifier needs a running development server.

| Feature | Verification |
|---|---|
| Medicine search, bilingual catalogue and directory | Exact product, brand, decimal strength, unit mismatch, Hindi digits, PIN lookup, district filters, dated pack price and an independently published catalogue row |
| Prescription photo and confidence | Two real printed labels through the host OCR engine, image orientation and cropping, metadata removal, structured provider responses, missing credentials, invalid response, uncertain fields, human correction, and separate catalogue-match confidence |
| Handwriting and pharmacist | Manual recovery, missing quantity, wrong release or unit, two-browser crop review, clarification, explicit acceptance, cancel, expiry and refusal of cross-room access |
| Citizen and partner records | Register, login, logout, private medicine lists, isolated demo sessions, partner invitations, consent, CSV observations, stale inventory, sold-out stock and conflicting revisions |
| Basket and counter decisions | Whole packs, insufficient stock, split baskets, fares, partial supply, call list, reference prices, pickup slip, 144 independent quote cases, 22 generated basket allocations checked against exhaustive enumeration, and six-line baskets at 5, 25 and 100 pharmacies |
| Desk, reporting and notifications | Operator permissions, replies, cooldown, replay, two-tab updates, district counts and filters, judge receipt, signed WhatsApp callback, template payload and desk fallback |
| Browser and deployment | Four viewport widths in English and Hindi, offline navigation, cached public catalogue, Hindi speech callbacks and unavailable-device fallback, HTTP health, private-file exclusion and persistence across restarts |

### Live services and field evidence

```powershell
.\.pilot\Scripts\python.exe tests/verify.py --live
.\.pilot\Scripts\python.exe tests/verify.py --cloud
.\.pilot\Scripts\python.exe tests/verify.py --papers PATH_TO_PDFS
.\.pilot\Scripts\python.exe tests/verify.py --papers PATH_TO_PDFS --cloud --cloud-handwriting
```

`--live` checks the public PIB source in a visible browser and reads a screenshot of its product row locally. `--cloud` also sends that public crop to Gemini and checks the supplied strength and confidence schema. Set the server key in the root `.env`. `--papers` uses checksum-verified editions of three public PDFs, scores the annotated fields, and checks all 13 crops through a browser. `--cloud-handwriting` sends the three published strength anchors to Gemini. Add `--require-exact-handwriting` when exact transcription is a release criterion. It returns a failure if any scored crop misses an annotated field. Each score needs its denominator. A successful evaluation run means the evaluator completed. Report how many readings matched, including zero. [Corpus, editions and annotations](../docs/HANDWRITING_INDIA.md)

Hardware microphone capture, audible Hindi output, live WhatsApp delivery to the consenting handset, a real pharmacy's stock and pickup, and the production host's HTTPS and backup restore need field acceptance. The automated checks exercise the application behavior around those boundaries. [Pilot checklist](../docs/PILOT_CHECKLIST.md)

## Verification record, 8 December 2026

### Follow-up audit and real-prescription results

The file audit covered all 124 tracked files at Git revision `b4d8375`. The SQLite integrity and full-text index checks passed for 275,373 medicine references. The public pack list had 2,453 unique codes and the directory had 4,585 unique centre IDs. Both slide decks opened, the PNGs decoded, and the rehearsal video decoded through its last frame.

The unchanged verifier from that revision ran against the repaired application. It caught a regression in a brand lookup during review. The corrected candidate passed all 35 baseline test methods with the original expectations. The expanded suite ran 46 test methods, including new stock, request expiry, migration, launcher and handwriting-fixture checks. Five HTTP acceptance methods cover the live application on Windows and the replacement Linux container. The container retained its inventory across replacement.

| OCR input and engine | Produced a draft | Correct name | Correct strength and unit | Correct form | All annotated fields on one line |
|---|---:|---:|---:|---:|---:|
| Printed controls, Windows | 2/2 | 2/2 | 2/2 | 2/2 | 2/2 |
| Printed controls, Linux Tesseract | 2/2 | 2/2 | 2/2 | 2/2 |
| Published handwriting, Windows | 5/13 | 0/3 | 0/4 | 0/3 | 0/5 |
| Published handwriting, Windows with contrast enhancement | 5/13 | 0/3 | 0/4 | 0/3 | 0/5 |
| Published handwriting, Linux Tesseract with contrast enhancement | 12/13 | 0/3 | 0/4 | 0/3 | 0/5 |

Five of the 13 handwritten regions have independently annotated fields. Both browser scanners kept all 13 in review, including readings that returned text. The app required a human choice before adding a medicine to a trip. The live PIB check matched the published pack and read its printed 500 mg strength locally. Gemini, Bhashini and WhatsApp provider behavior used service doubles in this audit.

### Earlier release measurements

| Check | Observed result |
|---|---|
| Backend | 24 test methods passed, including a clean installation reading its private configuration from a different working directory and 22 generated basket cases. A failing generated case includes its seed. Set `BASKET_TEST_SEED` to replay it. |
| Quote and scale | 144 of 144 reference quotes and 15 of 15 scale cases passed, with up to 100 synthetic shops. |
| Printed medicine OCR | Native Windows OCR and containerized Linux Tesseract distinguished 500 mg from 650 mg. The live browser matched PIB code 23 and its pack. Windows and Gemini both returned the expected name and 500 mg on the public crop. The first live Gemini attempt failed and a subsequent live run passed. |
| Handwriting | Windows returned draft text for 5 of 13 published crops and matched every annotated field on 0 of the 5 scorable crops. Gemini matched every annotated field on 1 of 3 published strength anchors. The 13 uploads produced zero automatic basket additions. The strict exact-handwriting gate exited with failure. |
| Confidence and browser | Verified separate per-line and catalogue confidence, correction of uncertain lines, missing strength at high reading confidence, pharmacist clarification and explicit acceptance, 120 bilingual layout checks, offline navigation and Hindi speech callbacks. |
| Partner browser journey | An invited synthetic pharmacy published two CSV observations. A separate browser located the shop, priced seven tablets in whole packs, compared a two-item basket, and saw the listing disappear when consent was withdrawn. |
| Persistence and packaging | A saved citizen medicine survived a fresh native server process. A stored room and its priced inventory survived Compose container replacement. All three HTTP acceptance checks passed on the replacement container. |
| Field evidence | The live browser exercised an empty test PIN. Real inventory, pickup, WhatsApp handset delivery, physical microphone and audible playback still require field testing. Hosting-provider HTTPS, restore and hosted CI execution were outside the local run. |

The catalogue check used the government's published annexure. The handwriting figures describe the selected crops and the specific engine runs above. [PIB annexure](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2224371&lang=1&reg=1)

## Independent verification in this repository

1. Record the expected user-visible behavior before implementing a feature. During implementation leave the existing tests, benchmark answers and CI logs closed.
2. Freeze the product change, then add regression tests for the new behavior through normal public interfaces. Cover a successful case, a failure or boundary, and relevant state changes.
3. At review, inspect changes to existing tests against the previous trusted Git revision. Require a separately justified change in the feature contract before changing an expected result. Run the full suite and report failures, skips and external dependencies.
4. CI repeats the public checks on pushes and pull requests. The hosting repository can require independent review of test and workflow changes. Every reader of a shared repository can read its tests. Blind development here depends on following the review sequence.
