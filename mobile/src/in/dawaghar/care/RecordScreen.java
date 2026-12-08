package in.dawaghar.care;

import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.text.InputType;
import android.util.Base64;
import android.view.View;
import android.widget.*;

import org.json.*;

import java.time.LocalDate;
import java.util.*;

final class RecordScreen {
    private final CareActivity a;
    private final List<Line> lines = new ArrayList<>();
    private EditText date, problem;
    private Spinner age;
    private CheckBox keep;
    private LinearLayout rows, photoPanel;
    private String recordId;
    private byte[] image;
    private int photoVersion;
    private boolean preparingPhoto;
    private DeviceReader deviceReader;
    private boolean saving;
    private final String[] units = {"tablet", "capsule", "ml", "unit", "pack"};

    private String t(String en, String hi) {
        return a.t(en, hi);
    }

    RecordScreen(CareActivity activity) {
        a = activity;
    }

    private static String value(EditText field) {
        return field.getText().toString().trim();
    }

    private static JSONObject make(String... fields) {
        JSONObject o = new JSONObject();
        try {
            for (int i = 0; i < fields.length; i += 2) o.put(fields[i], fields[i + 1]);
        } catch (JSONException e) {
            throw new IllegalArgumentException(e);
        }
        return o;
    }

    private void storeError() {
        a.toast(
                t(
                        "Could not open the private record on this device.",
                        "इस फ़ोन पर निजी रिकॉर्ड नहीं खुला।"));
    }

    void list() {
        a.frame("records", t("Prescriptions and refills", "पर्चे और रीफ़िल"));
        a.button(a.content, t("Add a prescription", "पर्चा जोड़ें"), () -> edit(null));
        EditText query =
                a.input(
                        a.content,
                        t("Find a medicine or recorded problem", "दवा या दर्ज समस्या खोजें"),
                        "",
                        180,
                        1);
        Spinner band = a.ages(a.content, "unknown");
        LinearLayout result = new LinearLayout(a);
        result.setOrientation(1);
        List<JSONObject> records = new ArrayList<>();
        Runnable filter =
                () -> {
                    result.removeAllViews();
                    String q = value(query), ageId = a.ageId(band);
                    JSONObject lookup = q.isEmpty() ? null : a.guide.embed(q);
                    Map<JSONObject, Double> scores = new HashMap<>();
                    List<JSONObject> matches = new ArrayList<>();
                    for (JSONObject r : records) {
                        if (!ageId.equals("unknown") && !ageId.equals(r.optString("age"))) continue;
                        double best = 0;
                        for (JSONObject m : Guide.rows(r.optJSONArray("medicines"))) {
                            best =
                                    Math.max(
                                            best,
                                            lookup == null
                                                    ? 1
                                                    : a.guide.recall(
                                                            lookup, m, r.optString("problem")));
                        }
                        if (best >= 0.13) {
                            scores.put(r, best);
                            matches.add(r);
                        }
                    }
                    matches.sort((x, y) -> Double.compare(scores.get(y), scores.get(x)));
                    if (matches.isEmpty())
                        a.text(
                                result,
                                t(
                                        "No matching saved prescriptions.",
                                        "कोई सहेजा हुआ पर्चा नहीं मिला।"),
                                16,
                                false);
                    for (JSONObject r : matches) {
                        List<String> names = new ArrayList<>();
                        for (JSONObject m : Guide.rows(r.optJSONArray("medicines")))
                            names.add(m.optString("name"));
                        a.button(
                                result,
                                r.optString("date")
                                        + " · "
                                        + android.text.TextUtils.join(", ", names),
                                () -> open(r.optString("id")));
                    }
                };
        a.button(a.content, t("Find records", "रिकॉर्ड खोजें"), filter);
        a.content.addView(result);
        a.task(
                () -> a.cabinet.list(),
                data -> {
                    records.addAll(data);
                    filter.run();
                },
                e -> storeError());
    }

    void open(String id) {
        a.task(() -> a.cabinet.get(id), this::detail, e -> storeError());
    }

    private String unitName(String id) {
        switch (id) {
            case "tablet":
                return t("tablets", "गोलियाँ");
            case "capsule":
                return t("capsules", "कैप्सूल");
            case "ml":
                return t("mL", "मिलीलीटर");
            case "pack":
                return t("packs", "पैक");
            default:
                return t("units", "इकाइयाँ");
        }
    }

