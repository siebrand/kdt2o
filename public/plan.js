// Days, meals, and plan keys; the plan in localStorage and in share links.
export const DAYS = ["Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag", "Zaterdag", "Zondag"];

export const MEALS = ["ontbijt", "lunch", "diner"];

export const PLAN_STORAGE_KEY = "kitano-weekplan";

export const PLAN_STORAGE_VERSION = 4;

const TOKEN_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const SLOT_COUNT = 21;
const MAX_ITEM_CODES = 255;

export function recipeToken(id) {
    let hash = 14695981039346656037n;
    for (const byte of new TextEncoder().encode(id)) {
        hash ^= BigInt(byte);
        hash = BigInt.asUintN(64, hash * 1099511628211n);
    }
    const alphabet = TOKEN_ALPHABET;
    let token = "";
    let value = hash & ((1n << 48n) - 1n);
    for (let index = 0; index < 8; index += 1) {
        token = alphabet[Number(value & 63n)] + token;
        value >>= 6n;
    }
    return token;
}

export function compactPlan(plan) {
    return DAYS.flatMap((_, day) => MEALS.map((meal) => {
        const item = plan[planKey(day, meal)];
        if (!item) return "";
        if (typeof item.recipeId !== "string" || !item.recipeId) return "";
        const token = item.recipeId.startsWith("@token:") ? item.recipeId.slice(7) : recipeToken(item.recipeId);
        const sourceDay = Number.isInteger(item.sourceDay) && item.sourceDay >= 0 && item.sourceDay < DAYS.length ? item.sourceDay : day;
        return token + sourceDay;
    })).join(".");
}

export function expandPlan(compact) {
    const slots = typeof compact === "string" ? compact.split(".") : [];
    if (slots.length !== DAYS.length * MEALS.length) return null;
    const plan = {};
    slots.forEach((slot, index) => {
        if (!slot) return;
        const sourceDay = Number(slot.slice(-1));
        const token = slot.slice(0, -1);
        if (!/^[A-Za-z0-9_-]{8}$/.test(token) || !Number.isInteger(sourceDay) || sourceDay < 0 || sourceDay >= DAYS.length) return;
        const day = Math.floor(index / MEALS.length);
        const meal = MEALS[index % MEALS.length];
        plan[planKey(day, meal)] = {
            recipeId: "@token:" + token,
            sourceDay
        };
    });
    return plan;
}

export function resolvePlanRecipeTokens(plan, recipes) {
    const tokenMap = new Map();
    recipes.forEach((recipe) => {
        const token = recipeToken(recipe.id);
        if (tokenMap.has(token)) tokenMap.set(token, null);
        else tokenMap.set(token, recipe.id);
    });
    Object.values(plan).forEach((item) => {
        if (!item?.recipeId?.startsWith("@token:")) return;
        const recipeId = tokenMap.get(item.recipeId.slice(7));
        if (recipeId) item.recipeId = recipeId;
    });
    return plan;
}

