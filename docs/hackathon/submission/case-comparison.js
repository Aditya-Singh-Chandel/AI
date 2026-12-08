"use strict";

function caseCover(closing) {
  if (closing) {
    return '<article class="counter-slip"><div class="slip-top">GOMTI CARE <span>गोमती केयर</span></div>' +
      '<h2>Pickup confirmed <small>दुकान ने पुष्टि की</small></h2>' +
      '<div class="receipt-line"><span>Paracetamol 500 mg<br><small>15 needed · 2 packs of 10</small></span><b>₹36</b></div>' +
      '<div class="receipt-line"><span>Cetirizine 10 mg<br><small>10 needed · 1 pack of 10</small></span><b>₹20</b></div>' +
      '<div class="slip-total"><span>Total / कुल</span><strong>₹56</strong></div>' +
      '<div class="slip-foot">₹60 budget · ₹4 left / चार रुपये बचे</div></article>';
  }
  return '<article class="counter-slip"><div class="slip-top">LUCKNOW <span>दवा की पर्ची</span></div>' +
    '<h2>Paracetamol <small>500 mg · plain tablet</small></h2>' +
    '<div class="receipt-line"><span>Brand offer<br><small>1 strip of 15 · example shop quote</small></span><b>₹36</b></div>' +
    '<div class="receipt-line"><span>Jan Aushadhi #23<br><small>2 packs of 10 · catalogue MRP</small></span><b>₹13.12</b></div>' +
    '<div class="slip-foot">15 tablets prescribed / पर्चे पर 15 गोलियाँ</div></article>';
}

function speechPanel() {
  return card("Speak to DawaGhar · दवा का नाम बोलें", "हिन्दी",
    '<div class="voice-wave" aria-hidden="true">' +
    [18,32,54,30,71,46,88,49,28,64,86,40,57,20,48,34,12].map(h => '<i style="height:'+h+'%"></i>').join("") +
    '</div>' +
    (state.voice ? '<div class="inputs">'+input("transcript","Heard / फ़ोन ने सुना",state.transcript)+'</div>' +
      actions(act("playquery","Listen to checked line","जाँची पंक्ति सुनें")) :
      actions(act("voice","Hear Meera’s question","मीरा का सवाल सुनें"))) +
    source("You can edit the medicine name before searching. खोज से पहले नाम और ताकत जाँचें।"));
}

function scalePanel() {
  if (state.scaleEvidence) {
    return card("Two event readers · दो अलग रीडर", "ISOLATED KAFKA TEST",
      ledger(tile("BROKER RECORDS", "4", "3 changes + 1 repeat / एक दोहराव"),
             tile("CHANGES PER READER", "3", "Quote and district groups / दो रीडर", true)) +
      msg("positive", "0 extra effects on replay · दोबारा गिनती शून्य",
          "Each reader stores the event ID with its update. हर बदलाव के साथ उसकी पहचान दर्ज होती है।") +
      actions(act("scale-pilot","Back to the pilot","पायलट पर लौटें",true)));
  }
  return card("From one catchment to a district · पायलट से ज़िले तक","PRODUCTION PATH",
    row("Start with a pharmacist and local shops","Verify pack sizes, selling prices and opt-in. सहमति और दाम जाँचें।","01") +
    row("Follow the pickup","Check complete fills, quoted vs paid, and cost per fill. असली बिल मिलाएँ।","02") +
    row("Scale the busy part","Cache repeated reads. Retry stock jobs. Measure queue delay. कतार का समय मापें।","03") +
    actions(act("scale-evidence","Inspect event replay","दोबारा चले बदलाव देखें",true)));
}

const offlineFormulations = {
  "23": {name:"Jan Aushadhi #23", score:5, same:true, detail:"Paracetamol 500 mg · standard tablet"},
  "511": {name:"Jan Aushadhi #511", score:4, same:false, detail:"Paracetamol 650 mg · different strength"},
  "unknown": {name:"Unclear label · अस्पष्ट लेबल", score:0, same:false, detail:"Composition unverified · घटक अपुष्ट"}
};

