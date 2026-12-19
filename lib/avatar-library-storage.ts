import { openIndexedDbAtLeast } from "./idb-open";

export interface CustomAvatarItem {
    id: string;
    dataUrl: string;
    createdAt: string;
    characterId?: string; // 绑定所属角色，空值则为早期全局兼容
    source?: "user_upload" | "crop_history";
    note?: string;
}

const AVATAR_DB_NAME = "ai_phone_custom_avatars_db_v1";
const AVATAR_DB_VERSION = 1;
const AVATAR_STORE_NAME = "avatars";

export const CUSTOM_AVATARS_UPDATED_EVENT = "ai_phone_custom_avatars_updated";

function notifyAvatarsUpdated() {
    if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(CUSTOM_AVATARS_UPDATED_EVENT));
    }
}

async function getAvatarDb(): Promise<IDBDatabase> {
    return openIndexedDbAtLeast(AVATAR_DB_NAME, AVATAR_DB_VERSION, (db) => {
        if (!db.objectStoreNames.contains(AVATAR_STORE_NAME)) {
            const store = db.createObjectStore(AVATAR_STORE_NAME, { keyPath: "id" });
            store.createIndex("createdAt", "createdAt", { unique: false });
        }
    });
}

export async function loadAvatarLibrary(characterId?: string): Promise<CustomAvatarItem[]> {
    if (typeof window === "undefined" || typeof indexedDB === "undefined") return [];
    try {
        const db = await getAvatarDb();
        return new Promise<CustomAvatarItem[]>((resolve) => {
            const tx = db.transaction(AVATAR_STORE_NAME, "readonly");
            const store = tx.objectStore(AVATAR_STORE_NAME);
            const req = store.getAll();
            req.onsuccess = () => {
                let results = (req.result || []) as CustomAvatarItem[];
                if (characterId) {
                    results = results.filter(item => item.characterId === characterId);
                }
                results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
                resolve(results);
            };
            req.onerror = () => resolve([]);
        });
    } catch {
        return [];
    }
}

export async function addAvatarToLibrary(
    dataUrl: string,
    options?: { characterId?: string; source?: "user_upload" | "crop_history"; note?: string }
): Promise<CustomAvatarItem> {
    const id = `avatar_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const item: CustomAvatarItem = {
        id,
        dataUrl,
        createdAt: new Date().toISOString(),
        characterId: options?.characterId,
        source: options?.source || "user_upload",
        note: options?.note,
    };

    if (typeof window !== "undefined" && typeof indexedDB !== "undefined") {
        try {
            const db = await getAvatarDb();
            await new Promise<void>((resolve, reject) => {
                const tx = db.transaction(AVATAR_STORE_NAME, "readwrite");
                const store = tx.objectStore(AVATAR_STORE_NAME);
                const req = store.put(item);
                req.onsuccess = () => resolve();
                req.onerror = () => reject(req.error);
            });
            notifyAvatarsUpdated();
        } catch (e) {
            console.error("保存头像失败", e);
        }
    }

    return item;
}

export async function deleteAvatarFromLibrary(id: string): Promise<boolean> {
    if (typeof window === "undefined" || typeof indexedDB === "undefined") return false;
    try {
        const db = await getAvatarDb();
        await new Promise<void>((resolve, reject) => {
            const tx = db.transaction(AVATAR_STORE_NAME, "readwrite");
            const store = tx.objectStore(AVATAR_STORE_NAME);
            const req = store.delete(id);
            req.onsuccess = () => resolve();
            req.onerror = () => reject(req.error);
        });
        notifyAvatarsUpdated();
        return true;
    } catch {
        return false;
    }
}
