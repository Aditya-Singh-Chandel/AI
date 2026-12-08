# Indian prescription handwriting in DawaGhar

On 7 December 2026 we exercised the running scanner with **13 published handwriting regions from four Indian hospitals**. Three had an explicit reference strength in the source publication. The Windows reader recovered **0 of those 3**. In one cloud run, Gemini recovered **1 of 3**. This challenge set was selected for difficulty and has no representative accuracy interpretation.

The 8 December release run used the expanded field annotations: five locally scorable crops and three cloud strength anchors. The local reader matched every annotated field on 0/5 and Gemini on 1/3. The historical strength-only run below uses its original denominator. [Current verification record](../tests/README.md#verification-record-8-december-2026)

On 9 December, the explicitly authorized full-corpus Gemini test sent all 13 published medication excerpts after visual inspection. It produced nine editable readings and matched every annotated field on one of the five scorable crops. Windows and Linux each matched all annotated fields on zero of five. [Field-by-field results and commands](../tests/README.md#verification-record-9-december-2026)

## Source selection

| Origin | Material used | Reference |
|---|---|---|
| KMC Speciality Hospital, Trichy, Tamil Nadu | Ten handwriting regions from pages 2–5, 7 and 8. The clinical author identifies three difficult strengths. We cropped the region in its published orientation. | [Chanthini Devi, Kauverian Medical Journal, 2025](https://www.kauverianjournal.com/index.php/research/article/download/147/145) |
| Government Medical College, Latur, Maharashtra | One medicine-line region from Figure 1, PDF page 1. The study describes collection at the hospital dispensary. | [Dharmadikari and colleagues, 2014](https://njppp.com/fulltext/28-1378291319.pdf) |
| District Headquarters Hospitals, Bhadrak and Kandhamal, Odisha | One handwriting region from each hospital. The captions identify the two slips on printed page 36, PDF page 62. These were assessed locally in the 7 and 8 December runs. | [Comptroller and Auditor General of India, Odisha health-services audit](https://cag.gov.in/uploads/download_audit_report/2024/PHIMS_consolidated-pdf_Print-067567e0a28f367.98104073.pdf#page=62) |

The local checks used the medication-area images. The 7 and 8 December Google checks used the three public Trichy strength excerpts after inspection and explicit approval. Whole prescription forms and provider credentials are excluded from the distributed materials. Synthetic labels remain the reproducible controls for known positive matches and the filmed role-play.

## What happened

| Check | Result |
|---|---|
| Windows OCR on the original 13 crops | Returned some draft text on 5 and reported no legible text on 8. |
| Optional contrast pass on the same 13 | Returned some draft text on 5. Neither local configuration recovered one of the three reference strengths. Contrast remains optional. |
| Gemini on the three reference crops | Returned a draft on all three. The reference **100 mcg** appeared. The other two reference strengths, **50 mg** and **0.25 mg**, were absent under the stated matching rule. |
| Real images through the citizen browser | All 13 were uploaded through the normal scanner. Zero product IDs or tablet counts were automatically selected. Zero basket additions occurred without review. |
| Independent browser workflow | A pharmacist in a second browser context could ask for prescriber clarification or return a supported presentation and count. The citizen had to accept a reviewed answer. A second check exercised a missing total, wrong unit, release marker and a dosing schedule with controlled input. |

The benchmark compares the exact numeric value and unit, accepts equivalent decimal notation and microgram symbols, and rejects the conflicting readings specifically described by the author. Only three regions have this field-level scoring key. Word accuracy, full-prescription accuracy and clinical correctness were not measured. One model run can vary on repetition. A verified reading of a number by itself cannot establish which medicine it belongs to.

## Use the workflow

1. Open the citizen finder and choose **Scan prescription**. For an uploaded photo, leave personal details outside the image. The default OCR runs on the DawaGhar server. A cloud request needs explicit opt-in for each image.
2. Under **Focus on a handwritten line**, move the upper and lower edges around one medicine line. The shaded band shows the selection. Increase contrast if the ink is faint. Confirm the original and any explicit dispensing quantity. A schedule such as `1-0-1 × 5 days` never supplies a tablet count.
3. A complete matching OCR draft from an upload requires a deliberate selection. Unresolved text stays visible. The user may correct a line, add a missed line or explicitly price only verified lines. A partial quote is labelled in the basket and in the result. The price catalogue supports six exact tablet presentations.
4. **Share selected area with demo pharmacist** sends only that band to the room’s operator. On the desk, choose the exact presentation and verified tablet count or **Ask for prescriber clarification**. The citizen can apply or dismiss the reply. Applying a reviewed quantity replaces any existing count for that same presentation.
5. The current server keeps a shared crop in expiring SQLite storage for up to 15 minutes and releases the image on reply or cancellation. Room tokens scope the workflow. The operator capability is required to view the crop and submit an answer. No actual pharmacy is contacted. The public finder also supports sending a cropped line to a specifically chosen participating pharmacy. Field rollout still needs professional identity verification and access auditing.

## Reproduce the evidence

Install the dependencies in `tests/requirements.txt` for release verification. Running `python tests/verify.py` tests the printed controls and fetches any missing published PDFs into the ignored `.local/handwriting-papers/` directory. To prepare an offline copy, use the filenames `trichy.pdf`, `latur.pdf` and `odisha-cag.pdf`. The checker compares their SHA-256 hashes before using fixed crop locations. It submits the medicine regions to the local OCR route in the original and contrast-enhanced modes. Both the citizen finder and the rehearsal scanner exercise the review step with these crops.

```powershell
# From the repo root, with the app running on the normal port.
python handwriting_check.py .local/handwriting-papers --save-crops .local/handwriting-crops
python handwriting_check.py .local/handwriting-papers --enhance
$env:DAWAGHAR_HANDWRITING_DIR = '.local/handwriting-crops'
npm.cmd run test:handwriting
```

Set `BROWSER_EXE` to an installed Chromium executable if needed. Omitting the crops directory runs the deterministic UI and pharmacist-handoff checks alone. With an authorized Google account and the server configured, passing `--cloud-anchors` to the Python checker explicitly sends only the three public Trichy reference crops. A source publisher can replace a PDF at the same address, so inspect any changed edition before updating its crop coordinates or fingerprint.

The first command writes the test crops to `.local/handwriting-crops/`. For a difficult example open `Trichy-55.png` in the scanner. For the return from pharmacist to citizen, use `web/sample-prescription.png` so both roles can independently check the intended line.
