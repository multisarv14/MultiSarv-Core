import { collection, doc, limit, onSnapshot, orderBy, query } from "firebase/firestore";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { toDate } from "@/context/session";
import { callCore, core, errorMessage } from "@/lib/firebase";
/** Runner kaam karat aahe — buttons band. */
export const CEO_BUSY = ["routing", "working", "deploying", "releasing"];
const str = (v) => (typeof v === "string" && v ? v : null);
const toTask = (id, d) => ({
    id,
    command: String(d.command ?? ""),
    projectId: str(d.projectId),
    status: d.status ?? "routing",
    kind: d.kind === "addProject" || d.kind === "newProject" ? d.kind : "command",
    waiting: d.needsRunner === true,
    match: d.match ?? null,
    previewUrl: str(d.previewUrl),
    apkUrl: str(d.apkUrl),
    progress: str(d.progress),
    cost: Number(d.cost ?? 0),
    createdAt: toDate(d.createdAt),
    updatedAt: toDate(d.updatedAt),
});
/** Rules deploy nastil tar permission-denied — chupchap rikama nako, toast dakhva. */
const showError = (err) => toast.error(errorMessage(err), { id: "ceo-live" });
function useLive(subscribe, deps) {
    const [value, setValue] = useState(null);
    useEffect(() => {
        setValue(null);
        return subscribe(setValue);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, deps);
    return value;
}
export const useCeoProjects = () => useLive((set) => onSnapshot(collection(core().db, "ceoProjects"), (snap) => set(snap.docs
    .map((d) => {
    const x = d.data();
    return { id: d.id, name: String(x.name ?? d.id), type: x.type, context: String(x.context ?? ""), branch: String(x.branch ?? "main"), github: str(x.github), web: x.web === true, mobile: x.mobile === true };
})
    .sort((a, b) => a.name.localeCompare(b.name))), showError), []);
export const useCeoTasks = () => useLive((set) => onSnapshot(query(collection(core().db, "ceoTasks"), orderBy("createdAt", "desc"), limit(100)), (snap) => set(snap.docs.map((d) => toTask(d.id, d.data()))), showError), []);
export const useCeoEvents = (taskId) => useLive((set) => onSnapshot(query(collection(core().db, "ceoTasks", taskId, "events"), orderBy("at", "asc")), (snap) => set(snap.docs.map((d) => {
    const e = d.data();
    return {
        id: d.id,
        role: e.role,
        text: str(e.text),
        action: e.action ?? null,
        projectId: str(e.projectId),
        link: str(e.link),
        error: e.error === true,
        at: toDate(e.at),
    };
})), showError), [taskId]);
export const sendCeoCommand = (command, projectId) => callCore("ceoCommand", { command, projectId });
export const ceoAction = (taskId, action, extra = {}) => callCore("ceoAction", { taskId, action, ...extra });
export const useCeoClaude = () => useLive((set) => onSnapshot(doc(core().db, "ceoSettings", "claude"), (snap) => {
    const d = snap.data() ?? {};
    set({ hasKey: d.hasKey === true, last4: str(d.last4), setByName: str(d.setByName), setAt: toDate(d.setAt) });
}, showError), []);
export const setCeoClaudeKey = (key) => callCore("ceoSetClaudeKey", { key });
export const removeCeoClaudeKey = () => callCore("ceoRemoveClaudeKey", {});
/** GitHub var asle pan CEO madhe nasleli repos. */
export const listCeoRepos = () => callCore("ceoRepos", {}).then((r) => r.repos);
export const addCeoProject = (github, branch) => callCore("ceoAddProject", { github, branch });
export const newCeoProject = (name, kind, idea) => callCore("ceoNewProject", { name, kind, idea });
/** `projectId` null = sagalya projects che (`ceoLessons`). */
export const useCeoLessons = (projectId) => useLive((set) => onSnapshot(query(projectId ? collection(core().db, "ceoProjects", projectId, "lessons") : collection(core().db, "ceoLessons"), orderBy("createdAt", "desc"), limit(100)), (snap) => set(snap.docs.map((d) => ({ id: d.id, text: String(d.get("text") ?? ""), source: str(d.get("source")), createdAt: toDate(d.get("createdAt")) }))), showError), [projectId]);
export const addCeoLesson = (projectId, text) => callCore("ceoLesson", { action: "add", projectId, text });
export const deleteCeoLesson = (projectId, id) => callCore("ceoLesson", { action: "delete", projectId, id });
