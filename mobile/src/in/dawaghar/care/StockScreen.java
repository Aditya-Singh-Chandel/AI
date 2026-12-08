package in.dawaghar.care;

import android.content.Intent;
import android.net.Uri;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.widget.*;

import org.json.*;

import java.util.*;

final class StockScreen {
    private final CareActivity a;
    private List<JSONObject> packs, centres;
    private JSONObject pins;
    private final List<JSONObject> selected = new ArrayList<>();
    private final Map<String, String> quantities = new HashMap<>();
    private LinearLayout choices, basket, results, pending;
    private EditText term, pin;
    private int lookupVersion, searchVersion;

    private String t(String en, String hi) {
        return a.t(en, hi);
    }

    StockScreen(CareActivity activity) {
        a = activity;
    }

    void start() {
        start(Collections.emptyList());
    }

    void start(List<String> names) {
        selected.clear();
        quantities.clear();
        lookupVersion++;
        a.frame("stock", t("Find a pharmacy", "दवा की दुकान खोजें"));
        a.message(
                t(
                        "Choose the strength and pack printed on your prescription. You can check"
                            + " several medicines together.",
                        "पर्चे से मिलती शक्ति और पैक चुनें। कई दवाएँ एक साथ जाँच सकते हैं।"));
        term =
                a.input(
                        a.content,
                        t("Medicine name, ingredient or pack code", "दवा का नाम, घटक या पैक कोड"),
                        names.isEmpty() ? "" : names.get(0),
                        180,
                        1);
        Button find =
                a.button(
                        a.content,
                        t("Find packs", "पैक खोजें"),
                        () -> query(term.getText().toString()));
        Button speak =
                a.button(
                        a.content,
                        t("Use device voice search", "फ़ोन की आवाज़ खोज इस्तेमाल करें"),
                        () ->
                                a.voice(
                                        spoken -> {
                                            term.setText(spoken);
                                            query(spoken);
                                        }));
        pending = panel();
        choices = panel();
        if (names.size() > 1) queue(names);
        basket = panel();
        pin =
                a.input(
                        a.content,
                        t("Uttar Pradesh PIN code", "उत्तर प्रदेश पिन कोड"),
                        "",
                        6,
                        InputType.TYPE_CLASS_NUMBER);
        Button check =
                a.button(
                        a.content,
                        t("Check centres and partner stock", "केंद्र और दुकानों का स्टॉक जाँचें"),
                        this::lookup);
        results = panel();
        onEdit(pin, this::invalidate);
        if (packs == null) {
            TextView loading =
                    a.text(
                            a.content,
                            t(
                                    "Opening the saved pharmacy directory…",
                                    "सहेजी हुई दवा केंद्र निर्देशिका खुल रही है…"),
                            16,
                            false);
            find.setEnabled(false);
            speak.setEnabled(false);
            check.setEnabled(false);
            a.task(
                    () ->
                            new Object[] {
                                Guide.rows(new JSONArray(Guide.asset(a, "pack-prices.json"))),
                                Guide.rows(new JSONArray(Guide.asset(a, "up-centres.json"))),
                                new JSONObject(Guide.asset(a, "up-pins.json"))
                            },
                    values -> {
                        packs = cast(values[0]);
                        centres = cast(values[1]);
                        pins = (JSONObject) values[2];
                        loading.setVisibility(android.view.View.GONE);
                        find.setEnabled(true);
                        speak.setEnabled(true);
                        check.setEnabled(true);
                        if (!names.isEmpty()) search(term.getText().toString());
                    },
                    e -> {
                        loading.setText(
                                t(
                                        "Cannot open the bundled directory.",
                                        "ऐप की निर्देशिका नहीं खुली।"));
                        a.button(a.content, t("Retry", "दोबारा खोलें"), () -> start(names));
                    });
        } else if (!names.isEmpty()) search(names.get(0));
    }

    @SuppressWarnings("unchecked")
    private static List<JSONObject> cast(Object value) {
        return (List<JSONObject>) value;
    }

    private LinearLayout panel() {
        LinearLayout p = new LinearLayout(a);
        p.setOrientation(1);
        a.content.addView(p);
        return p;
    }

    private String rupees(long paise) {
        return String.format(Locale.US, "₹%d.%02d", paise / 100, paise % 100);
    }

    private void query(String raw) {
        String[] parts =
                raw.split(
                        "(?iu)(?:[;।\\n"
                            + "]|(?<![\\p{Nd}]),|,(?![\\p{Nd}])|\\s+(?:next medicine|अगली"
                            + " दवा)\\s+)");
        List<String> names = new ArrayList<>();
        for (String part : parts) if (!part.trim().isEmpty()) names.add(part.trim());
        if (names.size() > 1) {
            queue(names);
            term.setText(names.get(0));
        }
        search(names.isEmpty() ? "" : names.get(0));
    }

