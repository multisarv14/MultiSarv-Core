import { defineMessages } from "../define";

/** Garage Guru sarkhe projects (`/g/:projectId`) — shell ani sagle pages. */
export const garage = defineMessages({
  // ── Nav / common ──
  "gg.nav.garages": { en: "Garages", hi: "गैराज", mr: "गॅरेज", gu: "ગૅરેજ" },
  "gg.garage": { en: "Garage", hi: "गैराज", mr: "गॅरेज", gu: "ગૅરેજ" },
  "gg.active": { en: "Active", hi: "सक्रिय", mr: "सक्रिय", gu: "સક્રિય" },
  "gg.inactive": { en: "Inactive", hi: "निष्क्रिय", mr: "निष्क्रिय", gu: "નિષ્ક્રિય" },
  "gg.activate": { en: "Activate", hi: "सक्रिय करें", mr: "सक्रिय करा", gu: "સક્રિય કરો" },
  "gg.deactivate": { en: "Deactivate", hi: "निष्क्रिय करें", mr: "निष्क्रिय करा", gu: "નિષ્ક્રિય કરો" },
  "gg.edit": { en: "Edit", hi: "बदलें", mr: "बदला", gu: "બદલો" },
  "gg.role.owner": { en: "Owner", hi: "मालिक", mr: "मालक", gu: "માલિક" },
  "gg.setup.done": { en: "Completed", hi: "पूरा", mr: "पूर्ण", gu: "પૂર્ણ" },
  "gg.setup.pending": { en: "Pending", hi: "बाकी", mr: "बाकी", gu: "બાકી" },
  "gg.neverLoggedIn": { en: "Never logged in", hi: "कभी लॉगिन नहीं किया", mr: "कधीच लॉगिन केले नाही", gu: "ક્યારેય લૉગિન કર્યું નથી" },
  "gg.lastLoginAgo": { en: "Last login {ago}", hi: "आखिरी लॉगिन {ago}", mr: "शेवटचे लॉगिन {ago}", gu: "છેલ્લું લૉગિન {ago}" },
  "gg.team": { en: "Team ({n})", hi: "टीम ({n})", mr: "टीम ({n})", gu: "ટીમ ({n})" },

  // ── Columns / fields ──
  "gg.col.garage": { en: "Garage", hi: "गैराज", mr: "गॅरेज", gu: "ગૅરેજ" },
  "gg.col.owner": { en: "Owner", hi: "मालिक", mr: "मालक", gu: "માલિક" },
  "gg.col.city": { en: "City", hi: "शहर", mr: "शहर", gu: "શહેર" },
  "gg.col.setup": { en: "Setup", hi: "सेटअप", mr: "सेटअप", gu: "સેટઅપ" },
  "gg.col.status": { en: "Status", hi: "स्थिति", mr: "स्थिती", gu: "સ્થિતિ" },
  "gg.col.registered": { en: "Registered", hi: "रजिस्टर", mr: "नोंदणी", gu: "નોંધણી" },
  "gg.col.lastLogin": { en: "Last login", hi: "आखिरी लॉगिन", mr: "शेवटचे लॉगिन", gu: "છેલ્લું લૉગિન" },
  "gg.col.user": { en: "User", hi: "यूज़र", mr: "युजर", gu: "યુઝર" },
  "gg.col.role": { en: "Role", hi: "भूमिका", mr: "भूमिका", gu: "ભૂમિકા" },
  "gg.field.phone": { en: "Mobile", hi: "मोबाइल", mr: "मोबाईल", gu: "મોબાઇલ" },
  "gg.field.email": { en: "Email (for password reset)", hi: "ईमेल (पासवर्ड रीसेट के लिए)", mr: "ईमेल (पासवर्ड रीसेटसाठी)", gu: "ઈમેલ (પાસવર્ડ રીસેટ માટે)" },
  "gg.field.noEmail": { en: "Not set — reset mail cannot be sent", hi: "नहीं है — रीसेट मेल नहीं जा सकता", mr: "नाही — रीसेट मेल जाऊ शकत नाही", gu: "નથી — રીસેટ મેલ જઈ શકે નહીં" },
  "gg.field.address": { en: "Address", hi: "पता", mr: "पत्ता", gu: "સરનામું" },
  "gg.field.noGst": { en: "GST not applicable", hi: "GST लागू नहीं", mr: "GST लागू नाही", gu: "GST લાગુ નથી" },
  "gg.field.invoicePrefix": { en: "Invoice prefix", hi: "इनवॉइस प्रीफ़िक्स", mr: "इनव्हॉइस प्रीफिक्स", gu: "ઇન્વૉઇસ પ્રીફિક્સ" },

  // ── Filters ──
  "gg.filter.active": { en: "Active", hi: "सक्रिय", mr: "सक्रिय", gu: "સક્રિય" },
  "gg.filter.inactive": { en: "Inactive", hi: "निष्क्रिय", mr: "निष्क्रिय", gu: "નિષ્ક્રિય" },
  "gg.filter.setupPending": { en: "Setup pending", hi: "सेटअप बाकी", mr: "सेटअप बाकी", gu: "સેટઅપ બાકી" },
  "gg.filter.owners": { en: "Owners", hi: "मालिक", mr: "मालक", gu: "માલિકો" },
  "gg.filter.team": { en: "Team users", hi: "टीम यूज़र्स", mr: "टीम युजर्स", gu: "ટીમ યુઝર્સ" },

  // ── Dashboard ──
  "gg.dash.desc": {
    en: "Workshops using the Garage Guru app, their users and this month's work.",
    hi: "Garage Guru ऐप इस्तेमाल करने वाले गैराज, उनके यूज़र्स और इस महीने का काम।",
    mr: "Garage Guru ॲप वापरणारी गॅरेज, त्यांचे युजर्स आणि या महिन्याचे काम.",
    gu: "Garage Guru ઍપ વાપરતાં ગૅરેજ, તેમના યુઝર્સ અને આ મહિનાનું કામ.",
  },
  "gg.dash.latest": { en: "Latest registered garages", hi: "नए रजिस्टर गैराज", mr: "नवीन नोंदणी झालेली गॅरेज", gu: "નવાં નોંધાયેલાં ગૅરેજ" },
  "gg.stat.garages": { en: "Garages", hi: "गैराज", mr: "गॅरेज", gu: "ગૅરેજ" },
  "gg.stat.activeOf": { en: "{active} active · {inactive} inactive", hi: "{active} सक्रिय · {inactive} निष्क्रिय", mr: "{active} सक्रिय · {inactive} निष्क्रिय", gu: "{active} સક્રિય · {inactive} નિષ્ક્રિય" },
  "gg.stat.setupDone": { en: "Setup completed", hi: "सेटअप पूरा", mr: "सेटअप पूर्ण", gu: "સેટઅપ પૂર્ણ" },
  "gg.stat.setupPending": { en: "Setup pending", hi: "सेटअप बाकी", mr: "सेटअप बाकी", gu: "સેટઅપ બાકી" },
  "gg.stat.newGarages": { en: "New this month", hi: "इस महीने नए", mr: "या महिन्यात नवीन", gu: "આ મહિને નવાં" },
  "gg.stat.today": { en: "{n} today", hi: "आज {n}", mr: "आज {n}", gu: "આજે {n}" },
  "gg.stat.users": { en: "Users", hi: "यूज़र्स", mr: "युजर्स", gu: "યુઝર્સ" },
  "gg.stat.jobsMonth": { en: "Job cards this month", hi: "इस महीने जॉब कार्ड", mr: "या महिन्याची जॉब कार्ड्स", gu: "આ મહિનાનાં જૉબ કાર્ડ" },
  "gg.stat.billedMonth": { en: "Billed this month", hi: "इस महीने बिलिंग", mr: "या महिन्याचे बिलिंग", gu: "આ મહિનાનું બિલિંગ" },
  "gg.stat.inactive": { en: "Inactive garages", hi: "निष्क्रिय गैराज", mr: "निष्क्रिय गॅरेज", gu: "નિષ્ક્રિય ગૅરેજ" },
  "gg.stat.jobs": { en: "Job cards", hi: "जॉब कार्ड", mr: "जॉब कार्ड्स", gu: "જૉબ કાર્ડ" },
  "gg.stat.billed": { en: "Billed (all time)", hi: "कुल बिलिंग", mr: "एकूण बिलिंग", gu: "કુલ બિલિંગ" },
  "gg.stat.customers": { en: "Customers", hi: "ग्राहक", mr: "ग्राहक", gu: "ગ્રાહકો" },
  "gg.stat.thisMonth": { en: "{n} this month", hi: "इस महीने {n}", mr: "या महिन्यात {n}", gu: "આ મહિને {n}" },
  "gg.stat.thisMonthMoney": { en: "{amount} this month", hi: "इस महीने {amount}", mr: "या महिन्यात {amount}", gu: "આ મહિને {amount}" },
  "gg.stat.openJobs": { en: "{n} open jobs", hi: "{n} खुले जॉब", mr: "{n} चालू जॉब", gu: "{n} ખુલ્લા જૉબ" },

  // ── Garages ──
  "gg.garages.desc": {
    en: "Every registered workshop. Open one to see its team and work, or to activate / deactivate it.",
    hi: "सभी रजिस्टर गैराज। टीम और काम देखने या सक्रिय / निष्क्रिय करने के लिए खोलें।",
    mr: "सर्व नोंदणी झालेली गॅरेज. टीम आणि काम पाहण्यासाठी किंवा सक्रिय / निष्क्रिय करण्यासाठी उघडा.",
    gu: "બધાં નોંધાયેલાં ગૅરેજ. ટીમ અને કામ જોવા અથવા સક્રિય / નિષ્ક્રિય કરવા ખોલો.",
  },
  "gg.garages.search": { en: "Name, mobile, Client ID, city…", hi: "नाम, मोबाइल, Client ID, शहर…", mr: "नाव, मोबाईल, Client ID, शहर…", gu: "નામ, મોબાઇલ, Client ID, શહેર…" },
  "gg.garages.empty": { en: "No garages yet", hi: "अभी कोई गैराज नहीं", mr: "अजून गॅरेज नाही", gu: "હજી કોઈ ગૅરેજ નથી" },
  "gg.deactivate.title": { en: "Deactivate {name}?", hi: "{name} निष्क्रिय करें?", mr: "{name} निष्क्रिय करायचे?", gu: "{name} નિષ્ક્રિય કરવું?" },
  "gg.deactivate.desc": {
    en: "The owner and every active team user of this garage will be logged out and unable to log in until you activate it again.",
    hi: "इस गैराज के मालिक और सभी सक्रिय टीम यूज़र लॉगआउट होंगे और दोबारा सक्रिय करने तक लॉगिन नहीं कर पाएँगे।",
    mr: "या गॅरेजचा मालक आणि सर्व सक्रिय टीम युजर्स लॉगआउट होतील आणि पुन्हा सक्रिय करेपर्यंत लॉगिन करू शकणार नाहीत.",
    gu: "આ ગૅરેજના માલિક અને બધા સક્રિય ટીમ યુઝર્સ લૉગઆઉટ થશે અને ફરી સક્રિય ન થાય ત્યાં સુધી લૉગિન નહીં કરી શકે.",
  },
  "gg.activate.title": { en: "Activate {name}?", hi: "{name} सक्रिय करें?", mr: "{name} सक्रिय करायचे?", gu: "{name} સક્રિય કરવું?" },
  "gg.activate.desc": {
    en: "Users blocked when the garage was deactivated can log in again. Team users the owner turned off stay off.",
    hi: "गैराज बंद करते समय रोके गए यूज़र फिर लॉगिन कर सकेंगे। मालिक ने बंद किए टीम यूज़र बंद ही रहेंगे।",
    mr: "गॅरेज बंद करताना अडवलेले युजर्स पुन्हा लॉगिन करू शकतील. मालकाने बंद केलेले टीम युजर्स बंदच राहतील.",
    gu: "ગૅરેજ બંધ કરતી વખતે રોકાયેલા યુઝર્સ ફરી લૉગિન કરી શકશે. માલિકે બંધ કરેલા ટીમ યુઝર્સ બંધ જ રહેશે.",
  },
  "gg.email.title": { en: "Garage email", hi: "गैराज ईमेल", mr: "गॅरेज ईमेल", gu: "ગૅરેજ ઈમેલ" },
  "gg.email.desc": {
    en: "Password-reset links for this garage's owner are sent here.",
    hi: "इस गैराज के मालिक के पासवर्ड-रीसेट लिंक यहाँ भेजे जाते हैं।",
    mr: "या गॅरेजच्या मालकाच्या पासवर्ड-रीसेट लिंक इथे पाठवल्या जातात.",
    gu: "આ ગૅરેજના માલિકની પાસવર્ડ-રીસેટ લિંક અહીં મોકલાય છે.",
  },

  // ── Users ──
  "gg.users.desc": {
    en: "Garage owners and team users. Send a password-reset link or block a login.",
    hi: "गैराज मालिक और टीम यूज़र्स। पासवर्ड-रीसेट लिंक भेजें या लॉगिन रोकें।",
    mr: "गॅरेज मालक आणि टीम युजर्स. पासवर्ड-रीसेट लिंक पाठवा किंवा लॉगिन अडवा.",
    gu: "ગૅરેજ માલિકો અને ટીમ યુઝર્સ. પાસવર્ડ-રીસેટ લિંક મોકલો અથવા લૉગિન રોકો.",
  },
  "gg.users.search": { en: "Name, mobile, garage…", hi: "नाम, मोबाइल, गैराज…", mr: "नाव, मोबाईल, गॅरेज…", gu: "નામ, મોબાઇલ, ગૅરેજ…" },
  "gg.users.empty": { en: "No users", hi: "कोई यूज़र नहीं", mr: "युजर नाहीत", gu: "કોઈ યુઝર નથી" },
  "gg.userDeactivate.title": { en: "Block {name}'s login?", hi: "{name} का लॉगिन रोकें?", mr: "{name} चे लॉगिन अडवायचे?", gu: "{name} નું લૉગિન રોકવું?" },
  "gg.userDeactivate.desc": {
    en: "They are logged out on every device and cannot log in until activated again.",
    hi: "सभी डिवाइस से लॉगआउट होंगे और दोबारा सक्रिय करने तक लॉगिन नहीं कर पाएँगे।",
    mr: "सर्व डिव्हाइसवरून लॉगआउट होतील आणि पुन्हा सक्रिय करेपर्यंत लॉगिन करू शकणार नाहीत.",
    gu: "બધાં ડિવાઇસ પરથી લૉગઆઉટ થશે અને ફરી સક્રિય ન થાય ત્યાં સુધી લૉગિન નહીં કરી શકે.",
  },
  "gg.userActivate.title": { en: "Activate {name}?", hi: "{name} सक्रिय करें?", mr: "{name} सक्रिय करायचे?", gu: "{name} સક્રિય કરવું?" },
  "gg.userActivate.desc": { en: "They can log in again with their password.", hi: "वे फिर अपने पासवर्ड से लॉगिन कर सकेंगे।", mr: "ते पुन्हा त्यांच्या पासवर्डने लॉगिन करू शकतील.", gu: "તેઓ ફરી તેમના પાસવર્ડથી લૉગિન કરી શકશે." },
  "gg.reset.action": { en: "Reset link", hi: "रीसेट लिंक", mr: "रीसेट लिंक", gu: "રીસેટ લિંક" },
  "gg.reset.title": { en: "Send password-reset link?", hi: "पासवर्ड-रीसेट लिंक भेजें?", mr: "पासवर्ड-रीसेट लिंक पाठवायची?", gu: "પાસવર્ડ-રીસેટ લિંક મોકલવી?" },
  "gg.reset.desc": {
    en: "A link to set a new password for {name} is emailed to the garage's registered email.",
    hi: "{name} के लिए नया पासवर्ड बनाने की लिंक गैराज के रजिस्टर ईमेल पर भेजी जाएगी।",
    mr: "{name} साठी नवीन पासवर्ड ठेवण्याची लिंक गॅरेजच्या नोंदणी ईमेलवर पाठवली जाईल.",
    gu: "{name} માટે નવો પાસવર્ડ રાખવાની લિંક ગૅરેજના નોંધાયેલા ઈમેલ પર મોકલાશે.",
  },
  "gg.reset.send": { en: "Send link", hi: "लिंक भेजें", mr: "लिंक पाठवा", gu: "લિંક મોકલો" },

  // ── Login help ──
  "gg.help.title": { en: "Login help", hi: "लॉगिन मदद", mr: "लॉगिन मदत", gu: "લૉગિન મદદ" },
  "gg.help.desc": {
    en: "A garage can't log in? Enter its mobile number to see the account, its garage and where the reset mail goes.",
    hi: "गैराज लॉगिन नहीं कर पा रहा? मोबाइल नंबर डालें — अकाउंट, गैराज और रीसेट मेल कहाँ जाएगा, दिखेगा।",
    mr: "गॅरेजला लॉगिन करता येत नाही? मोबाईल नंबर टाका — अकाउंट, गॅरेज आणि रीसेट मेल कुठे जाईल ते दिसेल.",
    gu: "ગૅરેજ લૉગિન નથી કરી શકતું? મોબાઇલ નંબર નાખો — અકાઉન્ટ, ગૅરેજ અને રીસેટ મેલ ક્યાં જશે તે દેખાશે.",
  },
  "gg.help.placeholder": { en: "10-digit mobile or login email", hi: "10 अंकों का मोबाइल या लॉगिन ईमेल", mr: "10 अंकी मोबाईल किंवा लॉगिन ईमेल", gu: "10 અંકનો મોબાઇલ અથવા લૉગિન ઈમેલ" },
  "gg.help.find": { en: "Find", hi: "खोजें", mr: "शोधा", gu: "શોધો" },
  "gg.help.notFound": {
    en: "No Garage Guru account uses this number.",
    hi: "इस नंबर से कोई Garage Guru अकाउंट नहीं है।",
    mr: "या नंबरने कोणतेही Garage Guru अकाउंट नाही.",
    gu: "આ નંબરથી કોઈ Garage Guru અકાઉન્ટ નથી.",
  },
  "gg.help.login": { en: "Login", hi: "लॉगिन", mr: "लॉगिन", gu: "લૉગિન" },
  "gg.help.canLogin": { en: "Allowed", hi: "चालू", mr: "चालू", gu: "ચાલુ" },
  "gg.help.blocked": { en: "Blocked", hi: "रोका गया", mr: "अडवले आहे", gu: "રોકાયેલું" },
  "gg.help.resetTo": { en: "Reset mail goes to", hi: "रीसेट मेल जाएगा", mr: "रीसेट मेल जाईल", gu: "રીસેટ મેલ જશે" },
  "gg.help.noEmail": {
    en: "No email — add one on the garage first",
    hi: "ईमेल नहीं — पहले गैराज पर जोड़ें",
    mr: "ईमेल नाही — आधी गॅरेजवर जोडा",
    gu: "ઈમેલ નથી — પહેલાં ગૅરેજ પર ઉમેરો",
  },

  // ── Toasts ──
  "gg.toast.activated": { en: "Garage activated ({n} users)", hi: "गैराज सक्रिय ({n} यूज़र)", mr: "गॅरेज सक्रिय ({n} युजर)", gu: "ગૅરેજ સક્રિય ({n} યુઝર)" },
  "gg.toast.deactivated": { en: "Garage deactivated ({n} users blocked)", hi: "गैराज निष्क्रिय ({n} यूज़र रोके)", mr: "गॅरेज निष्क्रिय ({n} युजर अडवले)", gu: "ગૅરેજ નિષ્ક્રિય ({n} યુઝર રોક્યા)" },
  "gg.toast.emailSaved": { en: "Email saved", hi: "ईमेल सेव हुआ", mr: "ईमेल सेव्ह झाला", gu: "ઈમેલ સેવ થયો" },
  "gg.toast.resetSent": { en: "Reset link sent to {email}", hi: "रीसेट लिंक {email} पर भेजी", mr: "रीसेट लिंक {email} वर पाठवली", gu: "રીસેટ લિંક {email} પર મોકલી" },
  "gg.toast.userActivated": { en: "User activated", hi: "यूज़र सक्रिय", mr: "युजर सक्रिय", gu: "યુઝર સક્રિય" },
  "gg.toast.userDeactivated": { en: "Login blocked", hi: "लॉगिन रोका", mr: "लॉगिन अडवले", gu: "લૉગિન રોક્યું" },

  // ── Core errors ──
  "core.err.ggBadGarage": { en: "Garage not found.", hi: "गैराज नहीं मिला।", mr: "गॅरेज सापडले नाही.", gu: "ગૅરેજ મળ્યું નથી." },
  "core.err.ggBadUser": { en: "User not found.", hi: "यूज़र नहीं मिला।", mr: "युजर सापडला नाही.", gu: "યુઝર મળ્યો નથી." },
  "core.err.notRegistered": {
    en: "No account is registered for this login.",
    hi: "इस लॉगिन से कोई अकाउंट रजिस्टर नहीं है।",
    mr: "या लॉगिनने कोणतेही अकाउंट नोंदलेले नाही.",
    gu: "આ લૉગિનથી કોઈ અકાઉન્ટ નોંધાયેલું નથી.",
  },
  "core.err.noEmail": {
    en: "This garage has no email saved — add the garage email first.",
    hi: "इस गैराज का ईमेल नहीं है — पहले गैराज ईमेल जोड़ें।",
    mr: "या गॅरेजचा ईमेल नाही — आधी गॅरेज ईमेल जोडा.",
    gu: "આ ગૅરેજનો ઈમેલ નથી — પહેલાં ગૅરેજ ઈમેલ ઉમેરો.",
  },
  "core.err.ggBadLogin": {
    en: "Enter a 10-digit mobile number or a login email.",
    hi: "10 अंकों का मोबाइल नंबर या लॉगिन ईमेल डालें।",
    mr: "10 अंकी मोबाईल नंबर किंवा लॉगिन ईमेल टाका.",
    gu: "10 અંકનો મોબાઇલ નંબર અથવા લૉગિન ઈમેલ નાખો.",
  },
});
