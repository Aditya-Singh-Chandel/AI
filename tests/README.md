# DawaGhar release verification

## Run from the repository root

Use Python 3.12 with the packages in `requirements.txt`, Node, and Chromium. The Windows launcher installs the Python packages in `.pilot`. On Linux install Tesseract with its English and Hindi language packs. On Windows enable a supported Windows OCR language.

```powershell
npm.cmd ci
npx.cmd playwright-core install chromium
.\.pilot\Scripts\python.exe tests/verify.py
.\.pilot\Scripts\python.exe tests/verify_deployment.py
```

The first command pair installs browser dependencies once. The local verifier starts its own servers on OS-assigned ports, creates disposable SQLite files, disables project secrets and exits nonzero if a required check fails. It rebuilds both shipped frontend bundles. The deployment verifier requires Docker Compose, builds the shipping image, uses loopback and a unique disposable volume, recreates the container and checks its previous inventory and OCR. Neither verifier needs a running development server.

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
.\.pilot\Scripts\python.exe -m pip install pymupdf==1.26.6
.\.pilot\Scripts\python.exe tests/verify.py --papers PATH_TO_PDFS
.\.pilot\Scripts\python.exe tests/verify.py --papers PATH_TO_PDFS --cloud --cloud-handwriting
```

`--live` checks the public PIB source in a visible browser and reads a screenshot of its product row locally. `--cloud` also sends that public crop to Gemini and checks the supplied strength and confidence schema. Set the server key in the root `.env`. `--papers` uses checksum-verified editions of three public PDFs, scores the annotated fields, and checks all 13 crops through a browser. `--cloud-handwriting` sends the three published strength anchors to Gemini. Add `--require-exact-handwriting` when exact transcription is a release criterion. It returns a failure if any scored crop misses an annotated field. Each score needs its denominator. A successful evaluation run means the evaluator completed. Report how many readings matched, including zero. [Corpus, editions and annotations](../docs/HANDWRITING_INDIA.md)

Hardware microphone capture, audible Hindi output, live WhatsApp delivery to the consenting handset, a real pharmacy's stock and pickup, and the production host's HTTPS and backup restore need field acceptance. The automated checks exercise the application behavior around those boundaries. [Pilot checklist](../docs/PILOT_CHECKLIST.md)

## Verification record, 8 December 2026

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