    private void detail(JSONObject r) {
        a.frame("record", r.optString("date"));
        a.message(Guide.label(a.guide.age(r.optString("age")), "label", a.hi));
        if (!r.optString("problem").isEmpty()) a.message(r.optString("problem"));
        for (JSONObject m : Guide.rows(r.optJSONArray("medicines"))) {
            a.text(a.content, m.optString("name"), 20, true);
            if (!m.isNull("stock"))
                a.message(
                        t("Counted on ", "गिनती की तारीख ")
                                + m.optString("counted")
                                + " · "
                                + m.optString("stock")
                                + " "
                                + unitName(m.optString("unit")));
            if (!m.isNull("daily") && !m.isNull("stock")) {
                long days =
                        Cabinet.remainingDays(
                                m.optDouble("stock"),
                                m.optDouble("daily"),
                                m.optString("counted"),
                                LocalDate.now());
                a.message(t("Estimated complete days left: ", "अनुमानित पूरे दिन शेष: ") + days);
            }
        }
        a.button(
                a.content,
                t("Find pharmacies for these medicines", "इन दवाओं के लिए दुकानें खोजें"),
                () -> {
                    List<String> names = new ArrayList<>();
                    for (JSONObject m : Guide.rows(r.optJSONArray("medicines")))
                        names.add(m.optString("name"));
                    a.stock.start(names);
                });
        if (r.has("image"))
            a.button(
                    a.content,
                    t("View stored prescription photo", "सहेजे पर्चे की फोटो देखें"),
                    () -> preview(Base64.decode(r.optString("image"), Base64.DEFAULT)));
        a.button(
                a.content,
                t("Edit prescription or update stock", "पर्चा संपादित करें या स्टॉक बदलें"),
                () -> edit(r));
        a.button(
                a.content,
                t("Delete record", "रिकॉर्ड हटाएँ"),
                () ->
                        new AlertDialog.Builder(a)
                                .setMessage(
                                        t(
                                                "Delete this prescription and its saved photo?",
                                                "यह पर्चा और इसकी सहेजी हुई फोटो हटाएँ?"))
                                .setNegativeButton(t("Keep", "रखें"), null)
                                .setPositiveButton(
                                        t("Delete", "हटाएँ"),
                                        (d, w) ->
                                                a.task(
                                                        () -> {
                                                            a.cabinet.delete(r.getString("id"));
                                                            return true;
                                                        },
                                                        ok -> list(),
                                                        e -> storeError()))
                                .show());
    }

    void edit(JSONObject record) {
        saving = false;
        preparingPhoto = false;
        photoVersion++;
        lines.clear();
        recordId = record == null ? UUID.randomUUID().toString() : record.optString("id");
        image =
                record != null && record.has("image")
                        ? Base64.decode(record.optString("image"), Base64.DEFAULT)
                        : null;
        a.frame("edit", t("Prescription", "पर्चा"));
        date =
                a.input(
                        a.content,
                        t("Prescription date (YYYY-MM-DD)", "पर्चे की तारीख (YYYY-MM-DD)"),
                        record == null ? LocalDate.now().toString() : record.optString("date"),
                        10,
                        InputType.TYPE_CLASS_DATETIME);
        age = a.ages(a.content, record == null ? "unknown" : record.optString("age"));
        problem =
                a.input(
                        a.content,
                        t(
                                "Problem in your own words (optional)",
                                "अपनी भाषा में समस्या (वैकल्पिक)"),
                        record == null ? "" : record.optString("problem"),
                        500,
                        1);
        a.button(
                a.content,
                t("Choose a prescription photo", "पर्चे की फोटो चुनें"),
                () -> {
                    if (saving) return;
                    Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    pick.addCategory(Intent.CATEGORY_OPENABLE);
                    pick.setType("image/*");
                    try {
                        a.startActivityForResult(pick, 12);
                    } catch (android.content.ActivityNotFoundException e) {
                        a.toast(
                                t(
                                        "No photo picker available.",
                                        "फोटो चुनने की सुविधा उपलब्ध नहीं है।"));
                    }
                });
        photoPanel = new LinearLayout(a);
        photoPanel.setOrientation(1);
        a.content.addView(photoPanel);
        photoControls(image != null);
        rows = new LinearLayout(a);
        rows.setOrientation(1);
        a.content.addView(rows);
        if (record != null)
            for (JSONObject m : Guide.rows(record.optJSONArray("medicines"))) line(m);
        if (lines.isEmpty()) line(new JSONObject());
        a.button(
                a.content,
                t("Add another medicine", "एक और दवा जोड़ें"),
                () -> line(new JSONObject()));
        a.button(
                a.content,
                t("Confirm and save on this phone", "पुष्टि कर इस फ़ोन पर सहेजें"),
                this::save);
    }

