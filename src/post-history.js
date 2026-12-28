/**
 * Your own Post-History Instructions, switched off for single bots or shared chats.
 * Nothing in the preset or on the character's card is changed: they are only left out of what is sent.
 */
import { PromptManager } from '../../../../PromptManager.js';

const keysInUse = (ctx) => {
    const speaker = ctx?.characters?.[ctx.characterId]?.avatar;
    return [ctx?.groupId && `group:${ctx.groupId}`, speaker && `char:${speaker}`].filter(Boolean);
};

export function createPostHistory({ getContext, getSettings, saveSettings }) {
    const off = () => {
        const s = getSettings();
        if (!Array.isArray(s.postHistoryOff)) s.postHistoryOff = [];
        return s.postHistoryOff;
    };
    const isOff = (key) => off().includes(key);

    function set(key, on) {
        getSettings().postHistoryOff = off().filter((k) => k !== key).concat(on ? [] : key);
        saveSettings();
    }

    const original = PromptManager.prototype.getPromptCollection;
    PromptManager.prototype.getPromptCollection = function (...args) {
        const prompts = original.apply(this, args);
        try {
            const mine = prompts.get('jailbreak');
            // Emptied rather than taken out, so a card's own instructions still have their place.
            if (mine && getSettings().enabled && keysInUse(getContext()).some(isOff)) mine.content = '';
        } catch (err) {
            console.warn('[Velvet UI] Post-History Instructions switch failed:', err);
        }
        return prompts;
    };

    return {
        isOff,
        set,
        /** These instructions only exist for chat models, which is what nearly everyone uses. */
        available: () => getContext()?.mainApi === 'openai',
        renamed: (from, to) => {
            if (!isOff(`char:${from}`)) return;
            set(`char:${from}`, true);
            set(`char:${to}`, false);
        },
    };
}
