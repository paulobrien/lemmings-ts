import { readonly, ref, type Ref } from 'vue';

export interface AnnounceOptions {
    debounceMs?: number;
}

interface ChannelState {
    message: Ref<string>;
    debounceTimer: ReturnType<typeof setTimeout> | null;
    frameHandle: number | ReturnType<typeof setTimeout> | null;
    frameUsesRaf: boolean;
}

const statusChannel: ChannelState = {
    message: ref(''),
    debounceTimer: null,
    frameHandle: null,
    frameUsesRaf: false,
};

const alertChannel: ChannelState = {
    message: ref(''),
    debounceTimer: null,
    frameHandle: null,
    frameUsesRaf: false,
};

function cancelPending(channel: ChannelState): void {
    if (channel.debounceTimer !== null) {
        clearTimeout(channel.debounceTimer);
        channel.debounceTimer = null;
    }
    if (channel.frameHandle !== null) {
        if (channel.frameUsesRaf && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(channel.frameHandle as number);
        } else {
            clearTimeout(channel.frameHandle as ReturnType<typeof setTimeout>);
        }
        channel.frameHandle = null;
        channel.frameUsesRaf = false;
    }
}

function scheduleNextFrame(channel: ChannelState, text: string): void {
    // Clear first and apply on the next frame so repeated identical messages
    // still produce a detectable DOM mutation for VoiceOver, NVDA, and JAWS.
    channel.message.value = '';
    const apply = () => {
        channel.frameHandle = null;
        channel.frameUsesRaf = false;
        channel.message.value = text;
    };
    if (typeof requestAnimationFrame === 'function') {
        channel.frameUsesRaf = true;
        channel.frameHandle = requestAnimationFrame(apply);
    } else {
        channel.frameUsesRaf = false;
        channel.frameHandle = setTimeout(apply, 0);
    }
}

function announce(channel: ChannelState, rawMessage: string, options?: AnnounceOptions): void {
    const text = rawMessage.trim();
    cancelPending(channel);
    if (!text) {
        channel.message.value = '';
        return;
    }
    const debounceMs = options?.debounceMs ?? 0;
    if (debounceMs > 0) {
        channel.debounceTimer = setTimeout(() => {
            channel.debounceTimer = null;
            scheduleNextFrame(channel, text);
        }, debounceMs);
        return;
    }
    scheduleNextFrame(channel, text);
}

function clearChannel(channel: ChannelState, expected?: string): void {
    if (expected !== undefined && channel.message.value !== expected.trim()) {
        return;
    }
    cancelPending(channel);
    channel.message.value = '';
}

export const statusMessage = readonly(statusChannel.message);
export const alertMessage = readonly(alertChannel.message);

export function announceStatus(message: string, options?: AnnounceOptions): void {
    announce(statusChannel, message, options);
}

export function announceAlert(message: string): void {
    announce(alertChannel, message);
}

export function clearStatus(expected?: string): void {
    clearChannel(statusChannel, expected);
}

export function clearAlert(expected?: string): void {
    clearChannel(alertChannel, expected);
}

export function clearAnnouncements(): void {
    clearChannel(statusChannel);
    clearChannel(alertChannel);
}

export function useLiveAnnouncer() {
    return {
        statusMessage,
        alertMessage,
        announceStatus,
        announceAlert,
        clearStatus,
        clearAlert,
        clearAnnouncements,
    };
}
