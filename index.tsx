/*
 * Discord Studio – a Vencord userplugin
 * Animated backgrounds, custom images/video, blur, transparency,
 * editable layout, presets, saved configs, custom cursors, and keybinds.
 */

import * as DataStore from "@api/DataStore";
import { definePluginSettings } from "@api/Settings";
import definePlugin, { OptionType } from "@utils/types";
import { React } from "@webpack/common";

const STYLE_ID = "ds-style";
const ROOT_ID = "ds-root";
const HUD_ID = "ds-quick-hud";
const LEGACY_FILE_KEY = "discordStudio:bgFile";
const LEGACY_CURSOR_KEY = "discordStudio:cursorFile";
const MEDIA_LIBRARY_KEY = "discordStudio:mediaLibrary";
const CURSOR_LIBRARY_KEY = "discordStudio:cursorLibrary";
const CONFIG_LIBRARY_KEY = "discordStudio:savedConfigs";
const KEYBIND_LIBRARY_KEY = "discordStudio:keybinds";
const BLUR_PANELS_SELECTOR = `[class*="chatContent_"], [class*="membersWrap_"], [class*="sidebar_"] > [class*="channelTextArea_"], [class*="sidebar_"] > nav, [class*="guilds_"]`;

interface SavedMediaRecord {
    data: string | Blob;
    isVideo?: boolean;
    name?: string;
}

interface UploadedMediaItem {
    id: string;
    name: string;
    data: string | Blob;
    isVideo: boolean;
}

interface UploadedCursorItem {
    id: string;
    name: string;
    data: string | Blob;
}

interface PresetCursorItem {
    id: string;
    name: string;
    svgDataUrl: string;
}

interface SavedConfigItem {
    id: string;
    name: string;
    updatedAt: string;
    settingsSnapshot: Record<string, any>;
    selectedUploadId: string;
    selectedCursorId: string;
    cursorSourceMode: string;
    presetCursorId: string;
}

type KeybindActionId =
    | "none"
    | "toggleHideAll"
    | "toggleKeepBgRunning"
    | "toggleLowResource"
    | "toggleVideoAudio"
    | "toggleCustomCursor"
    | "cycleSavedConfig";

interface KeybindItem {
    id: string;
    shortcut: string;
    action: KeybindActionId;
}

const KEYBIND_ACTIONS: { label: string; value: KeybindActionId }[] = [
    { label: "Toggle Hide All (keeps background & quick controls)", value: "toggleHideAll" },
    { label: "Toggle Keep Background Running When Hidden", value: "toggleKeepBgRunning" },
    { label: "Toggle Low RAM & CPU/GPU Mode", value: "toggleLowResource" },
    { label: "Toggle MP4 / Video Audio (Mute/Unmute)", value: "toggleVideoAudio" },
    { label: "Toggle Custom Cursor", value: "toggleCustomCursor" },
    { label: "Cycle Saved Configs", value: "cycleSavedConfig" },
    { label: "Do nothing (Disabled)", value: "none" }
];

const PRESET_CURSORS: PresetCursorItem[] = [
    {
        id: "preset-neon-arrow",
        name: "Neon Arrow",
        svgDataUrl:
            "data:image/svg+xml;utf8," +
            encodeURIComponent(
                `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path d="M5 3L26 17L16 19L21 29L17 31L12 21L5 27Z" fill="#8b9bff" stroke="#0b0b14" stroke-width="2" stroke-linejoin="round"/></svg>`
            )
    },
    {
        id: "preset-cyber-crosshair",
        name: "Cyber Crosshair",
        svgDataUrl:
            "data:image/svg+xml;utf8," +
            encodeURIComponent(
                `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><circle cx="16" cy="16" r="8" fill="none" stroke="#22d3ee" stroke-width="2.2"/><circle cx="16" cy="16" r="2.2" fill="#f472b6"/><line x1="16" y1="2" x2="16" y2="9" stroke="#22d3ee" stroke-width="2"/><line x1="16" y1="23" x2="16" y2="30" stroke="#22d3ee" stroke-width="2"/><line x1="2" y1="16" x2="9" y2="16" stroke="#22d3ee" stroke-width="2"/><line x1="23" y1="16" x2="30" y2="16" stroke="#22d3ee" stroke-width="2"/></svg>`
            )
    },
    {
        id: "preset-pixel-pointer",
        name: "Pixel Pointer",
        svgDataUrl:
            "data:image/svg+xml;utf8," +
            encodeURIComponent(
                `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 16 16" shape-rendering="crispEdges"><path d="M2 1h2v2h2v2h2v2h2v2H6v2H4v2H2z" fill="#ffffff"/><path d="M3 2h1v1h1v1h1v1h1v1h1v1H5v2H4v2H3z" fill="#5865f2"/></svg>`
            )
    },
    {
        id: "preset-aurora-dot",
        name: "Aurora Dot",
        svgDataUrl:
            "data:image/svg+xml;utf8," +
            encodeURIComponent(
                `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><circle cx="16" cy="16" r="10" fill="#eb459e" fill-opacity="0.35" stroke="#ffffff" stroke-width="2"/><circle cx="16" cy="16" r="4" fill="#ffffff"/></svg>`
            )
    }
];

let stopLoop: (() => void) | null = null;
let uploadedItems: UploadedMediaItem[] = [];
let selectedUploadId = "";
let uploadedCursors: UploadedCursorItem[] = [];
let selectedCursorId = "";
let savedConfigs: SavedConfigItem[] = [];
let configDraftName = "";
let keybinds: KeybindItem[] = [
    { id: "default-ctrl-k", shortcut: "Ctrl+K", action: "toggleHideAll" }
];
let recordingKeybindId: string | null = null;
let activeMediaSource: string | Blob | null = null;
let activeMediaObjectUrl: string | null = null;
let activeCursorSource: string | Blob | null = null;
let activeCursorObjectUrl: string | null = null;
let activeBgSignature = "";
let activeVideoEl: HTMLVideoElement | null = null;
let activeLayerEl: HTMLDivElement | null = null;
let cachedCursorKey = "";
let cachedCursorDataUrl = "";
let scheduledFrame = 0;
let updateSeq = 0;
let cycleConfigIndex = -1;
let hudSignature = "";
let keydownListenerAttached = false;
let visibilityListenerAttached = false;
const uiListeners = new Set<() => void>();

const PRESETS: Record<string, Record<string, any>> = {
    "Glass Floating": {
        bgType: "aurora", bgColors: "#5865f2,#eb459e,#22d3ee", bgSpeed: 1, bgBlur: 0, bgBrightness: 0.8,
        panelOpacity: 0.45, panelBlur: 22, panelTint: "#0b0b14", accent: "#8b9bff",
        rounded: 16, gap: 8, sidebarWidth: 260, hideMembers: false, hideNitroShop: true,
        compactChat: false, chatMaxWidth: 0, hideAll: false, lowResourceMode: false,
        keepBgRunningWhenHidden: true
    },
    "Minimal Focus": {
        bgType: "gradient", bgColors: "#0f172a,#1e293b,#312e81", bgSpeed: 0.4, bgBlur: 0, bgBrightness: 0.9,
        panelOpacity: 0.85, panelBlur: 10, panelTint: "#0a0a0f", accent: "#a78bfa",
        rounded: 10, gap: 0, sidebarWidth: 220, hideMembers: true, hideNitroShop: true,
        compactChat: true, chatMaxWidth: 900, hideAll: false, lowResourceMode: false,
        keepBgRunningWhenHidden: true
    },
    "Cozy Particles": {
        bgType: "particles", bgColors: "#ffffff,#a78bfa,#f472b6", bgSpeed: 1, bgBlur: 0, bgBrightness: 1,
        panelOpacity: 0.6, panelBlur: 16, panelTint: "#12101c", accent: "#f472b6",
        rounded: 12, gap: 6, sidebarWidth: 250, hideMembers: false, hideNitroShop: true,
        compactChat: false, chatMaxWidth: 1100, hideAll: false, lowResourceMode: false,
        keepBgRunningWhenHidden: true
    },
    "Default": {
        bgType: "none", panelOpacity: 1, panelBlur: 0, rounded: 0, gap: 0, sidebarWidth: 240,
        hideMembers: false, hideNitroShop: false, compactChat: false, chatMaxWidth: 0, hideAll: false,
        lowResourceMode: false, keepBgRunningWhenHidden: true
    }
};

function normalizeKeyPart(key: string): string {
    if (!key) return "";
    const k = key.trim();
    if (k === " ") return "Space";
    if (k.length === 1) return k.toUpperCase();
    const map: Record<string, string> = {
        Escape: "Esc",
        ArrowUp: "Up",
        ArrowDown: "Down",
        ArrowLeft: "Left",
        ArrowRight: "Right",
        Delete: "Del",
        Backspace: "Backspace",
        Enter: "Enter",
        Tab: "Tab"
    };
    return map[k] || k.charAt(0).toUpperCase() + k.slice(1);
}

function formatShortcutFromEvent(e: KeyboardEvent): string | null {
    const rawKey = e.key;
    if (!rawKey || rawKey === "Control" || rawKey === "Shift" || rawKey === "Alt" || rawKey === "Meta") {
        return null;
    }
    const parts: string[] = [];
    if (e.ctrlKey) parts.push("Ctrl");
    if (e.metaKey) parts.push("Meta");
    if (e.altKey) parts.push("Alt");
    if (e.shiftKey) parts.push("Shift");
    const mainKey = normalizeKeyPart(rawKey);
    if (!mainKey) return null;
    parts.push(mainKey);
    return parts.join("+");
}