    void leave() {
        if (saving) return;
        new AlertDialog.Builder(a)
                .setMessage(
                        t("Leave this unsaved prescription?", "बिना सहेजे इस पर्चे से बाहर जाएँ?"))
                .setNegativeButton(t("Keep editing", "संपादन जारी रखें"), null)
                .setPositiveButton(
                        t("Leave", "बाहर जाएँ"),
                        (d, w) -> {
                            image = null;
                            lines.clear();
                            list();
                        })
                .show();
    }

    private void preview(byte[] bytes) {
        Bitmap b = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
        if (b == null) {
            storeError();
            return;
        }
        ImageView view = new ImageView(a);
        view.setImageBitmap(b);
        view.setAdjustViewBounds(true);
        view.setPadding(8, 8, 8, 8);
        AlertDialog modal =
                new AlertDialog.Builder(a)
                        .setView(view)
                        .setPositiveButton(t("Close", "बंद करें"), null)
                        .create();
        modal.setOnDismissListener(
                d -> {
                    view.setImageDrawable(null);
                    b.recycle();
                });
        modal.show();
    }

    void choosePhoto(Uri uri) {
        if (saving || !"edit".equals(a.page)) return;
        int version = ++photoVersion;
        boolean retain = keep != null && keep.isChecked();
        keep = null;
        preparingPhoto = true;
        photoPanel.removeAllViews();
        a.text(photoPanel, t("Opening the chosen photo…", "चुनी हुई फोटो खोल रहे हैं…"), 16, false);
        a.task(
                () -> Network.photo(a.getContentResolver(), uri),
                bytes -> {
                    if (version == photoVersion) {
                        image = bytes;
                        preparingPhoto = false;
                        photoControls(false);
                    }
                },
                e -> {
                    if (version == photoVersion) {
                        preparingPhoto = false;
                        photoControls(retain);
                        a.toast(
                                t(
                                        "Could not read that photo. Choose a clear JPEG or PNG.",
                                        "फोटो नहीं पढ़ सके। साफ़ JPEG या PNG चुनें।"));
                    }
                });
    }

    private void photoControls(boolean retain) {
        photoPanel.removeAllViews();
        keep = null;
        if (image == null) return;
        a.button(photoPanel, t("View chosen photo", "चुनी फोटो देखें"), () -> preview(image));
        keep = new CheckBox(a);
        keep.setText(
                t(
                        "Keep this photo inside my encrypted record",
                        "यह फोटो मेरे एन्क्रिप्टेड रिकॉर्ड में सहेजें"));
        keep.setChecked(retain);
        photoPanel.addView(keep);
        a.button(
                photoPanel,
                t("Read on this phone (offline)", "इसी फ़ोन पर पढ़ें (ऑफ़लाइन)"),
                () -> scan(true, false));
        if (a.origin.isEmpty()) {
            a.button(
                    photoPanel,
                    t(
                            "Set a server address for photo reading",
                            "फोटो पढ़ने के लिए सर्वर पता जोड़ें"),
                    () -> a.setServer(() -> photoControls(keep.isChecked())));
        } else {
            a.text(
                    photoPanel,
                    t(
                            "Only the chosen photo is sent. Crop out personal details before"
                                + " choosing it.",
                            "केवल चुनी फोटो भेजी जाती है। फोटो चुनने से पहले निजी जानकारी वाला"
                                + " हिस्सा काटें।"),
                    15,
                    false);
            a.button(
                    photoPanel,
                    t("Send to my server for local OCR", "स्थानीय OCR के लिए अपने सर्वर को भेजें"),
                    () -> scan(false, false));
            a.button(
                    photoPanel,
                    t("Send this photo to Gemini", "यह फोटो Gemini को भेजें"),
                    () -> scan(false, true));
        }
        a.button(
                photoPanel,
                t("Remove photo", "फोटो हटाएँ"),
                () -> {
                    if (saving) return;
                    photoVersion++;
                    image = null;
                    photoControls(false);
                });
    }