    private void queue(List<String> names) {
        pending.removeAllViews();
        for (String name : names)
            a.button(
                    pending,
                    name,
                    () -> {
                        term.setText(name);
                        search(name);
                    });
    }

    private void onEdit(EditText field, Runnable changed) {
        field.addTextChangedListener(
                new TextWatcher() {
                    public void beforeTextChanged(
                            CharSequence text, int start, int count, int after) {}

                    public void onTextChanged(CharSequence text, int start, int before, int count) {
                        changed.run();
                    }

                    public void afterTextChanged(Editable value) {}
                });
    }

    private void search(String raw) {
        int version = ++searchVersion;
        choices.removeAllViews();
        if (packs == null) {
            a.text(choices, t("Loading catalogue…", "सूची खुल रही है…"), 15, false);
            return;
        }
        String q = raw.trim().toLowerCase(Locale.ROOT);
        if (q.isEmpty()) return;
        Map<String, String> aliases = new HashMap<>();
        for (JSONObject med : Guide.rows(a.guide.data.optJSONArray("medicines"))) {
            String en = Guide.label(med, "name", false).toLowerCase(Locale.ROOT);
            aliases.put(Guide.label(med, "name", true), en);
            JSONArray names = med.optJSONArray("aliases");
            if (names != null)
                for (int i = 0; i < names.length(); i++)
                    aliases.put(names.optString(i).toLowerCase(Locale.ROOT), en);
        }
        PackLookup matcher = new PackLookup(q, aliases);
        int found = 0;
        for (JSONObject item : packs) {
            if (!matcher.matches(item.optString("code"), item.optString("name"))) continue;
            if (found++ >= 20) continue;
            a.button(
                    choices,
                    item.optString("name")
                            + " · "
                            + item.optString("pack")
                            + " · PMBI MRP "
                            + rupees(item.optInt("mrp")),
                    () -> select(item));
        }
        if (found == 0)
            a.text(
                    choices,
                    t(
                            "No matching PMBI pack. Try the ingredient and strength or ask a"
                                + " pharmacist.",
                            "PMBI पैक नहीं मिला। घटक और शक्ति लिखें या फार्मासिस्ट से पूछें।"),
                    16,
                    false);
        if (found > 20)
            a.text(
                    choices,
                    t(
                            "More packs match. Add a strength or form to narrow the list.",
                            "और भी पैक हैं। शक्ति या रूप लिखकर सूची छोटी करें।"),
                    15,
                    false);
        if (!a.origin.isEmpty() && q.length() > 1)
            a.button(
                    choices,
                    t("Search Indian brand listings online", "भारतीय ब्रांड की सूची ऑनलाइन खोजें"),
                    () -> {
                        a.task(
                                () ->
                                        (JSONObject)
                                                Network.request(
                                                        a.origin,
                                                        "/citizen-api/references?q="
                                                                + java.net.URLEncoder.encode(
                                                                        q, "UTF-8"),
                                                        null,
                                                        null),
                                data -> {
                                    if (version != searchVersion
                                            || !term.getText()
                                                    .toString()
                                                    .trim()
                                                    .equalsIgnoreCase(raw.trim())) return;
                                    choices.removeAllViews();
                                    int count = 0;
                                    for (String group :
                                            new String[] {"matches", "name_only", "similar"}) {
                                        List<JSONObject> candidates = new ArrayList<>();
                                        for (JSONObject row : Guide.rows(data.optJSONArray(group)))
                                            if (row.optString("reference").startsWith("in:")
                                                    && !row.optBoolean("retired"))
                                                candidates.add(row);
                                        if (candidates.isEmpty()) continue;
                                        String heading =
                                                group.equals("matches")
                                                        ? t("Catalogue matches", "सूची में मिलान")
                                                        : group.equals("similar")
                                                                ? t(
                                                                        "Similar spelling · verify"
                                                                            + " the name",
                                                                        "मिलती वर्तनी · नाम जाँचें")
                                                                : t(
                                                                        "Name only · verify the"
                                                                            + " strength",
                                                                        "केवल नाम · शक्ति जाँचें");
                                        a.text(choices, heading, 18, true);
                                        for (JSONObject row : candidates) {
                                            count++;
                                            a.button(
                                                    choices,
                                                    row.optString("name")
                                                            + " · "
                                                            + row.optString("composition")
                                                            + " · "
                                                            + row.optString("pack"),
                                                    () -> select(row));
                                        }
                                    }
                                    if (count == 0)
                                        a.text(
                                                choices,
                                                t(
                                                        "No active Indian brand matches.",
                                                        "कोई सक्रिय भारतीय ब्रांड नहीं मिला।"),
                                                16,
                                                false);
                                },
                                e -> {
                                    if (version == searchVersion) a.toast(a.error(e));
                                });
                    });
    }

