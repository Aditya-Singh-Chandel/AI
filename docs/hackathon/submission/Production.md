# DawaGhar at AI Kaushal

Meera has ₹60, a prescription and three local quotes. DawaGhar lets her check what is inside each pack, find the cheapest confirmed price for the full quantity, and see whether the fare changes her choice. Meera and the participating shops are fictional. The catalogue entries, local model runs and signed callback can be inspected.

| Judge file | Running time or format |
| --- | --- |
| [Final English film](../final/DawaGhar-English.mp4) | 4:55.625 |
| [Final editable PowerPoint](../final/DawaGhar.pptx) · [PDF](DawaGhar-final.pdf) | Seven slides in the organizer’s order |
| [हिन्दी प्रस्तुति](DawaGhar-final-Hindi.pptx) · [हिन्दी पीडीएफ](DawaGhar-final-Hindi.pdf) | सात स्लाइड |
| [Alternate Hinglish film](../submit/DawaGhar-Hinglish.mp4) | 4:28.375 |

## Replay the purchase

Download the [offline case](DawaGhar-demo-kit.zip), extract the folder and open `DawaGhar-demo.html`. Compare Calpol 500 with Jan Aushadhi #23, then try #511 or an unclear strip. Enter 21 tablets to price three packs. Enter 81 to see what happens when the required nine packs exceed the eight each shop confirmed. Change a shop reply, the fare or the delivery date. The saved batch watch and restock draft survive a reload on browsers that support local storage. [Hindi phone view](screens/case-hi-390.png)