    private void scan(boolean device, boolean cloud) {
        if (saving || preparingPhoto || image == null) return;
        byte[] selected = image;
        String server = a.origin;
        int version = ++photoVersion;
        photoPanel.removeAllViews();
        a.text(photoPanel, t("Reading medicine names…", "दवाओं के नाम पढ़ रहे हैं…"), 16, false);
        boolean retain = keep != null && keep.isChecked();
        a.task(
                () -> {
                    if (device) {
                        if (deviceReader == null) deviceReader = new DeviceReader(a, a.guide);
                        return deviceReader.read(a, selected);
                    }
                    JSONObject response =
                            (JSONObject)
                                    Network.request(
                                            server,
                                            "/api/read-label?enhance=true&cloud=" + cloud,
                                            selected,
                                            "image/jpeg");
                    List<JSONObject> found = Guide.rows(response.optJSONArray("lines"));
                    List<String> labels = new ArrayList<>();
                    for (JSONObject entry : found) {
                        String name = entry.optString("text").trim();
                        if (!name.isEmpty()) labels.add(name);
                    }
                    return labels;
                },
                labels -> {
                    if (image != selected || photoVersion != version) return;
                    photoControls(retain);
                    if (labels.isEmpty()) {
                        a.text(
                                photoPanel,
                                t(
                                        "No medicine identified. Enter the name from your"
                                            + " prescription.",
                                        "दवा नहीं पहचानी। पर्चे से नाम दर्ज करें।"),
                                16,
                                false);
                        return;
                    }
                    Set<String> existing = new HashSet<>();
                    for (Line row : lines) existing.add(value(row.name).toLowerCase(Locale.ROOT));
                    labels.removeIf(name -> !existing.add(name.toLowerCase(Locale.ROOT)));
                    if (labels.isEmpty()) {
                        a.text(
                                photoPanel,
                                t(
                                        "These medicine lines are already in your prescription.",
                                        "ये दवाएँ आपके पर्चे में पहले से हैं।"),
                                16,
                                false);
                        return;
                    }
                    String[] candidates = labels.toArray(new String[0]);
                    boolean[] chosen = new boolean[candidates.length];
                    new AlertDialog.Builder(a)
                            .setTitle(
                                    t(
                                            "Select medicine names you verified",
                                            "जाँचे हुए दवा नाम चुनें"))
                            .setMultiChoiceItems(
                                    candidates, chosen, (d, i, state) -> chosen[i] = state)
                            .setNegativeButton(t("Cancel", "रद्द करें"), null)
                            .setPositiveButton(
                                    t("Add selected", "चुनी दवाएँ जोड़ें"),
                                    (d, w) -> {
                                        if (image != selected
                                                || photoVersion != version
                                                || !"edit".equals(a.page)) return;
                                        for (int i = 0; i < candidates.length; i++)
                                            if (chosen[i]) {
                                                if (lines.size() == 1
                                                        && value(lines.get(0).name).isEmpty()) {
                                                    lines.get(0).name.setText(candidates[i]);
                                                } else line(make("name", candidates[i]));
                                            }
                                    })
                            .show();
                },
                e -> {
                    if (image == selected && photoVersion == version) {
                        photoControls(retain);
                        if (device)
                            a.toast(
                                    t(
                                            "Could not read this photo on the phone. Enter the"
                                                + " printed medicine name.",
                                            "फ़ोन पर यह फोटो पढ़ी नहीं जा सकी। दवा का छपा नाम दर्ज"
                                                + " करें।"));
                        else if (e instanceof Network.ServiceError
                                && ((Network.ServiceError) e).status == 422)
                            a.text(
                                    photoPanel,
                                    t(
                                            "No readable medicine line. Crop one line or enter the"
                                                + " printed name.",
                                            "दवा की पंक्ति पढ़ी नहीं जा सकी। एक पंक्ति काटकर चुनें"
                                                + " या छपा नाम दर्ज करें।"),
                                    16,
                                    false);
                        else a.toast(a.error(e));
                    }
                });
    }

    private class Line {
        LinearLayout box;
        EditText name, stock, daily, counted;
        Spinner unit;
    }

