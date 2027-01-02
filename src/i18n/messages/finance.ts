import { defineMessages } from "../define";

/** Payouts, Ledger, Catalog pages. */
export const finance = defineMessages({
  // ── Payouts ──
  "finance.payouts.desc": {
    en: "Worker / business withdrawals — settle by UPI transfer",
    hi: "वर्कर / बिज़नेस निकासी — UPI ट्रांसफ़र करके सेटल करें",
    mr: "वर्कर / बिझनेस पैसे काढणे — UPI ट्रान्सफर करून सेटल करा",
    gu: "વર્કર / બિઝનેસ ઉપાડ — UPI ટ્રાન્સફર કરીને સેટલ કરો",
  },
  "finance.payouts.tab.pending": { en: "Pending", hi: "लंबित", mr: "प्रलंबित", gu: "બાકી" },
  "finance.payouts.col.user": { en: "User", hi: "यूज़र", mr: "युजर", gu: "યુઝર" },
  "finance.payouts.col.amount": { en: "Amount", hi: "रकम", mr: "रक्कम", gu: "રકમ" },
  "finance.payouts.col.requested": { en: "Requested", hi: "अनुरोध", mr: "विनंती", gu: "વિનંતી" },
  "finance.payouts.col.settled": { en: "Settled", hi: "सेटल", mr: "सेटल", gu: "સેટલ" },
  "finance.payouts.col.result": { en: "Result", hi: "परिणाम", mr: "निकाल", gu: "પરિણામ" },
  "finance.payouts.upiCopied": { en: "UPI copied", hi: "UPI कॉपी हो गया", mr: "UPI कॉपी झाले", gu: "UPI કૉપિ થયું" },
  "finance.payouts.markFailed": { en: "Mark failed", hi: "विफल दर्ज करें", mr: "अयशस्वी नोंदवा", gu: "નિષ્ફળ નોંધો" },
  "finance.payouts.paid": { en: "Paid", hi: "भुगतान हुआ", mr: "दिले", gu: "ચૂકવ્યું" },
  "finance.payouts.totalToTransfer": {
    en: "Total to transfer",
    hi: "कुल ट्रांसफ़र राशि",
    mr: "एकूण ट्रान्सफर रक्कम",
    gu: "કુલ ટ્રાન્સફર રકમ",
  },
  "finance.payouts.requestsOldest": {
    en: "{n} requests · oldest first",
    hi: "{n} अनुरोध · पुराने पहले",
    mr: "{n} विनंत्या · जुन्या आधी",
    gu: "{n} વિનંતીઓ · જૂની પહેલા",
  },
  "finance.payouts.emptyPending": {
    en: "No pending payouts",
    hi: "कोई लंबित पेआउट नहीं",
    mr: "प्रलंबित पेआउट नाहीत",
    gu: "કોઈ બાકી પેઆઉટ નથી",
  },
  "finance.payouts.failTitle": {
    en: "Mark payout as failed?",
    hi: "पेआउट को विफल दर्ज करें?",
    mr: "पेआउट अयशस्वी म्हणून नोंदवायचा?",
    gu: "પેઆઉટ નિષ્ફળ તરીકે નોંધવો?",
  },
  "finance.payouts.failDesc": {
    en: "{amount} will go back to the user's wallet balance and they'll get a notification.",
    hi: "{amount} यूज़र के वॉलेट बैलेंस में वापस जाएगा और उन्हें नोटिफ़िकेशन मिलेगा।",
    mr: "{amount} युजरच्या वॉलेट बॅलन्समध्ये परत जाईल आणि त्यांना नोटिफिकेशन जाईल.",
    gu: "{amount} યુઝરના વૉલેટ બેલેન્સમાં પરત જશે અને તેમને નોટિફિકેશન મળશે.",
  },
  "finance.paid.title": {
    en: "Mark payout as paid",
    hi: "पेआउट भुगतान दर्ज करें",
    mr: "पेआउट दिले म्हणून नोंदवा",
    gu: "પેઆઉટ ચૂકવાયું તરીકે નોંધો",
  },
  "finance.paid.confirm": { en: "Confirm paid", hi: "भुगतान पुष्टि करें", mr: "दिले — खात्री करा", gu: "ચૂકવણી પુષ્ટિ કરો" },
  "finance.paid.warning": {
    en: "First transfer from your bank / UPI app, then enter the UTR here. This can't be undone.",
    hi: "पहले बैंक / UPI ऐप से ट्रांसफ़र करें, फिर यहाँ UTR डालें। इसे वापस नहीं किया जा सकता।",
    mr: "आधी बँक / UPI ॲपमधून ट्रान्सफर करा, मग इथे UTR टाका. हे undo होत नाही.",
    gu: "પહેલા બેંક / UPI ઍપથી ટ્રાન્સફર કરો, પછી અહીં UTR નાખો. આ પાછું ફેરવી શકાતું નથી.",
  },
  "finance.paid.utrLabel": {
    en: "UTR / reference number",
    hi: "UTR / रेफ़रेंस नंबर",
    mr: "UTR / रेफरन्स नंबर",
    gu: "UTR / રેફરન્સ નંબર",
  },
  "finance.paid.utrPlaceholder": { en: "e.g. {example}", hi: "जैसे {example}", mr: "उदा. {example}", gu: "દા.ત. {example}" },

  // ── Ledger ──
  "finance.ledger.desc": {
    en: "All money movements — top-up, escrow, fees, refunds, payouts",
    hi: "सभी पैसों का लेन-देन — टॉप-अप, एस्क्रो, फ़ीस, रिफ़ंड, पेआउट",
    mr: "सर्व पैशांच्या हालचाली — टॉप-अप, एस्क्रो, फी, परतावे, पेआउट",
    gu: "બધી નાણાંની લેવડદેવડ — ટૉપ-અપ, એસ્ક્રો, ફી, રિફંડ, પેઆઉટ",
  },
  "finance.ledger.col.type": { en: "Type", hi: "प्रकार", mr: "प्रकार", gu: "પ્રકાર" },
  "finance.ledger.col.detail": { en: "Detail", hi: "विवरण", mr: "तपशील", gu: "વિગત" },
  "finance.ledger.col.when": { en: "When", hi: "कब", mr: "केव्हा", gu: "ક્યારે" },
  "finance.ledger.userFilter": { en: "User: {id}", hi: "यूज़र: {id}", mr: "युजर: {id}", gu: "યુઝર: {id}" },
  "finance.ledger.allTypes": { en: "All types", hi: "सभी प्रकार", mr: "सर्व प्रकार", gu: "બધા પ્રકાર" },
  "finance.ledger.empty": { en: "No transactions", hi: "कोई लेन-देन नहीं", mr: "व्यवहार नाहीत", gu: "કોઈ વ્યવહાર નથી" },

  // ── Catalog ──
  "finance.catalog.desc": {
    en: "Service catalog — the list customers see in the app",
    hi: "सर्विस कैटलॉग — ऐप में ग्राहकों को दिखने वाली सूची",
    mr: "सर्व्हिस कॅटलॉग — ॲपमध्ये ग्राहकांना दिसणारी यादी",
    gu: "સર્વિસ કૅટલોગ — ઍપમાં ગ્રાહકોને દેખાતી યાદી",
  },
  "finance.catalog.readOnly": {
    en: "Categories are view-only here. To add or change a category, ask the development team.",
    hi: "कैटेगरी यहाँ केवल देखने के लिए हैं। कैटेगरी जोड़ने या बदलने के लिए डेवलपमेंट टीम से कहें।",
    mr: "कॅटेगरी इथे फक्त पाहण्यासाठी आहेत. कॅटेगरी जोडायला किंवा बदलायला डेव्हलपमेंट टीमला सांगा.",
    gu: "કૅટેગરી અહીં ફક્ત જોવા માટે છે. કૅટેગરી ઉમેરવા કે બદલવા માટે ડેવલપમેન્ટ ટીમને કહો.",
  },
  "finance.catalog.empty": { en: "No categories", hi: "कोई कैटेगरी नहीं", mr: "कॅटेगरी नाहीत", gu: "કોઈ કૅટેગરી નથી" },
  "finance.catalog.emptyHint": { en: "No categories have been added yet. Ask the development team to add them.", hi: "अभी कोई कैटेगरी नहीं जोड़ी गई। डेवलपमेंट टीम से जुड़वाएँ।", mr: "अजून कॅटेगरी जोडलेल्या नाहीत. डेव्हलपमेंट टीमला जोडायला सांगा.", gu: "હજી કોઈ કૅટેગરી ઉમેરાઈ નથી. ડેવલપમેન્ટ ટીમને ઉમેરવા કહો." },
  "finance.catalog.from": { en: "from", hi: "शुरुआत", mr: "पासून", gu: "થી શરૂ" },

  // ── Billing / Invoicing / Receipts / Accounts (core `fin*` errors) ──
  "core.err.finBadField": { en: "Please check this field: {field}", hi: "कृपया यह फ़ील्ड जाँचें: {field}", mr: "कृपया हे फील्ड तपासा: {field}", gu: "કૃપા કરીને આ ફીલ્ડ તપાસો: {field}" },
  "core.err.finNotFound": { en: "Record not found — it may have been deleted", hi: "रिकॉर्ड नहीं मिला — शायद हटा दिया गया", mr: "रेकॉर्ड सापडला नाही — कदाचित हटवला गेला", gu: "રેકોર્ડ મળ્યો નથી — કદાચ કાઢી નાખ્યો છે" },
  "core.err.finNotDraft": { en: "Only a draft invoice can be edited or deleted. Cancel it and create a new one.", hi: "सिर्फ़ ड्राफ़्ट इनवॉइस बदल या हटा सकते हैं। इसे रद्द करके नया बनाएँ।", mr: "फक्त ड्राफ्ट इनव्हॉइस बदलता / हटवता येतो. तो रद्द करून नवीन बनवा.", gu: "ફક્ત ડ્રાફ્ટ ઇન્વૉઇસ બદલી / કાઢી શકાય. તેને રદ કરીને નવું બનાવો." },
  "core.err.finHasReceipts": { en: "This invoice has payments. Cancel its receipts first.", hi: "इस इनवॉइस पर भुगतान है। पहले उसकी रसीदें रद्द करें।", mr: "या इनव्हॉइसवर पेमेंट आहे. आधी त्याच्या पावत्या रद्द करा.", gu: "આ ઇન્વૉઇસ પર ચુકવણી છે. પહેલા તેની રસીદો રદ કરો." },
  "core.err.finCancelled": { en: "This invoice is cancelled", hi: "यह इनवॉइस रद्द है", mr: "हा इनव्हॉइस रद्द आहे", gu: "આ ઇન્વૉઇસ રદ છે" },
  "core.err.finNoEmail": { en: "No valid email for this client. Add one to the client or type it.", hi: "इस क्लाइंट का सही ईमेल नहीं है। क्लाइंट में जोड़ें या लिखें।", mr: "या क्लायंटचा योग्य ईमेल नाही. क्लायंटमध्ये जोडा किंवा लिहा.", gu: "આ ક્લાયન્ટનો સાચો ઇમેઇલ નથી. ક્લાયન્ટમાં ઉમેરો અથવા લખો." },
  "core.err.finNotOpen": { en: "Payments can be recorded only on an issued, unpaid invoice or proforma", hi: "भुगतान सिर्फ़ जारी, बकाया इनवॉइस पर दर्ज हो सकता है", mr: "पेमेंट फक्त जारी केलेल्या, बाकी इनव्हॉइसवर नोंदवता येते", gu: "ચુકવણી ફક્ત જારી, બાકી ઇન્વૉઇસ પર નોંધી શકાય" },
  "core.err.finOverpay": { en: "Amount is more than the invoice balance", hi: "रकम इनवॉइस की बकाया राशि से ज़्यादा है", mr: "रक्कम इनव्हॉइसच्या बाकीपेक्षा जास्त आहे", gu: "રકમ ઇન્વૉઇસની બાકી કરતાં વધુ છે" },
  "core.err.finPlanInactive": { en: "This plan is paused or cancelled", hi: "यह प्लान रुका या रद्द है", mr: "हा प्लॅन थांबवलेला किंवा रद्द आहे", gu: "આ પ્લાન અટકાવેલ અથવા રદ છે" },
  "core.err.finNotQuote": { en: "Only a quotation can do this", hi: "यह सिर्फ़ कोटेशन पर हो सकता है", mr: "हे फक्त कोटेशनवर करता येते", gu: "આ ફક્ત ક્વોટેશન પર થઈ શકે" },
  "core.err.finQuoteClosed": { en: "This quotation is already accepted, declined or cancelled", hi: "यह कोटेशन पहले ही स्वीकार, अस्वीकार या रद्द हो चुका है", mr: "हे कोटेशन आधीच स्वीकारलं, नाकारलं किंवा रद्द झालं आहे", gu: "આ ક્વોટેશન પહેલેથી સ્વીકાર્યું, નકાર્યું અથવા રદ થયું છે" },
  "core.err.finFromReceipt": { en: "This entry comes from a receipt. Cancel the receipt instead.", hi: "यह एंट्री रसीद से है। रसीद रद्द करें।", mr: "ही एंट्री पावतीतून आली आहे. पावती रद्द करा.", gu: "આ એન્ટ્રી રસીદમાંથી છે. રસીદ રદ કરો." },

  // ── Project Registry (core `reg*` errors) ──
  "core.err.regNoAccess": { en: "You don't have access to Project Registry", hi: "आपके पास Project Registry की अनुमति नहीं है", mr: "तुम्हाला Project Registry ची परवानगी नाही", gu: "તમારી પાસે Project Registry ની પરવાનગી નથી" },
  "core.err.regBadProvider": { en: "Unknown integration", hi: "अज्ञात इंटीग्रेशन", mr: "अज्ञात इंटिग्रेशन", gu: "અજાણ્યું ઇન્ટિગ્રેશન" },
  "core.err.regNotConnected": { en: "Connect this integration first", hi: "पहले यह इंटीग्रेशन जोड़ें", mr: "आधी हे इंटिग्रेशन जोडा", gu: "પહેલા આ ઇન્ટિગ્રેશન જોડો" },
  "core.err.regBadResource": { en: "Resource not found — run a sync", hi: "रिसोर्स नहीं मिला — सिंक चलाएँ", mr: "रिसोर्स सापडला नाही — सिंक चालवा", gu: "રિસોર્સ મળ્યો નથી — સિંક ચલાવો" },
  "core.err.regBadAction": { en: "Unknown action", hi: "अज्ञात क्रिया", mr: "अज्ञात कृती", gu: "અજાણી ક્રિયા" },
  "core.err.regBadProject": { en: "Pick an existing Core project", hi: "मौजूदा Core प्रोजेक्ट चुनें", mr: "अस्तित्वातील Core प्रोजेक्ट निवडा", gu: "હાલનો Core પ્રોજેક્ટ પસંદ કરો" },
  "core.err.regNoteNeeded": { en: "Write what was done before marking it Done", hi: "Done करने से पहले लिखें कि क्या किया गया", mr: "Done करण्याआधी काय केले ते लिहा", gu: "Done કરતા પહેલા શું કર્યું તે લખો" },
  "core.err.regNoSuggestion": { en: "There is no suggestion to accept", hi: "स्वीकार करने को कोई सुझाव नहीं", mr: "स्वीकारायला सूचना नाही", gu: "સ્વીકારવા કોઈ સૂચન નથી" },

  // ── Test mode ──
  "core.err.liveOnly": { en: "This works only in Live mode (it changes live logins, other projects or keys)", hi: "यह सिर्फ़ Live mode में चलता है (live login, दूसरे प्रोजेक्ट या keys बदलता है)", mr: "हे फक्त Live mode मध्ये चालते (live login, इतर प्रोजेक्ट किंवा keys बदलते)", gu: "આ ફક્ત Live mode માં ચાલે છે (live login, બીજા પ્રોજેક્ટ અથવા keys બદલે છે)" },
  "core.err.testSuperOnly": { en: "Test mode is only for super admins and developers", hi: "Test mode सिर्फ़ super admin और developer के लिए है", mr: "Test mode फक्त super admin आणि developer साठी आहे", gu: "Test mode ફક્ત super admin અને developer માટે છે" },
  "core.err.testNoFn": { en: "This action is not available in Test mode", hi: "यह क्रिया Test mode में उपलब्ध नहीं है", mr: "ही कृती Test mode मध्ये उपलब्ध नाही", gu: "આ ક્રિયા Test mode માં ઉપલબ્ધ નથી" },
});