async function checkComposition() {
  const code = state.candidate;
  let result = offlineFormulations[code];
  if (connected && code !== "unknown") {
    const info = await api("/citizen-api/alternatives?key=in%3A33928");
    const exact = info.packs.find(pack => pack.code === code);
    const other = info.related.find(row => row.product.code === code);
    const match = exact ? info.exact_match : other;
    result = match
      ? {name:"Jan Aushadhi #"+code, score:match.score, same:match.kind === "exact",
         detail:(exact || other.product).name}
      : offlineFormulations.unknown;
  }
  if (state.candidate === code) {
    state.matchedCandidate = result;
    state.localRanking = null;
  }
}

async function rankPrices() {
  if (!state.matchedCandidate?.same) return;
  const units = number("rankUnits", 1, 999);
  const candidate = state.candidate;
  let offers;
  if (connected) {
    const r = await room();
    const quote = await api("/api/"+r.room+"/quote",{lines:[{product:0,units}]});
    offers = quote.stores.flatMap(store => {
      const line = store.lines.find(item => item.product === 0);
      return line?.status === "confirmed" && Number.isInteger(line.amount)
        ? [{shop:store.name, amount:line.amount}] : [];
    });
  } else {
    const packs = Math.ceil(units/10);
    offers = [["Gomti Care",1800,8],["Neighbourhood Kendra",3200,8],["Vikas Pharmacy",3600,8]]
      .filter(([, , available]) => packs <= available)
      .map(([shop, price]) => ({shop, amount:packs*price}));
  }
  if (candidate === state.candidate) {
    state.rankUnits = units;
    state.localRanking = offers.sort((a,b) => a.amount-b.amount || a.shop.localeCompare(b.shop));
  }
}

function compositionPanel() {
  const match = state.matchedCandidate;
  const offers = state.localRanking;
  const choose = opts("candidatePack","Compare label / पैक चुनें",[
    ["23","Jan Aushadhi #23 · 500 mg"], ["511","Jan Aushadhi #511 · 650 mg"],
    ["unknown","Unclear strip / अस्पष्ट स्ट्रिप"]],state.candidate);
  const result = !match ? actions(act("check-composition","Match composition","घटक मिलाएँ")) :
    msg(match.same ? "positive" : "warning",
      match.same ? "5/5 · Exact catalogue match / पूरे पाँच मेल" :
        match.score ? "4/5 · Different strength / ताकत अलग" : "Unverified / घटक अपुष्ट",
      esc(match.detail) + (match.same ? " · Check any switch with the pharmacist." : " · Excluded from prices / तुलना से बाहर।"));
  if (offers) {
    return card("Lowest confirmed medicine price · सबसे कम पुष्ट दाम", state.rankUnits+" TABLETS / गोलियाँ",
      offers.map((offer, i) => row(esc(offer.shop), i === 0 ? "Lowest confirmed / सबसे कम पुष्ट" : "Confirmed / पुष्ट",money(offer.amount))).join("") +
      (!offers.length ? msg("warning","Awaiting stock / पुष्टि शेष","No confirmed local price for this quantity.") : "") +
      source("Public MRP "+money(Math.ceil(state.rankUnits/10)*656)+" · shop stock unconfirmed / सूची के दाम पर स्टॉक अपुष्ट।") +
      '<div class="inputs">'+choose+num("rankUnits","Tablets / गोलियाँ",state.rankUnits,1,999)+'</div>'+
      actions(act("rank-prices","Update prices","दाम देखें")));
  }
  return card("Calpol 500mg Tablet · कैलपोल 500", "BRAND → SALT",
    '<div class="identity-strip"><b>Paracetamol</b><span>500 mg</span><span>Tablet / गोली</span><span>Standard release</span></div>'+
    '<div class="inputs">'+choose+(match?.same ? num("rankUnits","Tablets / गोलियाँ",state.rankUnits,1,999) : "")+'</div>'+
    result + (match?.same ? actions(act("rank-prices","Find lowest confirmed price","सबसे कम पुष्ट दाम देखें")) : "") +
    source("All ingredients · strength · unit · form · release / घटक, ताकत, इकाई, रूप, रिलीज़"));
}
