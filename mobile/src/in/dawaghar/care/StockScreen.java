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
    private final Set<String> countUnits = new HashSet<>();
    private LinearLayout choices, basket, results, pending;
    private EditText term, pin, fare;
    private CheckBox generics;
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
        countUnits.clear();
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
        generics = new CheckBox(a);
        generics.setText(t("Include exact generic matches for pharmacist review",
                "फार्मासिस्ट की जाँच के लिए सटीक जेनेरिक विकल्प जोड़ें"));
        a.content.addView(generics);
        generics.setOnCheckedChangeListener((button, checked) -> invalidate());
        fare = a.input(a.content, t("Estimated return travel fare (₹ per km)",
                "आने-जाने का अनुमानित किराया (₹ प्रति किमी)"), "5", 7,
                InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_FLAG_DECIMAL);
        onEdit(fare, this::invalidate);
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
                            + (item.optInt("mrp") > 0 ? " · PMBI MRP " + rupees(item.optInt("mrp"))
                                    : " · " + t("MRP pending", "एमआरपी लंबित है")),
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
                            p.optString("name") + " · " + t("quantity to check", "जाँचने की मात्रा"),
                            quantities.getOrDefault(code, "1"),
                            5,
                            InputType.TYPE_CLASS_NUMBER);
            onEdit(
                    qty,
                    () -> {
                        quantities.put(code, qty.getText().toString());
                        invalidate();
                    });
            CheckBox units = new CheckBox(a);
            units.setText(t("Count individual tablets or capsules (unchecked = whole packs)",
                    "गोलियाँ या कैप्सूल गिनें (खाली छोड़ें = पूरे पैक)"));
            units.setChecked(countUnits.contains(code));
            basket.addView(units);
            units.setOnCheckedChangeListener((button, checked) -> {
                if (checked) countUnits.add(code);
                else countUnits.remove(code);
                invalidate();
            });
            a.button(
                    basket,
                    t("Remove this pack", "यह पैक हटाएँ"),
                    () -> {
                        selected.remove(p);
                        quantities.remove(code);
                        countUnits.remove(code);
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
            if (!phone.isEmpty()) dial(results, phone);
        }
        if (selected.isEmpty()) return;
        LinearLayout reports = new LinearLayout(a);
        reports.setOrientation(LinearLayout.VERTICAL);
        results.addView(reports, 0);
        a.text(reports, t("Partner stock by medicine", "हर दवा की दुकान में उपलब्धता"), 21, true);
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
                                .put("whole_packs", !countUnits.contains(code)));
            }
            if (items.length() > 40) {
                a.toast(t("Check up to 40 packs at once.", "एक बार में 40 दवाएँ जाँचें।"));
                return;
            }
            String perKm = fare.getText().toString().trim();
            if (!perKm.matches("[0-9]{1,4}(?:\\.[0-9]{1,2})?") ||
                    new java.math.BigDecimal(perKm).compareTo(java.math.BigDecimal.valueOf(1000)) > 0) {
                fare.setError(t("Enter ₹0 to ₹1,000 per km, with at most two decimal places.",
                        "₹0 से ₹1,000 प्रति किमी भरें, अधिकतम दो दशमलव अंक।"));
                return;
            }
            int rate = new java.math.BigDecimal(perKm).movePointRight(2).intValueExact();
            if (a.origin.isEmpty()) {
                offlineEstimate(items, postal, origin, near, rate, reports);
                a.button(reports, t("Set a server address for live stock", "दुकान के स्टॉक के लिए सर्वर पता जोड़ें"), () -> a.setServer(this::lookup));
                return;
            }
            JSONObject request = new JSONObject().put("items", items).put("pin", postal)
                    .put("substitutes", generics.isChecked()).put("fare_per_km", rate);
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
                        if (lookupVersion == version) {
                            state.setText(a.error(e));
                            offlineEstimate(items, postal, origin, near, rate, reports);
                        }
                    });
        } catch (Exception e) {
            a.toast(t("Check your selected packs.", "चुने हुए पैक जाँचें।"));
        }
    }

    private void offlineEstimate(JSONArray items, String postal, JSONArray origin, List<JSONObject> centres, int rate, LinearLayout view) {
        a.text(view, t("Offline Jan Aushadhi estimate", "ऑफ़लाइन जन औषधि अनुमान"), 18, true);
        a.text(view, t("Saved pack MRPs. Call the centre to confirm stock.", "सहेजी हुई पैक एमआरपी। स्टॉक की पुष्टि के लिए केंद्र को फ़ोन करें।"), 15, false);
        long amount = 0;
        ArrayList<String> missing = new ArrayList<>();
        for (int i = 0; i < selected.size(); i++) {
            JSONObject p = selected.get(i), item = items.optJSONObject(i);
            int count = item.optInt("units");
            if (!item.optBoolean("whole_packs")) {
                java.util.regex.Matcher size = java.util.regex.Pattern.compile("^(\\d+)['’]s(?:\\s+(?:in (?:a )?)?(?:bottle|container|mono[ -]?(?:pack|carton)))?$",
                        java.util.regex.Pattern.CASE_INSENSITIVE).matcher(p.optString("pack").trim());
                int units = size.matches() ? Integer.parseInt(size.group(1)) : 0;
                count = units > 0 ? (count + units - 1) / units : 0;
            }
            if (p.isNull("code") || p.optLong("mrp") <= 0 || count == 0) {
                missing.add(p.optString("name"));
                continue;
            }
            long price = p.optLong("mrp");
            amount += count * price;
            a.text(view, p.optString("name") + " · " + count + " × " + rupees(price) + " = " + rupees(count * price), 15, false);
        }
        if (!missing.isEmpty()) a.text(view, t("Outside this total", "इस कुल खर्च से बाहर") + " · " + android.text.TextUtils.join(", ", missing), 15, true);
        if (missing.size() == selected.size()) return;
        List<JSONObject> nearby = new ArrayList<>();
        for (JSONObject c : centres) if (postal.equals(c.optString("pin")) || km(origin, c.optJSONArray("point")) <= 25) nearby.add(c);
        nearby.sort(Comparator.comparingDouble((JSONObject c) -> km(origin, c.optJSONArray("point"))).thenComparing(c -> c.optString("code")));
        if (nearby.isEmpty()) a.text(view, t("No nearby centre could be located for this estimate.", "इस अनुमान के लिए पास का केंद्र नहीं मिला।"), 15, false);
        for (JSONObject c : nearby.subList(0, Math.min(3, nearby.size()))) {
            double direct = km(origin, c.optJSONArray("point"));
            a.text(view, c.optString("code") + " · " + c.optString("address"), 16, true);
            if (Double.isFinite(direct)) {
                long meters = 2 * Math.round(direct * 1300);
                long travel = (meters * rate + 500) / 1000;
                a.text(view, t("Medicines", "दवाएँ") + " " + rupees(amount) + " + " + t("return travel", "आना-जाना") + " " + rupees(travel) + " = " + rupees(amount + travel), 17, true);
                a.text(view, String.format(Locale.US,"%.2f km", meters / 1000.0) + " · " + t("round trip from PIN centre, estimated at 1.3 × straight-line distance", "पिन केंद्र से आना-जाना, सीधी दूरी के 1.3 गुना का अनुमान"), 15, false);
            } else a.text(view, t("Medicine subtotal", "दवा का कुल") + " " + rupees(amount) + " · " + t("Travel cost unknown", "यात्रा खर्च अज्ञात"), 15, false);
            if (!c.isNull("phone")) dial(view, c.optString("phone"));
        }
    }

    private void showQuote(JSONObject quote, LinearLayout reports) {
        List<JSONObject> stores = Guide.rows(quote.optJSONArray("stores")),
                meds = Guide.rows(quote.optJSONArray("items"));
        JSONObject trips = quote.optJSONObject("trips");
        if (trips != null) showTrips(trips, stores, meds, reports);
        for (int i = 0; i < meds.size(); i++) {
            a.text(reports, meds.get(i).optString("name"), 18, true);
            if (trips != null) {
                JSONObject line = trips.optJSONArray("generic_lines").optJSONObject(i);
                JSONObject offer = line.optJSONObject("confirmed"), pack = line.optJSONObject("catalogue");
                if (line.optBoolean("pharmacist_review"))
                    a.text(reports, t("Ask the pharmacist before changing this pack.", "यह पैक बदलने से पहले फार्मासिस्ट से पूछें।"), 15, true);
                if (offer != null)
                    a.text(reports, t("Cheapest confirmed Jan Aushadhi generic", "पुष्ट स्टॉक में सबसे सस्ती जन औषधि दवा")
                            + " · " + offer.optString("presentation") + " · " + rupees(offer.optLong("amount")) + " · "
                            + stores.get(offer.optInt("shop")).optString("name"), 16, true);
                if (pack != null && (!line.optBoolean("pharmacist_review") || pack.optString("code").equals(line.optString("key"))))
                    a.text(reports, t("Lowest published Jan Aushadhi cost", "जन औषधि की न्यूनतम प्रकाशित कीमत")
                            + " · " + pack.optString("name") + " · " + pack.optInt("packs") + " × "
                            + rupees(pack.optLong("price")) + " = " + rupees(pack.optLong("amount")), 16, false);
            }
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
                if (!store.isNull("km")) desc += " · " + store.optString("km") + " " + t("km in a straight line", "किमी सीधी दूरी");
                a.text(reports, desc, 16, false);
            }
        }
        if (trips == null) for (JSONObject plan : Guide.rows(quote.optJSONArray("frontier"))) {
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

    private String distanceLabel(JSONObject route) {
        switch (route.optString("distance_method")) {
            case "road": return t("driving distance", "सड़क की दूरी");
            case "estimate": return t("estimated at 1.3 × straight-line distance", "सीधी दूरी के 1.3 गुना का अनुमान");
            case "mixed": return t("some legs are estimated", "कुछ चरणों की अनुमानित दूरी");
            case "unreachable": return t("no driving route found", "सड़क मार्ग नहीं मिला");
            case "same_point": return t("same mapped location", "नक्शे पर एक ही स्थान");
            default: return t("distance unknown", "दूरी अज्ञात");
        }
    }

    private void tripAmounts(JSONObject route, LinearLayout view) {
        String cost = t("Medicines", "दवाएँ") + " " + rupees(route.optLong("medicines"));
        if (route.isNull("total")) cost += " · " + t("Travel cost unknown", "यात्रा खर्च अज्ञात");
        else cost += " + " + t("return travel", "आना-जाना") + " " + rupees(route.optLong("travel")) + " = " + rupees(route.optLong("total"));
        a.text(view, cost, 17, true);
        String distance = route.isNull("distance_m") ? "" : String.format(Locale.US, "%.2f km", route.optLong("distance_m") / 1000.0) + " · ";
        a.text(view, distance + distanceLabel(route), 15, false);
    }

    private void excluded(JSONArray included, List<JSONObject> meds, LinearLayout view) {
        Set<Integer> covered = new HashSet<>();
        for (int j = 0; j < included.length(); j++) covered.add(included.optInt(j));
        List<String> missing = new ArrayList<>();
        for (int j = 0; j < meds.size(); j++) if (!covered.contains(j)) missing.add(meds.get(j).optString("name"));
        if (!missing.isEmpty()) a.text(view, t("Outside this total", "इस कुल खर्च से बाहर") + " · " + android.text.TextUtils.join(", ", missing), 16, true);
    }

    private void showTrips(JSONObject trips, List<JSONObject> stores, List<JSONObject> meds, LinearLayout view) {
        List<JSONObject> options = Guide.rows(trips.optJSONArray("options")), counters = Guide.rows(trips.optJSONArray("counters"));
        if (options.isEmpty() && counters.isEmpty()) return;
        a.text(view, t("Medicines and round-trip cost", "दवा और आने-जाने का खर्च"), 21, true);
        a.text(view, t("From the PIN centre and back", "पिन केंद्र से जाकर वापस") + " · " + rupees(trips.optInt("rate")) + "/km", 15, false);
        if (!options.isEmpty()) {
            a.text(view, t("Pharmacy trips in estimated cost order", "अनुमानित खर्च के क्रम में दुकानों की यात्राएँ"), 17, true);
            excluded(trips.optJSONArray("covered"), meds, view);
            JSONArray blocked = trips.optJSONArray("unroutable_lines");
            if (blocked != null) for (int i = 0; i < blocked.length(); i++)
                a.text(view, meds.get(blocked.optInt(i)).optString("name") + " · " + t("No driving route found", "सड़क मार्ग नहीं मिला"), 15, false);
        }
        for (JSONObject route : options.subList(0, Math.min(3, options.size()))) {
            JSONArray stops = route.optJSONArray("stops"), allocation = route.optJSONArray("allocation");
            JSONArray legs = route.optJSONArray("legs_m");
            List<String> path = new ArrayList<>();
            path.add(t("PIN centre", "पिन केंद्र"));
            for (int j = 0; j < stops.length(); j++) {
                if (!legs.isNull(j)) path.add(String.format(Locale.US, "%.2f km", legs.optLong(j) / 1000.0));
                path.add(stores.get(stops.optInt(j)).optString("name"));
            }
            if (!legs.isNull(stops.length())) path.add(String.format(Locale.US, "%.2f km", legs.optLong(stops.length()) / 1000.0));
            path.add(t("PIN centre", "पिन केंद्र"));
            a.text(view, android.text.TextUtils.join(" → ", path) + " · " + t("Medicine subtotal", "दवा का कुल") + " " + rupees(route.optLong("medicines")), 16, true);
            tripAmounts(route, view);
            for (int j = 0; j < stops.length(); j++) {
                int stop = stops.optInt(j);
                JSONObject shop = stores.get(stop);
                a.text(view, (j + 1) + ". " + shop.optString("name") + " · " + shop.optString("address"), 16, true);
                for (int i = 0; i < meds.size(); i++) if (allocation.optInt(i, -1) == stop) {
                    JSONObject line = shop.optJSONArray("lines").optJSONObject(i);
                    a.text(view, line.optString("presentation") + " · " + line.optInt("packs") + " × " + rupees(line.optLong("price")), 15, false);
                }
            }
        }
        if (!counters.isEmpty()) {
            a.text(view, t("Jan Aushadhi catalogue estimates. Call to confirm stock.", "जन औषधि सूची के अनुमान। स्टॉक के लिए फ़ोन करें।"), 18, true);
            excluded(trips.optJSONArray("catalogue_lines"), meds, view);
        }
        for (JSONObject centre : counters) {
            a.text(view, centre.optString("code") + " · " + centre.optString("address"), 16, true);
            tripAmounts(centre, view);
            if (!centre.isNull("phone")) dial(view, centre.optString("phone"));
        }
        if (java.util.stream.Stream.concat(options.stream(), counters.stream())
                .anyMatch(r -> "road".equals(r.optString("distance_method")) || "mixed".equals(r.optString("distance_method"))))
            a.text(view, "OSRM · © OpenStreetMap contributors · openstreetmap.org/copyright", 14, false);
    }

    private void dial(LinearLayout view, String phone) {
        a.button(
                view,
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
