/**
 * Multisarv core — sagle admins ani tyancha access ithe (email + password login).
 * Project ughadla ki core `getProjectToken` tya project cha token deto.
 */
export const CORE = {
    firebase: firebaseFromEnv("CORE"),
    region: import.meta.env.VITE_CORE_REGION?.trim() || "asia-south1",
};
export const PROJECT_TEMPLATES = ["marketplace", "society", "evermind", "garage"];
export const templateOf = (p) => p?.template ?? "marketplace";
const SHELL_PREFIX = { marketplace: "p", society: "s", evermind: "e", garage: "g" };
/** Project shell cha URL — `/p/noai`, `/s/societysarv`, `/e/evermind`. */
export const projectBase = (p) => `/${SHELL_PREFIX[templateOf(p)]}/${p.id}`;
/** Core `projectAdmin.ts` STATUSES sobat same. */
export const PROJECT_STATUSES = ["planning", "rnd", "development", "testing", "active", "onHold"];
export const PROJECT_TYPES = ["webApp", "mobileApp", "webMobile", "marketplace", "website", "internal", "other"];
function firebaseFromEnv(key) {
    const env = import.meta.env;
    const get = (name) => env[`VITE_${key}_${name}`]?.trim() || undefined;
    const config = {
        apiKey: get("API_KEY"),
        authDomain: get("AUTH_DOMAIN"),
        projectId: get("PROJECT_ID"),
        storageBucket: get("STORAGE_BUCKET"),
        messagingSenderId: get("MESSAGING_SENDER_ID"),
        appId: get("APP_ID"),
    };
    // apiKey + projectId shivay Auth / Firestore chalat nahit.
    return config.apiKey && config.projectId ? config : null;
}
/** Code madhle projects. Super admin ne add kelele `@/context/projects` madhun yetat. */
export const BUILT_IN_PROJECTS = [
    {
        id: "noai",
        name: "NOAI",
        tagline: "Workforce marketplace",
        accent: "#6366f1",
        region: "asia-south1",
        currency: "INR",
        phonePrefix: "+91",
        platformFeePercent: 10,
        firebase: firebaseFromEnv("NOAI"),
        vapidKey: import.meta.env.VITE_NOAI_VAPID_KEY?.trim() || undefined,
        builtIn: true,
    },
    // Navin project udaharan:
    // {
    //   id: "vijaydhara",
    //   name: "Vijaydhara",
    //   tagline: "…",
    //   accent: "#0ea5e9",
    //   region: "asia-south1",
    //   currency: "INR",
    //   phonePrefix: "+91",
    //   platformFeePercent: 10,
    //   firebase: firebaseFromEnv("VIJAYDHARA"),
    // },
];