function normalizeShortcutString(input: string): string {
    const tokens = (input || "")
        .split("+")
        .map(t => t.trim())
        .filter(Boolean);
    if (!tokens.length) return "";
    const hasCtrl = tokens.some(t => /^(ctrl|control)$/i.test(t));
    const hasMeta = tokens.some(t => /^(meta|cmd|command|win)$/i.test(t));
    const hasAlt = tokens.some(t => /^alt$/i.test(t));
    const hasShift = tokens.some(t => /^shift$/i.test(t));
    const nonMod = tokens.filter(t => !/^(ctrl|control|meta|cmd|command|win|alt|shift)$/i.test(t));
    const main = nonMod.length ? normalizeKeyPart(nonMod[nonMod.length - 1]) : "";
    const out: string[] = [];
    if (hasCtrl) out.push("Ctrl");
    if (hasMeta) out.push("Meta");
    if (hasAlt) out.push("Alt");
    if (hasShift) out.push("Shift");
    if (main) out.push(main);
    return out.join("+");
}

async function persistKeybinds() {
    await DataStore.set(KEYBIND_LIBRARY_KEY, keybinds);
}

async function applySavedConfigObject(cfg: SavedConfigItem) {
    const { hideAll: _ignored, ...restSnapshot } = cfg.settingsSnapshot || {};
    Object.assign(settings.store, restSnapshot);
    if (cfg.cursorSourceMode) settings.store.cursorSourceMode = cfg.cursorSourceMode;
    if (cfg.presetCursorId) settings.store.presetCursorId = cfg.presetCursorId;

    if (cfg.selectedUploadId && uploadedItems.some(i => i.id === cfg.selectedUploadId)) {
        selectedUploadId = cfg.selectedUploadId;
        await persistMediaLibrary();
    }

    if (cfg.selectedCursorId && uploadedCursors.some(c => c.id === cfg.selectedCursorId)) {
        selectedCursorId = cfg.selectedCursorId;
        await persistCursorLibrary();
    }

    await update();
    notifyUiListeners();
}

async function runKeybindAction(action: KeybindActionId) {
    const s = settings.store;
    if (action === "none") return;

    if (action === "toggleHideAll") {
        s.hideAll = !s.hideAll;
        await update();
        notifyUiListeners();
        return;
    }

    if (action === "toggleKeepBgRunning") {
        s.keepBgRunningWhenHidden = !s.keepBgRunningWhenHidden;
        await update();
        notifyUiListeners();
        return;
    }

    if (action === "toggleLowResource") {
        s.lowResourceMode = !s.lowResourceMode;
        await update();
        notifyUiListeners();
        return;
    }

    if (action === "toggleVideoAudio") {
        s.videoAudio = !s.videoAudio;
        await update();
        notifyUiListeners();
        return;
    }

    if (action === "toggleCustomCursor") {
        s.customCursorEnabled = !s.customCursorEnabled;
        await update();
        notifyUiListeners();
        return;
    }

    if (action === "cycleSavedConfig") {
        if (!savedConfigs.length) return;
        cycleConfigIndex = (cycleConfigIndex + 1) % savedConfigs.length;
        await applySavedConfigObject(savedConfigs[cycleConfigIndex]);
    }
}

function handleGlobalKeydown(e: KeyboardEvent) {
    if (recordingKeybindId) {
        e.preventDefault();
        e.stopPropagation();
        const combo = formatShortcutFromEvent(e);
        if (combo) {
            keybinds = keybinds.map(kb => (kb.id === recordingKeybindId ? { ...kb, shortcut: combo } : kb));
            recordingKeybindId = null;
            void persistKeybinds();
            notifyUiListeners();
        }
        return;
    }

    const target = e.target as HTMLElement | null;
    const isTypingTarget = Boolean(
        target &&
        (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable)
    );
    const hasModifier = e.ctrlKey || e.metaKey || e.altKey;
    if (isTypingTarget && !hasModifier) return;

    const pressed = formatShortcutFromEvent(e);
    if (!pressed) return;

    const matched = keybinds.find(kb => normalizeShortcutString(kb.shortcut) === pressed && kb.action !== "none");
    if (matched) {
        e.preventDefault();
        e.stopPropagation();
        void runKeybindAction(matched.action);
    }
}

function handleVisibilityChange() {
    const s = settings.store;
    if (document.hidden && s.keepBgRunningWhenHidden) {
        if (activeVideoEl && activeVideoEl.paused) {
            activeVideoEl.play().catch(() => {});
        }
        return;
    }
    if (document.hidden && !s.keepBgRunningWhenHidden) {
        if (activeVideoEl && !activeVideoEl.paused) {
            activeVideoEl.pause();
        }
        return;
    }
    if (!document.hidden && activeVideoEl && activeVideoEl.paused) {
        activeVideoEl.play().catch(() => {});
    }
}

function ensureKeydownListener() {
    if (!keydownListenerAttached) {
        document.addEventListener("keydown", handleGlobalKeydown, true);
        keydownListenerAttached = true;
    }
    if (!visibilityListenerAttached) {
        document.addEventListener("visibilitychange", handleVisibilityChange);
        visibilityListenerAttached = true;
    }
}

function removeKeydownListener() {
    if (keydownListenerAttached) {
        document.removeEventListener("keydown", handleGlobalKeydown, true);
        keydownListenerAttached = false;
        recordingKeybindId = null;
    }
    if (visibilityListenerAttached) {
        document.removeEventListener("visibilitychange", handleVisibilityChange);
        visibilityListenerAttached = false;
    }
}

function renderQuickHud() {
    const s = settings.store;
    if (!s.hideAll && !s.showQuickBar) {
        hudSignature = "";
        document.getElementById(HUD_ID)?.remove();
        return;
    }
    const nextHudSignature = [s.hideAll, s.videoAudio, s.customCursorEnabled, s.keepBgRunningWhenHidden, s.lowResourceMode, Boolean(activeVideoEl)].join("|");
    if (nextHudSignature === hudSignature && document.getElementById(HUD_ID)) return;
    hudSignature = nextHudSignature;
    document.getElementById(HUD_ID)?.remove();

    const hud = document.createElement("div");
    hud.id = HUD_ID;
    hud.style.cssText = [
        "position:fixed",
        "right:14px",
        "bottom:14px",
        "z-index:99999",
        "display:flex",
        "align-items:center",
        "gap:6px",
        "padding:6px 10px",
        "border-radius:10px",
        "background:rgba(15,16,24,0.88)",
        "border:1px solid rgba(255,255,255,0.14)",
        "color:#fff",
        "font-size:12px",
        "font-family:inherit",
        "pointer-events:auto",
        "box-shadow:0 8px 24px rgba(0,0,0,0.45)"
    ].join(";");

    const makeBtn = (label: string, active: boolean, onClick: () => void) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = label;
        btn.style.cssText = [
            "padding:4px 8px",
            "border-radius:6px",
            "border:none",
            "cursor:pointer",
            "font-size:11px",
            "font-weight:600",
            `background:${active ? "#5865f2" : "rgba(255,255,255,0.1)"}`,
            "color:#fff"
        ].join(";");
        btn.onclick = e => {
            e.stopPropagation();
            onClick();
        };
        return btn;
    };

    hud.appendChild(
        makeBtn(s.hideAll ? "Show UI" : "Hide All", Boolean(s.hideAll), () => {
            s.hideAll = !s.hideAll;
            void update();
            notifyUiListeners();
        })
    );

    if (activeVideoEl) {
        hud.appendChild(
            makeBtn(s.videoAudio ? "Mute MP4" : "Unmute MP4", Boolean(s.videoAudio), () => {
                s.videoAudio = !s.videoAudio;
                void update();
                notifyUiListeners();
            })
        );
    }

    hud.appendChild(
        makeBtn(s.customCursorEnabled ? "Cursor: On" : "Cursor: Off", Boolean(s.customCursorEnabled), () => {
            s.customCursorEnabled = !s.customCursorEnabled;
            void update();
            notifyUiListeners();
        })
    );

    hud.appendChild(
        makeBtn(s.keepBgRunningWhenHidden ? "Bg Run: On" : "Bg Run: Off", Boolean(s.keepBgRunningWhenHidden), () => {
            s.keepBgRunningWhenHidden = !s.keepBgRunningWhenHidden;
            void update();
            notifyUiListeners();
        })
    );

    hud.appendChild(
        makeBtn(s.lowResourceMode ? "Eco: On" : "Eco: Off", Boolean(s.lowResourceMode), () => {
            s.lowResourceMode = !s.lowResourceMode;
            void update();
            notifyUiListeners();
        })
    );

    document.body.appendChild(hud);
}

function getSelectedUpload(): UploadedMediaItem | null {
    if (!uploadedItems.length) return null;
    return uploadedItems.find(item => item.id === selectedUploadId) ?? uploadedItems[0];
}

function getSelectedCursorUpload(): UploadedCursorItem | null {
    if (!uploadedCursors.length) return null;
    return uploadedCursors.find(item => item.id === selectedCursorId) ?? uploadedCursors[0];
}

function getSelectedPresetCursor(): PresetCursorItem {
    const id = settings.store.presetCursorId;
    return PRESET_CURSORS.find(c => c.id === id) ?? PRESET_CURSORS[0];
}

