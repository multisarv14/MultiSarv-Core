import { doc, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
import { useEffect, useState } from "react";
import { core } from "@/lib/firebase";
export const EMPTY_COMPANY = {
    name: "",
    logo: "",
    address: "",
    city: "",
    state: "",
    pincode: "",
    country: "India",
    phone: "",
    email: "",
    website: "",
    gstin: "",
    pan: "",
};
const ref = () => doc(core().db, "settings", "company");
/** Live company profile — `null` load hot astana. */
export function useCompany() {
    const [company, setCompany] = useState(null);
    useEffect(() => onSnapshot(ref(), (snap) => setCompany({ ...EMPTY_COMPANY, ...snap.data() }), () => setCompany(EMPTY_COMPANY)), []);
    return company;
}
/** Company logo asel tar browser tab cha favicon tech; nasel tar Multisarv cha. */
export function useCompanyFavicon() {
    const company = useCompany();
    useEffect(() => {
        const links = document.querySelectorAll('link[rel="icon"]');
        links.forEach((l) => {
            l.dataset.default ??= l.href;
            l.href = company?.logo || l.dataset.default;
        });
        if (company?.name)
            document.title = `${company.name} · Admin`;
    }, [company?.logo, company?.name]);
}
/** Fakt super admin (core rules). */
export const saveCompany = (c, uid) => setDoc(ref(), { ...c, updatedBy: uid, updatedAt: serverTimestamp() }, { merge: true });
