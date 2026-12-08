# DawaGhar at AI Kaushal

Team RAG follows Meera, a fictional Lucknow resident with two prescribed medicines and ₹60. A pharmacy’s reply changes which trip she can afford. The case uses public source records, local model runs and fictional shop inventory.

The submission files are the [4-minute 54-second film](DawaGhar-submission.mp4) and the [editable seven-slide PowerPoint](DawaGhar-submission.pptx). The [PDF](DawaGhar-submission.pdf) preserves the slide layout. A fully translated [Hindi PowerPoint](DawaGhar-Hindi.pptx) and [Hindi PDF](DawaGhar-Hindi.pdf) use the same seven slides. Both decks include presenter notes, calculations and sources.

The film opens with the bilingual soundtrack. Select **Hindi – full narration** in the player’s audio-track menu to hear all 18 chapters in Hindi. पूरी फ़िल्म हिन्दी में सुनने के लिए प्लेयर के ऑडियो मेन्यू में **Hindi** चुनें। Both languages appear on screen, and the file also contains two selectable caption tracks.

## Play the case

Open [the interactive case](DawaGhar-demo.html) from this folder, or extract the [portable demo kit](DawaGhar-demo-kit.zip) before opening its HTML file. Chrome and Edge support the offline brand download, printing, local storage and device speech used here. For a guided showing, choose a chapter at the bottom. **हिन्दी पहले** puts Hindi first. **Diagram / आरेख** plays the route, stock-event or connection-pool animation. **App screen / ऐप देखें** opens the relevant captured product screen.

The offline case replays the captured OCR, speech and PII outputs. Quantities, pack prices, receipt comparisons, trip fares, batch matches, refill deadlines and restock drafts update when their inputs change. The batch watch and restock draft persist on that device when browser storage is available. Only fictional selections are stored.

The [Hindi phone view](screens/case-hi-390.png) shows the pharmacy’s reply at a 390-pixel screen width.