function detectVideo(name: string, data: string | Blob, explicitIsVideo?: boolean): boolean {
    if (typeof explicitIsVideo === "boolean") return explicitIsVideo;
    if (typeof data === "object" && data.type?.startsWith("video")) return true;
    if (typeof data === "string" && data.startsWith("data:video/")) return true;
    return /\.(mp4|webm|ogg|mov|m4v)(\?|#|$)/i.test(name || (typeof data === "string" ? data : ""));
}

async function persistMediaLibrary() {
    await DataStore.set(MEDIA_LIBRARY_KEY, {
        items: uploadedItems,
        selectedId: selectedUploadId
    });
}

async function persistCursorLibrary() {
    await DataStore.set(CURSOR_LIBRARY_KEY, {
        items: uploadedCursors,
        selectedId: selectedCursorId
    });
}

async function persistConfigLibrary() {
    await DataStore.set(CONFIG_LIBRARY_KEY, savedConfigs);
}

function buildSettingsSnapshot(): Record<string, any> {
    const snap: Record<string, any> = {};
    for (const key of Object.keys(settings.store)) {
        if (key === "hideAll") continue;
        snap[key] = (settings.store as Record<string, any>)[key];
    }
    return snap;
}

function notifyUiListeners() {
    for (const fn of uiListeners) fn();
}

function useSettingsSync() {
    const [, forceRender] = React.useReducer(x => x + 1, 0);
    React.useEffect(() => {
        uiListeners.add(forceRender);
        return () => {
            uiListeners.delete(forceRender);
        };
    }, []);
    return forceRender;
}

function normalizeHex(input: string, fallback = "#5865f2"): string {
    const clean = (input || "").trim().replace(/^#/, "");
    if (/^[0-9a-fA-F]{3}$/.test(clean)) {
        return "#" + clean.split("").map(c => c + c).join("").toLowerCase();
    }
    if (/^[0-9a-fA-F]{6}$/.test(clean)) {
        return "#" + clean.toLowerCase();
    }
    if (/^[0-9a-fA-F]{8}$/.test(clean)) {
        return "#" + clean.slice(0, 6).toLowerCase();
    }
    return fallback;
}

function resolveMediaSource(source: string | Blob | null, kind: "media" | "cursor"): string {
    if (!source) {
        if (kind === "media") {
            if (activeMediaObjectUrl) URL.revokeObjectURL(activeMediaObjectUrl);
            activeMediaObjectUrl = null;
            activeMediaSource = null;
        } else {
            if (activeCursorObjectUrl) URL.revokeObjectURL(activeCursorObjectUrl);
            activeCursorObjectUrl = null;
            activeCursorSource = null;
        }
        return "";
    }

    if (typeof source === "string") {
        if (kind === "media") {
            if (activeMediaObjectUrl) URL.revokeObjectURL(activeMediaObjectUrl);
            activeMediaObjectUrl = null;
            activeMediaSource = null;
        } else {
            if (activeCursorObjectUrl) URL.revokeObjectURL(activeCursorObjectUrl);
            activeCursorObjectUrl = null;
            activeCursorSource = null;
        }
        return source.trim();
    }

    if (kind === "media") {
        if (source === activeMediaSource && activeMediaObjectUrl) return activeMediaObjectUrl;
        if (activeMediaObjectUrl) URL.revokeObjectURL(activeMediaObjectUrl);
        activeMediaSource = source;
        activeMediaObjectUrl = URL.createObjectURL(source);
        return activeMediaObjectUrl;
    }

    if (source === activeCursorSource && activeCursorObjectUrl) return activeCursorObjectUrl;
    if (activeCursorObjectUrl) URL.revokeObjectURL(activeCursorObjectUrl);
    activeCursorSource = source;
    activeCursorObjectUrl = URL.createObjectURL(source);
    return activeCursorObjectUrl;
}

function cleanupObjectUrls() {
    if (activeMediaObjectUrl) {
        URL.revokeObjectURL(activeMediaObjectUrl);
        activeMediaObjectUrl = null;
    }
    activeMediaSource = null;

    if (activeCursorObjectUrl) {
        URL.revokeObjectURL(activeCursorObjectUrl);
        activeCursorObjectUrl = null;
    }
    activeCursorSource = null;

    activeBgSignature = "";
    activeVideoEl = null;
    activeLayerEl = null;
    cachedCursorKey = "";
    cachedCursorDataUrl = "";
}

function buildScaledCursorDataUrl(src: string, sizePx: number): Promise<string> {
    const clampedSize = Math.max(16, Math.min(64, Math.round(sizePx || 28)));
    const cacheKey = `${clampedSize}::${src}`;
    if (cacheKey === cachedCursorKey && cachedCursorDataUrl) {
        return Promise.resolve(cachedCursorDataUrl);
    }

    return new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
            try {
                const canvas = document.createElement("canvas");
                canvas.width = clampedSize;
                canvas.height = clampedSize;
                const ctx = canvas.getContext("2d");
                if (!ctx) return reject(new Error("Canvas context unavailable"));
                ctx.clearRect(0, 0, clampedSize, clampedSize);

                const ratio = Math.min(clampedSize / Math.max(1, img.width), clampedSize / Math.max(1, img.height));
                const drawW = Math.max(1, Math.round(img.width * ratio));
                const drawH = Math.max(1, Math.round(img.height * ratio));
                const offsetX = Math.floor((clampedSize - drawW) / 2);
                const offsetY = Math.floor((clampedSize - drawH) / 2);

                ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
                const out = canvas.toDataURL("image/png");
                cachedCursorKey = cacheKey;
                cachedCursorDataUrl = out;
                resolve(out);
            } catch (err) {
                reject(err);
            }
        };
        img.onerror = () => reject(new Error("Failed to load cursor image"));
        img.src = src;
    });
}

function SingleColorPicker({
    label,
    value,
    fallback,
    onChangeHex,
    allowClear = false,
    clearLabel = "Use Discord default"
}: {
    label: string;
    value: string;
    fallback: string;
    onChangeHex: (hex: string) => void;
    allowClear?: boolean;
    clearLabel?: string;
}) {
    const forceRender = useSettingsSync();
    const hasValue = Boolean(value && value.trim());
    const hexValue = normalizeHex(value, fallback);

    return (
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", margin: "8px 0" }}>
            <span style={{ fontSize: 13 }}>{label}</span>
            <input
                type="color"
                value={hexValue}
                onChange={e => {
                    const converted = normalizeHex(e.target.value, fallback);
                    onChangeHex(converted);
                    void update();
                    forceRender();
                }}
                style={{ width: 42, height: 32, padding: 0, border: "none", background: "transparent", cursor: "pointer" }}
            />
            <code style={{ padding: "3px 8px", borderRadius: 4, background: "rgba(255,255,255,0.08)", fontSize: 12 }}>
                {hasValue ? hexValue : "Default"}
            </code>
            {allowClear && hasValue && (
                <button
                    type="button"
                    onClick={() => {
                        onChangeHex("");
                        void update();
                        forceRender();
                    }}
                    style={{
                        padding: "5px 10px",
                        borderRadius: 4,
                        background: "#4e5058",
                        color: "#fff",
                        border: "none",
                        cursor: "pointer",
                        fontSize: 12
                    }}
                >
                    {clearLabel}
                </button>
            )}
        </div>
    );
}

function MultiColorPicker({
    value,
    onChangeColors
}: {
    value: string;
    onChangeColors: (colors: string[]) => void;
}) {
    const forceRender = useSettingsSync();

    const current = (value || "")
        .split(",")
        .map(c => c.trim())
        .filter(Boolean)
        .slice(0, 6)
        .map(c => normalizeHex(c, "#5865f2"));

    const list = current.length ? current : ["#5865f2", "#eb459e", "#22d3ee"];

    const commit = (next: string[]) => {
        const clamped = next.slice(0, 6).map(c => normalizeHex(c, "#5865f2"));
        onChangeColors(clamped);
        void update();
        forceRender();
    };

    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, margin: "8px 0" }}>
            <div style={{ fontSize: 13 }}>What colors do you want? (Converted to hex automatically)</div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                {list.map((hex, idx) => (
                    <div
                        key={`${idx}-${hex}`}
                        style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            padding: "4px 8px",
                            borderRadius: 6,
                            background: "rgba(255,255,255,0.06)"
                        }}
                    >
                        <input
                            type="color"
                            value={hex}
                            onChange={e => {
                                const next = [...list];
                                next[idx] = normalizeHex(e.target.value, hex);
                                commit(next);
                            }}
                            style={{ width: 34, height: 28, padding: 0, border: "none", background: "transparent", cursor: "pointer" }}
                        />
                        <code style={{ fontSize: 12 }}>{hex}</code>
                        {list.length > 1 && (
                            <button
                                type="button"
                                onClick={() => commit(list.filter((_, i) => i !== idx))}
                                title="Remove color"
                                style={{
                                    padding: "2px 6px",
                                    borderRadius: 4,
                                    background: "#da373c",
                                    color: "#fff",
                                    border: "none",
                                    cursor: "pointer",
                                    fontSize: 11
                                }}
                            >
                                ×
                            </button>
                        )}
                    </div>
                ))}
                {list.length < 6 && (
                    <button
                        type="button"
                        onClick={() => commit([...list, "#22d3ee"])}
                        style={{
                            padding: "6px 10px",
                            borderRadius: 4,
                            background: "#5865f2",
                            color: "#fff",
                            border: "none",
                            cursor: "pointer",
                            fontSize: 12,
                            fontWeight: 500
                        }}
                    >
                        + Add color
                    </button>
                )}
            </div>
        </div>
    );
}

