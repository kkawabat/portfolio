import { emptyData, parseData } from './model.js';
export const DATA_KEY = 'gym-progress:data';
export function loadData() {
    let raw = null;
    try {
        raw = localStorage.getItem(DATA_KEY);
        return { data: raw ? parseData(raw) : emptyData() };
    }
    catch {
        // Keep an unreadable log under another key, so the next save can't destroy it.
        if (raw) {
            try {
                localStorage.setItem(`${DATA_KEY}:unreadable`, raw);
            }
            catch { /* ignore */ }
            return { data: emptyData(), error: 'Your saved log could not be read. A copy was kept in this browser.' };
        }
        return { data: emptyData(), error: 'This browser is blocking storage, so nothing you log here will be kept.' };
    }
}
export function saveData(data) {
    try {
        localStorage.setItem(DATA_KEY, JSON.stringify(data));
        return true;
    }
    catch {
        return false;
    }
}
