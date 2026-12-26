import { defineMessages } from "../define";

/** Master home (project list) ani project gate (setup / access screens). */
export const shell = defineMessages({
  // ── Master home ──
  "home.title": { en: "Control center", hi: "कंट्रोल सेंटर", mr: "कंट्रोल सेंटर", gu: "કંટ્રોલ સેન્ટર" },
  "home.intro": {
    en: "All projects in one place. Pick a project — manage users, KYC, tasks, disputes, payouts and the ledger from there.",
    hi: "सभी प्रोजेक्ट एक जगह। प्रोजेक्ट चुनें — वहाँ से यूज़र्स, KYC, टास्क, विवाद, पेआउट और लेजर मैनेज करें।",
    mr: "सर्व प्रोजेक्ट एकाच ठिकाणी. प्रोजेक्ट निवडा — तिथून युजर्स, KYC, टास्क, वाद, पेआउट आणि लेजर मॅनेज करा.",
    gu: "બધા પ્રોજેક્ટ એક જગ્યાએ. પ્રોજેક્ટ પસંદ કરો — ત્યાંથી યુઝર્સ, KYC, ટાસ્ક, વિવાદ, પેઆઉટ અને લેજર મૅનેજ કરો.",
  },
  "home.checking": { en: "Checking…", hi: "जाँच हो रही है…", mr: "तपासत आहे…", gu: "તપાસ ચાલુ…" },
  "home.noAdmin": { en: "No admin access", hi: "एडमिन एक्सेस नहीं", mr: "ॲडमिन ॲक्सेस नाही", gu: "એડમિન ઍક્સેસ નથી" },
  "home.connected": { en: "Connected", hi: "कनेक्टेड", mr: "कनेक्टेड", gu: "કનેક્ટેડ" },
  "home.pendingQueue": { en: "Pending {label}", hi: "लंबित {label}", mr: "प्रलंबित {label}", gu: "બાકી {label}" },
  "home.card.open": { en: "Open or unassigned", hi: "Open or unassigned", mr: "Open or unassigned", gu: "Open or unassigned" },
  "home.card.working": { en: "In Process + UAT - Testing", hi: "In Process + UAT - Testing", mr: "In Process + UAT - Testing", gu: "In Process + UAT - Testing" },
  "home.card.waiting": { en: "Sarvi needs your answer", hi: "Sarvi needs your answer", mr: "Sarvi needs your answer", gu: "Sarvi needs your answer" },
  "home.card.pending": { en: "Ready for Approval + Approved", hi: "Ready for Approval + Approved", mr: "Ready for Approval + Approved", gu: "Ready for Approval + Approved" },
  "home.card.live": { en: "Live, not closed yet", hi: "Live, अभी Closed नहीं", mr: "Live, अजून Closed नाही", gu: "Live, હજી Closed નથી" },
  "home.card.hold": { en: "Dev tickets on Hold", hi: "Hold पर Dev tickets", mr: "Hold वरील Dev tickets", gu: "Hold પરના Dev tickets" },
  "home.openPanel": { en: "Open admin panel", hi: "एडमिन पैनल खोलें", mr: "ॲडमिन पॅनल उघडा", gu: "એડમિન પૅનલ ખોલો" },
  "home.newProject": { en: "New project", hi: "नया प्रोजेक्ट", mr: "नवीन प्रोजेक्ट", gu: "નવો પ્રોજેક્ટ" },
  "home.newProjectHint": {
    en: "Add an entry in {file} and the Firebase config in {env}.",
    hi: "{file} में एंट्री और {env} में Firebase config जोड़ें।",
    mr: "{file} मध्ये एंट्री आणि {env} मध्ये Firebase config ॲड करा.",
    gu: "{file} માં એન્ટ્રી અને {env} માં Firebase config ઉમેરો.",
  },

  // ── Project gate ──
  "gate.unconfigured": {
    en: "{name} is not connected yet",
    hi: "{name} अभी कनेक्ट नहीं है",
    mr: "{name} अजून कनेक्ट केलेले नाही",
    gu: "{name} હજી કનેક્ટ થયેલ નથી",
  },
  "gate.unconfiguredDesc": {
    en: "Not connected yet. Its admin panel will show here once the project is connected.",
    hi: "अभी कनेक्ट नहीं है। प्रोजेक्ट कनेक्ट होते ही इसका एडमिन पैनल यहाँ दिखेगा।",
    mr: "अजून कनेक्ट केलेले नाही. प्रोजेक्ट कनेक्ट झाल्यावर त्याचे ॲडमिन पॅनल इथे दिसेल.",
    gu: "હજી કનેક્ટ થયેલ નથી. પ્રોજેક્ટ કનેક્ટ થયા પછી તેનું એડમિન પૅનલ અહીં દેખાશે.",
  },
  "gate.accessDenied": { en: "Access denied", hi: "एक्सेस नहीं मिला", mr: "ॲक्सेस नाकारला", gu: "ઍક્સેસ નકાર્યો" },
});
