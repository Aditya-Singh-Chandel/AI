# Citizen and partner workflows

Citizens can type, speak, paste or photograph multiple medicine lines in English or Hindi. Sending a photo to Gemini requires an explicit action for that image. The reader returns separate editable lines, reports unreadable fields and distinguishes service errors from illegibility. Retrying locally keeps the original photo. Citizens confirm each exact presentation and their own requested quantity before comparing shops.

Search, confirmation, trip planning, programme guidance and saved medicines are reachable on a small phone. PIN or optional GPS supplies an approximate origin. Results show each requested item, each reporting shop, whole packs, observation time and quoted cost. Insufficient, missing and stale reports remain visible. A partial result identifies every unresolved line. Public centres have dated addresses and enquiry links. Only consenting partners supply stock. Generic comparison requires exact documented ingredient, strength, unit, form and release. Medicines requiring pharmacist review never enter an automatic substitution.

Programme guidance uses source-linked facility lists and three optional questions. Prescription shorthand is a reading aid subject to pharmacist confirmation. Refill estimates use citizen-entered quantities. Accounts are optional. Offline directory access excludes accounts, searches, prescription photos and live stock.

At the partner desk, operators can review an OCR shelf card or CSV, resolve unclear fields, and publish exact codes together. Duplicate rows, implausible prices and revision conflicts leave inventory intact. Partners control discount, listing, requests and pickup confirmations. District reporting aggregates availability with separate unknown counts. Rehearsal data is isolated. Cache outages preserve search through SQLite. Temporary crops, OCR limits and room expiry work across requests and restarts.

### Search, stock and pickup behavior

* An exact public pack code selects that code. English and Hindi pack searches retain the medicine name, decimal strength and unit. A new single-medicine search can add its selected pack to the trip even when an earlier prescription is still on screen.
* A request for whole packs uses the entered pack count. Unit requests round up to complete packs. The stock check, quote and call list use the same quantity. A pharmacy can update the reported price and quantity while retaining its previously confirmed units per pack. Stale revisions leave all three values intact.
* A stock-check message uses the pharmacy's discounted pack price. Each pharmacist request keeps a distinct number across expiry, cleanup and restart. A new reply can be recorded while an earlier reply is still counted in the district report. Pickup codes disappear when their hold expires.
* The downloaded directory returns the same ordered centres and PIN or district scope as the online directory. District reports can be filtered by each supported facility type in both languages.
* A signed-in citizen can save a pack already present in the tab's guest list. A damaged tab draft still allows the planner or medicine list to open. A pharmacy listing needs a nonblank name and address and a six-digit PIN starting with 1–9.
* Refill estimates and stock entry use the published unit count for counted packs, including tablets in a bottle. A volume such as 100 ml alone does not establish a tablet count.
* The shipped Leaflet styles can load their map icons from the app. The architecture page lists the citizen search, account and medicine-removal routes exposed by the running server.

## Evidence for the seven-slide template

| Template section | Evidence for the project |
|---|---|
| Use case and outcome | A citizen reviewed two medicines and requested 12 tablets of one and 3 of the other. Two independently provisioned training pharmacies supplied the cheapest complete basket for ₹39 before fares. |
| Innovation and differentiation | Compare each medicine and the complete trip, surface pharmacist-reviewed alternatives, and publish reviewed shelf-card rows directly into the same stock used for citizen quotes. |
| Architecture and AI | React finder → FastAPI → SQLite inventory and reference index. Redis caches public search and directory results. Windows OCR or Tesseract reads locally. The citizen or operator explicitly chooses Gemini per image. The original text, uncertain fields and exact catalogue selections stay available for review. |
| Scalability | An isolated Compose deployment served 64/64 warmed search requests at concurrency 8, with median 66 ms and p95 190 ms on this host. Redis recorded a miss followed by a hit on the same query. The shipping volume retained inventory after container replacement. |
| Responsible AI | The synthetic two-line image scored 2/2 names, 2/2 strengths with units and 2/2 dosage forms in a live Gemini browser upload. Cropped handwriting can be sent to one participating pharmacist for 15 minutes. Substitution excludes unresolved or high-risk presentations. |
| Limitations and challenges | A 2022 brand entry needs fresh price evidence to establish a saving. Directory addresses and published MRPs do not establish shelf stock. Stock and pickup still require a participating pharmacist. The current database supports a single persistent host. |

### Verification on 8 December 2026

* `npm.cmd run build` type-checked and regenerated both shipped bundles.
* `.\.pilot\Scripts\python.exe -m unittest discover -v` passed 35 tests. The original unit, provider and browser expectations are intact. Early runs exposed clean-install invitation dependencies, an incorrect malformed-provider status, PIN scoping, a duplicate label in the facility view and a guest-save reload race. Each was corrected and rechecked.
* `.\.pilot\Scripts\python.exe tests/verify.py --papers .local/handwriting-papers --cloud-handwriting` exercised the trusted baseline, 144/144 reference quotes, 15/15 scale cases, 120 bilingual viewport checks, two-browser pharmacy replies, offline navigation and the published Indian handwriting corpus. Local OCR produced draft text on 5/13 and exactly matched 0/5 scorable crops. It matched 0/3 annotated names, 0/3 forms, and 0/4 strengths. Gemini matched 2/2 annotated names, 1/1 form and 1/3 strengths, with all annotated fields correct on 1/3 crops.
* `.\.pilot\Scripts\python.exe tests/verify_citizen.py --cloud` exercised real browser entry points, two isolated shops, an edited shelf card, account refill estimates, mock speech callbacks, and the actual Gemini upload button. Both readers also recovered the four numeric/code fields on each of two synthetic shelf rows. The checked result is shown in the [Hindi mobile capture](hackathon/pharmacy-plan-hi-390.png).
* `.\.pilot\Scripts\python.exe tests/verify_deployment.py` built the shipping image, recreated the containers and passed all three HTTP acceptance checks, including Linux Tesseract distinguishing 500 mg and 650 mg labels.
* Live WhatsApp delivery, live Bhashini with an issued service ID, physical microphone and audible Hindi playback, actual collection at a partner pharmacy, host HTTPS, and field time savings remain unverified. WhatsApp signature and sender checks and the Bhashini request/response boundary were exercised with service doubles.

The public UP master workbook is available from [UP NHM](https://nhm.up.gov.in/NUHM/Assets/site-files/gogl/uphc-uchc/EDL%20LIST%20.xlsx). The repository's [data sources](../data/SOURCES.md) document the provenance and age of the medicine index, pack prices and outlet directory.
