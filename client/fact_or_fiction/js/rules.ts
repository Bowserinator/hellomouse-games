/** Controls for the top-bar rules dialog. */
import { el } from '../../shared/ts/dom.js';
import type { NativeDialog } from '../../shared/ts/dom.js';
import { playClick } from './sound.js';

export function bindRules(): void {
    const dialog = el<NativeDialog>('rules-modal');
    el('rules-button').onclick = () => {
        playClick();
        dialog.showModal();
    };
    el('rules-close').onclick = () => {
        playClick();
        dialog.close();
    };
    dialog.addEventListener('click', event => {
        if (event.target === dialog) dialog.close();
    });
}
