# DawaGhar

The homepage starts with an empty medicine search. Search the 2,111-entry Jan Aushadhi catalogue, check a selected pack by PIN, or keep the exact name printed on a pack. Signing in saves a personal list. A fresh judge login opens an isolated sample list. The sample prescription and stock walkthrough are available separately at `/?example=1`.

**Local configuration.** FastAPI loads `.env` from the project root on startup. On a new checkout, copy `.env.example` to `.env` and fill in `GEMINI_API_KEY`, `DAWAGHAR_DEMO_ID`, and `DAWAGHAR_DEMO_PASSWORD` (at least eight characters). Restart the server after changing settings. Run `.\start.ps1` or, with the dependencies installed, `python -m uvicorn app:app --host 127.0.0.1 --port 8766`. The React bundle reads public capability flags. The Gemini key and login credentials stay server-side.

An invited partner can publish stock and a price for any exact catalogue pack from their pharmacy desk. Stock checks use integer paise and dated partner observations. Unreported prices remain unknown.

[Owner’s handbook](docs/OWNER_GUIDE.md) covers setup, architecture, worked examples, judging questions and the event finish checklist.

**AI Kaushal 2026** — [Event rules, weighted rubric, decks and rehearsal video](JUDGING.md). The participant guide accepts only features newly developed during the event for the demo and submission. The 7 December build is the pre-event baseline.