    private String key(JSONObject item) {
        return item.isNull("code") ? item.optString("reference") : item.optString("code");
    }

    private void select(JSONObject item) {
        for (JSONObject row : selected)
            if (key(item).equals(key(row))) {
                a.toast(t("Already selected.", "पहले से चुना गया है।"));
                return;
            }
        selected.add(item);
        searchVersion++;
        choices.removeAllViews();
        term.setText("");
        invalidate();
        drawBasket();
    }

    private void invalidate() {
        lookupVersion++;
        if (results != null) results.removeAllViews();
    }

    private void drawBasket() {
        basket.removeAllViews();
        for (JSONObject p : selected) {
            String code = key(p);
            EditText qty =
                    a.input(
                            basket,
                            p.optString("name") + " · " + t("packs to check", "जाँचने के पैक"),
                            quantities.getOrDefault(code, "1"),
                            5,
                            InputType.TYPE_CLASS_NUMBER);
            onEdit(
                    qty,
                    () -> {
                        quantities.put(code, qty.getText().toString());
                        invalidate();
                    });
            a.button(
                    basket,
                    t("Remove this pack", "यह पैक हटाएँ"),
                    () -> {
                        selected.remove(p);
                        quantities.remove(code);
                        invalidate();
                        drawBasket();
                    });
        }
    }

    private double km(JSONArray x, JSONArray y) {
        if (x == null || y == null || x.length() < 2 || y.length() < 2)
            return Double.POSITIVE_INFINITY;
        double lat = Math.toRadians(x.optDouble(0)), lon = Math.toRadians(x.optDouble(1));
        double dest = Math.toRadians(y.optDouble(0)), dLon = Math.toRadians(y.optDouble(1)) - lon;
        double h =
                Math.pow(Math.sin((dest - lat) / 2), 2)
                        + Math.cos(lat) * Math.cos(dest) * Math.pow(Math.sin(dLon / 2), 2);
        return 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
    }

    private void lookup() {
        String postal = pin.getText().toString();
        if (!postal.matches("[1-9][0-9]{5}")) {
            pin.setError(t("Enter six digits.", "छह अंक लिखें।"));
            return;
        }
        if (centres == null) {
            a.toast(t("The directory is loading.", "निर्देशिका लोड हो रही है।"));
            return;
        }
        invalidate();
        final int version = lookupVersion;
        JSONObject place = pins.optJSONObject(postal);
        JSONArray origin = place == null ? null : place.optJSONArray("point");
        List<JSONObject> near = new ArrayList<>();
        for (JSONObject c : centres)
            if (postal.equals(c.optString("pin"))
                    || (origin != null && c.optJSONArray("point") != null)) near.add(c);
        near.sort(
                Comparator.comparing((JSONObject c) -> !postal.equals(c.optString("pin")))
                        .thenComparingDouble(c -> km(origin, c.optJSONArray("point"))));
        a.text(results, t("Public Jan Aushadhi centres", "सार्वजनिक जन औषधि केंद्र"), 21, true);
        a.text(
                results,
                t(
                        "Directory listing. Call to confirm availability.",
                        "निर्देशिका की प्रविष्टि। उपलब्धता की पुष्टि फ़ोन पर करें।"),
                15,
                false);
        if (near.isEmpty())
            a.text(
                    results,
                    t(
                            "No centre or coordinates found for this PIN.",
                            "इस पिन के लिए केंद्र या स्थान नहीं मिला।"),
                    16,
                    false);
        for (JSONObject c : near.subList(0, Math.min(4, near.size()))) {
            double distance = km(origin, c.optJSONArray("point"));
            String desc =
                    c.optString("district")
                            + " · "
                            + c.optString("address")
                            + " · "
                            + c.optString("pin");
            if (Double.isFinite(distance))
                desc +=
                        " · "
                                + String.format(Locale.US, "%.1f km", distance)
                                + t(" from PIN centre", " पिन केंद्र से");
            a.text(results, desc, 16, false);
            String phone = c.isNull("phone") ? "" : c.optString("phone");
            if (!phone.isEmpty()) dial(phone);
        }
        if (selected.isEmpty()) return;
        LinearLayout reports = new LinearLayout(a);
        reports.setOrientation(LinearLayout.VERTICAL);
        results.addView(reports, 0);
        a.text(reports, t("Partner stock by medicine", "हर दवा की दुकान में उपलब्धता"), 21, true);
        if (a.origin.isEmpty()) {
            a.button(
                    reports,
                    t(
                            "Set a server address for live stock",
                            "दुकान के स्टॉक के लिए सर्वर पता जोड़ें"),
                    () -> a.setServer(this::lookup));
            return;
        }
        JSONArray items = new JSONArray();
        try {
            for (JSONObject p : selected) {
                String code = key(p), qty = quantities.getOrDefault(code, "1");
                if (!qty.matches("[1-9][0-9]{0,4}")) {
                    a.toast(
                            t(
                                    "Enter a pack count for each medicine.",
                                    "हर दवा के लिए पैक की संख्या लिखें।"));
                    return;
                }
                items.put(
                        new JSONObject()
                                .put("key", code)
                                .put("units", Integer.parseInt(qty))
                                .put("whole_packs", true));
            }
            if (items.length() > 40) {
                a.toast(t("Check up to 40 packs at once.", "एक बार में 40 दवाएँ जाँचें।"));
                return;
            }
            JSONObject request = new JSONObject().put("items", items).put("pin", postal);
            if (origin != null)
                request.put("latitude", origin.getDouble(0)).put("longitude", origin.getDouble(1));
            byte[] payload = request.toString().getBytes("UTF-8");
            TextView state = a.text(reports, t("Checking…", "जाँच जारी…"), 16, false);
            a.task(
                    () ->
                            (JSONObject)
                                    Network.request(
                                            a.origin,
                                            "/citizen-api/basket",
                                            payload,
                                            "application/json"),
                    answer -> {
                        if (lookupVersion != version || !pin.getText().toString().equals(postal))
                            return;
                        reports.removeView(state);
                        showQuote(answer, reports);
                    },
                    e -> {
                        if (lookupVersion == version) state.setText(a.error(e));
                    });
        } catch (Exception e) {
            a.toast(t("Check your selected packs.", "चुने हुए पैक जाँचें।"));
        }
    }

