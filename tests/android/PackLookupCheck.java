package in.dawaghar.care;

import java.util.Collections;
import java.util.Map;

public final class PackLookupCheck {
    private static final Map<String,String> HINDI=Collections.singletonMap("पैरासिटामोल","paracetamol");
    private static void expect(boolean expected,String query,String label){
        boolean actual=new PackLookup(query,HINDI).matches("23",label);
        if(actual!=expected)throw new AssertionError(query+" / "+label+" → "+actual);
    }
    public static void main(String[] args){
        expect(true,"पैरासिटामोल ५०० एमजी","Paracetamol Tablets IP 500 mg");
        expect(false,"Paracetamol 500 mg","Paracetamol Tablets IP 1500 mg");
        expect(false,"Example 25 mcg","Example 25 mg");
        expect(false,"Example 0.5 mg","Example 5 mg");
        expect(true,"Example 0,5 mg","Example 0.5 mg");
        expect(false,"Example 50 mg/5 ml","Example 50 mg/ml");
        expect(false,"Amoxicillin 125 mg","Amoxicillin 500 mg and Clavulanate 125 mg");
        expect(false,"Metformin SR 500 mg","Metformin 500 mg Tablets");
        expect(true,"Metformin SR 500 mg","Metformin SR Tablets 500 mg");
        expect(true,"23","Paracetamol Tablets IP 500 mg");
        expect(false,"500","Ibuprofen 500 mg");
        System.out.println("11 native catalogue checks passed.");
    }
}
