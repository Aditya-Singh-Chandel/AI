# DawaGhar mobile medicine cabinet

## User-visible contract

An Android user can start in Hindi or English and keep a private medicine cabinet on their phone without an account. A record contains a chosen age band, the problem in the patient's words when supplied, a dated prescription, and explicitly confirmed medicine lines. The app can keep an optional image with the record. The user can find previous records, correct counts and delete a record and its image. Refill estimates use the stock count and consumption the user enters. They never infer a dose from age, symptoms or an OCR draft.

The medicine guide lets a user browse categories such as pain and fever medicines or antibiotics, choose a named medicine and an age band, and read matching source passages. Every passage and comparison links to its government source. A similar name, ingredient or class is a reason to inspect the difference, and cannot itself authorize substitution. An uncovered medicine or age group gets an explicit empty result.

On a connected device the user can send a chosen image to the configured DawaGhar server for local OCR, or explicitly send it onward to Gemini. The review screen shows medicine candidates, keeps each editable, and requires confirmation before saving. The app accepts an HTTPS service origin and supports emulator or USB loopback for local development. Changing the service address does not transfer a record. The directory and stock workflow displays partner-reported evidence.

Offline records stay in app-private storage encrypted with an Android Keystore key. The application bundles its reference guide. Network failures preserve the draft and permit manual entry. The companion browser views use the existing personal account and keep each owner's records and retrieval results private.

Verification uses synthetic prescriptions and refill counts. The Android installer is signed for local evaluation. The distribution signing key and the production service address belong to the deploying organization.

## Install and connect

The downloadable [APK](../web/downloads/DawaGhar.apk) runs on Android 8 or newer. On a handset, open the file and approve installation through Android's installer. An administrator can also run `adb install -r web/downloads/DawaGhar.apk`. Open DawaGhar and choose Hindi or English on the home screen. The Android application runs native screens. Its source is in [mobile](../mobile).

Choose **Read on this phone (offline)** to recognize printed medicine lines using the bundled English and Hindi models. **Send to my server** uses the configured installation's OCR engine. **Send this photo to Gemini** explicitly authorizes that installation to use Gemini. Each method offers medicine lines for review before they can enter a record. [On-device reading](DEVICE_OCR.md)

Enter the base HTTPS URL of the deployed FastAPI service in **Server settings**. Leave it empty for offline use. To use the development server on a USB-connected phone, run `adb reverse tcp:8766 tcp:8766` then enter `http://127.0.0.1:8766` in the app. The standard Android emulator can reach a server on its host at `http://10.0.2.2:8766`.

The phone cabinet has its own device-bound encryption key. A reinstall clears local records. The web account uses a separate store. A deploying organization should protect its server volume and backups and retain custody of its distribution signing key. Connecting a phone to the server enables public lookups and photo reading. It does not synchronize the phone's cabinet.

Voice search asks Android's installed recognizer for Hindi or English and requests offline recognition when available. Users can type the medicine name on devices without speech support. The medicine guide can read its source passages aloud using an installed local voice for the selected language.

## Show the citizen journey

1. Open **Add a prescription**. Choose the [synthetic two-medicine photo](../samples/synthetic-multi-prescription.png). Read it, select the medicine lines that match the original and edit any uncertain strength. Add an optional problem, an age range and the prescription date.
2. Enter a stock count and the usage already prescribed. For a synthetic refill example, 18 tablets counted today and a recorded use of two tablets per day display nine complete days. Update the count after a refill.
3. Open **My prescriptions and refills**, search for the saved medicine or problem, and filter by the recorded age range. The device ranks medicine lines against private embeddings inside the encrypted record.
4. Open **Medicine uses and differences**. Compare the sourced distinction between amoxicillin and co-amoxiclav, then open the publisher. An uncovered question displays the absence of a matching passage. The guide contains ten reviewed entries across five sections.
5. In **Find a pharmacy**, choose each exact pack and enter the quantity and a UP PIN. The offline directory provides addresses, business contacts when listed, and approximate straight-line distances from the PIN centroid. With the service connected, reported stock and pack prices appear for each medicine. A fully covered basket can show pickup stops, inter-shop distances and the total medicine cost. Where partners have supplied no inventory, the app shows that gap.

## Build

