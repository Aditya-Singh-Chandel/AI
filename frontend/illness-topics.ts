// Each path is the specific patient guide for the topic. Aliases include common Hindi spellings.
export type Topic = {slug:string; en:string; hi:string; aliases:string; guide:string; question:[string,string]};
function topic(path:string,en:string,hi:string,aliases:string,englishQuestion:string,hindiQuestion:string):Topic{
  return {slug:path.split("/").pop()!,en,hi,aliases,guide:"https://www.nhs.uk/"+path+"/",question:[englishQuestion,hindiQuestion]};
}
export const topics = [
  topic("symptoms/fever-in-adults","Fever in adults","वयस्कों में बुखार","high temperature bukhar bukhaar तापमान","Which changes should prompt me to seek care?","किन बदलावों पर मुझे इलाज के लिए जाना चाहिए?"),
  topic("symptoms/fever-in-children","Fever in children","बच्चों में बुखार","high temperature child baby kids bukhar bukhaar bachche बच्चा बच्चे शिशु","Which signs should I watch for in a child of this age?","इस उम्र के बच्चे में मुझे किन संकेतों पर ध्यान देना चाहिए?"),
  topic("conditions/common-cold","Common cold","सर्दी-जुकाम","cough runny nose sardi jukam zukam जुकाम ज़ुकाम खाँसी खांसी","Could any of my cold medicines contain the same ingredient?","क्या मेरी सर्दी की दवाओं में एक ही घटक दोबारा है?"),
  topic("symptoms/headaches","Headaches","सिरदर्द","headache head pain sir dard सिर दर्द","Which headache patterns should I record?","सिरदर्द के कौन से लक्षण लिखकर लाऊँ?"),
  topic("conditions/allergies","Allergies","एलर्जी","allergy sneezing elerji छींक","What should I record about possible triggers?","संभावित वजहों के बारे में क्या लिखना चाहिए?"),
  topic("conditions/type-2-diabetes","Type 2 diabetes","टाइप 2 मधुमेह","sugar glucose madhumeh shugar शुगर चीनी डायबिटीज","Which readings should I bring to my next review?","अगली जाँच में कौन सी रीडिंग साथ लाऊँ?"),
  topic("conditions/high-blood-pressure","High blood pressure","उच्च रक्तचाप","hypertension high bp raktchap बीपी ब्लड प्रेशर","How should I record my blood pressure readings?","रक्तचाप की रीडिंग कैसे लिखूँ?"),
  topic("conditions/dengue","Dengue","डेंगू","dengu dengi dengue fever डेंगु मच्छर","Which warning signs need urgent assessment?","किन चेतावनी संकेतों पर तुरंत जाँच करानी चाहिए?"),
  topic("conditions/malaria","Malaria","मलेरिया","maleriya mosquito chills मच्छर कंपकंपी","Where can I get assessed and tested locally?","पास में जाँच और परीक्षण कहाँ करवा सकता हूँ?"),
  topic("conditions/typhoid-fever","Typhoid fever","टाइफाइड","taifaid typhoid enteric टायफाइड मियादी","Which tests or earlier reports will help at the visit?","मुलाकात में कौन सी जाँच या पुरानी रिपोर्ट उपयोगी होंगी?"),
  topic("conditions/tuberculosis-tb","Tuberculosis (TB)","तपेदिक (टीबी)","tb t b kshay rog cough टी बी क्षय खांसी","Where can I ask about local TB testing and follow-up?","स्थानीय टीबी जाँच और फॉलो-अप के बारे में कहाँ पूछूँ?"),
  topic("conditions/asthma","Asthma","दमा","dama asthama wheeze breath अस्थमा साँस सांस","Can someone check how I use my prescribed inhaler?","क्या कोई मेरे लिखे हुए इनहेलर को इस्तेमाल करने का तरीका जाँच सकता है?"),
  topic("conditions/pneumonia","Pneumonia","निमोनिया","nimoniya chest infection फेफड़े","Which breathing changes need urgent care?","साँस में किन बदलावों पर तुरंत इलाज चाहिए?"),
  topic("conditions/flu","Flu (influenza)","फ्लू","influenza flu viral इन्फ्लुएंजा","When should I contact the clinic again?","मुझे दोबारा क्लिनिक से कब संपर्क करना चाहिए?"),
  topic("symptoms/diarrhoea-and-vomiting","Diarrhoea and vomiting","दस्त और उल्टी","diarrhea loose motion vomiting dast ulti उलटी लूज मोशन","What signs of fluid loss should I watch for?","पानी की कमी के किन संकेतों पर ध्यान दूँ?"),
  topic("conditions/dehydration","Dehydration","पानी की कमी","dehydrated nirjalikaran pani ki kami निर्जलीकरण प्यास","How can I tell when fluid loss needs medical attention?","कैसे पहचानूँ कि पानी की कमी में चिकित्सा सहायता चाहिए?"),
  topic("conditions/iron-deficiency-anaemia","Iron deficiency anaemia","आयरन की कमी से एनीमिया","anemia anaemia khoon ki kami खून की कमी अनीमिया","Which blood test results should I bring?","खून की किन जाँचों की रिपोर्ट साथ लाऊँ?"),
  topic("conditions/underactive-thyroid-hypothyroidism","Underactive thyroid","हाइपोथायरॉइडिज़्म","thyroid hypothyroidism थायरॉयड थायराइड","When are my next thyroid tests due?","मेरी अगली थायरॉइड जाँच कब होनी है?"),
  topic("conditions/migraine","Migraine","माइग्रेन","migren migraine headache सिरदर्द","What should I note about the timing of each episode?","हर बार दर्द के समय के बारे में क्या लिखूँ?"),
  topic("conditions/ear-infections","Ear infections","कान का संक्रमण","earache ear pain kaan dard कान दर्द","Should my ear or hearing be checked?","क्या मेरे कान या सुनने की जाँच होनी चाहिए?"),
  topic("conditions/conjunctivitis","Conjunctivitis","आँख आना","pink eye aankh ana आंख आना लाल आँख","Which eye symptoms need a prompt examination?","आँख के किन लक्षणों की जल्दी जाँच होनी चाहिए?"),
  topic("conditions/urinary-tract-infections-utis","Urinary tract infection","मूत्र मार्ग संक्रमण","uti urine infection peshab burning पेशाब जलन","Do I need a urine test?","क्या मुझे पेशाब की जाँच की ज़रूरत है?"),
  topic("conditions/osteoarthritis","Osteoarthritis","जोड़ों का घिसाव","arthritis joint pain gathiya गठिया जोड़ दर्द","What should I record about stiffness and movement?","अकड़न और चलने-फिरने के बारे में क्या लिखूँ?"),
  topic("conditions/atopic-eczema","Atopic eczema","एक्जिमा","eczema skin rash khujli खुजली त्वचा","Which changes to my skin should I show the clinician?","त्वचा के कौन से बदलाव डॉक्टर को दिखाऊँ?"),
  topic("conditions/chickenpox","Chickenpox","छोटी माता","chicken pox chhoti mata चिकनपॉक्स","What should I tell the clinic before attending?","क्लिनिक पहुँचने से पहले क्या बताना चाहिए?"),
  topic("conditions/measles","Measles","खसरा","khasra measles rash खसरा दाने","Should I call ahead before visiting the clinic?","क्या क्लिनिक जाने से पहले फ़ोन करना चाहिए?"),
  topic("conditions/hepatitis-a","Hepatitis A","हेपेटाइटिस ए","jaundice peeliya piliya पीलिया","Which symptoms and test dates should I note?","कौन से लक्षण और जाँच की तारीखें लिखनी चाहिए?"),
  topic("conditions/heat-exhaustion-heatstroke","Heat exhaustion and heatstroke","गर्मी से थकान और लू","heat stroke loo garmi लू गर्मी","Which signs of heat illness require emergency care?","गर्मी लगने के किन संकेतों में आपातकालीन देखभाल चाहिए?")
];