    private void line(JSONObject m) {
        if (lines.size() >= 32) {
            a.toast(t("Maximum 32 lines per prescription.", "एक पर्चे में अधिकतम 32 पंक्तियाँ।"));
            return;
        }
        Line l = new Line();
        lines.add(l);
        l.box = new LinearLayout(a);
        l.box.setOrientation(1);
        rows.addView(l.box);
        l.name =
                a.input(
                        l.box,
                        t("Medicine name, strength and form", "दवा का नाम, शक्ति और रूप"),
                        m.optString("name"),
                        180,
                        1);
        LinearLayout amounts = new LinearLayout(a);
        amounts.setOrientation(1);
        a.button(
                l.box,
                t("Refill stock (optional)", "रीफ़िल स्टॉक (वैकल्पिक)"),
                () ->
                        amounts.setVisibility(
                                amounts.getVisibility() == View.VISIBLE
                                        ? View.GONE
                                        : View.VISIBLE));
        l.box.addView(amounts);
        amounts.setVisibility(m.has("stock") ? View.VISIBLE : View.GONE);
        List<String> labels = new ArrayList<>();
        for (String id : units) labels.add(unitName(id));
        l.unit =
                a.choose(
                        amounts,
                        t("Count in", "गिनती की इकाई"),
                        labels,
                        Arrays.asList(units).indexOf(m.optString("unit", "tablet")));
        int number = InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_FLAG_DECIMAL;
        l.stock =
                a.input(
                        amounts,
                        t("Amount counted", "गिनी हुई मात्रा"),
                        m.optString("stock"),
                        12,
                        number);
        l.daily =
                a.input(
                        amounts,
                        t(
                                "Amount used per day, as prescribed",
                                "पर्चे के अनुसार रोज़ इस्तेमाल की मात्रा"),
                        m.optString("daily"),
                        12,
                        number);
        l.counted =
                a.input(
                        amounts,
                        t("Stock count date (YYYY-MM-DD)", "स्टॉक गिनने की तारीख (YYYY-MM-DD)"),
                        m.optString("counted", LocalDate.now().toString()),
                        10,
                        InputType.TYPE_CLASS_DATETIME);
        a.button(
                l.box,
                t("Remove medicine", "दवा हटाएँ"),
                () -> {
                    lines.remove(l);
                    rows.removeView(l.box);
                });
    }

    private LocalDate checkedDate(EditText field) {
        try {
            LocalDate d = LocalDate.parse(value(field));
            if (d.isAfter(LocalDate.now()) || d.getYear() < 1900)
                throw new IllegalArgumentException();
            return d;
        } catch (Exception e) {
            field.setError(t("Use a valid date up to today.", "आज तक की मान्य तारीख लिखें।"));
            return null;
        }
    }

    private Double number(EditText field, boolean positive) {
        try {
            double n = Double.parseDouble(value(field));
            if (!Double.isFinite(n) || n < 0 || (positive && n == 0) || n > 1000000)
                throw new NumberFormatException();
            return n;
        } catch (NumberFormatException e) {
            field.setError(t("Enter a valid amount.", "मान्य मात्रा लिखें।"));
            return null;
        }
    }

    private void save() {
        if (saving) return;
        if (preparingPhoto) {
            a.toast(t("Preparing the photo. Please wait.", "फोटो तैयार हो रही है। कृपया प्रतीक्षा करें।"));
            return;
        }
        LocalDate day = checkedDate(date);
        if (day == null) return;
        JSONObject record =
                make(
                        "id",
                        recordId,
                        "date",
                        day.toString(),
                        "problem",
                        value(problem),
                        "age",
                        a.ageId(age));
        try {
            JSONArray meds = new JSONArray();
            for (Line l : lines) {
                String name = value(l.name);
                if (name.isEmpty()) {
                    l.name.setError(
                            t(
                                    "Confirm the medicine name or remove this line.",
                                    "दवा का नाम लिखें या पंक्ति हटाएँ।"));
                    return;
                }
                JSONObject m = make("name", name);
                m.put("embedding", a.guide.embed(name + " " + value(problem)));
                if (!value(l.stock).isEmpty() || !value(l.daily).isEmpty()) {
                    Double n = number(l.stock, false);
                    LocalDate count = checkedDate(l.counted);
                    if (n == null || count == null) return;
                    m.put("stock", n)
                            .put("counted", count.toString())
                            .put("unit", units[l.unit.getSelectedItemPosition()]);
                    if (!value(l.daily).isEmpty()) {
                        Double daily = number(l.daily, true);
                        if (daily == null) return;
                        m.put("daily", daily);
                    }
                }
                meds.put(m);
            }
            if (meds.length() == 0) {
                a.toast(t("Add at least one confirmed medicine.", "कम से कम एक जाँची दवा जोड़ें।"));
                return;
            }
            record.put("medicines", meds);
            if (image != null && keep != null && keep.isChecked())
                record.put("image", Base64.encodeToString(image, Base64.NO_WRAP));
            saving = true;
            photoVersion++;
            a.task(
                    () -> {
                        a.cabinet.put(record);
                        return true;
                    },
                    ok -> {
                        saving = false;
                        image = null;
                        lines.clear();
                        detail(record);
                    },
                    e -> {
                        saving = false;
                        photoControls(keep != null && keep.isChecked());
                        storeError();
                    });
        } catch (JSONException e) {
            storeError();
        }
    }
}
