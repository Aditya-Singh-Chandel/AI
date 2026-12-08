package in.dawaghar.care;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.AtomicFile;

import com.googlecode.tesseract.android.TessBaseAPI;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.*;
import java.text.Normalizer;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class DeviceReader {
    private static final String FORM =
            "tablets?|tabs?|capsules?|caps?|injections?|inj|syrups?|syp|drops?|solutions?|suspensions?|ointments?|creams?|inhalers?|sprays?|sachets?|गोली|गोलियाँ|टैबलेट|कैप्सूल|सिरप|इंजेक्शन";
    private static final String RELEASE = "sr|er|xr|pr|dr|mr|cr|ec|xl|dt|odt|एसआर|ईआर";
    private static final String WORD = "[\\p{L}\\p{M}]";
    private static final Pattern PREFIX =
            Pattern.compile(
                    "^(?:(?:rx|℞)[:.]?\\s*|[•*]\\s*|\\(?\\p{Nd}{1,2}[.)]\\s*)+",
                    Pattern.CASE_INSENSITIVE);
    private static final Pattern BEGIN_FORM =
            Pattern.compile("^(?:" + FORM + ")(?!" + WORD + ")[. :\\-]*", Pattern.CASE_INSENSITIVE);
    private static final Pattern ANY_FORM =
            Pattern.compile(
                    "(?<!" + WORD + ")(?:" + FORM + ")(?!" + WORD + ")", Pattern.CASE_INSENSITIVE);
    private static final Pattern DOSE =
            Pattern.compile(
                    "(?:\\p{Nd}+(?:[.,]\\p{Nd}+)?|[.]\\p{Nd}+)\\s*(?:mcg|[µμ]g|mg|ml|iu|units?|g|%|मि[.\\s]*ग्रा[.]?|मिलीग्राम|माइक्रोग्राम|एमजी|एमएल)(?!"
                            + WORD
                            + ")",
                    Pattern.CASE_INSENSITIVE);
    private static final Pattern PRIVATE =
            Pattern.compile(
                    "(?<!"
                            + WORD
                            + ")(?:name|patient|age|sex|gender|address|phone|mobile|"
                            + "hospital|clinic|centre|center|doctor|dr\\.|signature|date|birth|weight|height|opd|uhid|contact|registration|allergy|allergies|allergic|diagnosis|complaints?|history|symptoms?|lab|test|blood|serum|glucose"
                            + " level|pulse|cholesterol|follow["
                            + " -]?up|review|नाम|रोगी|मरीज़|मरीज|उम्र|आयु|लिंग|फोन|पता|अस्पताल|निदान|हस्ताक्षर)(?!"
                            + WORD
                            + ")|"
                            + "\\p{Nd}{8,}|@|https?://|(?:mg|g)\\s*/\\s*dl\\b",
                    Pattern.CASE_INSENSITIVE);
    private static final Pattern INSTRUCTION =
            Pattern.compile(
                    "(?<!"
                            + WORD
                            + ")(?:take|apply|swallow|once|twice|thrice|daily|after|before|morning|evening|bedtime|with"
                            + " (?:food|water)|as"
                            + " required|for\\s+\\p{Nd}|x\\s*\\p{Nd}+\\s*days?|qty[.]?|quantity|dispense|सुबह|शाम|रात|भोजन|खाने|दिन"
                            + " में|कुल)(?!"
                            + WORD
                            + ")|"
                            + "\\p{Nd}\\s*[-–]\\s*\\p{Nd}\\s*[-–]\\s*\\p{Nd}",
                    Pattern.CASE_INSENSITIVE);
    private static final Pattern UNLABELLED_COUNT =
            Pattern.compile(
                    "(?<![\\p{L}\\p{M}\\p{Nd}.,])\\p{Nd}+(?:/\\p{Nd}+)?\\s+(?:tabs?|tablets?|capsules?|गोली)(?!"
                            + WORD
                            + ")",
                    Pattern.CASE_INSENSITIVE);
    private static final Pattern SCHEDULE =
            Pattern.compile(
                    "(?<!" + WORD + ")(?:OD|BD|TDS|HS|SOS|AC|PC)(?!" + WORD + ")",
                    Pattern.CASE_INSENSITIVE);
    private static final Pattern LABEL_WORD = Pattern.compile(WORD + "+(?:['’\\-]" + WORD + "+)*");
    private static final Pattern TERMINATOR =
            Pattern.compile(
                    "(?<!"
                            + WORD
                            + ")(?:"
                            + FORM
                            + "|"
                            + RELEASE
                            + "|ip|bp|usp|extended|modified|prolonged|sustained|controlled|delayed|enteric|film|oral)(?!"
                            + WORD
                            + ")|\\p{Nd}",
                    Pattern.CASE_INSENSITIVE);
    private static final Set<String> DETAILS =
            new HashSet<>(
                    Arrays.asList(
                            ("ip bp usp sr er xr pr dr mr cr ec xl dt odt sustained extended"
                                 + " modified controlled delayed release prolonged enteric film"
                                 + " coated and oral topical ophthalmic dispersible chewable"
                                 + " effervescent acetate sodium sulfate sulphate potassium"
                                 + " hydrochloride hcl anhydrous micrograms mg g mcg ml iu units"
                                 + " unit dose l w v per एसआर ईआर")
                                    .split(" ")));

    private final Set<String> names = new HashSet<>(), ingredientWords = new HashSet<>();

    DeviceReader(Context context, Guide guide) throws Exception {
        JSONArray packs = new JSONArray(Guide.asset(context, "pack-prices.json"));
        for (int i = 0; i < packs.length(); i++) {
            String title = packs.getJSONObject(i).getString("name");
            if (!DOSE.matcher(title).find() && !ANY_FORM.matcher(title).find()) continue;
            for (String part : title.split("(?i)\\s+and\\s+|[+&,]")) {
                Matcher stop = TERMINATOR.matcher(part);
                addName(stop.find() ? part.substring(0, stop.start()) : part);
            }
        }
        for (JSONObject drug : Guide.rows(guide.data.getJSONArray("medicines"))) {
            addName(Guide.label(drug, "name", false));
            addName(Guide.label(drug, "name", true));
            JSONArray aliases = drug.optJSONArray("aliases");
            if (aliases != null)
                for (int i = 0; i < aliases.length(); i++) addName(aliases.getString(i));
        }
    }

    private static String normal(String text) {
        return Normalizer.normalize(text, Normalizer.Form.NFC)
                .toLowerCase(Locale.ROOT)
                .replaceAll("\\s+", " ")
                .trim();
    }

    private void addName(String label) {
        String name = normal(label).replaceAll("^[\\s.(]+|[\\s.)-]+$", "");
        if (name.length() < 3 || name.length() > 80 || PRIVATE.matcher(name).find()) return;
        names.add(name);
        Matcher words = LABEL_WORD.matcher(name);
        while (words.find()) ingredientWords.add(words.group());
    }

    List<String> candidates(String draft) {
        LinkedHashSet<String> verified = new LinkedHashSet<>();
        String[] rows = draft.split("[\\r\\n;|]+|\\s+(?=\\p{Nd}{1,2}[.)]\\s+" + WORD + ")");
        int first = 0;
        for (int i = 0; i < rows.length; i++)
            if (rows[i].trim().matches("(?i)^(?:rx|℞)\\s*[:.]?$")) {
                first = i + 1;
                break;
            }
        boolean privateField = false;
        for (int i = first; i < rows.length; i++) {
            String row = rows[i].replaceAll("\\s+", " ").trim();
            if (row.isEmpty()) continue;
            if (privateField) {
                privateField = false;
                continue;
            }
            if (PRIVATE.matcher(row).find()) {
                privateField = row.endsWith(":");
                continue;
            }
            String label = candidate(PREFIX.matcher(row).replaceFirst(""));
            if (label != null) verified.add(label);
        }
        return new ArrayList<>(verified);
    }

    private String candidate(String text) {
        Matcher instructions = INSTRUCTION.matcher(text);
        if (instructions.find()) text = text.substring(0, instructions.start());
        Matcher dose = DOSE.matcher(text), abbreviation = SCHEDULE.matcher(text);
        int afterStrength = dose.find() ? dose.end() : 0;
        int end = abbreviation.find(afterStrength) ? abbreviation.start() : text.length();
        Matcher count = UNLABELLED_COUNT.matcher(text);
        if (afterStrength > 0 && count.find(afterStrength)) end = Math.min(end, count.start());
        text = text.substring(0, end);
        text = text.trim().replaceFirst("[,;:–-]+$", "").trim();
        if (text.length() < 2 || text.length() > 180) return null;
        Matcher printedForm = BEGIN_FORM.matcher(text);
        boolean explicitForm = printedForm.find();
        String body = explicitForm ? text.substring(printedForm.end()) : text;
        Matcher strength = DOSE.matcher(body);
        boolean printedStrength = strength.find();
        Matcher stop = TERMINATOR.matcher(body);
        int stemEnd = stop.find() ? stop.start() : body.length();
        String stem = normal(body.substring(0, stemEnd)).replaceAll("[ .(+-]+$", "");
        boolean known = names.contains(stem);
        if (!known
                && !(explicitForm
                        && printedStrength
                        && stem.matches(WORD + "+(?:[ -]" + WORD + "+){0,2}"))) return null;
        // Only clinical presentation words may follow the name. Unexpected prose stays out.
        String rest = body.substring(stemEnd);
        rest = DOSE.matcher(normal(rest)).replaceAll(" ");
        rest = ANY_FORM.matcher(rest).replaceAll(" ");
        Matcher tail = LABEL_WORD.matcher(rest);
        while (tail.find())
            if (!DETAILS.contains(tail.group()) && !ingredientWords.contains(tail.group()))
                return null;
        return text;
    }

    private static synchronized File models(Context context) throws IOException {
        File root = new File(context.getNoBackupFilesDir(), "ocr-fast-4.1.0"),
                dir = new File(root, "tessdata");
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("OCR data directory");
        for (String language : Arrays.asList("eng", "hin")) {
            File model = new File(dir, language + ".traineddata");
            long expected = language.equals("eng") ? 4113088 : 1122751;
            if (model.length() == expected) continue;
            AtomicFile store = new AtomicFile(model);
            FileOutputStream output = store.startWrite();
            try (InputStream in = context.getAssets().open("tessdata/" + model.getName())) {
                byte[] buffer = new byte[65536];
                int count;
                long size = 0;
                while ((count = in.read(buffer)) != -1) {
                    output.write(buffer, 0, count);
                    size += count;
                }
                if (size != expected) throw new IOException("Incomplete model");
                store.finishWrite(output);
            } catch (IOException e) {
                store.failWrite(output);
                throw e;
            }
        }
        return root;
    }

    List<String> read(Context context, byte[] photo) throws Exception {
        File root = models(context);
        Bitmap image = BitmapFactory.decodeByteArray(photo, 0, photo.length);
        if (image == null) throw new IOException("Invalid image");
        try {
            TessBaseAPI engine = new TessBaseAPI();
            try {
                if (!engine.init(root.getAbsolutePath(), "eng+hin"))
                    throw new IOException("OCR model unavailable");
                engine.setPageSegMode(TessBaseAPI.PageSegMode.PSM_SINGLE_BLOCK);
                engine.setImage(image);
                String draft = engine.getUTF8Text();
                return candidates(draft == null ? "" : draft);
            } finally {
                engine.recycle();
            }
        } catch (LinkageError e) {
            throw new IOException("OCR library unavailable", e);
        } finally {
            image.recycle();
        }
    }
}