**Handwritten prescriptions.** Open [the scanner](http://127.0.0.1:8766/?scan=1) to focus on a line, review an OCR draft, or share only the selected crop with the isolated demo pharmacist. A second browser can return an exact tablet and count or request prescriber clarification. The citizen accepts a correction before repricing. Crops expire after 15 minutes and are released on reply or cancellation. [India-only handwriting evaluation and reproduction](docs/HANDWRITING_INDIA.md)

**Basket walkthrough.** [Open the existing rehearsal](http://127.0.0.1:8766/judge.html) to try the synthetic stock and travel decisions on one laptop.

Open **http://127.0.0.1:8766** on the computer running the app. The local rehearsal combines a bilingual citizen interface, whole-pack basket comparison, a chemist desk, live updates and a sourced public catalogue. The three shops, distances and prices are fictional. Opening the sample prescription or walkthrough creates isolated fictional inventory. The main search uses published partner observations.

## Travel and budget comparison

The citizen finder and live walkthrough price every feasible stop-count option using whole packs, confirmed quantities and an optional user-entered travel cost per additional stop. The first return fare is configurable and defaults to ₹0. The pickup slip includes the selected route and its fares. For the fictional example, try ₹12 per extra stop and ₹60 available. The two-shop plan initially costs ₹60 overall. Confirming the ten-tablet pack at Gomti Care makes its one-shop total ₹56. Entering 81 tablets exposes the no-complete-basket state.

**Image input.** Scan prescription → Use a sample prescription → Read image runs local Windows OCR on a bundled two-line image. Exact, complete lines can prefill that synthetic exercise. For uploaded images the user must choose or enter each medicine and quantity. An unresolved line can be handed to the demo pharmacist or explicitly omitted from a labelled partial quote.

**Reproducible scale check.** Run `.pilot/Scripts/python scale_check.py` to exercise the partner API with six prescription lines and 5, 25 and 100 synthetic pharmacies. Each run checks the best single-stop total and the cheapest multi-stop total against independent arithmetic. Timings cover sequential in-process requests on the local machine.

## Start on Windows

Use Python 3.12 and PowerShell. From this directory run:

```powershell
.\start.ps1
```

The launcher installs pinned dependencies into .pilot and starts FastAPI. To run the regression suite in the same environment:

```powershell
.\.pilot\Scripts\python -m unittest -v test_pilot
```

The local SQL database is created on first start and survives restarts. To rehearse again, open a new private browser session. The tests create a separate temporary database.

## Shared partner pilot

Open **http://127.0.0.1:8766/partners.html** to search a PIN for shop-reported prices and availability. An independent, public citizen search never shows rehearsal fixtures. Select another medicine for a complete-trip comparison. Re-submit a search to refresh observations.

On the server use the following command for each participating pharmacy. The private link authorizes editing that one listing. On a hosted pilot replace the loopback origin with your HTTPS origin, retaining its path and fragment.

```powershell
.\.pilot\Scripts\python invite_partner.py
```

The pharmacy confirms its public contact details and coordinates, opts in, and posts an observation using the form or CSV. An upload updates only included rows. Duplicate products or invalid amounts reject the whole upload. A revision check protects against overwriting another editor's update. Funds use integer paise. Positive and sold-out observations expire after 12 and 6 hours respectively. Unchecking the public listing box immediately hides that shop from subsequent citizen searches.

The Dockerfile provides a Python 3.12 deployment option. Provide writable persistent storage at /data owned by the app user, terminate HTTPS at the host, and keep a single shared database on that volume. The container listens on PORT (default 8000). The Windows OCR provider is available only on a Windows host. See PILOT_CHECKLIST.md for field acceptance and launch requirements.

## Three minute demonstration

1. Choose **Try this prescription**. Confirm 15 paracetamol 500 mg tablets and 10 cetirizine 10 mg tablets. Prices use packs of ten. In this fixture the best complete one-stop basket is ₹76. Choose **Lowest total** to see ₹48 across two shops.
2. Return to **Fewest stops**. Open **Open demo chemist desk** in a second tab. On the citizen screen select **Ask pharmacy** beside the stale Gomti Care line. On the desk select **Can fill at this price**. The citizen's single-stop result updates to ₹56. Raise the requested quantity to 11 cetirizine tablets and the shop can no longer cover the whole basket.
3. Open **Compare Jan Aushadhi products** and search for code 23. Inspect the official pack and source. Catalogue presence and local shop observations have distinct labels. The PIB annexure is a dated product reference. For current MRPs use the linked PMBI catalogue.
4. Choose **Check a strip**, select the paracetamol 500 mg line, and upload the supplied synthetic printed label. Repeat with the 650 mg image for a mismatch. A label containing unrecognized fields returns “Unable to verify.” The OCR readout is always visible. The strict pilot comparison recognizes a small set of complete printed label strings.
5. Switch to Hindi. Try audio playback on the result, open the reporting view, or download its CSV. Use a new private session for a sold-out scenario.

## Architecture and sources

- FastAPI serves a responsive, installable browser client. The service worker caches only public assets and an offline notice. A disconnect cannot present cached stock as a current quote.
- SQLite transactions preserve stock and reply state. SSE notifies the browser when a room revision changes. Refresh recomputes the quote from stored observations. A room has its own demo operator capability. This intentionally accessible desk is a rehearsal tool.
- Pack costing and optimization use integer paise. For at most six distinct lines and three stores the bounded search enumerates at most 729 assignments. It checks report age and available quantity before ranking. The distance tie-breaker uses illustrative store distances, without a road routing estimate.
- Windows OCR reads printed photos in memory on the server machine. Google Gemini is an explicit opt-in for each image and uses the server's GEMINI_API_KEY. GEMINI_MODEL can override the default. The server strips metadata and resizes the image before sending. Model text remains editable evidence for a human selection. No model sets prices or chooses a substitute. Speech input and Hindi playback depend on browser/device speech support.
- The downloadable catalogue is a dated extract. Run python import_catalog.py to refresh from the same official annexure. Retail quotes in the rehearsal are independent of the catalogue. [PIB product annexure](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2224371&lang=1&reg=1) · [PMBI current catalogue](https://janaushadhi.gov.in/product-portfolio/product-view-list) · [Kendra directory](https://janaushadhi.gov.in/locate-kendra) · [NHA hospital package manual, section 1.2](https://nha.gov.in/img/resources/HBP-2.2-manual.pdf#page=6)

## Optional Meta handset integration

The desk works without external messaging. To test the actual provider, configure the server with WA_TEST_RECIPIENT (consenting test phone, international digits), WA_NUMBER_ID, WA_ACCESS_TOKEN, WA_APP_SECRET, WA_VERIFY_TOKEN, WA_TEMPLATE, WA_GRAPH_VERSION and a private WA_REHEARSAL_KEY. WA_TEMPLATE_LANG defaults to en_US. Keep values outside the repository. The template must have three body parameters (presentation, requested tablet count, quoted pack price) and two quick-reply buttons in the order can fill / sold out. Link the public HTTPS callback to /api/v1/webhooks/wa and subscribe the test number to messages.

Start a fresh session after configuring the environment. For Gomti Care, the explicit rehearsal-key prompt enables sending to the configured test handset. A blank key keeps the exchange on the local desk. A verified callback must match the configured sender and provider phone-number ID. Local tests cover signature rejection and signed one-tap stock updates. Live Meta delivery requires an external handset rehearsal.

## Judging evidence and remaining work

| Criterion | Evidence available | Needed before making a field claim |
|---|---|---|
| Working solution | Two-browser live basket, local and cloud photo reading, official catalogue search, Hindi mode and CSV | Hosted HTTPS pilot, physical handset/strip rehearsal, microphone and Hindi voice checks on target Android |
| Technical execution | Isolated persistent sessions, transactional updates, event stream, expiry, exact pack math, regression suite | Partner access recovery, external rate limits, backup restore and load testing before public use |
| Differentiation | Change quantity or supplier confirmation and watch the optimal complete trip change | Compare with current pharmacy workflows in the pilot locality |
| Outcome | Fixture demonstrates ₹20 less quoted spend for one stop after confirmation, and the trade-off with a two-stop ₹48 option | Run counterbalanced timed lookup tasks and report success, time, calls and sample size. No patient saving has been measured |
| Scalability | Reproducible catalogue import, bounded optimizer and optional messaging adapter | Verified Lucknow directory and coordinates, sustainable pharmacy opt-in process, measured response rate and per-search operating cost |
| Responsible AI | Human-reviewed extraction, narrow comparison, uncertainty handling, source-labelled programme info and local image processing | Qualified review of actual brand-to-product mappings, Hindi usability study, upload/access controls and provider privacy review before public deployment |

The submitted stack named Next.js, Redis, PostgreSQL/PostGIS, LangGraph and Bhashini. This first local build uses static browser assets, FastAPI, SQLite, deterministic control flow and browser speech. Verified brand alternatives, a current comprehensive UP facility matrix and full scheme rules, an embedded map and regional deployment remain open. Invitation-based partner onboarding and shared inventory are implemented. Prioritize one opted-in Lucknow partner and the real Meta loop before treating the demo as a publicly usable service.

## Public-facility evidence

The bilingual public-facility lookup runs locally on the sample basket, the judge walkthrough and the programmes drawer. Choose sub-centre, PHC, CHC or district hospital. Each link identifies the issuing body and its annexure, PDF page or workbook row. Current UP-specific facility entitlements have not been established. Exact pilot tablet presentations are keyed separately, including standard and sustained-release metformin. The public evidence never enters the stock optimizer. Verified source references and facility levels are maintained in web/edl.js.

## Frontend architecture and layout verification

FastAPI serves a prebuilt React 19 and TypeScript trip comparison on the citizen and judge screens. The server chooses feasible whole-pack baskets from fresh stock. React recalculates travel and budget scenarios from those quotes without a network round trip. Both screens use the same typed calculation, evidence rendering and tie-break rule. The surrounding search, desk and reporting pages use browser-native controls and JavaScript. The presentation laptop can run the packaged interface using Python alone.

To change the comparison, edit `frontend/trip.tsx`. Install Node 22 and run `npm.cmd ci` and `npm.cmd run build` from the project root. The build type-checks the component and uses esbuild to write the production bundle to `web/trip.js`. Include that bundle when packaging. The dependency lockfile pins the build inputs.

To test layout, start DawaGhar, then run `npx.cmd playwright-core install chromium` and `npm.cmd run test:layout` in another terminal. For an existing Chromium installation, set `BROWSER_EXE` to its executable. The checks cover English and Hindi at 320, 390, 768 and 1440 CSS pixels, detect intersecting controls, and exercise the cost tie, stock confirmation and reset. Real devices, other browser engines and screen-reader behavior need separate testing.
## Present the architecture

Open [the architecture screen](http://127.0.0.1:8766/architecture.html) directly or from the bottom of the judge walkthrough. It explains the stock-confirmation flow, reads configuration flags from `/api/capabilities`, and lists the running server's routes from `/openapi.json`. Both languages work with locally served assets. Provider configuration indicates the presence of server settings. A successful provider transaction is a separate check.

To rehearse the complete Windows demo with Chromium installed and the local server running, use `npm.cmd run test:presentation`. It opens isolated browser contexts, blocks external browser traffic, reads the synthetic prescription with Windows OCR, confirms both medicines, operates a separate chemist tab, checks the citizen's live quote, reads a mismatched strip, and verifies a district report and evidence download. It sends no WhatsApp messages and uses local OCR. Install dependencies before travelling. Once the pinned Python packages are installed, the launcher skips package installation.

For visible-browser checks with public data and the server settings, see [Live acceptance and configuration](docs/LIVE_ACCEPTANCE.md).
