import type {T} from "./common";

const destinations = {
  find: [["/","Find medicine","दवा खोजें"], ["/plan","Compare pharmacies","दुकानों की तुलना"], ["/directory","Public pharmacies","सरकारी दवा केंद्र"]],
  health: [["/illness","Illness search","बीमारी खोजें"], ["/guide","Medicine guide","दवा की जानकारी"], ["/programmes","Government schemes","सरकारी योजनाएँ"]],
  cabinet: [["/records","Prescriptions","पर्चे"], ["/refills","Refills","रीफ़िल"], ["/medicines","My medicines","मेरी दवाएँ"]],
};
export function SiteNavigation({path, t, hi, toggle, signedIn}: {
  path:string; t:T; hi:boolean; toggle:()=>void; signedIn:boolean;
}) {
  const section=Object.entries(destinations).find(([,links])=>links.some(([url])=>url===path))?.[0];
  const groups=[["find","/","Medicine finder","दवा खोज"],["health","/illness","Health library","स्वास्थ्य जानकारी"],
    ["cabinet","/records","My cabinet","मेरी अलमारी"]];
  return <>
    <a className="skipLink" href="#main-content">{t("Skip to content","मुख्य भाग पर जाएँ")}</a>
    <div className="mast"><header className="finderBar">
      <a href="/" className="brand" aria-label="DawaGhar"><span className="cross" aria-hidden="true">✚</span>DawaGhar</a>
      <nav className="primaryNav" aria-label={t("Main navigation","मुख्य नेविगेशन")}>
        {groups.map(([id,url,en,hi])=><a key={id} href={url} aria-current={section===id?"true":undefined}>{t(en,hi)}</a>)}
      </nav>
      <div className="headerActions"><button className="lang" onClick={toggle} lang={hi?"en":"hi"}>{hi?"English":"हिन्दी"}</button>
        <a className="accountLink" aria-current={path==="/account"?"page":undefined} href="/account">{signedIn?t("Account","खाता"):t("Sign in","साइन इन")}</a></div>
    </header></div>
    {section&&<nav className="sectionNav" aria-label={t("Section navigation","अनुभाग नेविगेशन")}>
      {destinations[section as keyof typeof destinations].map(([url,en,hi])=><a key={url} aria-current={path===url?"page":undefined} href={url}>{t(en,hi)}</a>)}
    </nav>}
  </>;
}
export function Steps({current,t}:{current:number;t:T}){
  const labels=[t("Find medicine","दवा खोजें"),t("Confirm packs","पैक की पुष्टि"),t("Compare shops","दुकानें देखें")];
  return <ol className="journeySteps" aria-label={t("Pharmacy search progress","दवा खोज की प्रगति")}>
    {labels.map((label,i)=><li key={i} aria-current={current===i+1?"step":undefined} className={i+1<current?"done":undefined}>
      <span aria-hidden="true">{i+1<current?"✓":i+1}</span>{label}</li>)}
  </ol>;
}
export function SiteFooter({t}:{t:T}){
  return <footer className="finderFoot"><span>DawaGhar</span><nav aria-label={t("More services","अन्य सेवाएँ")}>
    <a href="/downloads/DawaGhar.apk" download>{t("Android app","Android ऐप")}</a>
    <a href="/partners.html">{t("Pharmacy desk","दुकान डेस्क")}</a>
    <a href="/shortages.html">{t("District reports","ज़िला रिपोर्ट")}</a>
  </nav></footer>;
}
