package in.dawaghar.care.qa;

import android.app.Activity;
import android.app.Instrumentation;
import android.app.UiAutomation;
import android.graphics.Bitmap;
import android.graphics.Rect;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.InputDevice;
import android.view.MotionEvent;
import java.io.*;
import java.util.*;
import java.util.function.Predicate;

/** A self-targeted verifier operates the separately installed citizen app through Android accessibility. */
public final class Journey extends Instrumentation {
    private static final String APP = "in.dawaghar.care";
    private static final String MAIN = APP+"/.CareActivity";
    private Bundle options;
    private UiAutomation ui;
    private final Set<String> seen = new LinkedHashSet<>();
    private String step;

    @Override public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        options = arguments;
        start();
    }
    @Override public void onStart() {
        Bundle result = new Bundle();
        String priorRadio="";
        try {
            ui = getUiAutomation();
            String mode = options.getString("mode", "guide");
            priorRadio=shell("cmd connectivity airplane-mode").trim();
            setAirplane(!mode.equals("ocr"));
            home();
            switch (mode) {
                case "guide": guide(); break;
                case "records": records(); break;
                case "stock": stock(); break;
                case "ocr": ocr(); break;
                default: throw new IllegalArgumentException(mode);
            }
            result.putString("result", mode+" passed");
        } catch(Throwable e) {
            result.putString("failure", step+" | "+e.toString()+" | visible: "+seen);
        } finally {
            if(!priorRadio.isEmpty())try{setAirplane(priorRadio.equals("enabled"));}
            catch(Exception e){result.putString("failure","Could not restore emulator connectivity: "+e);}
            finish(result.containsKey("failure")?Activity.RESULT_CANCELED:Activity.RESULT_OK,result);
        }
    }
    private void mark(String label) {
        step=label;
        Bundle b=new Bundle(); b.putString("stream","\n"+label+"\n"); sendStatus(1,b);
    }
    private static String text(CharSequence s) { return s==null?"":s.toString(); }
    private String shell(String command) throws Exception {
        ParcelFileDescriptor descriptor=ui.executeShellCommand(command);
        try(InputStream in=new ParcelFileDescriptor.AutoCloseInputStream(descriptor);
            ByteArrayOutputStream bytes=new ByteArrayOutputStream()){
            byte[] data=new byte[2048]; int n;
            while((n=in.read(data))!=-1)bytes.write(data,0,n);
            return bytes.toString("UTF-8");
        }
    }
    private void setAirplane(boolean enabled) throws Exception {
        String state=enabled?"1":"0";
        if(shell("settings get global airplane_mode_on").trim().equals(state))return;
        shell("cmd connectivity airplane-mode "+(enabled?"enable":"disable"));
        if(!shell("settings get global airplane_mode_on").trim().equals(state))throw new AssertionError("Emulator radio mode");
    }
    private void home() throws Exception {
        AccessibilityNodeInfo top=ui.getRootInActiveWindow();
        if(top!=null && text(top.getPackageName()).contains("documentsui")){
            shell("input keyevent KEYCODE_BACK");
            shell("input keyevent KEYCODE_HOME");
        }
        shell("am force-stop "+APP);
        shell("am start -W -f 0x10008000 -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n "+MAIN);
        waitNode(n->"Your medicine cabinet".equals(text(n.getText()))||
            "आपकी दवा अलमारी".equals(text(n.getText())),65000);
        if(find(exact("English"))!=null) click("English");
    }
    private List<AccessibilityNodeInfo> nodes(){
        ArrayList<AccessibilityNodeInfo> rows=new ArrayList<>();
        AccessibilityNodeInfo root=ui.getRootInActiveWindow();
        if(root==null)return rows;
        rows.add(root);
        for(int i=0;i<rows.size();i++){
            AccessibilityNodeInfo n=rows.get(i);
            for(int j=0;j<n.getChildCount();j++){
                AccessibilityNodeInfo child=n.getChild(j);
                if(child!=null)rows.add(child);
            }
        }
        return rows;
    }
    private AccessibilityNodeInfo find(Predicate<AccessibilityNodeInfo> matches){
        seen.clear();
        for(AccessibilityNodeInfo n:nodes()){
            String label=text(n.getText());
            if(label.isEmpty())label=text(n.getContentDescription());
            if(!label.isEmpty()&&seen.size()<45)seen.add(label);
            if(matches.test(n))return n;
        }
        return null;
    }
    private AccessibilityNodeInfo waitNode(Predicate<AccessibilityNodeInfo> matches,long timeout){
        long end=SystemClock.elapsedRealtime()+timeout;
        do {
            AccessibilityNodeInfo found=find(matches);
            if(found!=null)return found;
            if(seen.contains("System UI isn't responding")){
                AccessibilityNodeInfo wait=find(exact("Wait"));
                if(wait!=null)press(wait);
            }
            SystemClock.sleep(200);
        }while(SystemClock.elapsedRealtime()<end);
        throw new AssertionError("Expected control not present");
    }
    private static Predicate<AccessibilityNodeInfo> exact(String s){
        return n->s.equalsIgnoreCase(text(n.getText()))||s.equalsIgnoreCase(text(n.getContentDescription()));
    }
    private static Predicate<AccessibilityNodeInfo> contains(String s){
        String lower=s.toLowerCase(Locale.ROOT);
        return n->text(n.getText()).toLowerCase(Locale.ROOT).contains(lower)||
            text(n.getContentDescription()).toLowerCase(Locale.ROOT).contains(lower);
    }
    private AccessibilityNodeInfo seek(Predicate<AccessibilityNodeInfo> key){
        Predicate<AccessibilityNodeInfo> visible=key.and(AccessibilityNodeInfo::isVisibleToUser);
        for(int direction:new int[]{AccessibilityNodeInfo.ACTION_SCROLL_FORWARD,AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD}){
            for(int i=0;i<12;i++){
                AccessibilityNodeInfo found=find(visible);
                if(found!=null)return found;
                AccessibilityNodeInfo scroller=find(n->n.isScrollable());
                if(scroller==null||!scroller.performAction(direction))break;
                SystemClock.sleep(260);
            }
        }
        return waitNode(visible,16000);
    }
    private void click(String s){
        AccessibilityNodeInfo control=seek(exact(s));
        if(!control.isEnabled())control=waitNode(n->exact(s).test(n)&&n.isEnabled(),60000);
        press(control);
    }
    private void press(AccessibilityNodeInfo n){
        String label=text(n.getText());
        if(label.isEmpty())label=text(n.getContentDescription());
        String role=text(n.getClassName());
        n.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_SHOW_ON_SCREEN.getId());
        SystemClock.sleep(180);
        if(!n.refresh()&&!label.isEmpty()){
            AccessibilityNodeInfo ready=find(exact(label).and(node->node.isVisibleToUser()&&role.equals(text(node.getClassName()))));
            if(ready!=null)n=ready;
        }
        Rect bounds=new Rect();
        n.getBoundsInScreen(bounds);
        for(AccessibilityNodeInfo ancestor=n.getParent();ancestor!=null;ancestor=ancestor.getParent()){
            if(ancestor.isScrollable()){
                Rect viewport=new Rect();ancestor.getBoundsInScreen(viewport);
                if(!bounds.intersect(viewport))throw new AssertionError("Outside scroll viewport: "+label+" "+bounds+" vs "+viewport);
                break;
            }
        }
        AccessibilityNodeInfo target=n;
        while(target!=null && !(target.isEnabled()&&target.performAction(AccessibilityNodeInfo.ACTION_CLICK)))
            target=target.getParent();
        if(target==null){
            Rect window=new Rect();AccessibilityNodeInfo root=ui.getRootInActiveWindow();
            if(root!=null)root.getBoundsInScreen(window);
            if(!bounds.intersect(window))throw new AssertionError("Outside viewport: "+label+" "+bounds);
            long downAt=SystemClock.uptimeMillis();
            for(int type:new int[]{MotionEvent.ACTION_DOWN,MotionEvent.ACTION_UP}){
                MotionEvent event=MotionEvent.obtain(downAt,SystemClock.uptimeMillis(),type,bounds.exactCenterX(),bounds.exactCenterY(),0);
                event.setSource(InputDevice.SOURCE_TOUCHSCREEN);
                boolean accepted=ui.injectInputEvent(event,true);event.recycle();
                if(!accepted)throw new AssertionError("Could not tap "+label+" at "+bounds);
                SystemClock.sleep(60);
            }
        }
        SystemClock.sleep(240);
    }
    private void expect(String s){seek(exact(s));}
    private void has(String s){seek(contains(s));}
    private void field(String label,String value){field(label,value,false);}
    private void field(String label,String value,boolean empty){
        Predicate<AccessibilityNodeInfo> match=n->{
            if(!n.isEditable() || (empty && !text(n.getText()).isEmpty()))return false;
            AccessibilityNodeInfo linked=n.getLabeledBy();
            if(linked!=null && label.equals(text(linked.getText())))return true;
            AccessibilityNodeInfo parent=n.getParent();
            if(parent==null)return false;
            String previous="";
            for(int i=0;i<parent.getChildCount();i++){
                AccessibilityNodeInfo child=parent.getChild(i);
                if(child==null)continue;
                if(child.equals(n))return previous.equals(label);
                previous=text(child.getText());
            }
            return false;
        };
        AccessibilityNodeInfo input=seek(match);
        Bundle arg=new Bundle();arg.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,value);
        if(!input.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT,arg))throw new AssertionError("Could not edit "+label);
    }
    private void age(String value){
        press(seek(n->"Patient age range".equals(text(n.getContentDescription()))));
        click(value);
    }
    private void guide() throws Exception {
        mark("Browse real infant age bounds and public source");
        click("Medicine uses and differences");click("Paracetamol");
        age("2 to under 3 months"); field("Topic within this medicine (optional)","weight");
        click("Find source passages"); has("over 4 kg"); has("37 weeks"); has("United Kingdom · Paracetamol for children");
        click("Listen to these passages");has("37 weeks");
        age("Under 2 months"); expect("No sourced passage covers this question and age range.");
        field("Topic within this medicine (optional)","quartztest");
        click("Find source passages"); expect("No sourced passage covers this question and age range.");
        mark("Hindi public categories and narrow-screen screenshot");
        home();click("हिन्दी");click("दवाओं के उपयोग और अंतर");expect("दवा मार्गदर्शिका");expect("पैरासिटामोल");
        if("yes".equals(options.getString("screenshot"))){
            Bitmap b=ui.takeScreenshot();
            if(b==null)throw new AssertionError("Public screenshot unavailable");
            File output=new File(getTargetContext().getFilesDir(),"guide-hi.png");
            try(FileOutputStream file=new FileOutputStream(output)){b.compress(Bitmap.CompressFormat.PNG,100,file);}
            b.recycle();
        }
        home();
    }
    private void records() throws Exception {
        String key="SyntheticShelf"+Long.toHexString(System.currentTimeMillis());
        String problem=key+" fever";
        String date=java.time.LocalDate.now().minusDays(1+new Random().nextInt(8000)).toString();
        String entry=date+" · Paracetamol 500 mg, Metformin 500 mg";
        mark("Confirm two medicines and a refill count on device");
        click("Add a prescription");
        field("Prescription date (YYYY-MM-DD)",date);
        age("18 to 64 years");field("Problem in your own words (optional)",problem);
        field("Medicine name, strength and form","Paracetamol 500 mg");
        click("Refill stock (optional)");field("Amount counted","14");field("Amount used per day, as prescribed","2");
        click("Add another medicine");field("Medicine name, strength and form","Metformin 500 mg",true);
        click("Confirm and save on this phone");expect("Estimated complete days left: 7");expect("Metformin 500 mg");
        mark("Restart app and retrieve by problem and age");
        home();click("My prescriptions and refills");
        field("Find a medicine or recorded problem",key);
        age("2 to 5 years");click("Find records");expect("No matching saved prescriptions.");
        age("18 to 64 years");field("Find a medicine or recorded problem","बुखार");click("Find records");
        expect(entry);
        field("Find a medicine or recorded problem",key);click("Find records");
        click(entry);
        expect(problem);
        mark("Update counted stock, reopen and delete");
        click("Edit prescription or update stock");field("Amount counted","6");click("Confirm and save on this phone");
        expect("Estimated complete days left: 3");home();click("My prescriptions and refills");
        field("Find a medicine or recorded problem",key);click("Find records");
        click(entry);expect("Estimated complete days left: 3");
        click("Delete record");click("Delete");field("Find a medicine or recorded problem",key);click("Find records");
        expect("No matching saved prescriptions.");
    }
    private void settings(String service) {
        click("Server settings");field("HTTPS server address",service);click("Save server address");
        expect("Your medicine cabinet");
    }
    private void findCentres(){
        for(int attempt=0;attempt<3;attempt++){
            seek(exact("Check centres and partner stock")).performAction(
                AccessibilityNodeInfo.AccessibilityAction.ACTION_SHOW_ON_SCREEN.getId());
            AccessibilityNodeInfo action=waitNode(n->exact("Check centres and partner stock").test(n)&&n.isEnabled(),45000);
            press(action);
            long end=SystemClock.elapsedRealtime()+8000;
            while(SystemClock.elapsedRealtime()<end){
                if(find(contains("Lucknow"))!=null||find(contains("Directory listing"))!=null)return;
                SystemClock.sleep(350);
            }
        }
        has("Lucknow");
    }
    private void stock() throws Exception {
        mark("Edit server settings and open offline UP directory");
        click("Server settings");field("HTTPS server address","http://example.invalid");click("Save server address");
        expect("HTTPS server address");field("HTTPS server address","");click("Save server address");
        settings("");click("Find a pharmacy");
        field("Uttar Pradesh PIN code","226001");findCentres();has("Lucknow");
        mark("Device voice fallback preserves typed pack search");
        boolean speechAvailable=!shell("cmd package resolve-activity --brief -a android.speech.action.RECOGNIZE_SPEECH")
            .toLowerCase(Locale.ROOT).contains("no activity found");
        click("Use device voice search");
        AccessibilityNodeInfo active=ui.getRootInActiveWindow();
        if(speechAvailable && active!=null && !APP.equals(text(active.getPackageName()))) {
            shell("input keyevent 4");
        }
        field("Medicine name, ingredient or pack code","23");click("Find packs");
        press(seek(contains("Paracetamol Tablets IP 500 mg ·")));
        click("Check centres and partner stock");has("Offline Jan Aushadhi estimate");has("Paracetamol Tablets IP 500 mg · 1 × ₹6.56");
        has("Set a server address for live stock");
        mark("A pending catalogue price stays outside the offline total");
        field("Medicine name, ingredient or pack code","701");click("Find packs");
        press(seek(contains("Pilocarpine Eye Drops IP 2% W/V · 10 ml Vial · MRP pending")));
        click("Check centres and partner stock");
        has("Outside this total · Pilocarpine Eye Drops IP 2% W/V");
        has("Medicines ₹6.56 + return travel");
        String server=options.getString("server","");
        if(!server.isEmpty()){
            mark("Connected partner quote through the actual medicine search");
            setAirplane(false);
            home();settings(server);click("Find a pharmacy");
            mark("Select paracetamol and metformin on the connected stock screen");
            field("Medicine name, ingredient or pack code","23");click("Find packs");
            press(seek(contains("Paracetamol Tablets IP 500 mg ·")));
            field("Medicine name, ingredient or pack code","145");click("Find packs");
            press(seek(contains("Metformin Hydrochloride Tablets IP 500mg ·")));
            mark("Submit the selected two packs and verify both shops and route total");
            field("Uttar Pradesh PIN code","226001");
            if(shell("dumpsys input_method").contains("mInputShown=true"))shell("input keyevent KEYCODE_BACK");
            click("Check centres and partner stock");
            has(options.getString("stockLabel","Live stock is unknown here.").replace("%20"," "));
            if(options.containsKey("stockLabel")) {
                seek(n->{String row=text(n.getText());return row.contains("QA Pharmacy East")&&row.contains("reported available")&&row.contains("₹5.00");});
                seek(n->{String row=text(n.getText());return row.contains("QA Pharmacy West")&&row.contains("reported available")&&row.contains("₹6.00");});
                seek(n->{String row=text(n.getText());return row.contains("QA Pharmacy East")&&row.contains("reported sold out");});
                seek(n->{String row=text(n.getText());return row.contains("QA Pharmacy Replies")&&row.contains("pharmacist confirmed this quantity")&&!row.contains("₹");});
                seek(n->{String row=text(n.getText());return row.contains("QA Pharmacy Replies")&&row.contains("cannot supply this quantity");});
                seek(n->{String row=text(n.getText());return row.contains("QA Pharmacy West")&&row.contains("unconfirmed");});
                seek(n->{String route=text(n.getText());return route.contains("₹11.00")&&route.contains("QA Pharmacy East")
                    &&route.contains("QA Pharmacy West")&&route.contains("km");});
                has("Cheapest confirmed Jan Aushadhi generic");
                has("Jan Aushadhi catalogue estimates. Call to confirm stock.");
                field("Estimated return travel fare (₹ per km)","0");
                if(shell("dumpsys input_method").contains("mInputShown=true"))shell("input keyevent KEYCODE_BACK");
                click("Check centres and partner stock");
                has("Medicines ₹11.00 + return travel ₹0.00 = ₹11.00");
            }
        }
    }
    private void ocr() throws Exception {
        String server=options.getString("server","");
        if(server.isEmpty())throw new IllegalArgumentException("Synthetic OCR needs an isolated service");
        mark("Select synthetic photo through Android system picker");
        settings(server);click("Add a prescription");click("Choose a prescription photo");
        waitNode(n->text(n.getPackageName()).contains("documentsui"),35000);
        String sample="dawaghar-qa-label.png";
        Predicate<AccessibilityNodeInfo> file=n->sample.equals(text(n.getText()))||
            text(n.getContentDescription()).startsWith(sample+",");
        AccessibilityNodeInfo listed=null;
        try{listed=waitNode(file,6000);}catch(AssertionError waitForStorage){}
        if(listed==null){
            click("Show roots");
            AccessibilityNodeInfo internal=find(contains("Android SDK built for"));
            if(internal==null)internal=find(exact("Internal storage"));
            if(internal!=null){press(internal);click("Download");}else click("Downloads");
            listed=seek(file);
        }
        mark("Open the indexed synthetic file and return to the prescription form");
        AccessibilityNodeInfo listMode=find(exact("List view"));
        if(listMode!=null)press(listMode);
        shell("input keyevent KEYCODE_TAB");
        listed=seek(file);
        AccessibilityNodeInfo focus=listed;
        while(focus!=null&&!(focus.isFocusable()&&focus.performAction(AccessibilityNodeInfo.ACTION_FOCUS)))
            focus=focus.getParent();
        if(focus!=null)shell("input keyevent KEYCODE_ENTER");else press(listed);
        SystemClock.sleep(500);
        if(find(exact("Open"))!=null)click("Open");
        AccessibilityNodeInfo picker=ui.getRootInActiveWindow();
        if(picker!=null&&text(picker.getPackageName()).contains("documentsui")&&find(file)!=null)press(seek(file));
        mark("Opt in to local OCR and confirm a read medicine");
        click("Send to my server for local OCR");
        waitNode(contains("Select medicine names you verified"),90000);
        Predicate<AccessibilityNodeInfo> printed=n->{
            String label=text(n.getText()).toLowerCase(Locale.ROOT);
            return label.contains("paracetamol")&&label.matches(".*\\b500\\s*mg\\b.*")&&label.contains("tablet");
        };
        AccessibilityNodeInfo draft=seek(printed);
        if(draft.isChecked())throw new AssertionError("OCR draft was selected before citizen review");
        if("yes".equals(options.getString("cloud"))){
            click("Cancel");
            mark("Explicitly send the synthetic label to Gemini and verify its editable fields");
            click("Send this photo to Gemini");
            waitNode(contains("Select medicine names you verified"),90000);
            draft=seek(printed);
            if(draft.isChecked())throw new AssertionError("Gemini draft was selected before citizen review");
        }
        press(draft);click("Add selected");
        seek(n->n.isEditable()&&printed.test(n));
    }
}