Run `.\mobile\build.ps1` from Windows PowerShell with Docker Desktop using Linux containers. The build uses Android SDK 35 and writes the signed APK to `web/downloads/DawaGhar.apk`. It creates a local evaluation key under the ignored `.local/android-signing` directory on first use. Preserve that key to upgrade evaluation installs without deleting phone records. Use the organization's release signing setup for store distribution.

To sign a distribution APK, supply `-ReleaseKeystore`, `-Alias` and `-StorePasswordFile` to the build script. Set `-KeyPasswordFile` if the key password differs. These files mount read-only for signing. The signing tool reads the passwords from files. Use `-OutputDirectory` to write a separate release artifact. A handset already running the evaluation build requires the matching certificate for an in-place update.

The first build downloads checksum-pinned Tesseract libraries and trained data to the ignored `.local/android-public-assets` cache. Later builds verify and reuse the cached bytes. The final APK contains the reader, its language models, the reference data and the upstream notices. The installed device can read a printed photo in airplane mode. [Native Hindi guide](screenshots/android-guide-hi.png)

## Measured on 8 December 2026

| Check | Outcome |
|---|---|
| Public coverage in the Android package | 2,453 PMBI packs, 4,585 listed UP Kendras, 1,644 PINs and ten reviewed clinical guides. Stock comes from participating pharmacies. |
| Native medicine cabinet | On an Android 30 emulator, two confirmed medicines survived a restart. Editing a synthetic count from 14 to 6 at a recorded use of two per day changed the estimate from seven to three full days. Deleting a record removed it from subsequent recall. |
| Native pharmacy comparison | In airplane mode the app found listed Lucknow centres. With the service connected, two isolated test pharmacies supplied different medicines at ₹5 and ₹6. The Android workflow showed each shop and the ₹11 basket with an inter-shop distance. These were synthetic stock observations. |
| Web and backend | The trusted baseline passed 46 backend tests, 144 quote comparisons, 15 scale checks and 120 bilingual layout checks. Account and attachment isolation, explicit review, source retrieval and mobile download have separate regression coverage. |
| Supply and persistence | Five HTTP acceptance checks passed on Windows and five in the Linux deployment. A saved private record and its attachment survived container replacement. Public search populated Redis. Private recall left its key count unchanged. |
| Printed server OCR | Windows OCR and live Gemini each recovered both names, strengths and forms from one synthetic two-medicine prescription and excluded the identifying and clinical header text. |
| Android server reading | Through Android’s system file picker, the app sent a synthetic label to the isolated DawaGhar service. It returned the correct name, 500 mg strength and tablet form. The candidate remained unchecked until the user accepted it. |
| Printed phone OCR | With Wi-Fi and mobile data disabled, the native reader recovered two of two English names, strengths and dosage forms, including the SR marker. A separately rendered Hindi line retained its name, strength in Devanagari numerals and unit. A photo containing only clinic or patient details produced no medicine candidate. Repeating a scan preserved the confirmed rows without adding duplicates. |
| Published handwriting | On 13 published prescription crops, Windows produced zero draft medicines and Linux produced one. Both recovered zero of three annotated names, zero of four strengths, zero of three forms and zero of five complete annotated crops. A separate live Gemini handwriting run stopped with HTTP 503 before a per-field score was available. |

The handset voice engine, physical pickup, field time savings, production HTTPS and live pharmacy participation require deployment-site verification. [Native test instructions](../tests/android/README.md) · [Published handwriting evaluation](HANDWRITING_INDIA.md)

The downloadable Android 1.2 evaluation APK is 16,173,969 bytes. Its SHA-256 is `7b72d66f5c4e41532fb0b90ab2270de8f17c0338128cb33cd7ed0228ebce05f9`. It uses the same evaluation certificate as version 1.0. On the stock screen choose tablets, capsules or whole packs, optionally include exact generic matches, enter the PIN and set your fare per kilometre. The app shows the lowest reported Jan Aushadhi price, catalogue estimates at public centres, and medicine and return travel costs. Without a server, the saved PMBI catalogue, PIN locations and centre directory still give a medicine subtotal and an estimated return trip for the selected packs. Reports distinguish confirmed quantities awaiting a price, declined quantities, sold-out stock and unknown availability. Replacing a photo clears its attachment consent and blocks saving while the replacement opens.
