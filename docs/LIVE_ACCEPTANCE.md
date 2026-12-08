# Live acceptance and configuration

The 7 December rerun checked the public catalogue against the live PIB annexure and read the public product-name crop with both Windows and Gemini. For real Indian prescription handwriting, the separate [handwriting report](HANDWRITING_INDIA.md) gives the substantially different results and the new two-browser review workflow.

On 6 December 2026 the visible Chromium test ran against the local FastAPI server. Open [Partner pharmacies](http://127.0.0.1:8766/partners.html) and select **Public catalogue** for the real-data presentation. The root finder and judge walkthrough use rehearsal inventory.

| Check | Result | Evidence |
|---|---|---|
| Catalogue search | Passed | 2,111 records in the dated 31 Dec 2025 snapshot. |
| Original source | Passed | Code 23, Paracetamol Tablets IP 500 mg and pack of 10 matched the [live PIB annexure](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2224371&lang=1&reg=1). |
| Hindi and facility selection | Passed | Switched to Hindi, selected CHC, and found the Lucknow directory link. |
| Windows OCR | Passed | Uploaded a real screenshot crop of the published product name through the browser. It read “Paracetamol Tablets IP 500 mg”. |
| Google Gemini OCR | Passed | Enabled cloud processing for the public crop. The live API returned the same name and strength. |
| Single medicine and basket searches | Passed for empty results | Both requests returned HTTP 200 for PIN 226010. No listed shop or complete confirmed basket. SQLite had zero partner accounts and zero partner stock observations. |
| API explorer and isolation | Passed | Routes loaded. Zero rehearsal-room requests and zero local page errors. |
| Genuine local price, fulfilment and trip | Blocked | Requires an authorized shop and recent price, pack and quantity observations. |
| Real WhatsApp exchange | Blocked | Provider settings and consented handset required. The adapter targets one test handset in the rehearsal workflow. |
| Field outcomes and district reports | Unverified | District reports currently use rehearsal replies. Claims about shortages, pickup success or savings require field data. |
| Handwriting, microphone, physical phone and Hindi playback | Unverified | The OCR check covered printed public text. Other inputs need authorized real samples and the target device. |

The table above records the earlier field check. Current installations can use PostgreSQL, Redis, local Whisper and multi-pharmacy enquiries. See the [current setup guide](../README.md) for provider settings and the [current implementation](SUBMISSION_MAP.md) for entry points. Genuine availability requires a published observation or an explicit response from an enrolled pharmacy.

## Inputs in the original field check

| Purpose | Input and destination |
|---|---|
| Database | SQLite creates `pilot.sqlite3` in the project. No PostgreSQL URL, username or password. Optionally set `DAWAGHAR_DB` to a writable absolute file path in the FastAPI server environment. Compose uses `/data/pilot.sqlite3` on a persistent volume, with container port 8000 and published port 8766 by default. |
| Gemini | Set `GEMINI_API_KEY` in the private server `.env`. `GEMINI_MODEL` is an optional override. |
| Authorized shop | Run `.\.pilot\Scripts\python.exe invite_partner.py` on the server using the same database. Open the private edit link. Enter genuine public shop name, street address, six-digit PIN, +91 mobile, latitude, longitude and publication consent. |
| Actual stock | In that shop's inventory form select the exact medicine and enter tablets per pack, packs on hand and the actual price per pack in rupees. The CSV header is `product_id,tablets_per_pack,packs_available,pack_price_inr`. Submit a fresh observation, then search that PIN in a separate browser. Compare the result with the source record. |
| WhatsApp provider | From your Meta account set `WA_NUMBER_ID` (provider phone number ID), `WA_ACCESS_TOKEN`, `WA_APP_SECRET` and `WA_GRAPH_VERSION` on the server. |
| WhatsApp destination | Set `WA_TEST_RECIPIENT` to the consenting handset's international digits. Set `WA_TEMPLATE` to the approved name. Optional `WA_TEMPLATE_LANG` defaults to `en_US`. Template needs three body parameters and two quick replies in available/sold-out order. |
| WhatsApp callback | Set your own `WA_VERIFY_TOKEN` on the server and in Meta's HTTPS callback configuration for `/api/v1/webhooks/wa`. Subscribe to messages. Set a separate private `WA_REHEARSAL_KEY` on the server and use it in the authorized send prompt. |
| Catalogue and local OCR | No credentials required. Windows needs an installed OCR language. Opening live sources and using Gemini require internet access. |

Edit the project-root `.env` and restart the server. Hosted environment values take precedence. The native launcher and partner invitation command use the same settings. Keep credentials and partner edit links private. See the deployment section in the root README.

## Repeat the visible-browser test

Start the app. In a second terminal in the project folder run:

```powershell
npm.cmd ci
npx.cmd playwright-core install chromium
$env:DAWAGHAR_TEST_CLOUD = '1'
npm.cmd run test:live
```

The cloud switch authorizes sending the cropped public catalogue cell to Gemini. Omit it to skip cloud OCR. Set `BROWSER_EXE` if using a separately installed full Chrome or Chromium executable. Set `DAWAGHAR_TEST_PIN` to select another PIN. With no outreach or genuine shop observations during the event, present public catalogue and OCR results and show the directory's actual coverage.
