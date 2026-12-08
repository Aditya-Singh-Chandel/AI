package in.dawaghar.care;

import android.content.Context;

import org.json.*;

import java.io.InputStream;
import java.util.*;

final class Guide {
    private static final Set<String> STOP =
            new HashSet<>(
                    Arrays.asList(
                            ("a an the of on about for to is are do does i my we me you what which"
                                 + " it this that can could how who why and or in with from some"
                                 + " for as at be these those have has यह ये इस उस के की का को के"
                                 + " लिए और में से पर क्या कि है हैं हूँ मुझे मेरा मेरी मैं हम कैसे"
                                 + " किस कौन कौनसी बताएं बताइए दवा medicine medication drug please"
                                 + " tell")
                                    .split(" ")));
    private static final Set<String> GENERAL =
            new HashSet<>(Arrays.asList("use", "uses", "used", "usage", "काम", "उपयोग"));
    final JSONObject data;
    final JSONArray ages;
    private final JSONObject vocabulary;
    private final int dimensions;
    private final String modelId;

    Guide(Context ctx) throws Exception {
        data = new JSONObject(asset(ctx, "medicine-knowledge.json"));
        ages = data.getJSONArray("age_ranges");
        JSONObject model = new JSONObject(asset(ctx, "knowledge-embeddings.json"));
        vocabulary = model.getJSONObject("vocabulary");
        dimensions = model.getInt("dimensions");
        modelId = model.getString("corpus_sha256");
    }

    static String asset(Context ctx, String file) throws Exception {
        try (InputStream in = ctx.getAssets().open(file)) {
            return new String(Network.bytes(in, 8000000), "UTF-8");
        }
    }

    static String label(JSONObject object, String field, boolean hindi) {
        JSONObject text = object.optJSONObject(field);
        return text == null
                ? object.optString(field)
                : text.optString(hindi ? "hi" : "en", text.optString("en"));
    }

    static List<JSONObject> rows(JSONArray array) {
        List<JSONObject> out = new ArrayList<>();
        if (array != null)
            for (int i = 0; i < array.length(); i++)
                if (array.optJSONObject(i) != null) out.add(array.optJSONObject(i));
        return out;
    }

    JSONObject age(String id) {
        for (JSONObject row : rows(ages)) if (id.equals(row.optString("id"))) return row;
        return ages.optJSONObject(0);
    }

    static boolean applies(JSONObject row, JSONObject age) {
        boolean low = !row.isNull("min_months"), high = !row.isNull("max_months_exclusive");
        if (!low && !high) return true;
        if (age == null || age.isNull("min_months")) return false;
        return (!low || age.optInt("min_months") >= row.optInt("min_months"))
                && (!high
                        || (!age.isNull("max_months_exclusive")
                                && age.optInt("max_months_exclusive")
                                        <= row.optInt("max_months_exclusive")));
    }

    static Map<String, Integer> tokens(String text) {
        Map<String, Integer> counts = new HashMap<>();
        String normal =
                java.text.Normalizer.normalize(
                                text.toLowerCase(Locale.ROOT), java.text.Normalizer.Form.NFKD)
                        .replace("\u093c", "");
        for (String word : normal.split("[^\\p{L}\\p{M}\\p{N}]+"))
            if (!word.isEmpty() && !STOP.contains(word))
                counts.put(word, counts.getOrDefault(word, 0) + 1);
        return counts;
    }

    private double[] vector(Map<String, Integer> counts) {
        double[] v = new double[dimensions];
        for (String word : counts.keySet()) {
            JSONArray feature = vocabulary.optJSONArray(word);
            if (feature == null) continue;
            double weight = (1 + Math.log(counts.get(word))) * feature.optDouble(0);
            for (int k = 0; k < dimensions; k++) v[k] += weight * feature.optDouble(1 + k, 0);
        }
        return v;
    }

    JSONObject embed(String text) {
        Map<String, Integer> terms = tokens(text);
        double[] dense = vector(terms);
        double norm = 0;
        for (double x : dense) norm += x * x;
        JSONArray axes = new JSONArray();
        JSONObject sparse = new JSONObject();
        double squared = 0;
        try {
            for (double x : dense) axes.put(norm > 0 ? x / Math.sqrt(norm) : 0);
            for (String term : terms.keySet()) {
                JSONArray feature = vocabulary.optJSONArray(term);
                double w =
                        (1 + Math.log(terms.get(term)))
                                * (feature == null ? 1 : feature.optDouble(0, 1));
                sparse.put(term, w);
                squared += w * w;
            }
            if (squared > 0)
                for (String term : terms.keySet())
                    sparse.put(term, sparse.getDouble(term) / Math.sqrt(squared));
            return new JSONObject().put("model", modelId).put("dense", axes).put("terms", sparse);
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    double similarity(JSONObject q, JSONObject doc) {
        JSONArray left = q.optJSONArray("dense"), right = doc.optJSONArray("dense");
        double dot = 0, normL = 0, normR = 0, lex = 0;
        for (int k = 0; k < dimensions; k++) {
            double x = left.optDouble(k, 0), y = right.optDouble(k, 0);
            dot += x * y;
            normL += x * x;
            normR += y * y;
        }
        JSONObject words = q.optJSONObject("terms"), other = doc.optJSONObject("terms");
        for (Iterator<String> it = words.keys(); it.hasNext(); ) {
            String key = it.next();
            lex += words.optDouble(key) * other.optDouble(key, 0);
        }
        return Math.max(0, normL > 0 && normR > 0 ? .55 * dot + .45 * lex : lex);
    }

    double recall(JSONObject query, JSONObject line, String problem) {
        JSONObject stored = line.optJSONObject("embedding");
        if (stored == null || !modelId.equals(stored.optString("model")))
            stored = embed(line.optString("name") + " " + problem);
        return similarity(query, stored);
    }

    List<JSONObject> select(JSONObject med, String section, JSONObject age, String query) {
        Map<String, Integer> terms = tokens(query);
        terms.keySet()
                .removeAll(
                        tokens(
                                        label(med, "name", true)
                                                + " "
                                                + label(med, "name", false)
                                                + " "
                                                + med.optString("aliases")
                                                + " "
                                                + med.optString("id"))
                                .keySet());
        Set<String> required = new HashSet<>(terms.keySet());
        required.removeAll(GENERAL);
        if (required.isEmpty()) required.addAll(terms.keySet());
        List<JSONObject> matches = new ArrayList<>();
        Map<JSONObject, Double> scores = new HashMap<>();
        for (JSONObject row : rows(med.optJSONArray(section))) {
            if (!applies(row, age)) continue;
            String text =
                    row.optString("terms")
                            + " "
                            + label(row, "title", false)
                            + " "
                            + label(row, "title", true)
                            + " "
                            + label(row, "text", false)
                            + " "
                            + label(row, "text", true);
            if (!required.isEmpty() && Collections.disjoint(required, tokens(text).keySet()))
                continue;
            double score =
                    terms.isEmpty()
                            ? 1
                            : similarity(embed(String.join(" ", terms.keySet())), embed(text));
            scores.put(row, score);
            matches.add(row);
        }
        matches.sort((a, b) -> Double.compare(scores.get(b), scores.get(a)));
        return matches;
    }
}