function scheduleUpdate() {
    if (scheduledFrame) return;
    scheduledFrame = requestAnimationFrame(() => {
        scheduledFrame = 0;
        void update();
    });
}

const live = { onChange: scheduleUpdate };
const slider = (description: string, def: number, markers: number[]) => ({
    type: OptionType.SLIDER as const, description, default: def, markers, stickToMarkers: false, ...live
});

const settings = definePluginSettings({
    keepBgRunningWhenHidden: {
        type: OptionType.BOOLEAN,
        description: "Keep background animation & MP4 running when window is hidden or Hide All is active",
        default: true,
        ...live
    },
    lowResourceMode: {
        type: OptionType.BOOLEAN,
        description: "Low RAM & CPU/GPU mode (faster Discord, skips heavy blur & extra particles)",
        default: false,
        ...live
    },
    hideAll: {
        type: OptionType.BOOLEAN,
        description: "Hide Discord panels/UI while keeping background & quick toggle bar visible",
        default: false,
        ...live
    },
    showQuickBar: {
        type: OptionType.BOOLEAN,
        description: "Always show floating quick-toggle bar in bottom-right corner",
        default: false,
        ...live
    },
    keybindsManager: {
        type: OptionType.COMPONENT,
        description: "Set shortcuts (like Ctrl+K) and choose what action they run",
        component: () => {
            const forceRender = useSettingsSync();

            return (
                <div style={{ display: "flex", flexDirection: "column", gap: 8, margin: "8px 0" }}>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                        <button
                            type="button"
                            onClick={async () => {
                                const newId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
                                keybinds = [...keybinds, { id: newId, shortcut: "Ctrl+Shift+H", action: "toggleHideAll" }];
                                recordingKeybindId = newId;
                                await persistKeybinds();
                                forceRender();
                            }}
                            style={{
                                padding: "6px 12px",
                                borderRadius: 4,
                                background: "#5865f2",
                                color: "#fff",
                                border: "none",
                                cursor: "pointer",
                                fontWeight: 600,
                                fontSize: 12
                            }}
                        >
                            + Add keybind
                        </button>
                    </div>

                    {keybinds.map(kb => {
                        const isRecording = recordingKeybindId === kb.id;
                        return (
                            <div
                                key={kb.id}
                                style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: 8,
                                    flexWrap: "wrap",
                                    padding: "8px 10px",
                                    borderRadius: 6,
                                    background: "rgba(255,255,255,0.05)"
                                }}
                            >
                                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            recordingKeybindId = isRecording ? null : kb.id;
                                            forceRender();
                                        }}
                                        style={{
                                            padding: "5px 10px",
                                            borderRadius: 4,
                                            background: isRecording ? "#f0b232" : "rgba(255,255,255,0.12)",
                                            color: isRecording ? "#000" : "#fff",
                                            border: "1px solid rgba(255,255,255,0.18)",
                                            cursor: "pointer",
                                            fontSize: 12,
                                            fontWeight: 600,
                                            minWidth: 110
                                        }}
                                    >
                                        {isRecording ? "Press keys..." : kb.shortcut || "Set shortcut"}
                                    </button>

                                    <span style={{ fontSize: 12, opacity: 0.75 }}>→</span>

                                    <select
                                        value={kb.action}
                                        onChange={async e => {
                                            const nextAction = e.target.value as KeybindActionId;
                                            keybinds = keybinds.map(item =>
                                                item.id === kb.id ? { ...item, action: nextAction } : item
                                            );
                                            await persistKeybinds();
                                            forceRender();
                                        }}
                                        style={{
                                            padding: "5px 8px",
                                            borderRadius: 4,
                                            background: "#1e1f22",
                                            color: "#fff",
                                            border: "1px solid rgba(255,255,255,0.18)",
                                            fontSize: 12
                                        }}
                                    >
                                        {KEYBIND_ACTIONS.map(opt => (
                                            <option key={opt.value} value={opt.value}>
                                                {opt.label}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <button
                                    type="button"
                                    onClick={async () => {
                                        if (recordingKeybindId === kb.id) recordingKeybindId = null;
                                        keybinds = keybinds.filter(item => item.id !== kb.id);
                                        await persistKeybinds();
                                        forceRender();
                                    }}
                                    style={{
                                        padding: "4px 8px",
                                        borderRadius: 4,
                                        background: "#da373c",
                                        color: "#fff",
                                        border: "none",
                                        cursor: "pointer",
                                        fontSize: 11
                                    }}
                                >
                                    Delete
                                </button>
                            </div>
                        );
                    })}
                </div>
            );
        }
    },
    presets: {
        type: OptionType.COMPONENT,
        description: "Layout presets",
        component: () => (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "8px 0" }}>
                {Object.keys(PRESETS).map(name => (
                    <button
                        key={name}
                        type="button"
                        onClick={() => applyPreset(name)}
                        style={{ padding: "6px 12px", borderRadius: 4, background: "#5865f2", color: "#fff", border: "none", cursor: "pointer", fontWeight: 500 }}
                    >
                        {name}
                    </button>
                ))}
            </div>
        )
    },
    savedConfigsManager: {
        type: OptionType.COMPONENT,
        description: "Save, load, and manage full configs (settings + selected MP4 + selected cursor)",
        component: () => {
            const forceRender = useSettingsSync();

            const saveCurrentConfig = async (overwriteId?: string) => {
                const chosenName = (configDraftName || "").trim() || `Config ${savedConfigs.length + 1}`;
                const activeUpload = getSelectedUpload();
                const activeCursor = getSelectedCursorUpload();
                const nowLabel = new Date().toLocaleString();

                const entry: SavedConfigItem = {
                    id: overwriteId || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
                    name: chosenName,
                    updatedAt: nowLabel,
                    settingsSnapshot: buildSettingsSnapshot(),
                    selectedUploadId: activeUpload?.id ?? "",
                    selectedCursorId: activeCursor?.id ?? "",
                    cursorSourceMode: settings.store.cursorSourceMode,
                    presetCursorId: settings.store.presetCursorId
                };

                if (overwriteId) {
                    savedConfigs = savedConfigs.map(c => (c.id === overwriteId ? entry : c));
                } else {
                    savedConfigs = [entry, ...savedConfigs];
                }

                configDraftName = "";
                await persistConfigLibrary();
                forceRender();
            };

            return (
                <div style={{ display: "flex", flexDirection: "column", gap: 8, margin: "8px 0" }}>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                        <input
                            type="text"
                            placeholder="Config name (e.g. Chill Lo-Fi Setup)"
                            value={configDraftName}
                            onChange={e => {
                                configDraftName = e.target.value;
                                forceRender();
                            }}
                            style={{
                                padding: "6px 10px",
                                borderRadius: 4,
                                border: "1px solid rgba(255,255,255,0.16)",
                                background: "rgba(0,0,0,0.25)",
                                color: "#fff",
                                minWidth: 210,
                                fontSize: 12
                            }}
                        />
                        <button
                            type="button"
                            onClick={() => void saveCurrentConfig()}
                            style={{
                                padding: "6px 12px",
                                borderRadius: 4,
                                background: "#23a559",
                                color: "#fff",
                                border: "none",
                                cursor: "pointer",
                                fontWeight: 600,
                                fontSize: 12
                            }}
                        >
                            Save config
                        </button>
                    </div>

                    {savedConfigs.length > 0 ? (
                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            {savedConfigs.map(cfg => {
                                const mp4Name = uploadedItems.find(m => m.id === cfg.selectedUploadId)?.name;
                                const curName = uploadedCursors.find(c => c.id === cfg.selectedCursorId)?.name;
                                return (
                                    <div
                                        key={cfg.id}
                                        style={{
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "space-between",
                                            gap: 8,
                                            flexWrap: "wrap",
                                            padding: "8px 10px",
                                            borderRadius: 6,
                                            background: "rgba(255,255,255,0.05)"
                                        }}
                                    >
                                        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                                            <span style={{ fontSize: 13, fontWeight: 600 }}>{cfg.name}</span>
                                            <span style={{ fontSize: 11, opacity: 0.75 }}>
                                                Saved: {cfg.updatedAt}
                                                {mp4Name ? ` • Media: ${mp4Name}` : ""}
                                                {curName ? ` • Cursor: ${curName}` : ""}
                                            </span>
                                        </div>
                                        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                                            <button
                                                type="button"
                                                onClick={() => void applySavedConfigObject(cfg)}
                                                style={{
                                                    padding: "5px 10px",
                                                    borderRadius: 4,
                                                    background: "#5865f2",
                                                    color: "#fff",
                                                    border: "none",
                                                    cursor: "pointer",
                                                    fontSize: 11,
                                                    fontWeight: 600
                                                }}
                                            >
                                                Load
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    configDraftName = cfg.name;
                                                    void saveCurrentConfig(cfg.id);
                                                }}
                                                style={{
                                                    padding: "5px 10px",
                                                    borderRadius: 4,
                                                    background: "#4e5058",
                                                    color: "#fff",
                                                    border: "none",
                                                    cursor: "pointer",
                                                    fontSize: 11
                                                }}
                                            >
                                                Overwrite
                                            </button>
                                            <button
                                                type="button"
                                                onClick={async () => {
                                                    savedConfigs = savedConfigs.filter(c => c.id !== cfg.id);
                                                    if (savedConfigs.length) {
                                                        await persistConfigLibrary();
                                                    } else {
                                                        await DataStore.del(CONFIG_LIBRARY_KEY);
                                                    }
                                                    forceRender();
                                                }}
                                                style={{
                                                    padding: "5px 10px",
                                                    borderRadius: 4,
                                                    background: "#da373c",
                                                    color: "#fff",
                                                    border: "none",
                                                    cursor: "pointer",
                                                    fontSize: 11
                                                }}
                                            >
                                                Delete
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    ) : (
                        <div style={{ fontSize: 12, opacity: 0.8 }}>
                            No saved configs yet. Click &ldquo;Save config&rdquo; to store your current layout, MP4 choice, and cursor choice.
                        </div>
                    )}
                </div>
            );
        }
    },
    bgType: {
        type: OptionType.SELECT, description: "Background type", ...live,
        options: [
            { label: "Aurora (animated blobs)", value: "aurora", default: true },
            { label: "Animated gradient", value: "gradient" },
            { label: "Particles", value: "particles" },
            { label: "Image / GIF (URL or uploaded)", value: "image" },
            { label: "Video / MP4 (URL or uploaded)", value: "video" },
            { label: "None", value: "none" }
        ]
    },
    bgUpload: {
        type: OptionType.COMPONENT,
        description: "Upload one or more MP4/video or image/GIF files and choose which one to use",
        component: () => {
            const forceRender = useSettingsSync();
            const activeItem = getSelectedUpload();

            return (
                <div style={{ display: "flex", flexDirection: "column", gap: 8, margin: "8px 0" }}>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                        <input
                            type="file"
                            multiple
                            accept="image/*,video/mp4,video/webm,video/*"
                            onChange={async e => {
                                const files = Array.from(e.target.files ?? []);
                                if (!files.length) return;

                                let lastCreatedId = selectedUploadId;
                                let lastIsVideo = activeItem?.isVideo ?? false;

                                for (const f of files) {
                                    const isVid = detectVideo(f.name, f);
                                    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
                                    uploadedItems = [
                                        ...uploadedItems,
                                        { id, name: f.name || (isVid ? "Video.mp4" : "Image"), data: f, isVideo: isVid }
                                    ];
                                    lastCreatedId = id;
                                    lastIsVideo = isVid;
                                }

                                selectedUploadId = lastCreatedId;
                                settings.store.bgType = lastIsVideo ? "video" : "image";
                                settings.store.useUpload = true;
                                await persistMediaLibrary();
                                e.target.value = "";
                                await update();
                                forceRender();
                            }}
                        />
                        {uploadedItems.length > 0 && (
                            <button
                                type="button"
                                onClick={async () => {
                                    uploadedItems = [];
                                    selectedUploadId = "";
                                    await DataStore.del(MEDIA_LIBRARY_KEY);
                                    await DataStore.del(LEGACY_FILE_KEY);
                                    settings.store.useUpload = false;
                                    await update();
                                    forceRender();
                                }}
                                style={{ padding: "6px 12px", borderRadius: 4, background: "#da373c", color: "#fff", border: "none", cursor: "pointer", fontWeight: 500 }}
                            >
                                Clear all uploads
                            </button>
                        )}
                    </div>

                    {uploadedItems.length > 0 ? (
                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            <div style={{ fontSize: 12, fontWeight: 600 }}>
                                Choose which uploaded file to use ({uploadedItems.length} saved):
                            </div>
                            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                {uploadedItems.map(item => {
                                    const isSelected = activeItem?.id === item.id;
                                    return (
                                        <div
                                            key={item.id}
                                            style={{
                                                display: "flex",
                                                alignItems: "center",
                                                justifyContent: "space-between",
                                                gap: 8,
                                                padding: "6px 10px",
                                                borderRadius: 6,
                                                background: isSelected ? "rgba(88, 101, 242, 0.25)" : "rgba(255, 255, 255, 0.05)",
                                                border: isSelected ? "1px solid #5865f2" : "1px solid transparent"
                                            }}
                                        >
                                            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", flex: 1, fontSize: 12 }}>
                                                <input
                                                    type="radio"
                                                    name="ds-uploaded-media-choice"
                                                    checked={isSelected}
                                                    onChange={async () => {
                                                        selectedUploadId = item.id;
                                                        settings.store.bgType = item.isVideo ? "video" : "image";
                                                        settings.store.useUpload = true;
                                                        await persistMediaLibrary();
                                                        await update();
                                                        notifyUiListeners();
                                                    }}
                                                />
                                                <span style={{ fontWeight: isSelected ? 600 : 400 }}>{item.name}</span>
                                                <code style={{ opacity: 0.75 }}>{item.isVideo ? "MP4 / VIDEO" : "IMAGE"}</code>
                                            </label>
                                            <button
                                                type="button"
                                                onClick={async () => {
                                                    uploadedItems = uploadedItems.filter(x => x.id !== item.id);
                                                    if (selectedUploadId === item.id) {
                                                        selectedUploadId = uploadedItems[0]?.id ?? "";
                                                    }
                                                    if (!uploadedItems.length) {
                                                        settings.store.useUpload = false;
                                                        await DataStore.del(MEDIA_LIBRARY_KEY);
                                                    } else {
                                                        await persistMediaLibrary();
                                                    }
                                                    await update();
                                                    forceRender();
                                                }}
                                                style={{
                                                    padding: "4px 8px",
                                                    borderRadius: 4,
                                                    background: "#da373c",
                                                    color: "#fff",
                                                    border: "none",
                                                    cursor: "pointer",
                                                    fontSize: 11
                                                }}
                                            >
                                                Delete
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ) : (
                        <div style={{ fontSize: 12, opacity: 0.8 }}>
                            No saved uploads yet. Pick one or more MP4/video or image files above to save them and choose between them.
                        </div>
                    )}
                </div>
            );
        }
    },
    useUpload: { type: OptionType.BOOLEAN, description: "Use selected uploaded file instead of the URLs below", default: false, ...live },
    bgImageUrl: { type: OptionType.STRING, description: "Image / GIF URL (https://...)", default: "", ...live },
    bgVideoUrl: { type: OptionType.STRING, description: "Video / MP4 URL (mp4/webm)", default: "", ...live },
    videoAudio: { type: OptionType.BOOLEAN, description: "Play MP4 / video audio (disable to mute)", default: true, ...live },
    videoVolume: slider("MP4 / video volume", 0.4, [0, 0.1, 0.25, 0.4, 0.7, 1]),
    customCursorEnabled: { type: OptionType.BOOLEAN, description: "Enable custom cursor (disable to use normal cursor)", default: false, ...live },
    cursorSourceMode: {
        type: OptionType.SELECT, description: "Mouse cursor source", ...live,
        options: [
            { label: "Preinstalled cursor", value: "preset", default: true },
            { label: "Uploaded cursor", value: "upload" },
            { label: "Custom cursor URL", value: "url" }
        ]
    },
    presetCursorPicker: {
        type: OptionType.COMPONENT,
        description: "Pick a preinstalled mouse cursor",
        component: () => {
            const forceRender = useSettingsSync();
            const currentId = settings.store.presetCursorId || PRESET_CURSORS[0].id;

            return (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "8px 0" }}>
                    {PRESET_CURSORS.map(cur => {
                        const active = currentId === cur.id && settings.store.cursorSourceMode === "preset";
                        return (
                            <button
                                key={cur.id}
                                type="button"
                                onClick={async () => {
                                    settings.store.presetCursorId = cur.id;
                                    settings.store.cursorSourceMode = "preset";
                                    settings.store.customCursorEnabled = true;
                                    await update();
                                    forceRender();
                                }}
                                style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 8,
                                    padding: "6px 10px",
                                    borderRadius: 6,
                                    background: active ? "rgba(88, 101, 242, 0.35)" : "rgba(255, 255, 255, 0.06)",
                                    border: active ? "1px solid #5865f2" : "1px solid rgba(255, 255, 255, 0.12)",
                                    color: "#fff",
                                    cursor: "pointer",
                                    fontSize: 12,
                                    fontWeight: active ? 600 : 400
                                }}
                            >
                                <img src={cur.svgDataUrl} alt={cur.name} width={20} height={20} style={{ display: "block" }} />
                                <span>{cur.name}</span>
                            </button>
                        );
                    })}
                </div>
            );
        }
    },
    presetCursorId: { type: OptionType.STRING, description: "Selected preinstalled cursor ID", default: "preset-neon-arrow", ...live },
    cursorUpload: {
        type: OptionType.COMPONENT,
        description: "Upload one or more custom cursor images and choose which one to use",
        component: () => {
            const forceRender = useSettingsSync();
            const activeCursor = getSelectedCursorUpload();

            return (
                <div style={{ display: "flex", flexDirection: "column", gap: 8, margin: "8px 0" }}>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                        <input
                            type="file"
                            multiple
                            accept="image/*"
                            onChange={async e => {
                                const files = Array.from(e.target.files ?? []);
                                if (!files.length) return;

                                let lastCreatedId = selectedCursorId;
                                for (const f of files) {
                                    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
                                    uploadedCursors = [
                                        ...uploadedCursors,
                                        { id, name: f.name || "Cursor", data: f }
                                    ];
                                    lastCreatedId = id;
                                }

                                selectedCursorId = lastCreatedId;
                                settings.store.cursorSourceMode = "upload";
                                settings.store.customCursorEnabled = true;
                                await persistCursorLibrary();
                                e.target.value = "";
                                await update();
                                forceRender();
                            }}
                        />
                        {uploadedCursors.length > 0 && (
                            <button
                                type="button"
                                onClick={async () => {
                                    uploadedCursors = [];
                                    selectedCursorId = "";
                                    await DataStore.del(CURSOR_LIBRARY_KEY);
                                    await DataStore.del(LEGACY_CURSOR_KEY);
                                    if (settings.store.cursorSourceMode === "upload") {
                                        settings.store.cursorSourceMode = "preset";
                                    }
                                    await update();
                                    forceRender();
                                }}
                                style={{ padding: "6px 12px", borderRadius: 4, background: "#da373c", color: "#fff", border: "none", cursor: "pointer", fontWeight: 500 }}
                            >
                                Clear all cursors
                            </button>
                        )}
                    </div>

                    {uploadedCursors.length > 0 ? (
                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            <div style={{ fontSize: 12, fontWeight: 600 }}>
                                Choose which uploaded cursor to use ({uploadedCursors.length} saved):
                            </div>
                            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                {uploadedCursors.map(cur => {
                                    const isSelected = activeCursor?.id === cur.id;
                                    return (
                                        <div
                                            key={cur.id}
                                            style={{
                                                display: "flex",
                                                alignItems: "center",
                                                justifyContent: "space-between",
                                                gap: 8,
                                                padding: "6px 10px",
                                                borderRadius: 6,
                                                background: isSelected ? "rgba(88, 101, 242, 0.25)" : "rgba(255, 255, 255, 0.05)",
                                                border: isSelected ? "1px solid #5865f2" : "1px solid transparent"
                                            }}
                                        >
                                            <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", flex: 1, fontSize: 12 }}>
                                                <input
                                                    type="radio"
                                                    name="ds-uploaded-cursor-choice"
                                                    checked={isSelected}
                                                    onChange={async () => {
                                                        selectedCursorId = cur.id;
                                                        settings.store.cursorSourceMode = "upload";
                                                        settings.store.customCursorEnabled = true;
                                                        await persistCursorLibrary();
                                                        await update();
                                                        notifyUiListeners();
                                                    }}
                                                />
                                                <span style={{ fontWeight: isSelected ? 600 : 400 }}>{cur.name}</span>
                                                <code style={{ opacity: 0.75 }}>CURSOR</code>
                                            </label>
                                            <button
                                                type="button"
                                                onClick={async () => {
                                                    uploadedCursors = uploadedCursors.filter(x => x.id !== cur.id);
                                                    if (selectedCursorId === cur.id) {
                                                        selectedCursorId = uploadedCursors[0]?.id ?? "";
                                                    }
                                                    if (!uploadedCursors.length) {
                                                        if (settings.store.cursorSourceMode === "upload") {
                                                            settings.store.cursorSourceMode = "preset";
                                                        }
                                                        await DataStore.del(CURSOR_LIBRARY_KEY);
                                                    } else {
                                                        await persistCursorLibrary();
                                                    }
                                                    await update();
                                                    forceRender();
                                                }}
                                                style={{
                                                    padding: "4px 8px",
                                                    borderRadius: 4,
                                                    background: "#da373c",
                                                    color: "#fff",
                                                    border: "none",
                                                    cursor: "pointer",
                                                    fontSize: 11
                                                }}
                                            >
                                                Delete
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ) : (
                        <div style={{ fontSize: 12, opacity: 0.8 }}>
                            No uploaded cursors yet. Pick one or more cursor images above to save them and switch between them.
                        </div>
                    )}
                </div>
            );
        }
    },
    bgCursorUrl: { type: OptionType.STRING, description: "Custom cursor image URL (used when Cursor source = Custom cursor URL)", default: "", ...live },
    cursorSize: slider("Custom cursor size (px)", 28, [16, 20, 24, 28, 36, 48, 64]),
    bgColorsPicker: {
        type: OptionType.COMPONENT,
        description: "Background colors (pick colors -> converted to hex)",
        component: () => (
            <MultiColorPicker
                value={settings.store.bgColors}
                onChangeColors={colors => {
                    settings.store.bgColors = colors.join(",");
                }}
            />
        )
    },
    bgColors: { type: OptionType.STRING, description: "Background hex list (auto-updated from color picker)", default: "#5865f2,#eb459e,#22d3ee", ...live },
    bgSpeed: slider("Animation speed (x)", 1, [0, 0.5, 1, 1.5, 2, 3]),
    bgBlur: slider("Background blur (px)", 0, [0, 5, 10, 20, 30, 40]),
    bgBrightness: slider("Background brightness", 0.8, [0.2, 0.4, 0.6, 0.8, 1, 1.2]),
    imageMotion: { type: OptionType.BOOLEAN, description: "Slow zoom motion on image backgrounds", default: true, ...live },
    panelOpacity: slider("Panel opacity (lower = more see-through)", 0.45, [0, 0.2, 0.4, 0.6, 0.8, 1]),
    panelBlur: slider("Panel glass blur (px)", 22, [0, 5, 10, 20, 30, 40]),
    panelTintPicker: {
        type: OptionType.COMPONENT,
        description: "Panel tint color (pick color -> converted to hex)",
        component: () => (
            <SingleColorPicker
                label="What panel tint color do you want?"
                value={settings.store.panelTint}
                fallback="#0b0b14"
                onChangeHex={hex => {
                    settings.store.panelTint = hex;
                }}
            />
        )
    },
    panelTint: { type: OptionType.STRING, description: "Panel tint hex (auto-updated from color picker)", default: "#0b0b14", ...live },
    accentPicker: {
        type: OptionType.COMPONENT,
        description: "Accent color (pick color -> converted to hex)",
        component: () => (
            <SingleColorPicker
                label="What accent color do you want?"
                value={settings.store.accent}
                fallback="#8b9bff"
                allowClear
                onChangeHex={hex => {
                    settings.store.accent = hex;
                }}
            />
        )
    },
    accent: { type: OptionType.STRING, description: "Accent hex (auto-updated from color picker, blank = default)", default: "#8b9bff", ...live },
    rounded: slider("Corner roundness (px)", 16, [0, 4, 8, 12, 16, 24]),
    gap: slider("Gap between panels (px)", 8, [0, 4, 8, 12, 16]),
    sidebarWidth: slider("Channel list width (px)", 260, [200, 220, 240, 260, 300, 360]),
    chatMaxWidth: slider("Chat max width (0 = full)", 0, [0, 700, 900, 1100, 1400]),
    hideMembers: { type: OptionType.BOOLEAN, description: "Hide member list", default: false, ...live },
    hideNitroShop: { type: OptionType.BOOLEAN, description: "Hide Nitro / Shop / Quests entries", default: true, ...live },
    compactChat: { type: OptionType.BOOLEAN, description: "Compact chat spacing", default: false, ...live },
    customCss: { type: OptionType.STRING, description: "Extra CSS (advanced)", default: "", ...live }
});

function applyPreset(name: string) {
    Object.assign(settings.store, PRESETS[name]);
    void update();
    notifyUiListeners();
}

function hexToRgb(hex: string): [number, number, number] {
    const h = normalizeHex(hex, "#0b0b14").replace("#", "");
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const colorsOf = () =>
    settings.store.bgColors
        .split(",")
        .map(c => c.trim())
        .filter(Boolean)
        .slice(0, 6)
        .map(c => normalizeHex(c, "#5865f2"));

function filterFor(blurPx: number, brightness: number): string {
    const parts: string[] = [];
    if (blurPx > 0) parts.push(`blur(${blurPx}px)`);
    if (brightness > 1) parts.push(`brightness(${brightness})`);
    return parts.join(" ") || "none";
}

function buildBackground() {
    const s = settings.store;
    if (s.bgType === "none") {
        stopLoop?.(); stopLoop = null;
        activeBgSignature = "none";
        activeVideoEl = null;
        activeLayerEl = null;
        document.getElementById(ROOT_ID)?.remove();
        return;
    }

    const colors = colorsOf();
    const chosenUpload = (s.bgType === "image" || s.bgType === "video") && s.useUpload ? getSelectedUpload() : null;
    if (!chosenUpload) resolveMediaSource(null, "media");
    const uploadedUrl = chosenUpload ? resolveMediaSource(chosenUpload.data, "media") : "";
    const mediaUrl = (s.bgType === "image" || s.bgType === "video")
        ? (uploadedUrl || (s.bgType === "image" ? s.bgImageUrl.trim() : s.bgVideoUrl.trim()))
        : "";
    const treatAsVideo = s.bgType === "video" || (Boolean(uploadedUrl) && Boolean(chosenUpload?.isVideo));
    const effectiveBlur = s.lowResourceMode ? 0 : s.bgBlur;
    const effectiveMotion = s.lowResourceMode ? false : s.imageMotion;

    const nextSignature =
        s.bgType === "image" || s.bgType === "video"
            ? `${s.bgType}|${treatAsVideo ? "vid" : "img"}|${mediaUrl}|${s.bgType === "image" ? `${effectiveMotion}|${s.bgSpeed}` : ""}|${s.lowResourceMode}`
            : s.bgType === "particles"
                ? `particles|${colors.join(",")}|${s.lowResourceMode}`
                : `${s.bgType}|${colors.join(",")}|${s.bgSpeed}|${s.lowResourceMode}`;

    const existingRoot = document.getElementById(ROOT_ID);
    const fullSignature = `${Number(s.bgBrightness) <= 1 ? "dim" : "bright"}|${nextSignature}`;
    if (existingRoot && activeBgSignature === fullSignature) {
        if (activeLayerEl) {
            activeLayerEl.style.filter = filterFor(effectiveBlur, Number(s.bgBrightness));
            const dim = existingRoot.querySelector<HTMLElement>(".ds-dim");
            if (dim) dim.style.opacity = String(Math.max(0, Math.min(1, 1 - Number(s.bgBrightness))));
        }
        if (activeVideoEl) {
            activeVideoEl.volume = Math.max(0, Math.min(1, Number(s.videoVolume) || 0));
            activeVideoEl.muted = !s.videoAudio;
            if (activeVideoEl.paused && (!document.hidden || s.keepBgRunningWhenHidden)) {
                activeVideoEl.play().catch(() => {});
            }
        }
        return;
    }

    stopLoop?.(); stopLoop = null;
    activeVideoEl = null;
    activeLayerEl = null;
    existingRoot?.remove();
    activeBgSignature = fullSignature;

    const root = document.createElement("div");
    root.id = ROOT_ID;
    const dur = (base: number) => `${base / Math.max(s.bgSpeed, 0.05)}s`;
    const layer = document.createElement("div");
    layer.className = "ds-layer";
    const useOverlayDim = Number(s.bgBrightness) <= 1;
    layer.style.filter = filterFor(effectiveBlur, Number(s.bgBrightness));
    activeLayerEl = layer;
    root.appendChild(layer);
    if (useOverlayDim) {
        const dim = document.createElement("div");
        dim.className = "ds-dim";
        dim.style.opacity = String(Math.max(0, Math.min(1, 1 - Number(s.bgBrightness))));
        root.appendChild(dim);
    }

    if (s.bgType === "gradient") {
        const gradientColors = colors.length > 1 ? colors : [colors[0] || "#5865f2", colors[0] || "#5865f2"];
        layer.style.background = `linear-gradient(135deg, ${gradientColors.join(",")})`;
        layer.style.backgroundSize = "400% 400%";
        layer.style.animation = s.bgSpeed && !s.lowResourceMode ? `ds-shift ${dur(24)} ease infinite` : "none";
    }

    if (s.bgType === "aurora") {
        layer.style.background = "#05050a";
        colors.forEach((c, i) => {
            const b = document.createElement("div");
            b.className = "ds-blob";
            b.style.background = `radial-gradient(circle, ${c} 0%, transparent 68%)`;
            b.style.left = `${10 + i * 25}%`;
            b.style.top = `${15 + (i % 2) * 40}%`;
            b.style.animation = s.bgSpeed && !s.lowResourceMode
                ? `ds-float${i % 3} ${dur(18 + i * 4)} ease-in-out infinite alternate`
                : "none";
            layer.appendChild(b);
        });
    }

    if (s.bgType === "image" || s.bgType === "video") {
        if (mediaUrl) {
            if (treatAsVideo) {
                const v = document.createElement("video");
                v.src = mediaUrl;
                v.autoplay = true;
                v.loop = true;
                v.playsInline = true;
                v.volume = Math.max(0, Math.min(1, Number(s.videoVolume) || 0));
                v.muted = !s.videoAudio;
                v.className = "ds-media";
                activeVideoEl = v;
                layer.appendChild(v);

                let unlockAudio: (() => void) | null = null;
                const startPlayback = async () => {
                    try {
                        await v.play();
                    } catch {
                        if (s.videoAudio) {
                            v.muted = true;
                            await v.play().catch(() => {});
                            const cleanupUnlock = () => {
                                if (unlockAudio) {
                                    document.removeEventListener("pointerdown", unlockAudio, true);
                                    document.removeEventListener("keydown", unlockAudio, true);
                                    unlockAudio = null;
                                }
                            };
                            unlockAudio = () => {
                                if (!settings.store.videoAudio) return;
                                v.muted = false;
                                v.volume = Math.max(0, Math.min(1, Number(settings.store.videoVolume) || 0));
                                v.play().catch(() => {});
                                cleanupUnlock();
                            };
                            document.addEventListener("pointerdown", unlockAudio, true);
                            document.addEventListener("keydown", unlockAudio, true);
                        }
                    }
                };

                startPlayback();

                const prevStop = stopLoop;
stopLoop = () => {
    if (unlockAudio) {
        document.removeEventListener("pointerdown", unlockAudio, true);
        document.removeEventListener("keydown", unlockAudio, true);
        unlockAudio = null;
    }
    if (activeVideoEl === v) activeVideoEl = null;
    v.pause();
    v.removeAttribute("src");
    v.load();
    v.remove();
    if (typeof prevStop === "function") {
        prevStop();
    }
};
            } else {
                const d = document.createElement("div");
                d.className = "ds-media";
                d.style.backgroundImage = `url("${mediaUrl}")`;
                d.style.backgroundSize = "cover";
                d.style.backgroundPosition = "center";
                if (effectiveMotion && s.bgSpeed) d.style.animation = `ds-zoom ${dur(30)} ease-in-out infinite alternate`;
                layer.appendChild(d);
            }
        }
    }

    document.body.prepend(root);

    if (s.bgType === "particles") {
        layer.style.background = "radial-gradient(circle at 50% 120%, #1b1740, #05050a 70%)";
        const cv = document.createElement("canvas");
        cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
        layer.appendChild(cv);
        const ctx = cv.getContext("2d")!;
        let width = Math.max(1, innerWidth);
        let height = Math.max(1, innerHeight);
        let resizeTimer = 0;
        const applySize = () => {
            width = Math.max(1, innerWidth);
            height = Math.max(1, innerHeight);
            cv.width = width;
            cv.height = height;
        };
        const resize = () => {
            clearTimeout(resizeTimer);
            resizeTimer = window.setTimeout(applySize, 120);
        };
        applySize();
        addEventListener("resize", resize);

        const particleCount = s.lowResourceMode ? 28 : 90;
        const drawLinks = !s.lowResourceMode;
        const palette = colors.length ? colors : ["#fff"];
        const pts = Array.from({ length: particleCount }, () => ({
            x: Math.random() * width,
            y: Math.random() * height,
            vx: (Math.random() - 0.5) * 0.6,
            vy: (Math.random() - 0.5) * 0.6,
            r: 1 + Math.random() * 2.2,
            c: palette[Math.floor(Math.random() * palette.length)]
        }));

        let raf = 0;
        let lastFrame = 0;
        const frameGap = s.lowResourceMode ? 1000 / 30 : 0;
        const tick = (now = 0) => {
            raf = requestAnimationFrame(tick);
            const curSettings = settings.store;
            if (document.hidden && !curSettings.keepBgRunningWhenHidden) return;
            if (frameGap && now - lastFrame < frameGap) return;
            lastFrame = now;
            const speed = Number(curSettings.bgSpeed) || 0;
            ctx.clearRect(0, 0, width, height);
            ctx.globalAlpha = 0.8;
            for (const p of pts) {
                p.x += p.vx * speed;
                p.y += p.vy * speed;
                if (p.x < 0 || p.x > width) p.vx *= -1;
                if (p.y < 0 || p.y > height) p.vy *= -1;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.r, 0, 7);
                ctx.fillStyle = p.c;
                ctx.fill();
            }
            if (drawLinks) {
                ctx.globalAlpha = 0.15;
                ctx.strokeStyle = palette[0];
                for (let i = 0; i < pts.length; i++) {
                    for (let j = i + 1; j < pts.length; j++) {
                        const dx = pts[i].x - pts[j].x;
                        const dy = pts[i].y - pts[j].y;
                        if (dx * dx + dy * dy < 14000) {
                            ctx.beginPath();
                            ctx.moveTo(pts[i].x, pts[i].y);
                            ctx.lineTo(pts[j].x, pts[j].y);
                            ctx.stroke();
                        }
                    }
                }
            }
        };
        raf = requestAnimationFrame(tick);

        const prevStop = stopLoop;
        stopLoop = () => {
            cancelAnimationFrame(raf);
            clearTimeout(resizeTimer);
            removeEventListener("resize", resize);
            prevStop?.();
        };
    }
}

function buildCss(cursorCssUrl?: string): string {
    const s = settings.store;
    const [r, g, b] = hexToRgb(s.panelTint);
    const a = Math.max(0.12, Math.min(0.95, Number(s.panelOpacity) || 0.45));
    const rgba = (alpha: number) => `rgba(${r},${g},${b},${Math.max(0.08, Math.min(0.98, alpha))})`;
    const glass = s.bgType !== "none";
    const radius = `${s.rounded}px`;
    const gap = `${s.gap}px`;
    const effectivePanelBlur = s.lowResourceMode ? 0 : Number(s.panelBlur) || 0;
    const effectiveGap = s.lowResourceMode ? Math.min(Number(s.gap) || 0, 4) : Number(s.gap) || 0;

    let css = `
@keyframes ds-shift { 0%{background-position:0% 50%} 50%{background-position:100% 50%} 100%{background-position:0% 50%} }
@keyframes ds-zoom { from{transform:scale(1.05)} to{transform:scale(1.2)} }
@keyframes ds-float0 { from{transform:translate(0,0) scale(1)} to{transform:translate(30vw,10vh) scale(1.4)} }
@keyframes ds-float1 { from{transform:translate(0,0) scale(1.2)} to{transform:translate(-25vw,20vh) scale(.9)} }
@keyframes ds-float2 { from{transform:translate(0,0) scale(1)} to{transform:translate(10vw,-25vh) scale(1.5)} }

#${ROOT_ID}{position:fixed;inset:0;z-index:0;pointer-events:none;overflow:hidden;contain:strict}
#${ROOT_ID} .ds-layer{position:absolute;inset:-60px;overflow:hidden}
#${ROOT_ID} .ds-media{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
#${ROOT_ID} .ds-blob{position:absolute;width:60vw;height:60vw;border-radius:50%;opacity:.8;will-change:transform}
#${ROOT_ID} .ds-dim{position:absolute;inset:0;background:#000;pointer-events:none}
`;

    if (s.lowResourceMode) {
        css += `
*, *::before, *::after { text-shadow: none !important; box-shadow: none !important; }
[class*="message_"], [class*="scroller_"] { contain: layout style; }
`;
    }

    if (s.hideAll) {
        css += `
#app-mount { opacity: 0 !important; pointer-events: none !important; }
#${ROOT_ID} { opacity: 1 !important; }
`;
    }

    if (s.customCursorEnabled && cursorCssUrl) {
        css += `html, html * { cursor: url("${cursorCssUrl}") 2 2, auto !important; }\n`;
    }

    if (glass) {
        css += `
html, body, #app-mount { background: transparent !important; color-scheme: dark; }
html { background: #05050a !important; }
#app-mount { position: relative; z-index: 1; background: transparent !important; }
[class*="app_"], [class*="bg_"], [class*="layers_"], [class*="layer_"], [class*="base_"], [class*="content_"], [class*="chat_"], [class*="page_"] {
  background-color: transparent !important;
  background: transparent !important;
}
.theme-dark, .theme-light, .theme-darker, .theme-midnight {
  --background-primary: ${rgba(a)} !important;
  --background-secondary: ${rgba(a * 0.9)} !important;
  --background-secondary-alt: ${rgba(a + 0.08)} !important;
  --background-tertiary: ${rgba(a * 0.75)} !important;
  --background-base-low: ${rgba(a * 0.92)} !important;
  --background-base-lower: ${rgba(a * 0.85)} !important;
  --background-base-lowest: ${rgba(a * 0.65)} !important;
  --background-surface-high: ${rgba(a + 0.1)} !important;
  --chat-background-default: ${rgba(a)} !important;
  --channeltextarea-background: ${rgba(a + 0.12)} !important;
  --bg-overlay-app-frame: transparent !important;
  --bg-overlay-chat: transparent !important;
}
${BLUR_PANELS_SELECTOR} {
  background-color: ${rgba(a)} !important;
  ${effectivePanelBlur > 0 ? `backdrop-filter: blur(${effectivePanelBlur}px) saturate(1.25) !important; -webkit-backdrop-filter: blur(${effectivePanelBlur}px) saturate(1.25) !important;` : "backdrop-filter: none !important; -webkit-backdrop-filter: none !important;"}
}
`;
    }

    if (s.accent) {
        const accentHex = normalizeHex(s.accent, "#8b9bff");
        css += `.theme-dark, .theme-light, .theme-darker, .theme-midnight { --brand-500: ${accentHex} !important; --brand-experiment: ${accentHex} !important; --text-link: ${accentHex} !important; }\n`;
    }

    css += `
${BLUR_PANELS_SELECTOR} { border-radius: ${radius} !important; }
[class*="chatContent_"], [class*="membersWrap_"] { margin: ${effectiveGap}px; }
[class*="sidebar_"] { width: ${s.sidebarWidth}px !important; min-width: ${s.sidebarWidth}px !important; }
`;
    if (s.hideMembers) css += `[class*="membersWrap_"] { display: none !important; }\n`;
    if (s.hideNitroShop) css += `[data-list-item-id*="___nitro"], [data-list-item-id*="___shop"], [data-list-item-id*="___quests"] { display: none !important; }\n`;
    if (s.compactChat) css += `[class*="groupStart_"] { margin-top: .4rem !important; } [id^="chat-messages-"] { padding-top: 0 !important; }\n`;
    if (s.chatMaxWidth > 0) css += `[class*="scrollerInner_"] > li, form[class*="form_"] { max-width: ${s.chatMaxWidth}px; margin-inline: auto; }\n`;

    return css + (s.customCss || "");
}

function getActiveCursorRawSource(): string {
    const s = settings.store;
    const mode = s.cursorSourceMode || "preset";
    if (mode === "upload") {
        const chosen = getSelectedCursorUpload();
        return chosen ? resolveMediaSource(chosen.data, "cursor") : "";
    }
    if (mode === "url") {
        resolveMediaSource(null, "cursor");
        return s.bgCursorUrl.trim();
    }
    resolveMediaSource(null, "cursor");
    return getSelectedPresetCursor().svgDataUrl;
}

async function update() {
    const seq = ++updateSeq;
    let el = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
    if (!el) {
        el = document.createElement("style");
        el.id = STYLE_ID;
        document.head.appendChild(el);
    }

    const s = settings.store;
    let cursorUrl: string | undefined;
    if (s.customCursorEnabled) {
        const rawCursor = getActiveCursorRawSource();
        if (rawCursor) {
            try {
                cursorUrl = await buildScaledCursorDataUrl(rawCursor, Number(s.cursorSize) || 28);
            } catch {
                cursorUrl = rawCursor;
            }
        }
    }

    if (seq !== updateSeq) return;
    const nextCss = buildCss(cursorUrl);
    if (el.textContent !== nextCss) {
        el.textContent = nextCss;
    }
    buildBackground();
    renderQuickHud();
}

export default definePlugin({
    name: "DiscordStudio",
    description: "Animated/custom backgrounds, blur, transparency, editable layout and presets.",
    authors: [{ name: "You", id: 0n }],
    settings,

    async start() {
        ensureKeydownListener();

        const savedLibrary = await DataStore.get(MEDIA_LIBRARY_KEY) as { items?: UploadedMediaItem[]; selectedId?: string; } | null | undefined;
        if (savedLibrary?.items?.length) {
            uploadedItems = savedLibrary.items.map(item => ({
                id: item.id,
                name: item.name || "Uploaded media",
                data: item.data,
                isVideo: detectVideo(item.name, item.data, item.isVideo)
            }));
            selectedUploadId = savedLibrary.selectedId && uploadedItems.some(i => i.id === savedLibrary.selectedId)
                ? savedLibrary.selectedId
                : uploadedItems[0].id;
        } else {
            const savedMedia = await DataStore.get(LEGACY_FILE_KEY) as SavedMediaRecord | null | undefined;
            if (savedMedia?.data) {
                const legacyId = "legacy-upload";
                uploadedItems = [{
                    id: legacyId,
                    name: savedMedia.name || "Saved upload",
                    data: savedMedia.data,
                    isVideo: detectVideo(savedMedia.name || "", savedMedia.data, savedMedia.isVideo)
                }];
                selectedUploadId = legacyId;
                await persistMediaLibrary();
            }
        }

        const savedCursors = await DataStore.get(CURSOR_LIBRARY_KEY) as { items?: UploadedCursorItem[]; selectedId?: string; } | null | undefined;
        if (savedCursors?.items?.length) {
            uploadedCursors = savedCursors.items.map(item => ({
                id: item.id,
                name: item.name || "Uploaded cursor",
                data: item.data
            }));
            selectedCursorId = savedCursors.selectedId && uploadedCursors.some(c => c.id === savedCursors.selectedId)
                ? savedCursors.selectedId
                : uploadedCursors[0].id;
        } else {
            const savedCursor = await DataStore.get(LEGACY_CURSOR_KEY) as SavedMediaRecord | null | undefined;
            if (savedCursor?.data) {
                const legacyCursorId = "legacy-cursor";
                uploadedCursors = [{
                    id: legacyCursorId,
                    name: savedCursor.name || "Saved cursor",
                    data: savedCursor.data
                }];
                selectedCursorId = legacyCursorId;
                await persistCursorLibrary();
            }
        }

        const savedConfigList = await DataStore.get(CONFIG_LIBRARY_KEY) as SavedConfigItem[] | null | undefined;
        if (Array.isArray(savedConfigList)) {
            savedConfigs = savedConfigList;
        }

        const savedKeybindList = await DataStore.get(KEYBIND_LIBRARY_KEY) as KeybindItem[] | null | undefined;
        if (Array.isArray(savedKeybindList)) {
            keybinds = savedKeybindList;
        }

        await update();
    },

    stop() {
        updateSeq++;
        removeKeydownListener();
        if (scheduledFrame) {
            cancelAnimationFrame(scheduledFrame);
            scheduledFrame = 0;
        }
        stopLoop?.(); stopLoop = null;
        cleanupObjectUrls();
        document.getElementById(STYLE_ID)?.remove();
        document.getElementById(ROOT_ID)?.remove();
        document.getElementById(HUD_ID)?.remove();
        hudSignature = "";
        cycleConfigIndex = -1;
    }
});