To run the model and backend paths used in the film, start the following from the DawaGhar repository root and open [the local case](http://127.0.0.1:18864/case).

~~~powershell
.\.pilot\Scripts\python.exe docs/hackathon/submission/serve_demo.py
~~~

The server creates an isolated temporary database. The product’s OCR reads the synthetic prescription and bill. The team’s PII environment defaults to the sibling Desktop project named PII. Set the environment variable DAWAGHAR_PII_PROJECT if that installation lives elsewhere. Its integration directory and .venv-indic interpreter contain the team’s trained model. Whisper uses the installed local weights. The stock enquiry and signed WhatsApp-format reply run through the existing DawaGhar routes. The reply updates stock in the isolated database and the citizen reads back the new quote. The transport fixture uses no external handset. Offline replay remains available when a model is absent.

## What judges can inspect

| Criterion | Where to look | What the evidence supports |
| --- | --- | --- |
| Outcome against the use case · 20% | 1:16 to 1:51 · slide 2 | The first complete one-shop offer is ₹76. Another shop confirms both lines for ₹56. The ₹20 difference is 26.3% of the earlier one-shop quote. The feasible two-shop alternative is ₹48 plus ₹12 for the extra stop, so the confirmed one-stop trip saves ₹4 against that alternative. |
| Technical execution and architecture · 20% | 0:44, 3:40, 4:00 · slides 4 and 5 | Trace a synthetic prescription through local OCR, the team’s local MiniLM-L12 v5 PII model and human confirmation. Trace a signed shop reply through verification, durable stock and citizen readback. The application uses Redis/SSE for notifications. The film exercises a locally signed callback. |
| Working solution and completeness · 20% | 0:12 to 3:40 · slides 2 to 4 | Edit an OCR line, ask for a shop reply, change the fare, print the sheet, scan the sample bill, watch a batch, compare two refills and reload a saved restock draft. Separate case inputs can produce blocked, unknown or sold-out outcomes. |
| Innovation and differentiation · 15% | 1:51 to 3:40 · slide 3 | Whole packs, route costs and pickup deadlines change the decision. Try an extra-stop fare below ₹8 after confirmation. The two-stop trip becomes cheaper. Changing the liquid concentration or the receipt date blocks an unsupported comparison. |
| Scalability and path to production · 15% | 4:00 · slide 5 | An isolated PgBouncer probe completed 16/16 transactions on four distinct PostgreSQL backends. A separate recorded application run completed 64/64 warmed searches with eight concurrent requests, median 66 ms and p95 190 ms. A field pilot can measure reply latency, checkout price and fulfilled pickups. |
| Responsible AI implementation · 10% | 0:27 to 1:16 and 2:21 to 3:09 · slides 6 and 7 | A missing suffix stays unresolved. The PII model masks the name and email in extracted text while preserving 500 mg and 15 tablets. A 650 mg strip differs from the 500 mg prescription. An exact batch alert identifies its source and official classification. |

The organizer’s guide permits existing projects and restricts the submission to newly developed features. The existing finder and the team’s previously trained Indian PII model provide the foundation for the filmed integrations. The film identifies simulated pharmacy transport and uses dated records for official claims. Participant enrolment, external Meta delivery, mobile data coverage and patient outcomes require field measurement.

## Film chapters

| Time | Action |
| --- | --- |
| 0:00 | Meera asks whether ₹60 covers both medicines in one trip. |
| 0:12 | Local OCR reads a two-line synthetic prescription. The screen offers editable review. |
| 0:27 | The unclear suffix on a separate handwritten line triggers pharmacist or prescriber clarification. |
| 0:44 | The trained PII model masks two identifiers in local extracted text. |
| 1:00 | Add health history, current medicines and allergies to questions for a pharmacist. Explore care setting and scheme guidance. |
| 1:16 | A WhatsApp-format reply confirms the exact quantity and pack price through a signed local callback. |
| 1:32 | Follow the one-stop and split routes, request a pickup hold and see the counter’s acceptance. |
| 1:51 | Print a Hindi–English price sheet. Download the 253,973-record historical Indian brand index for offline lookup. |
| 2:08 | Compare complete bottles, leftovers and concentrations. |
| 2:21 | Check strip strength and scan a separate, dated sample bill. |
| 2:38 | Match a batch and manufacturer against a CDSCO notice. A saved watch responds when the case bulletin is loaded. |
| 2:53 | Check duplicate ingredients and a sourced interaction across prescription and over-the-counter medicines. |
| 3:09 | Compare pickup and delivery against the first refill deadline. |
| 3:23 | Check a shelf count and price, save a restock draft and inspect district reporting coverage. |
| 3:40 | Follow the discovery and stock-reply architecture. |
| 4:00 | Watch the sixteen-client pool test and inspect the separate application search result. |
| 4:16 | Configure Hindi recognition, correct the actual sample transcript, and replace the film narration. |
| 4:39 | Return to Meera’s answer and the team credits. |

## Recheck the figures

- The dated PMBI data gives code 23, paracetamol 500 mg, ten tablets for ₹6.56. Fifteen tablets require two packs, ₹13.12. An unmatched line stays out of the comparable-price difference. The liquid example uses code 239, cetirizine 5 mg/5 mL, 60 mL for ₹13.41. Two bottles cost ₹26.82 and leave 20 mL on a confirmed 100 mL requirement. The ₹24 option is a fictional offer for a comparable 100 mL bottle. [PMBI product catalogue](https://janaushadhi.gov.in/product-portfolio/product-mrp-list)
- The separate synthetic receipt is dated 2 April 2026. NPPA S.O. 1575(E), row 573, sets a ₹0.93 unit ceiling for paracetamol 500 mg tablets effective 1 April. Twenty tablets cost ₹18.60 before the receipt’s illustrative 5% tax. The resulting comparison is ₹19.53, or ₹2.47 below ₹22 paid. The case covers this reviewed date and formulation. Other dates and strengths prompt further verification. [NPPA order](https://nppa.gov.in/storage/uploads/tender/0fd8be342c35d5a46a13b281cadc5e4f.pdf) · [Pharma Jan Samadhan](https://nppaipdms.gov.in/NPPA/PharmaJanSamadhan/complaintDtlTransList)
- The May 2025 CDSCO bulletin, item 56, identifies Karnataka Antibiotics & Pharmaceuticals Limited’s paracetamol 500 mg batch KA1334 as **Not of Standard Quality**, with “Description” as the test observation. The case checks a specific historical bulletin and can replay it against an opted-in local watch. [CDSCO alert, page 7](https://cdsco.gov.in/opencms/resources/UploadCDSCOWeb/2018/UploadAlertsFiles/NSQ%20ALERT%20MAY-2025.pdf#page=7)
- The cabinet compares confirmed ingredient lists and surfaces a pharmacist question about ibuprofen with warfarin. Programme information refers the citizen to source criteria. A health-history flag can prepare a question for professional review. [NHS warfarin guidance](https://www.nhs.uk/medicines/warfarin/) · [NPPA combination-formulation record](https://nppa.gov.in/storage/uploads/tender/597108c46b8f5f654e78e599459796f1.pdf) · [National Health Authority](https://nha.gov.in/PM-JAY)
- On 9 December the published handwriting challenge had 13 excerpts from four hospitals. Windows matched 0/3 names, 0/4 strengths, 0/3 forms and all fields on 0/5 scorable crops. The documented Gemini run matched 2/3 names, 1/4 strengths, 1/3 forms and all fields on 1/5. On the separate two-line synthetic printed control, both readers scored 2/2 names, strengths and forms. [Handwriting evidence](../../HANDWRITING_INDIA.md) · [Recorded release checks](../../../tests/README.md)
- The historical Indian brand archive is derived from Shudhanshu Singh’s November 2022 formulary. The archive includes its attribution and CC BY-SA 4.0 licence. Search its unpacked HTML file offline, then confirm the exact printed pack and current availability. [Indian brand dataset](https://www.kaggle.com/datasets/shudhanshusingh/az-medicine-dataset-of-india) · [Repository source register](../../../data/SOURCES.md)

## Configure product voice

From the repository root run the following. Open the finder on localhost or HTTPS, choose Hindi and allow the microphone or upload a short clip. The transcript can be edited before selecting a pack. On the local filming machine the synthetic Hindi clip produced “पेरासिटामूल 500 मिली ग्राम”. The film shows the name being corrected. The Listen control uses a voice installed on the device.

~~~powershell
.\.pilot\Scripts\python.exe -m pip install -r requirements-voice.txt
.\.pilot\Scripts\python.exe tools/prepare_whisper.py
.\start.ps1
~~~

## Replace the film narration

Record one PCM WAV from the beginning of the film against the [English captions](DawaGhar-submission.en.srt) or [Hindi captions](DawaGhar-submission.hi.srt). The [narration script](narration.json) identifies which language is spoken for each cue. Preserve the timing of each cue and leave the opening and closing pauses in the recording. Export the full timeline, **4 minutes 53.71 seconds**.

Keep the film, [music bed](music-and-cues.m4a) and [dubbing script](voiceover.py) together. From that folder run the following with Python and FFmpeg installed. The script mixes the team’s voice with the music for the default soundtrack and copies the picture, the full Hindi alternate, the captions and the chapters to a new file. It accepts an explicit FFmpeg location with the --ffmpeg option.

~~~powershell
python voiceover.py team.wav DawaGhar-team.mp4
~~~

## Reproduce the pool measurement

From the repository root, run the commands below. The compose project uses an internal, temporary PostgreSQL database. The probe inserts one backend process ID per transaction, then counts the rows and distinct IDs. The recorded output was **16 rows, 4 distinct backend IDs, 0 failed transactions**. Application throughput and field load need their own workloads. [PgBouncer configuration](https://www.pgbouncer.org/config)

~~~powershell
$env:POOL_DEMO_PASSWORD = [Guid]::NewGuid().ToString('N')
docker compose -p dawaghar-film-pool -f docs/hackathon/submission/pool/compose.yaml run --build --rm measure
docker compose -p dawaghar-film-pool -f docs/hackathon/submission/pool/compose.yaml down
~~~

## Release verification on 9 December 2026

| Check | Command from the repository root | Recorded result |
| --- | --- | --- |
| Product regression | `python tests/verify.py --papers .local/handwriting-papers` | 113 product tests and 7 additional tests passed. All 144 synthetic basket comparisons and all 18 browser scripts passed, including 120 bilingual layout checks. This run used local OCR. External PIB and Gemini calls were skipped. |
| Offline and server case | Set `DAWAGHAR_SUBMISSION_URL` to `http://127.0.0.1:18864/case` and run `node tests/browser/check-submission-case.mjs` | Both versions exercised the positive and sold-out replies, the ₹56 basket, the editable prescription, PII masking, and the saved alert and reorder. The downloaded Indian brand index returned results with the browser offline. |
| Film, slides and dubbing | `python tests/verify_submission.py --ffmpeg PATH_TO_FFMPEG` | All 7,049 HD frames and both stereo soundtracks played to the end. Both embedded caption tracks matched all 37 cues. Each seven-slide deck, its speaker notes and its PDF passed. Replacing the default narration preserved the picture, full Hindi soundtrack, captions and 18 chapters. |

The media check uses PyAV, NumPy and PyMuPDF, available with the repository’s voice and test dependencies. The browser check accepts a Chromium path in `BROWSER_EXE`. The installed local reader recognized both printed medicine names, strengths and forms in the filmed control. The separate hospital handwriting results are reported above. External handset delivery, patient pickup and an enrolled pharmacy’s replenishment still need field observation.

## Production credits

The English narration uses an offline Piper Alba voice, trained with the University of Edinburgh’s Alba speech corpus. Hindi narration and the synthetic Hindi input use the installed Microsoft Kalpana voice. The score was synthesized for this film. Product screen captures come from DawaGhar’s web and Android interfaces. [Piper Alba model card](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_GB/alba/medium/MODEL_CARD) · [Alba corpus](https://datashare.ed.ac.uk/handle/10283/3270) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

The [opening](opening.webp) and [closing](closing.webp) are staged illustrations produced with the built-in image generator. The opening prompt described a documentary still of a woman in a rust sari holding a folded prescription at a Lucknow pharmacy, warm morning light, with the left of the frame reserved for titles. The closing prompt described a close view of a pharmacist placing two sealed cartons and a receipt into her cloth bag, matching the lighting and leaving space for titles. The people and packaging are fictional.