export function encodeBase64Url(value) {
    const bytes = new TextEncoder().encode(value);
    let binary = "";
    bytes.forEach((byte) => {
        binary += String.fromCharCode(byte);
    });
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeBase64Url(value) {
    const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return new TextDecoder().decode(bytes);
}

// The recipes that the user leaves off the shopping list are stored and shared as recipe tokens, such as
// "AbCdEfGh.IjKlMnOp". Only planned recipes are kept. A token that no recipe resolves stays "@token:…".
export function compactShoppingExclusions(excludedIds, plan) {
    const planned = new Set(Object.values(plan).map((item) => item?.recipeId));
    return [...excludedIds].filter((id) => planned.has(id))
        .map((id) => id.startsWith("@token:") ? id.slice(7) : recipeToken(id)).sort().join(".");
}

export function expandShoppingExclusions(compact) {
    return new Set(String(compact || "").split(".")
        .filter((token) => /^[A-Za-z0-9_-]{8}$/.test(token)).map((token) => "@token:" + token));
}

export function resolveShoppingExclusionTokens(excludedIds, recipes) {
    const byToken = new Map(recipes.map((recipe) => [recipeToken(recipe.id), recipe.id]));
    return new Set([...excludedIds].map((id) => id.startsWith("@token:") ? byToken.get(id.slice(7)) || id : id));
}

// The recipes that a share link leaves off the shopping list.
export function shoppingExclusionsFromShareHash(hash) {
    return decodeShareFragment(hash)?.excludedRecipeIds || new Set();
}

// The codes of the shopping-list items that a share link marks as already at home.
export function itemCodesFromShareHash(hash) {
    return decodeShareFragment(hash)?.itemCodes || new Set();
}

// Share links of version 5 hold the plan, the recipes left off the shopping list, and the codes of the shopping-list
// items the user already has, packed as bits:
//   21 bits: one bit for each slot, day by day and breakfast, lunch, dinner, set when the slot has a recipe;
//   for each such slot: 1 bit "same as entry n" followed by 5 bits n, or 0 followed by the 48-bit recipe token and
//     3 bits for the start day; each new pair of token and start day becomes the next entry;
//   5 bits: the number of left-out recipes, then 5 bits per entry number;
//   8 bits: the number of item codes, then 32 bits per code (shoppingItemCode() in shopping.js).
// The bytes are base64url-encoded after "plan=v5.". Version 4 links ("plan=v4.") stay readable.
class BitWriter {
    constructor() {
        this.bits = [];
    }

    write(value, width) {
        for (let shift = width - 1; shift >= 0; shift -= 1) this.bits.push(Math.floor(value / 2 ** shift) % 2);
    }

    bytes() {
        const bytes = new Uint8Array(Math.ceil(this.bits.length / 8));
        this.bits.forEach((bit, index) => {
            if (bit) bytes[index >> 3] |= 128 >> (index & 7);
        });
        return bytes;
    }
}

class BitReader {
    constructor(bytes) {
        this.bytes = bytes;
        this.position = 0;
    }

    read(width) {
        let value = 0;
        for (let index = 0; index < width; index += 1) {
            if (this.position >= this.bytes.length * 8) throw new Error("Share link too short");
            const bit = (this.bytes[this.position >> 3] >> (7 - (this.position & 7))) & 1;
            value = value * 2 + bit;
            this.position += 1;
        }
        return value;
    }
}

function encodeBytes(bytes) {
    let binary = "";
    bytes.forEach((byte) => {
        binary += String.fromCharCode(byte);
    });
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeBytes(value) {
    const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
    return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function slotToken(item) {
    return item.recipeId.startsWith("@token:") ? item.recipeId.slice(7) : recipeToken(item.recipeId);
}

// The fragment of a version 5 share link, without "#".
export function encodeShareFragment(plan, excludedRecipeIds = new Set(), itemCodes = new Set()) {
    const writer = new BitWriter();
    const slots = DAYS.flatMap((_, day) => MEALS.map((meal) => {
        const item = plan[planKey(day, meal)];
        if (typeof item?.recipeId !== "string" || !item.recipeId) return null;
        const sourceDay = Number.isInteger(item.sourceDay) && item.sourceDay >= 0 && item.sourceDay < DAYS.length ? item.sourceDay : day;
        return {recipeId: item.recipeId, token: slotToken(item), sourceDay};
    }));
    slots.forEach((slot) => writer.write(slot ? 1 : 0, 1));
    const entries = [];
    slots.filter(Boolean).forEach((slot) => {
        const index = entries.findIndex((entry) => entry.token === slot.token && entry.sourceDay === slot.sourceDay);
        if (index >= 0) {
            writer.write(1, 1);
            writer.write(index, 5);
            return;
        }
        writer.write(0, 1);
        for (const character of slot.token) writer.write(TOKEN_ALPHABET.indexOf(character), 6);
        writer.write(slot.sourceDay, 3);
        entries.push(slot);
    });
    const excluded = [...new Set(entries.map((entry) => entry.recipeId))].filter((id) => excludedRecipeIds.has(id))
        .map((id) => entries.findIndex((entry) => entry.recipeId === id));
    writer.write(excluded.length, 5);
    excluded.forEach((index) => writer.write(index, 5));
    const codes = [...itemCodes].filter((code) => Number.isInteger(code) && code >= 0 && code < 2 ** 32)
        .sort((a, b) => a - b).slice(0, MAX_ITEM_CODES);
    writer.write(codes.length, 8);
    codes.forEach((code) => writer.write(code, 32));
    return "plan=v5." + encodeBytes(writer.bytes());
}

function decodeVersion5(value) {
    const reader = new BitReader(decodeBytes(value));
    const present = Array.from({length: SLOT_COUNT}, () => reader.read(1));
    const entries = [];
    const plan = {};
    present.forEach((isPresent, index) => {
        if (!isPresent) return;
        let entry;
        if (reader.read(1)) {
            entry = entries[reader.read(5)];
            if (!entry) throw new Error("Unknown entry in share link");
        } else {
            const token = Array.from({length: 8}, () => TOKEN_ALPHABET[reader.read(6)]).join("");
            const sourceDay = reader.read(3);
            if (sourceDay >= DAYS.length) throw new Error("Invalid day in share link");
            entry = {token, sourceDay};
            entries.push(entry);
        }
        plan[planKey(Math.floor(index / MEALS.length), MEALS[index % MEALS.length])] = {
            recipeId: "@token:" + entry.token,
            sourceDay: entry.sourceDay
        };
    });
    const excludedRecipeIds = new Set();
    const excludedCount = reader.read(5);
    for (let index = 0; index < excludedCount; index += 1) {
        const entry = entries[reader.read(5)];
        if (entry) excludedRecipeIds.add("@token:" + entry.token);
    }
    const itemCodes = new Set();
    const codeCount = reader.read(8);
    for (let index = 0; index < codeCount; index += 1) itemCodes.add(reader.read(32));
    return {plan, excludedRecipeIds, itemCodes};
}

// The plan, the left-out recipes, and the item codes of a share-link fragment, such as "#plan=v5.…", or null.
// Version 4 links have no item codes, and may list left-out recipes after "&skip=". A malformed code throws an error.
export function decodeShareFragment(hash) {
    const params = new URLSearchParams(String(hash || "").replace(/^#/, ""));
    const sharedPlan = params.get("plan");
    if (sharedPlan?.startsWith("v5.")) return decodeVersion5(sharedPlan.slice(3));
    if (!sharedPlan?.startsWith("v4.")) return null;
    const plan = expandPlan(decodeBase64Url(sharedPlan.slice(3)));
    if (!plan) return null;
    return {plan, excludedRecipeIds: expandShoppingExclusions(params.get("skip")), itemCodes: new Set()};
}

// The plan in the fragment of a share link, or null. A malformed code throws an error.
export function planFromShareHash(hash) {
    return decodeShareFragment(hash)?.plan || null;
}

export function loadPlan() {
    try {
        const shared = planFromShareHash(window.location.hash);
        if (shared) return shared;
        const saved = JSON.parse(localStorage.getItem(PLAN_STORAGE_KEY) || "null");
        if (saved?.version === PLAN_STORAGE_VERSION) return expandPlan(saved.plan) || {};
        return {};
    } catch {
        return {};
    }
}

// The exclusions that belong to the plan of loadPlan(): those of the share link, or else those that were saved.
export function loadShoppingExclusions() {
    try {
        const shared = decodeShareFragment(window.location.hash);
        if (shared) return shared.excludedRecipeIds;
        const saved = JSON.parse(localStorage.getItem(PLAN_STORAGE_KEY) || "null");
        if (saved?.version === PLAN_STORAGE_VERSION) return expandShoppingExclusions(saved.excluded);
        return new Set();
    } catch {
        return new Set();
    }
}

// The shopping-list items that the user already has, as codes: those of the share link, or else those that were saved.
export function loadItemCodes() {
    try {
        const shared = decodeShareFragment(window.location.hash);
        if (shared) return shared.itemCodes;
        const saved = JSON.parse(localStorage.getItem(PLAN_STORAGE_KEY) || "null");
        if (saved?.version === PLAN_STORAGE_VERSION && Array.isArray(saved.have)) {
            return new Set(saved.have.filter((code) => Number.isInteger(code) && code >= 0 && code < 2 ** 32));
        }
        return new Set();
    } catch {
        return new Set();
    }
}

export function dayName(dayIndex) {
    return DAYS[dayIndex].toLocaleLowerCase("nl");
}

export function shortDayName(dayIndex) {
    return DAYS[dayIndex].slice(0, 3).toLocaleLowerCase("nl");
}

export function planKey(day, meal) {
    return day + "-" + meal;
}

export function planKeyDay(key) {
    return Number(String(key).split("-")[0]);
}

export function planKeyMeal(key) {
    return String(key).slice(String(key).indexOf("-") + 1);
}

export function isMultiDay(recipe) {
    return Boolean(recipe.multiDay);
}

export function plannedDays(startDay, dayCount = 3) {
    return Array.from({length: dayCount}, (_, index) => startDay + index * 2).filter((day) => day < DAYS.length);
}
