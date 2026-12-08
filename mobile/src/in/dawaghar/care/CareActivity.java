package in.dawaghar.care;

import android.app.*;
import android.content.*;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputFilter;
import android.view.*;
import android.widget.*;

import org.json.*;

import java.util.*;
import java.util.concurrent.*;

public final class CareActivity extends Activity {
    static final int GREEN = Color.rgb(18, 97, 77),
            INK = Color.rgb(27, 46, 40),
            PAPER = Color.rgb(247, 250, 247);
    boolean hi;
    String page = "home", origin = "";
    LinearLayout content;
    Guide guide;
    Cabinet cabinet;
    RecordScreen records;
    StockScreen stock;
    Result<String> voiceResult;
    android.speech.tts.TextToSpeech speaker;
    boolean voiceReady;
    int screenVersion;
    final ExecutorService worker = Executors.newSingleThreadExecutor();

    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        hi = getPreferences(0).getBoolean("hi", "hi".equals(Locale.getDefault().getLanguage()));
        origin = getPreferences(0).getString("origin", "");
        cabinet = new Cabinet(this);
        records = new RecordScreen(this);
        stock = new StockScreen(this);
        try {
            guide = new Guide(this);
            home();
        } catch (Exception e) {
            frame("home", "DawaGhar");
            message(
                    t(
                            "The medicine guide could not be opened. Reinstall this app.",
                            "दवा मार्गदर्शिका नहीं खुली। ऐप दोबारा स्थापित करें।"));
        }
    }

    @Override
    protected void onDestroy() {
        worker.shutdownNow();
        if (speaker != null) speaker.shutdown();
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (page.equals("edit")) {
            records.leave();
            return;
        }
        if (page.equals("record")) {
            records.list();
            return;
        }
        if (page.equals("guide")) {
            categories();
            return;
        }
        if (page.equals("home")) super.onBackPressed();
        else home();
    }

    @Override
    protected void onActivityResult(int request, int result, Intent intent) {
        super.onActivityResult(request, result, intent);
        if (request == 12
                && result == RESULT_OK
                && intent != null
                && intent.getData() != null
                && page.equals("edit")) records.choosePhoto(intent.getData());
        if (request == 13) {
            Result<String> deliver = voiceResult;
            voiceResult = null;
            if (result == RESULT_OK && intent != null && deliver != null) {
                ArrayList<String> words =
                        intent.getStringArrayListExtra(
                                android.speech.RecognizerIntent.EXTRA_RESULTS);
                if (words != null && !words.isEmpty()) deliver.done(words.get(0));
            }
        }
    }

    void voice(Result<String> deliver) {
        Intent speech = new Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        speech.putExtra(
                android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        speech.putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE, hi ? "hi-IN" : "en-IN");
        speech.putExtra(android.speech.RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
        speech.putExtra(
                android.speech.RecognizerIntent.EXTRA_PROMPT,
                t("Say a medicine name", "दवा का नाम बोलें"));
        try {
            voiceResult = deliver;
            startActivityForResult(speech, 13);
        } catch (ActivityNotFoundException e) {
            voiceResult = null;
            toast(
                    t(
                            "Voice input is unavailable on this device. Type the name instead.",
                            "इस फ़ोन पर आवाज़ खोज उपलब्ध नहीं है। नाम लिखें।"));
        }
    }

    String t(String en, String hindi) {
        return hi ? hindi : en;
    }

    int dp(int n) {
        return Math.round(getResources().getDisplayMetrics().density * n);
    }

    void frame(String next, String title) {
        if (speaker != null) speaker.stop();
        boolean publicScreen = next.equals("categories");
        if (!publicScreen) getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        screenVersion++;
        page = next;
        LinearLayout base = new LinearLayout(this);
        base.setOrientation(1);
        base.setBackgroundColor(PAPER);
        base.setOnApplyWindowInsetsListener(
                (v, insets) -> {
                    v.setPadding(
                            insets.getSystemWindowInsetLeft(),
                            insets.getSystemWindowInsetTop(),
                            insets.getSystemWindowInsetRight(),
                            insets.getSystemWindowInsetBottom());
                    return insets;
                });
        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(dp(12), dp(4), dp(12), dp(4));
        bar.setBackgroundColor(GREEN);
        if (!next.equals("home")) {
            Button back = new Button(this);
            back.setText("‹");
            back.setContentDescription(t("Back", "वापस"));
            back.setTextSize(25);
            back.setTextColor(Color.WHITE);
            back.setBackgroundColor(GREEN);
            back.setOnClickListener(v -> onBackPressed());
            bar.addView(back, new LinearLayout.LayoutParams(dp(48), dp(48)));
        }
        TextView brand = new TextView(this);
        brand.setText("DawaGhar");
        brand.setTextColor(Color.WHITE);
        brand.setTextSize(20);
        brand.setTypeface(null, Typeface.BOLD);
        bar.addView(brand, new LinearLayout.LayoutParams(0, -2, 1));
        if (next.equals("home")) {
            Button lang = new Button(this);
            lang.setAllCaps(false);
            lang.setText(hi ? "English" : "हिन्दी");
            lang.setTextColor(Color.WHITE);
            lang.setBackgroundColor(GREEN);
            lang.setOnClickListener(
                    v -> {
                        hi = !hi;
                        getPreferences(0).edit().putBoolean("hi", hi).apply();
                        home();
                    });
            bar.addView(lang);
        }
        base.addView(bar);
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        content = new LinearLayout(this);
        content.setOrientation(1);
        content.setFocusableInTouchMode(true);
        content.setPadding(dp(20), dp(16), dp(20), dp(30));
        scroll.addView(content);
        base.addView(scroll);
        setContentView(base);
        if (publicScreen) getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
        text(content, title, 27, true);
    }

    TextView text(LinearLayout parent, String value, int size, boolean bold) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(INK);
        if (bold) view.setTypeface(null, Typeface.BOLD);
        view.setPadding(0, dp(7), 0, dp(5));
        parent.addView(view);
        return view;
    }

    void message(String value) {
        text(content, value, 16, false);
    }

    void toast(String value) {
        Toast.makeText(this, value, Toast.LENGTH_LONG).show();
    }

    Button button(LinearLayout parent, String label, Runnable action) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setGravity(Gravity.CENTER_VERTICAL | Gravity.START);
        b.setTextColor(GREEN);
        b.setMinHeight(dp(48));
        b.setPadding(dp(14), dp(8), dp(14), dp(8));
        b.setTextSize(16);
        GradientDrawable shape = new GradientDrawable();
        shape.setCornerRadius(dp(9));
        shape.setColor(Color.WHITE);
        shape.setStroke(dp(1), Color.rgb(191, 212, 201));
        b.setBackground(
                new android.graphics.drawable.RippleDrawable(
                        ColorStateList.valueOf(0x22228866), shape, null));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
        lp.topMargin = dp(6);
        parent.addView(b, lp);
        b.setOnClickListener(v -> action.run());
        return b;
    }

    EditText input(LinearLayout parent, String label, String value, int length, int type) {
        TextView name = text(parent, label, 15, true);
        EditText edit = new EditText(this);
        edit.setId(View.generateViewId());
        name.setLabelFor(edit.getId());
        edit.setInputType(type);
        edit.setTextSize(17);
        edit.setText(value);
        edit.setSingleLine(true);
        edit.setMinHeight(dp(48));
        edit.setFilters(new InputFilter[] {new InputFilter.LengthFilter(length)});
        parent.addView(edit);
        return edit;
    }

    Spinner choose(LinearLayout parent, String title, List<String> labels, int pos) {
        TextView label = text(parent, title, 15, true);
        Spinner sp = new Spinner(this);
        sp.setId(View.generateViewId());
        label.setLabelFor(sp.getId());
        sp.setContentDescription(title);
        ArrayAdapter<String> adapter =
                new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, labels);
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        sp.setAdapter(adapter);
        sp.setMinimumHeight(dp(48));
        sp.setSelection(Math.max(0, pos));
        parent.addView(sp);
        return sp;
    }

    Spinner ages(LinearLayout p, String selected) {
        List<String> labels = new ArrayList<>();
        int i = 0, pos = 0;
        for (JSONObject age : Guide.rows(guide.ages)) {
            labels.add(Guide.label(age, "label", hi));
            if (age.optString("id").equals(selected)) pos = i;
            i++;
        }
        return choose(p, t("Patient age range", "रोगी की आयु सीमा"), labels, pos);
    }

    String ageId(Spinner sp) {
        return guide.ages.optJSONObject(sp.getSelectedItemPosition()).optString("id");
    }

    void home() {
        frame("home", t("Your medicine cabinet", "आपकी दवा अलमारी"));
        button(content, t("Add a prescription", "पर्चा जोड़ें"), () -> records.edit(null));
        button(
                content,
                t("My prescriptions and refills", "मेरे पर्चे और रीफ़िल"),
                () -> records.list());
        button(
                content,
                t("Medicine uses and differences", "दवाओं के उपयोग और अंतर"),
                () -> categories());
        button(content, t("Find a pharmacy", "दवा की दुकान खोजें"), () -> stock.start());
        button(content, t("Server settings", "सर्वर सेटिंग्स"), () -> settings());
    }

    void categories() {
        frame("categories", t("Medicine guide", "दवा मार्गदर्शिका"));
        for (JSONObject cat : Guide.rows(guide.data.optJSONArray("categories"))) {
            text(content, Guide.label(cat, "title", hi), 20, true);
            for (JSONObject med : Guide.rows(guide.data.optJSONArray("medicines")))
                if (cat.optString("id").equals(med.optString("category")))
                    button(content, Guide.label(med, "name", hi), () -> medicine(med));
        }
    }

    void medicine(JSONObject med) {
        frame("guide", Guide.label(med, "name", hi));
        Spinner age = ages(content, "unknown");
        EditText question =
                input(
                        content,
                        t(
                                "Topic within this medicine (optional)",
                                "इस दवा से जुड़ा विषय (वैकल्पिक)"),
                        "",
                        180,
                        1);
        LinearLayout result = new LinearLayout(this);
        result.setOrientation(1);
        Runnable update =
                () -> {
                    result.removeAllViews();
                    JSONObject band = guide.age(ageId(age));
                    int count = 0;
                    List<String> reading = new ArrayList<>();
                    for (String section : new String[] {"chunks", "differences"}) {
                        List<JSONObject> passages =
                                guide.select(med, section, band, question.getText().toString());
                        if (!passages.isEmpty() && section.equals("differences"))
                            text(
                                    result,
                                    t(
                                            "Ingredient and formulation differences",
                                            "घटक और रूप में अंतर"),
                                    22,
                                    true);
                        for (JSONObject row : passages) {
                            text(result, Guide.label(row, "title", hi), 18, true);
                            text(result, Guide.label(row, "text", hi), 16, false);
                            count++;
                            reading.add(
                                    Guide.label(row, "title", hi)
                                            + ". "
                                            + Guide.label(row, "text", hi));
                            JSONObject source =
                                    guide.data
                                            .optJSONObject("sources")
                                            .optJSONObject(row.optString("source_id"));
                            if (source != null)
                                button(
                                        result,
                                        source.optString("publisher")
                                                + " · "
                                                + source.optString("jurisdiction")
                                                + " · "
                                                + source.optString("title"),
                                        () -> {
                                            try {
                                                startActivity(
                                                        new Intent(
                                                                Intent.ACTION_VIEW,
                                                                Uri.parse(
                                                                        source.optString("url"))));
                                            } catch (ActivityNotFoundException e) {
                                                toast(
                                                        t(
                                                                "No browser available",
                                                                "ब्राउज़र उपलब्ध नहीं है"));
                                            }
                                        });
                        }
                    }
                    if (count == 0)
                        text(
                                result,
                                t(
                                        "No sourced passage covers this question and age range.",
                                        "इस प्रश्न और आयु सीमा के लिए स्रोत उपलब्ध नहीं है।"),
                                16,
                                false);
                    else
                        button(
                                result,
                                t("Listen to these passages", "यह जानकारी सुनें"),
                                () -> speak(reading));
                };
        button(content, t("Find source passages", "स्रोत में खोजें"), update);
        content.addView(result);
        age.setOnItemSelectedListener(
                new AdapterView.OnItemSelectedListener() {
                    public void onItemSelected(AdapterView<?> p, View v, int i, long id) {
                        update.run();
                    }

                    public void onNothingSelected(AdapterView<?> p) {}
                });
        update.run();
    }

    void speak(List<String> reading) {
        final int view = screenVersion;
        Runnable playback =
                () -> {
                    if (view != screenVersion || isDestroyed()) return;
                    Locale locale = new Locale(hi ? "hi" : "en", "IN");
                    android.speech.tts.Voice voice = null;
                    if (voiceReady && speaker.getVoices() != null)
                        for (android.speech.tts.Voice candidate : speaker.getVoices()) {
                            if (!candidate.isNetworkConnectionRequired()
                                    && candidate
                                            .getLocale()
                                            .getLanguage()
                                            .equals(locale.getLanguage())
                                    && (candidate.getFeatures() == null
                                            || !candidate
                                                    .getFeatures()
                                                    .contains(
                                                            android.speech.tts.TextToSpeech.Engine
                                                                    .KEY_FEATURE_NOT_INSTALLED))) {
                                if (voice == null || candidate.getLocale().equals(locale))
                                    voice = candidate;
                            }
                        }
                    if (voice == null
                            || speaker.setVoice(voice) != android.speech.tts.TextToSpeech.SUCCESS) {
                        toast(
                                t(
                                        "No installed voice for this language.",
                                        "इस भाषा की आवाज़ फ़ोन में उपलब्ध नहीं है।"));
                        return;
                    }
                    speaker.stop();
                    int i = 0;
                    for (String line : reading)
                        speaker.speak(
                                line,
                                android.speech.tts.TextToSpeech.QUEUE_ADD,
                                null,
                                "passage-" + (++i));
                };
        if (speaker != null) {
            playback.run();
            return;
        }
        speaker =
                new android.speech.tts.TextToSpeech(
                        this,
                        status ->
                                runOnUiThread(
                                        () -> {
                                            voiceReady =
                                                    status
                                                            == android.speech.tts.TextToSpeech
                                                                    .SUCCESS;
                                            playback.run();
                                        }));
    }

    void settings() {
        frame("settings", t("Server settings", "सर्वर सेटिंग्स"));
        message(
                t(
                        "Add your DawaGhar service address for photo reading and live shop stock."
                            + " Your saved records stay on this phone.",
                        "फोटो पढ़ने और दुकान का स्टॉक देखने के लिए अपना DawaGhar सर्वर पता दर्ज"
                            + " करें। सहेजे गए पर्चे इसी फ़ोन पर रहते हैं।"));
        EditText field =
                input(content, t("HTTPS server address", "HTTPS सर्वर पता"), origin, 300, 17);
        button(
                content,
                t("Save server address", "सर्वर पता सहेजें"),
                () -> {
                    try {
                        origin = Network.origin(field.getText().toString());
                        getPreferences(0).edit().putString("origin", origin).apply();
                        home();
                    } catch (Exception e) {
                        field.setError(
                                t(
                                        "Enter a valid HTTPS origin, or clear the field.",
                                        "मान्य HTTPS सर्वर पता लिखें या खाली छोड़ें।"));
                    }
                });
    }

    void setServer(Runnable saved) {
        EditText field = new EditText(this);
        field.setSingleLine(true);
        field.setInputType(17);
        field.setHint("https://");
        field.setText(origin);
        AlertDialog dialog =
                new AlertDialog.Builder(this)
                        .setTitle(t("DawaGhar server address", "DawaGhar सर्वर पता"))
                        .setView(field)
                        .setNegativeButton(t("Cancel", "रद्द करें"), null)
                        .setPositiveButton(t("Save", "सहेजें"), null)
                        .create();
        dialog.setOnShowListener(
                d ->
                        dialog.getButton(AlertDialog.BUTTON_POSITIVE)
                                .setOnClickListener(
                                        v -> {
                                            try {
                                                String value =
                                                        Network.origin(field.getText().toString());
                                                if (value.isEmpty())
                                                    throw new IllegalArgumentException();
                                                origin = value;
                                                getPreferences(0)
                                                        .edit()
                                                        .putString("origin", value)
                                                        .apply();
                                                dialog.dismiss();
                                                saved.run();
                                            } catch (Exception e) {
                                                field.setError(
                                                        t(
                                                                "Enter a valid HTTPS origin.",
                                                                "मान्य HTTPS सर्वर पता लिखें।"));
                                            }
                                        }));
        dialog.show();
    }

    interface Result<T> {
        void done(T result);
    }

    <T> void task(Callable<T> work, Result<T> success, Result<Exception> failure) {
        int before = screenVersion;
        worker.submit(
                () -> {
                    try {
                        T value = work.call();
                        runOnUiThread(
                                () -> {
                                    if (!isDestroyed() && screenVersion == before)
                                        success.done(value);
                                });
                    } catch (Exception e) {
                        runOnUiThread(
                                () -> {
                                    if (!isDestroyed() && screenVersion == before) failure.done(e);
                                });
                    }
                });
    }

    String error(Exception e) {
        if (e instanceof Network.ServiceError) {
            int status = ((Network.ServiceError) e).status;
            if (status == 429)
                return t(
                        "Too many requests. Try again later.",
                        "बहुत से अनुरोध हैं। कुछ देर बाद प्रयास करें।");
            if (status == 503 || status == 502)
                return t(
                        "The reading service is unavailable. Try local OCR or type the medicine.",
                        "सेवा उपलब्ध नहीं है। स्थानीय OCR आज़माएँ या दवा लिखें।");
        }
        return t(
                "Request failed. Check the server and connection, or continue offline.",
                "अनुरोध विफल। सर्वर और कनेक्शन जाँचें या ऑफ़लाइन जारी रखें।");
    }
}