For the connected case, start the following in the repository and open [the loopback app](http://127.0.0.1:18864/case).

```powershell
.\.pilot\Scripts\python.exe docs/hackathon/submission/serve_demo.py
```

The connected case uses a disposable database. Catalogue comparison and shop quotes call the product API. OCR reads the synthetic paper, the trained local PII model processes its extracted text, and local Whisper transcribes the Hindi sample. The WhatsApp-format stock button calls the signed webhook and reads back the changed basket. Meta delivery to an external handset and a real purchase were outside this run. Offline mode replays the captured model outputs and recomputes the price and stock examples locally.

### From the pharmacist’s shelf to another buyer

At 3:59 in the English film, a pharmacist photographs a synthetic count card in the partner desk. The card records four Calpol 500 strips, 15 tablets each, at ₹36 per strip. Local Windows OCR split the row and read the price as `36. ee`. The pharmacist checked the catalogue reference `in:33928`, pack size, pack count and rupees against the card. An attempt to publish the unchecked row left the buyer’s stock state unconfirmed. [Original count card](../../../samples/synthetic-shelf-count.png) · [Captured fields and buyer states](shelf-publication.json)

The pharmacist then checked the row and published. A separate citizen session refreshed the same product in PIN 226010 and saw the ₹36 offer and the pickup-hold button. The buyer screen was captured in a 390 px mobile browser emulation. This shop exercise used its own temporary database. Meera’s main basket compares offers for two medicines in a separate worked case.

The primary-health-centre lookup opens the government facility list for paracetamol 500 mg tablets. It shows whom to ask about the required quantity. Only a dated shop or facility reply can establish current local stock. The downloadable brand index returned Calpol and its 15-tablet pack with networking disabled. [NHSRC facility list, page 7](https://nhsrcindia.org/sites/default/files/2021-03/Facility%20wise%20essential%20Medicine%2006%20July-16.pdf#page=7) · [Downloadable brand index](offline-brand-index.zip)

## What determines the price

| Step | Worked result |
| --- | --- |
| Identify the medicine | Calpol 500 maps to paracetamol 500 mg, standard tablet. PMBI #23 matches on all ingredients, strengths, units, form and release. Code #511 contains 650 mg and stays out of the ranking. The pharmacist reviews any change. |
| Price the full quantity | The brand strip in the sample has 15 tablets. The public #23 pack has ten at ₹6.56, so 15 tablets require two packs at ₹13.12. The public catalogue supplies the price. Each pharmacy reports availability separately. |
| Rank confirmed offers | For 15 tablets, the shop quotes are ₹36, ₹64 and ₹72. The minimum is ₹36. A confirmation for the second medicine brings the complete one-shop basket from ₹76 to ₹56, a ₹20 or 26.3% difference in the example. |
| Include the journey | Two shops charge ₹48 for the medicines plus ₹12 extra fare, or ₹60 total. The confirmed ₹56 option leaves ₹4 of the household budget. A fare below ₹8 changes which trip costs less. |

## Judging rubric

| Criterion | Where to evaluate it |
| --- | --- |
| Outcome, 20% | Slide 2. Compare like-for-like quantities, baseline and updated one-shop totals, and the alternative with fare. Real pickup completion and quoted-versus-paid prices are the pilot outcomes. |
| Technical execution, 20% | Slide 4. Trace a reviewed prescription into a five-field match, whole-pack price and ranked basket. Follow a signed shop reply through durable stock to a fresh quote. |
| Working solution, 20% | Slides 2–4. Follow a checked shelf row from its photograph to a second buyer. The film also shows editable prescription and voice input, offline search, positive and sold-out replies, holds, bills, batches, refills and a restock draft. |
| Innovation, 15% | Slide 3. Try a cheaper different strength, an ambiguous suffix, an extra fare, and a delivery that misses a refill deadline. Each changes the action a family can take. |
| Scalability and production, 15% | Slide 5. Follow pharmacy enrolment, source review and reliable operation into district expansion. The pilot measures which workload actually needs investment. |
| Responsible AI, 10% | Slides 6–7. Inspect a locally masked name and email, a preserved medicine strength, an unresolved handwritten line and a batch-specific historical bulletin. |

## What it takes to run in production

| Stage | Work and decision evidence |
| --- | --- |
| One catchment | Recruit opted-in pharmacies and a pharmacist reviewer. Verify every exposed formulation, pack size, price source and date. Obtain WhatsApp sender/template approval and complete a handset round trip. Observe a consented sample of pickups. Track completed fills, quoted versus paid, stale-stock trips, Hindi task completion and cost per filled prescription. |
| Reliable operation | Give each shop a scoped identity. Store stock revisions and consent. Expire photos, audit access, test deletion and restore a backup. Make stock writes idempotent. Start with a durable retry queue for failed notifications, bounded retries and an operator view of undelivered work. Monitor reply time, queue age, stock freshness, search p95 and model cost. |
| District expansion | Index formulation and geographic lookup, cache repeated public reads and keep private OCR jobs in bounded workers. Measure query plans and connection waits before introducing a pool. If stock, district reporting and alerting independently need history, add an outbox and a replayable stream. Rehearse recovery, measure consumer lag and compare the resulting cost per filled prescription before expanding. |

In a warmed local search run, 64 of 64 requests completed with eight concurrent requests, median 66 ms and p95 190 ms. A separate 16-client transaction probe used four distinct PostgreSQL backends. In the isolated Kafka experiment, each of two independent readers received four records and applied the three unique stock updates. Restarting and replaying one reader applied zero extra updates. These runs measure different things. Field response rate, external delivery latency, clinic coverage and care outcomes require participating pharmacies. [Pool experiment](pool/compose.yaml) · [Stock event experiment](events/probe.py) · [Kafka consumer groups](https://kafka.apache.org/41/getting-started/introduction/) · [Transactional outbox](https://debezium.io/documentation/reference/transformations/outbox-event-router.html)

The independent event experiment runs on loopback with temporary stock. Install its optional dependency in a development environment, start the disposable broker, and run the verifier from the repository root.

```powershell
python -m pip install -r docs/hackathon/submission/events/requirements.txt
docker compose -p dawaghar-stock-probe -f docs/hackathon/submission/events/compose.yaml up -d
python tests/verify_submission_events.py
docker compose -p dawaghar-stock-probe -f docs/hackathon/submission/events/compose.yaml down
```

## Film chapters

| Hinglish | English | Action |
| --- | --- | --- |
| 0:00 | 0:00 | Meera’s question |
| 0:12 | 0:13 | Read the prescription |
| 0:24 | 0:27 | Brand, salt and lowest confirmed price |
| 0:49 | 0:53 | Speak a medicine name |
| 1:02 | 1:09 | Unclear handwriting |
| 1:13 | 1:22 | Private text |
| 1:27 | 1:35 | Care and schemes |
| — | 1:50 | Check the primary health centre list |
| 1:42 | 1:56 | Confirm pharmacy stock |
| 1:55 | 2:10 | Total payable |
| 2:10 | 2:27 | Printable price sheet |
| 2:27 | 2:43 | Compare bottle sizes |
| 2:42 | 2:57 | Strip and bill checks |
| 2:57 | 3:14 | Batch quality alert |
| 3:08 | 3:25 | Current medicines |
| 3:20 | 3:37 | Refill deadline |
| 3:28 | 3:45 | Shelf count and district reports |
| — | 3:59 | From a shelf photo to a buyer’s phone |
| 3:41 | 4:11 | How a price is calculated |
| 3:54 | 4:25 | From pilot to production |
| 4:15 | 4:44 | Meera’s purchase |

## Dated evidence

- The dated PMBI data gives code 23, paracetamol 500 mg, ten tablets for ₹6.56. Fifteen tablets require two packs, ₹13.12. An unmatched line stays out of the comparable-price difference. The liquid example uses code 239, cetirizine 5 mg/5 mL, 60 mL for ₹13.41. Two bottles cost ₹26.82 and leave 20 mL on a confirmed 100 mL requirement. The ₹24 option is a fictional offer for a comparable 100 mL bottle. [PMBI product catalogue](https://janaushadhi.gov.in/product-portfolio/product-mrp-list)
- The separate synthetic receipt is dated 2 April 2026. NPPA S.O. 1575(E), row 573, sets a ₹0.93 unit ceiling for paracetamol 500 mg tablets effective 1 April. Twenty tablets cost ₹18.60 before the receipt’s illustrative 5% tax. The resulting comparison is ₹19.53, or ₹2.47 below ₹22 paid. The case covers this reviewed date and formulation. Other dates and strengths prompt further verification. [NPPA order](https://nppa.gov.in/storage/uploads/tender/0fd8be342c35d5a46a13b281cadc5e4f.pdf) · [Pharma Jan Samadhan](https://nppaipdms.gov.in/NPPA/PharmaJanSamadhan/complaintDtlTransList)
- The May 2025 CDSCO bulletin, item 56, identifies Karnataka Antibiotics & Pharmaceuticals Limited’s paracetamol 500 mg batch KA1334 as **Not of Standard Quality**, with “Description” as the test observation. The case checks a specific historical bulletin and can replay it against an opted-in local watch. [CDSCO alert, page 7](https://cdsco.gov.in/opencms/resources/UploadCDSCOWeb/2018/UploadAlertsFiles/NSQ%20ALERT%20MAY-2025.pdf#page=7)
- The cabinet compares confirmed ingredient lists and surfaces a pharmacist question about ibuprofen with warfarin. Programme information refers the citizen to source criteria. A health-history flag can prepare a question for professional review. [NHS warfarin guidance](https://www.nhs.uk/medicines/warfarin/) · [NPPA combination-formulation record](https://nppa.gov.in/storage/uploads/tender/597108c46b8f5f654e78e599459796f1.pdf) · [National Health Authority](https://nha.gov.in/PM-JAY)
- On 9 December the published handwriting challenge had 13 excerpts from four hospitals. Windows matched 0/3 names, 0/4 strengths, 0/3 forms and all fields on 0/5 scorable crops. The documented Gemini run matched 2/3 names, 1/4 strengths, 1/3 forms and all fields on 1/5. On the separate two-line synthetic printed control, both readers scored 2/2 names, strengths and forms. [Handwriting evidence](../../HANDWRITING_INDIA.md) · [Recorded release checks](../../../tests/README.md)
- The historical Indian brand archive is derived from Shudhanshu Singh’s November 2022 formulary. The archive includes its attribution and CC BY-SA 4.0 licence. Search its unpacked HTML file offline, then confirm the exact printed pack and current availability. [Indian brand dataset](https://www.kaggle.com/datasets/shudhanshusingh/az-medicine-dataset-of-india) · [Repository source register](../../../data/SOURCES.md)

## Release checks

| Check | Observed on the submission files |
| --- | --- |
| `python tests/verify.py --papers .local/handwriting-papers` | 113 product tests, seven acceptance tests, 144/144 synthetic basket cases and 18 browser suites passed. The layout suite checked 120 bilingual views. Live PIB and cloud OCR were skipped in this run. Local handwriting recovered 0/3 annotated names, 0/4 strengths and 0/3 forms, including with contrast enhancement. |
| `node tests/browser/check-submission-case.mjs` | Both the extracted offline ZIP and the connected case passed with Hindi first at 390 px. The checks cover same-salt pricing, the stock ceiling, failed lookup, corrected voice input, the counter workflows and persisted watches and restocks. The Indian brand index also returned results offline. Set `DAWAGHAR_SUBMISSION_URL` to the local case URL to run both paths. |
| `python tests/verify_shelf_publication.py` | The pharmacist’s unchecked row stayed unpublished in a new database. After checking four strips of 15 at ₹36 each, the pharmacist published the observation. Both the existing buyer and another fresh mobile session received the offer for `in:33928` and could request a hold. |
| `python tests/verify_submission.py --ffmpeg PATH_TO_FFMPEG` | The final English film has 7,095 HD frames, 44 captions in each language and 21 chapters. The Hinglish cut has 6,441 frames, 41 captions per track and 19 chapters. Verification decodes every frame and the stereo performances. It checks the PowerPoints, PDFs, and whether a replacement voice preserves the original picture, subtitles and chapter times. |
| `python tests/verify_submission_events.py` | The two independent event readers and duplicate replay passed on a disposable Kafka broker. A failed outbox insert also preserved the last committed stock observation. |

The measured programme loudness was −16.4 LUFS on both films. True peak was −1.2 dBTP on English and −1.1 dBTP on Hinglish. The films use generated narration, the product’s Hindi sample and an original instrumental score. The optional [team recording guide](../voiceover/README.md) supplies separate timed scripts for both cuts.
