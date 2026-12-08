package in.dawaghar.offlineqa;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.*;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.system.Os;
import android.view.View;
import android.view.ViewGroup;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.TextView;

import java.io.*;
import java.util.*;

public final class OfflineOcr extends Instrumentation {
    private Activity activity;
    private File photo;
    private String originalServer;
    private final StringBuilder output = new StringBuilder();

    private void report(String value) {
        output.append(value).append('\n');
        Bundle s = new Bundle();
        s.putString("stream", value + "\n");
        sendStatus(1, s);
    }

    private static void check(boolean ok, String detail) {
        if (!ok) throw new AssertionError(detail);
    }

    @Override
    public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        start();
    }

    @Override
    public void onStart() {
        Bundle result = new Bundle();
        try {
            Intent intent =
                    new Intent()
                            .setClassName("in.dawaghar.care", "in.dawaghar.care.CareActivity")
                            .addFlags(
                                    Intent.FLAG_ACTIVITY_NEW_TASK
                                            | Intent.FLAG_ACTIVITY_CLEAR_TASK);
            activity = startActivitySync(intent);
            waitForIdleSync();
            report("App opened.");
            if (findView("Add a prescription") == null) click("English");
            click("Server settings");
            EditText server = serverField();
            originalServer = server.getText().toString();
            runOnMainSync(() -> server.setText(""));
            click("Save server address");
            click("Add a prescription");
            String[] english = {
                "SYNTHETIC CLINIC",
                "Patient: Example Person   Age: 34",
                "Diagnosis: mild symptoms",
                "Rx:",
                "Paracetamol 500 mg tablets",
                "Metformin 500 mg SR tablets BD",
                "Follow up in 5 days"
            };
            pick(english);
            waitView("Set a server address for photo reading");
            click("Read on this phone (offline)");
            Map<String, Boolean> found = readDialog();
            check(
                    found.keySet()
                            .equals(
                                    new LinkedHashSet<>(
                                            Arrays.asList(
                                                    "Paracetamol 500 mg tablets",
                                                    "Metformin 500 mg SR tablets"))),
                    "Unexpected medicine candidates: " + found);
            check(!found.containsValue(true), "Candidates were preselected.");
            for (String name : found.keySet()) tapDialog(name);
            tapDialog("Add selected");
            waitView("Metformin 500 mg SR tablets");
            check(
                    findView("Paracetamol 500 mg tablets") instanceof EditText,
                    "Missing editable medicine.");
            report(
                    "The English page produced two unchecked candidates with 2/2 names, strengths"
                            + " and forms. The reader preserved SR and excluded BD and identifying"
                            + " details.");
            click("Read on this phone (offline)");
            waitView("These medicine lines are already in your prescription.");
            report("Rescan preserved the two reviewed lines.");
            rapidSaveDuringReplacement();
            pick(
                    new String[] {
                        "Synthetic Clinic",
                        "Patient: Example Person",
                        "Diagnosis: seasonal symptoms",
                        "Follow up after 5 days"
                    });
            click("Read on this phone (offline)");
            waitView("No medicine identified. Enter the name from your prescription.");
            report(
                    "The page of clinical notes produced an empty result and preserved the reviewed"
                            + " rows.");
            pick(new String[] {"रोगी का नाम: उदाहरण", "पैरासिटामोल ५०० मिलीग्राम", "उम्र: ३४"});
            click("Read on this phone (offline)");
            Map<String, Boolean> hindi = readDialog();
            boolean exact = hindi.containsKey("पैरासिटामोल ५०० मिलीग्राम");
            report(
                    "Hindi candidates "
                            + hindi
                            + ". Exact name, strength and unit together = "
                            + exact);
            check(
                    exact && hindi.size() == 1 && !hindi.containsValue(true),
                    "Hindi exact field check failed.");
            tapDialog("Cancel");
            click("Confirm and save on this phone");
            waitView("Edit prescription or update stock");
            check(
                    findView("View stored prescription photo") == null,
                    "A replaced photo was attached without permission.");
            click("Delete record");
            tapDialog("Delete");
            waitView("Add a prescription");
            report("The saved synthetic record had no attachment. Deleted the temporary record.");
            click("Add a prescription");
            org.json.JSONObject drafts = new org.json.JSONObject();
            for (String filename : getContext().getAssets().list("")) {
                if (!filename.endsWith(".png")) continue;
                if (photo != null) photo.delete();
                photo = File.createTempFile("handwriting-", ".png", activity.getCacheDir());
                try (InputStream input = getContext().getAssets().open(filename);
                     OutputStream out = new FileOutputStream(photo)) {
                    byte[] bytes = new byte[8192];
                    int count;
                    while ((count = input.read(bytes)) != -1) out.write(bytes, 0, count);
                }
                pickUri(Uri.fromFile(photo));
                click("Read on this phone (offline)");
                Map<String, Boolean> candidates = readDialog();
                check(!candidates.containsValue(true), "A handwriting candidate was preselected.");
                if (!candidates.isEmpty()) tapDialog("Cancel");
                drafts.put(filename.substring(0, filename.length() - 4),
                           android.text.TextUtils.join("\n", candidates.keySet()));
            }
            result.putString("handwriting", drafts.toString());
            result.putString("stream", output + "PASS\n");
        } catch (Throwable e) {
            StringWriter trace = new StringWriter();
            e.printStackTrace(new PrintWriter(trace));
            result.putString("stream", output + "FAIL\n" + trace);
        } finally {
            if (photo != null) photo.delete();
            if (originalServer != null && !originalServer.isEmpty())
                try {
                    activity =
                            startActivitySync(
                                    new Intent()
                                            .setClassName(
                                                    "in.dawaghar.care",
                                                    "in.dawaghar.care.CareActivity")
                                            .addFlags(
                                                    Intent.FLAG_ACTIVITY_NEW_TASK
                                                            | Intent.FLAG_ACTIVITY_CLEAR_TASK));
                    click("Server settings");
                    EditText server = serverField();
                    runOnMainSync(() -> server.setText(originalServer));
                    click("Save server address");
                } catch (Exception e) {
                    result.putString(
                            "stream",
                            result.getString("stream")
                                    + "Unable to restore the QA service setting.\nFAIL\n");
                }
            finish(
                    result.getString("stream").endsWith("PASS\n")
                            ? Activity.RESULT_OK
                            : Activity.RESULT_CANCELED,
                    result);
        }
    }

    private View walk(View view, String key) {
        if (view instanceof TextView && key.contentEquals(((TextView) view).getText())) return view;
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) {
                View found = walk(group.getChildAt(i), key);
                if (found != null) return found;
            }
        }
        return null;
    }

    private View findView(String key) {
        final View[] result = {null};
        runOnMainSync(() -> result[0] = walk(activity.getWindow().getDecorView(), key));
        return result[0];
    }

    private EditText serverField() {
        final ArrayList<EditText> edits = new ArrayList<>();
        runOnMainSync(() -> fields(activity.getWindow().getDecorView(), edits));
        check(edits.size() == 1, "Expected one server address field.");
        return edits.get(0);
    }

    private void fields(View view, List<EditText> found) {
        if (view instanceof EditText) {
            found.add((EditText) view);
            return;
        }
        if (view instanceof ViewGroup) {
            ViewGroup g = (ViewGroup) view;
            for (int i = 0; i < g.getChildCount(); i++) fields(g.getChildAt(i), found);
        }
    }

    private View waitView(String key) throws Exception {
        long until = SystemClock.uptimeMillis() + 65000;
        while (SystemClock.uptimeMillis() < until) {
            View v = findView(key);
            if (v != null) return v;
            Thread.sleep(200);
        }
        throw new AssertionError("Missing view: " + key);
    }

    private void click(String key) throws Exception {
        View view = waitView(key);
        runOnMainSync(view::performClick);
    }

    private void pick(String[] rows) throws Exception {
        if (photo != null) photo.delete();
        photo = File.createTempFile("offline-ocr-", ".png", activity.getCacheDir());
        Bitmap b = Bitmap.createBitmap(1220, 90 * rows.length + 36, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(b);
        c.drawColor(Color.WHITE);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setTextSize(43);
        p.setColor(Color.BLACK);
        p.setTypeface(Typeface.create("sans-serif", Typeface.NORMAL));
        for (int i = 0; i < rows.length; i++) c.drawText(rows[i], 24, 72 + i * 90, p);
        try (FileOutputStream out = new FileOutputStream(photo)) {
            b.compress(Bitmap.CompressFormat.PNG, 100, out);
        } finally {
            b.recycle();
        }
        pickUri(Uri.fromFile(photo));
        waitView("Read on this phone (offline)");
    }

    private void rapidSaveDuringReplacement() throws Exception {
        String consent = "Keep this photo inside my encrypted record";
        click(consent);
        check(
                ((CheckBox) waitView(consent)).isChecked(),
                "The previous photo should have explicit consent.");
        File folder = activity.getCacheDir();
        File unreadable = File.createTempFile("unreadable-", ".png", folder);
        try {
            pickUri(Uri.fromFile(unreadable));
            check(
                    ((CheckBox) waitView(consent)).isChecked(),
                    "Could not recover the previous image after a failed replacement.");
        } finally {
            unreadable.delete();
        }
        File fifo = new File(folder, "offline-ocr-" + UUID.randomUUID() + ".pipe");
        File ready = File.createTempFile("replacement-", ".png", folder);
        Os.mkfifo(fifo.getAbsolutePath(), 0600);
        try {
            Bitmap blank = Bitmap.createBitmap(40, 40, Bitmap.Config.ARGB_8888);
            blank.eraseColor(Color.WHITE);
            ByteArrayOutputStream data = new ByteArrayOutputStream();
            try {
                blank.compress(Bitmap.CompressFormat.PNG, 100, data);
            } finally {
                blank.recycle();
            }
            byte[] bytes = data.toByteArray();
            try (FileOutputStream replacement = new FileOutputStream(ready)) {
                replacement.write(bytes);
            }
            pickUri(Uri.fromFile(fifo));
            waitView("Opening the chosen photo…");
            // The first bounds read cannot finish before this descriptor provides its bytes.
            // Subsequent bitmap and EXIF reads open the complete regular file at the same URI.
            try (FileOutputStream firstRead = new FileOutputStream(fifo)) {
                check(findView(consent) == null, "Previous attachment consent remained visible.");
                click("Confirm and save on this phone");
                Os.rename(ready.getAbsolutePath(), fifo.getAbsolutePath());
                firstRead.write(bytes);
            }
            waitView("Read on this phone (offline)");
            check(
                    !((CheckBox) waitView(consent)).isChecked(),
                    "A new photo inherited attachment consent.");
            click("Read on this phone (offline)");
            waitView("No medicine identified. Enter the name from your prescription.");
            check(
                    findView("Paracetamol 500 mg tablets") instanceof EditText,
                    "Rapid save left the prescription editor.");
            report(
                    "Saving during a delayed replacement kept the editor open and cleared the"
                            + " previous image consent.");
        } finally {
            fifo.delete();
            ready.delete();
        }
    }

    private void pickUri(Uri uri) throws Exception {
        IntentFilter filter = new IntentFilter(Intent.ACTION_OPEN_DOCUMENT);
        filter.addCategory(Intent.CATEGORY_OPENABLE);
        filter.addDataType("image/*");
        ActivityMonitor picker =
                addMonitor(
                        filter,
                        new ActivityResult(Activity.RESULT_OK, new Intent().setData(uri)),
                        true);
        try {
            click("Choose a prescription photo");
            waitForIdleSync();
            check(
                    picker.getHits() == 1,
                    "The app did not request an image from the system file picker.");
        } finally {
            removeMonitor(picker);
        }
    }

    private AccessibilityNodeInfo lookup(AccessibilityNodeInfo n, String key) {
        if (n == null) return null;
        if (key.equalsIgnoreCase(String.valueOf(n.getText()))) return n;
        for (int i = 0; i < n.getChildCount(); i++) {
            AccessibilityNodeInfo found = lookup(n.getChild(i), key);
            if (found != null) return found;
        }
        return null;
    }

    private void tapDialog(String key) throws Exception {
        for (int attempt = 0; attempt < 25; attempt++) {
            AccessibilityNodeInfo n = lookup(getUiAutomation().getRootInActiveWindow(), key);
            while (n != null) {
                if (n.performAction(AccessibilityNodeInfo.ACTION_CLICK)) {
                    waitForIdleSync();
                    return;
                }
                n = n.getParent();
            }
            Thread.sleep(200);
        }
        throw new AssertionError("Missing dialog control: " + key);
    }

    private void choices(AccessibilityNodeInfo n, Map<String, Boolean> names) {
        if (n == null) return;
        if (n.isCheckable() && n.getText() != null)
            names.put(n.getText().toString(), n.isChecked());
        for (int i = 0; i < n.getChildCount(); i++) choices(n.getChild(i), names);
    }

    private Map<String, Boolean> readDialog() throws Exception {
        long until = SystemClock.uptimeMillis() + 90000;
        while (SystemClock.uptimeMillis() < until) {
            AccessibilityNodeInfo root = getUiAutomation().getRootInActiveWindow();
            if (lookup(root, "Select medicine names you verified") != null) {
                Map<String, Boolean> found = new LinkedHashMap<>();
                choices(root, found);
                return found;
            }
            if (findView("No medicine identified. Enter the name from your prescription.") != null)
                return new LinkedHashMap<>();
            Thread.sleep(250);
        }
        throw new AssertionError("The installed reader timed out.");
    }
}