    private void showQuote(JSONObject quote, LinearLayout reports) {
        List<JSONObject> stores = Guide.rows(quote.optJSONArray("stores")),
                meds = Guide.rows(quote.optJSONArray("items"));
        for (int i = 0; i < meds.size(); i++) {
            a.text(reports, meds.get(i).optString("name"), 18, true);
            if (stores.isEmpty())
                a.text(
                        reports,
                        t(
                                "Live stock is unknown here. Contact a listed centre below.",
                                "यहाँ स्टॉक की ताज़ा जानकारी नहीं है। नीचे दिए केंद्र से संपर्क करें।"),
                        16,
                        false);
            for (JSONObject store : stores) {
                JSONObject line = store.optJSONArray("lines").optJSONObject(i);
                String status = line.optString("status");
                String state;
                switch (status) {
                    case "confirmed": state = t("reported available", "उपलब्ध बताया गया"); break;
                    case "reported": state = t("pharmacist confirmed this quantity · ask for price",
                            "फार्मासिस्ट ने मात्रा की पुष्टि की · कीमत पूछें"); break;
                    case "declined": state = t("cannot supply this quantity", "यह मात्रा उपलब्ध नहीं है"); break;
                    case "insufficient": state = line.optInt("reported_packs", -1) == 0
                            ? t("reported sold out", "स्टॉक समाप्त बताया गया")
                            : t("insufficient stock", "स्टॉक कम"); break;
                    case "stale": state = t("old report", "पुरानी रिपोर्ट"); break;
                    default: state = t("unconfirmed", "पुष्टि बाकी");
                }
                String desc =
                        store.optString("name")
                                + " · "
                                + store.optString("address")
                                + " · "
                                + state;
                if (!line.isNull("amount"))
                    desc +=
                            " · "
                                    + rupees(line.optLong("amount"))
                                    + " ("
                                    + line.optInt("packs")
                                    + " × "
                                    + rupees(line.optInt("price"))
                                    + ")";
                if (!store.isNull("km")) desc += " · " + store.optString("km") + " km";
                a.text(reports, desc, 16, false);
            }
        }
        for (JSONObject plan : Guide.rows(quote.optJSONArray("frontier"))) {
            JSONArray stops = plan.optJSONArray("stops"), legs = plan.optJSONArray("legs_km");
            List<String> path = new ArrayList<>();
            for (int j = 0; j < stops.length(); j++) {
                if (j > 0 && !legs.isNull(j - 1)) path.add(legs.optString(j - 1) + " km");
                path.add(stores.get(stops.optInt(j)).optString("name"));
            }
            a.text(
                    reports,
                    rupees(plan.optLong("total")) + " · " + android.text.TextUtils.join(" → ", path),
                    18,
                    true);
        }
    }

    private void dial(String phone) {
        a.button(
                results,
                t("Call ", "फ़ोन करें ") + phone,
                () -> {
                    try {
                        a.startActivity(
                                new Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", phone, null)));
                    } catch (android.content.ActivityNotFoundException e) {
                        a.toast(phone);
                    }
                });
    }
}
