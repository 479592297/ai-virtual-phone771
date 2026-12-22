// lib/chat-sound.ts
// Web Audio API 合成微信/iOS 风格清脆的新消息提示音（叮咚泡泡音），无需外部音频，零延迟，不与 iOS 静音冲突

import { kvGet, kvSet, registerKvMigration } from "./kv-db";

const CHAT_SOUND_ENABLED_KEY = "ai_phone_chat_sound_enabled_v1";
const CHAT_CUSTOM_SOUND_URL_KEY = "ai_phone_chat_custom_sound_url_v1";
registerKvMigration(CHAT_SOUND_ENABLED_KEY);
registerKvMigration(CHAT_CUSTOM_SOUND_URL_KEY);

export function isChatSoundEnabled(): boolean {
    if (typeof window === "undefined") return false;
    const val = kvGet(CHAT_SOUND_ENABLED_KEY);
    // 默认开启提示音
    return val !== "0";
}

export function setChatSoundEnabled(enabled: boolean): void {
    if (typeof window === "undefined") return;
    kvSet(CHAT_SOUND_ENABLED_KEY, enabled ? "1" : "0");
}

export function getCustomChatSoundUrl(): string | null {
    if (typeof window === "undefined") return null;
    return kvGet(CHAT_CUSTOM_SOUND_URL_KEY) || null;
}

export function setCustomChatSoundUrl(url: string | null): void {
    if (typeof window === "undefined") return;
    if (url) kvSet(CHAT_CUSTOM_SOUND_URL_KEY, url);
    else kvSet(CHAT_CUSTOM_SOUND_URL_KEY, "");
}

let _audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        if (!_audioCtx) {
            _audioCtx = new AudioCtx();
        }
        if (_audioCtx.state === "suspended") {
            _audioCtx.resume().catch(() => {});
        }
        return _audioCtx;
    } catch {
        return null;
    }
}

/**
 * 播放清脆的“叮咚 / 泡泡”提示音
 */
export function playNewMessageSound(): void {
    if (!isChatSoundEnabled()) return;

    // 如果用户上传了自定义提示音，优先播放自定义音频
    const customUrl = getCustomChatSoundUrl();
    if (customUrl) {
        try {
            const audio = new Audio(customUrl);
            audio.play().catch(() => {});
            return;
        } catch {
            // fallback to synth below
        }
    }

    const ctx = getAudioContext();
    if (!ctx) return;

    try {
        const now = ctx.currentTime;

        // 第一个音符（稍高清脆的叮）
        const osc1 = ctx.createOscillator();
        const gain1 = ctx.createGain();
        osc1.type = "sine";
        osc1.frequency.setValueAtTime(880, now); // A5
        osc1.frequency.exponentialRampToValueAtTime(1320, now + 0.08); // 滑升到 E6

        gain1.gain.setValueAtTime(0.2, now);
        gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

        osc1.connect(gain1);
        gain1.connect(ctx.destination);

        osc1.start(now);
        osc1.stop(now + 0.13);

        // 第二个音符（饱满温润的咚）
        const osc2 = ctx.createOscillator();
        const gain2 = ctx.createGain();
        osc2.type = "sine";
        osc2.frequency.setValueAtTime(1760, now + 0.08); // A6
        osc2.frequency.exponentialRampToValueAtTime(1174, now + 0.22); // D6

        gain2.gain.setValueAtTime(0.22, now + 0.08);
        gain2.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

        osc2.connect(gain2);
        gain2.connect(ctx.destination);

        osc2.start(now + 0.08);
        osc2.stop(now + 0.29);
    } catch {
        // ignore audio errors
    }
}
