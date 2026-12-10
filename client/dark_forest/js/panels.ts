/** Slide-over terminal drawers for Comms & Diplomacy and Strategy/Dead-Hand Planning. */

import {
    BROADCAST_MEDIUMS,
    BUILDING_MAP,
    TECH_MAP,
    type BroadcastMedium
} from './config.js';
import { getMaxBroadcastChars } from './engine.js';
import { openShipPickerModal, openStarPickerModal, openTechPickerModal } from './pickers.js';
import { getTechIconDataUrl } from './sprites.js';
import type { GameAction, PlayerViewState, StrategyStep } from './types.js';

export type DrawerKind = null | 'comms' | 'strategy';
export type CommsTab = 'inbox' | 'broadcast' | 'diplomacy' | 'chat';

export interface ChatEntry {
    id: number;
    sender: string;
    text: string;
}

export interface PanelContext {
    drawer: DrawerKind;
    commsTab: CommsTab;
    attachedCoords: Array<string>;
    draftText: string;
    draftMedium: BroadcastMedium;
    draftRecipientId: string;
    draftEncrypted: boolean;
    draftShareTechId: string;
    draftFalsify: boolean;
    draftTargetStarId: string;
    strategyName: string;
    strategyDeadHand: boolean;
    strategySteps: Array<StrategyStep>;
    strategyDraftShipIds: Array<string>;
    strategyDraftSiloId: string;
    strategyDraftTargetStarId: string;
    chatMessages: Array<ChatEntry>;
    controlGroups: Map<number, Array<string>>;
    accentHex: string;
    accentDim: string;
    sendAction: (action: GameAction) => void;
    sendChat: (text: string) => void;
    focusCoord: (coord: string) => void;
    onRedraw: () => void;
}

let lastDrawerSig = '';

function computeDrawerSignature(view: PlayerViewState, ctx: PanelContext): string {
    const me = view.me;
    if (!ctx.drawer || !me) return 'closed';
    if (ctx.drawer === 'comms') {
        if (ctx.commsTab === 'inbox') {
            return `comms:inbox:${view.inbox.length}:${view.inbox.map(m => `${m.id}:${m.researchOffer?.accepted}:${m.researchOffer?.rejected}`).join(',')}`;
        }
        if (ctx.commsTab === 'broadcast') {
            return `comms:broadcast:${ctx.draftMedium}:${ctx.draftRecipientId}:${ctx.draftTargetStarId}:${ctx.draftShareTechId}:${ctx.draftFalsify}:${ctx.draftEncrypted}:${ctx.attachedCoords.join(',')}:${me.completedTechs.length}:${me.keyExchangedWith.join(',')}:${view.players.map(p => `${p.id}:${p.alive}:${p.keyExchanged}`).join(',')}`;
        }
        if (ctx.commsTab === 'diplomacy') {
            return `comms:diplo:${view.phase}:${me.ap >= 3}:${me.iffSharedWith.join(',')}:${me.keyExchangedWith.join(',')}:${me.pendingKeyRequestsFrom.join(',')}:${view.players.map(p => `${p.id}:${p.alive}:${p.keyExchanged}`).join(',')}`;
        }
        return `comms:chat:${ctx.chatMessages.length}`;
    }
    const silos = view.buildings.filter(b => b.isOwn && b.completed && BUILDING_MAP[b.defId]?.isSuperweapon && !b.superweaponFired).map(b => b.id).join(',');
    return `strategy:${me.strategies.map(s => `${s.id}:${s.executed}:${s.steps.length}`).join(',')}:${ctx.strategySteps.length}:${ctx.strategyDraftShipIds.join(',')}:${ctx.strategyDraftSiloId}:${ctx.strategyDraftTargetStarId}:${silos}`;
}

export function resetDrawerCache(): void {
    lastDrawerSig = '';
}

export function renderDrawer(view: PlayerViewState, ctx: PanelContext, force = false): void {
    const drawerEl = document.getElementById('drawer')!;
    const tabsEl = document.getElementById('drawer-tabs')!;
    const bodyEl = document.getElementById('drawer-body')!;

    if (!ctx.drawer || !view.me) {
        drawerEl.hidden = true;
        lastDrawerSig = 'closed';
        return;
    }

    const sig = computeDrawerSignature(view, ctx);
    if (!force && sig === lastDrawerSig) return;

    // Never destroy an open select/input inside the drawer during passive background updates
    if (!force && drawerEl.contains(document.activeElement)) {
        const tag = document.activeElement?.tagName;
        if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;
    }
    lastDrawerSig = sig;

    drawerEl.hidden = false;
    tabsEl.replaceChildren();
    bodyEl.replaceChildren();

    if (ctx.drawer === 'comms') {
        const tabs: ReadonlyArray<{ id: CommsTab; label: string }> = [
            { id: 'inbox', label: `Signals (${view.inbox.length})` },
            { id: 'broadcast', label: 'Transmit' },
            { id: 'diplomacy', label: 'Diplo' },
            { id: 'chat', label: 'All Chat' }
        ];
        for (const t of tabs) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.textContent = t.label;
            if (ctx.commsTab === t.id) btn.className = 'btn-active';
            btn.onclick = () => {
                ctx.commsTab = t.id;
                lastDrawerSig = '';
                ctx.onRedraw();
            };
            tabsEl.append(btn);
        }
        if (ctx.commsTab === 'inbox') renderInboxBody(bodyEl, view, ctx);
        else if (ctx.commsTab === 'broadcast') renderBroadcastBody(bodyEl, view, ctx);
        else if (ctx.commsTab === 'diplomacy') renderDiplomacyBody(bodyEl, view, ctx);
        else renderChatBody(bodyEl, ctx);
    } else if (ctx.drawer === 'strategy') {
        const title = document.createElement('span');
        title.className = 'drawer__title';
        title.textContent = 'STRATEGY & DEAD-HAND';
        tabsEl.append(title);
        renderStrategyBody(bodyEl, view, ctx);
    }
}

function renderInboxBody(body: HTMLElement, view: PlayerViewState, ctx: PanelContext): void {
    const me = view.me!;
    if (view.inbox.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'term-block';
        empty.textContent = 'No signals received.';
        body.append(empty);
        return;
    }

    for (const msg of [...view.inbox].reverse()) {
        const card = document.createElement('div');
        card.className = `msg-card${msg.intercepted ? ' msg-card--intercept' : ''}`;

        const deg = Math.round(((msg.bearingRad * 180) / Math.PI + 360) % 360);
        const spreadDeg = Math.round((msg.bearingSpreadRad * 180) / Math.PI);
        const meta = document.createElement('div');
        meta.className = 'msg-card__meta';
        meta.innerHTML = `<span>T${msg.turn} | ${msg.senderLabel} | ${msg.medium.toUpperCase()}${msg.encrypted ? ' [ENC]' : ''}</span><span>BRG ${deg}° ±${spreadDeg}°</span>`;

        const text = document.createElement('div');
        text.className = 'msg-card__text';
        text.textContent = msg.text || '(Data packet)';
        card.append(meta, text);

        if (msg.attachedCoords.length > 0) {
            const coords = document.createElement('div');
            for (const c of msg.attachedCoords) {
                const chip = document.createElement('button');
                chip.type = 'button';
                chip.className = 'coord-chip';
                chip.textContent = c;
                chip.onclick = () => ctx.focusCoord(c);
                coords.append(chip);
            }
            card.append(coords);
        }

        if (msg.researchOffer && !msg.researchOffer.accepted && !msg.researchOffer.rejected) {
            const offerRow = document.createElement('div');
            offerRow.className = 'inline-row';
            const lbl = document.createElement('span');
            lbl.textContent = `Research share: ${TECH_MAP[msg.researchOffer.techId]?.name ?? msg.researchOffer.techId}`;
            const acc = document.createElement('button');
            acc.type = 'button';
            acc.className = 'btn-primary';
            acc.textContent = 'Accept (-35% AP)';
            acc.onclick = () => ctx.sendAction({ type: 'respond_research_offer', playerId: me.id, offerId: msg.researchOffer!.offerId, accept: true });
            const rej = document.createElement('button');
            rej.type = 'button';
            rej.textContent = 'Reject';
            rej.onclick = () => ctx.sendAction({ type: 'respond_research_offer', playerId: me.id, offerId: msg.researchOffer!.offerId, accept: false });
            offerRow.append(lbl, acc, rej);
            card.append(offerRow);
        }

        body.append(card);
    }
}

function renderBroadcastBody(body: HTMLElement, view: PlayerViewState, ctx: PanelContext): void {
    const me = view.me!;
    const maxChars = getMaxBroadcastChars(me);
    const block = document.createElement('div');
    block.className = 'term-block';

    // Medium
    const medField = document.createElement('div');
    medField.className = 'field';
    const medLabel = document.createElement('label');
    medLabel.textContent = 'Medium';
    const medSel = document.createElement('select');
    for (const m of BROADCAST_MEDIUMS) {
        const unlocked = !m.reqTech || me.completedTechs.includes(m.reqTech);
        const opt = document.createElement('option');
        opt.value = m.id;
        opt.disabled = !unlocked;
        opt.textContent = `${m.name} (${m.energyCost}E${m.omni ? ', OMNI' : ', P2P'})${unlocked ? '' : ' [LOCKED]'}`;
        medSel.append(opt);
    }
    medSel.value = ctx.draftMedium;
    medSel.onchange = () => {
        ctx.draftMedium = medSel.value as BroadcastMedium;
        lastDrawerSig = '';
        ctx.onRedraw();
    };
    medField.append(medLabel, medSel);

    // Recipient
    const recField = document.createElement('div');
    recField.className = 'field';
    const recLabel = document.createElement('label');
    recLabel.textContent = 'Recipient';
    const recSel = document.createElement('select');
    recSel.add(new Option('All / Unaddressed', ''));
    for (const p of view.players) {
        if (p.id === me.id || !p.alive) continue;
        recSel.add(new Option(`${p.name}${p.keyExchanged ? ' [KEY OK]' : ''}`, p.id));
    }
    recSel.value = ctx.draftRecipientId;
    recSel.onchange = () => {
        ctx.draftRecipientId = recSel.value;
        lastDrawerSig = '';
        ctx.onRedraw();
    };
    recField.append(recLabel, recSel);

    // Target Star via interactive Map Modal
    const starField = document.createElement('div');
    starField.className = 'field';
    const starLbl = document.createElement('label');
    starLbl.textContent = 'Target Star (Point-to-Point)';
    const chosenStar = ctx.draftTargetStarId ? view.stars.find(s => s.id === ctx.draftTargetStarId) : undefined;
    const starRow = document.createElement('div');
    starRow.className = 'inline-row';
    const pickStarBtn = document.createElement('button');
    pickStarBtn.type = 'button';
    pickStarBtn.className = 'picker-trigger';
    pickStarBtn.textContent = chosenStar ? `${chosenStar.coord} · ${chosenStar.name}` : 'Pick Target Star on Map...';
    pickStarBtn.onclick = () => {
        openStarPickerModal(view, 'PICK TRANSMISSION TARGET STAR', ctx.draftTargetStarId || null, ctx.accentHex, ctx.accentDim, star => {
            ctx.draftTargetStarId = star?.id ?? '';
            lastDrawerSig = '';
            ctx.onRedraw();
        });
    };
    starRow.append(pickStarBtn);
    if (chosenStar) {
        const clr = document.createElement('button');
        clr.type = 'button';
        clr.textContent = '×';
        clr.onclick = () => {
            ctx.draftTargetStarId = '';
            lastDrawerSig = '';
            ctx.onRedraw();
        };
        starRow.append(clr);
    }
    starField.append(starLbl, starRow);

    // Encryption toggle
    const canEncrypt = Boolean(ctx.draftRecipientId && me.keyExchangedWith.includes(ctx.draftRecipientId));
    const encRow = document.createElement('label');
    encRow.className = 'check-row';
    const encCheck = document.createElement('input');
    encCheck.type = 'checkbox';
    encCheck.disabled = !canEncrypt;
    encCheck.checked = canEncrypt && ctx.draftEncrypted;
    encCheck.onchange = () => {
        ctx.draftEncrypted = encCheck.checked;
    };
    encRow.append(encCheck, canEncrypt ? 'Encrypt transmission' : 'Encrypt (requires key exchange)');

    // Message textarea
    const textField = document.createElement('div');
    textField.className = 'field';
    const textLabel = document.createElement('label');
    textLabel.textContent = `Message (${ctx.draftText.length}/${maxChars} chars)`;
    const textarea = document.createElement('textarea');
    textarea.rows = 3;
    textarea.maxLength = maxChars;
    textarea.value = ctx.draftText;
    textarea.placeholder = 'Transmit message...';
    textarea.oninput = () => {
        ctx.draftText = textarea.value;
        textLabel.textContent = `Message (${ctx.draftText.length}/${maxChars} chars)`;
    };
    textField.append(textLabel, textarea);

    // Attached coordinates with Map Picker button
    const coordWrap = document.createElement('div');
    coordWrap.className = 'inline-row';
    const cLabel = document.createElement('span');
    cLabel.style.color = 'var(--ink-muted)';
    cLabel.textContent = 'Coords:';
    coordWrap.append(cLabel);
    for (const c of ctx.attachedCoords) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = `${c} ×`;
        b.onclick = () => {
            ctx.attachedCoords = ctx.attachedCoords.filter(x => x !== c);
            lastDrawerSig = '';
            ctx.onRedraw();
        };
        coordWrap.append(b);
    }
    const addCoordBtn = document.createElement('button');
    addCoordBtn.type = 'button';
    addCoordBtn.textContent = '+ Pick Coord';
    addCoordBtn.onclick = () => {
        openStarPickerModal(view, 'ATTACH STAR COORDINATE', null, ctx.accentHex, ctx.accentDim, star => {
            if (star && !ctx.attachedCoords.includes(star.coord)) {
                ctx.attachedCoords.push(star.coord);
                lastDrawerSig = '';
                ctx.onRedraw();
            }
        });
    };
    coordWrap.append(addCoordBtn);

    // Research Share via shared Tech Tree Modal
    const shareField = document.createElement('div');
    shareField.className = 'field';
    const shareLabel = document.createElement('label');
    shareLabel.textContent = 'Attach Research Data';

    const chosenTech = ctx.draftShareTechId ? TECH_MAP[ctx.draftShareTechId] : undefined;
    const shareRow = document.createElement('div');
    shareRow.className = 'inline-row';
    const pickTechBtn = document.createElement('button');
    pickTechBtn.type = 'button';
    pickTechBtn.className = 'picker-trigger';
    if (chosenTech) {
        const icon = document.createElement('img');
        icon.src = getTechIconDataUrl(chosenTech.id);
        icon.width = 16;
        icon.height = 16;
        icon.className = 'inline-tech-icon';
        const owned = me.completedTechs.includes(chosenTech.id);
        pickTechBtn.append(icon, ` ${chosenTech.name} ${owned ? '[KNOWN]' : '[BLUFF]'}`);
    } else {
        pickTechBtn.textContent = 'Pick Research on Tech Tree...';
    }
    pickTechBtn.onclick = () => {
        openTechPickerModal(view, ctx.draftShareTechId, techId => {
            ctx.draftShareTechId = techId;
            if (techId && !me.completedTechs.includes(techId)) ctx.draftFalsify = true;
            lastDrawerSig = '';
            ctx.onRedraw();
        });
    };
    shareRow.append(pickTechBtn);
    if (chosenTech) {
        const clr = document.createElement('button');
        clr.type = 'button';
        clr.textContent = '×';
        clr.onclick = () => {
            ctx.draftShareTechId = '';
            lastDrawerSig = '';
            ctx.onRedraw();
        };
        shareRow.append(clr);
    }

    const falsifyRow = document.createElement('label');
    falsifyRow.className = 'check-row';
    const falsifyCheck = document.createElement('input');
    falsifyCheck.type = 'checkbox';
    falsifyCheck.checked = ctx.draftFalsify;
    falsifyCheck.onchange = () => {
        ctx.draftFalsify = falsifyCheck.checked;
    };
    falsifyRow.append(falsifyCheck, 'Falsify data (sabotages completion)');
    shareField.append(shareLabel, shareRow, falsifyRow);

    const sendBtn = document.createElement('button');
    sendBtn.type = 'button';
    sendBtn.className = 'btn-primary';
    sendBtn.textContent = 'Transmit Broadcast';
    sendBtn.onclick = () => {
        ctx.sendAction({
            type: 'send_broadcast',
            playerId: me.id,
            medium: ctx.draftMedium,
            targetStarIds: ctx.draftTargetStarId ? [ctx.draftTargetStarId] : [],
            recipientId: ctx.draftRecipientId || null,
            encrypted: canEncrypt && ctx.draftEncrypted,
            text: ctx.draftText,
            attachedCoords: [...ctx.attachedCoords],
            shareTechId: ctx.draftShareTechId || undefined,
            falsifyShare: ctx.draftFalsify
        });
        ctx.draftText = '';
        ctx.attachedCoords = [];
        ctx.draftShareTechId = '';
        ctx.draftTargetStarId = '';
        ctx.draftFalsify = false;
        ctx.commsTab = 'inbox';
        lastDrawerSig = '';
        ctx.onRedraw();
    };

    block.append(medField, recField, starField, encRow, textField, coordWrap, shareField, sendBtn);
    body.append(block);
}

function renderDiplomacyBody(body: HTMLElement, view: PlayerViewState, ctx: PanelContext): void {
    const me = view.me!;
    for (const p of view.players) {
        if (p.id === me.id) continue;
        const block = document.createElement('div');
        block.className = 'term-block';
        const head = document.createElement('div');
        head.className = 'term-block__head';
        head.innerHTML = `<span>${p.name}</span><span>${p.alive ? 'ACTIVE' : 'ELIMINATED'}</span>`;

        const row = document.createElement('div');
        row.className = 'inline-row';

        const keyBtn = document.createElement('button');
        keyBtn.type = 'button';
        if (p.keyExchanged) {
            keyBtn.textContent = 'Encrypted OK';
            keyBtn.disabled = true;
        } else if (me.pendingKeyRequestsFrom.includes(p.id)) {
            keyBtn.className = 'btn-primary';
            keyBtn.textContent = 'Accept Key Exchange';
            keyBtn.onclick = () => ctx.sendAction({ type: 'accept_key_exchange', playerId: me.id, otherPlayerId: p.id });
        } else {
            keyBtn.textContent = 'Request Key Exchange';
            keyBtn.disabled = !p.alive;
            keyBtn.onclick = () => ctx.sendAction({
                type: 'send_broadcast',
                playerId: me.id,
                medium: 'radio_targeted',
                targetStarIds: [],
                recipientId: p.id,
                encrypted: false,
                text: 'Key exchange request',
                attachedCoords: [],
                keyExchange: 'request'
            });
        }

        const sharing = me.iffSharedWith.includes(p.id);
        const iffBtn = document.createElement('button');
        iffBtn.type = 'button';
        iffBtn.className = sharing ? 'btn-active' : '';
        iffBtn.disabled = !p.alive;
        iffBtn.textContent = sharing ? 'IFF: Shared' : 'Share IFF';
        iffBtn.onclick = () => ctx.sendAction({ type: 'toggle_iff_share', playerId: me.id, otherPlayerId: p.id });

        const apBtn = document.createElement('button');
        apBtn.type = 'button';
        apBtn.disabled = !p.alive || view.phase !== 'turn' || me.ap < 3;
        apBtn.textContent = 'Donate 3 AP';
        apBtn.onclick = () => ctx.sendAction({ type: 'donate_ap', playerId: me.id, targetPlayerId: p.id, amount: 3 });

        row.append(keyBtn, iffBtn, apBtn);
        block.append(head, row);
        body.append(block);
    }
}

function renderChatBody(body: HTMLElement, ctx: PanelContext): void {
    const wrap = document.createElement('div');
    wrap.className = 'chat-box';

    const list = document.createElement('div');
    list.className = 'chat-messages';
    for (const m of ctx.chatMessages) {
        const line = document.createElement('div');
        const strong = document.createElement('strong');
        strong.textContent = `${m.sender}: `;
        line.append(strong, document.createTextNode(m.text));
        list.append(line);
    }

    const form = document.createElement('form');
    form.className = 'chat-form';
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 240;
    input.placeholder = 'Global chat...';
    const btn = document.createElement('button');
    btn.type = 'submit';
    btn.textContent = 'Send';
    form.onsubmit = ev => {
        ev.preventDefault();
        const t = input.value.trim();
        if (!t) return;
        ctx.sendChat(t);
        input.value = '';
    };
    form.append(input, btn);

    wrap.append(list, form);
    body.append(wrap);
    list.scrollTop = list.scrollHeight;
}

function renderStrategyBody(body: HTMLElement, view: PlayerViewState, ctx: PanelContext): void {
    const me = view.me!;

    for (const plan of me.strategies) {
        const card = document.createElement('div');
        card.className = 'term-block';
        const head = document.createElement('div');
        head.className = 'term-block__head';
        head.innerHTML = `<span>${plan.name}${plan.deadHand ? ' [DEAD-HAND]' : ''}</span><span>${plan.executed ? 'EXECUTED' : `${plan.steps.length} steps`}</span>`;

        const row = document.createElement('div');
        row.className = 'inline-row';
        const execBtn = document.createElement('button');
        execBtn.type = 'button';
        execBtn.className = 'btn-primary';
        execBtn.disabled = plan.executed;
        execBtn.textContent = 'Execute Now';
        execBtn.onclick = () => ctx.sendAction({ type: 'execute_strategy', playerId: me.id, strategyId: plan.id });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn-danger';
        delBtn.textContent = 'Delete';
        delBtn.onclick = () => ctx.sendAction({ type: 'delete_strategy', playerId: me.id, strategyId: plan.id });

        row.append(execBtn, delBtn);
        card.append(head, row);
        body.append(card);
    }

    const builder = document.createElement('div');
    builder.className = 'term-block';
    const bHead = document.createElement('div');
    bHead.className = 'term-block__head';
    bHead.textContent = 'New Strategy / Dead-Hand Plan';

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.maxLength = 32;
    nameInput.placeholder = 'Plan name';
    nameInput.value = ctx.strategyName;
    nameInput.oninput = () => {
        ctx.strategyName = nameInput.value;
    };

    const dhLabel = document.createElement('label');
    dhLabel.className = 'check-row';
    const dhCheck = document.createElement('input');
    dhCheck.type = 'checkbox';
    dhCheck.checked = ctx.strategyDeadHand;
    dhCheck.onchange = () => {
        ctx.strategyDeadHand = dhCheck.checked;
    };
    dhLabel.append(dhCheck, 'Trigger automatically if Coreworld is destroyed (Dead-Hand)');

    // Target star picked visually via Map Modal
    const targetStar = ctx.strategyDraftTargetStarId
        ? view.stars.find(s => s.id === ctx.strategyDraftTargetStarId)
        : undefined;
    const pickTargetBtn = document.createElement('button');
    pickTargetBtn.type = 'button';
    pickTargetBtn.className = 'picker-trigger';
    pickTargetBtn.textContent = targetStar
        ? `Target Star: ${targetStar.coord} · ${targetStar.name}`
        : 'Pick Target Star on Map...';
    pickTargetBtn.onclick = () => {
        openStarPickerModal(view, 'PICK DEAD-HAND / STRATEGY TARGET STAR', ctx.strategyDraftTargetStarId || null, ctx.accentHex, ctx.accentDim, star => {
            ctx.strategyDraftTargetStarId = star?.id ?? '';
            lastDrawerSig = '';
            ctx.onRedraw();
        });
    };

    // Fleet ship selection via interactive Ship Picker Map Modal
    const validDraftShips = ctx.strategyDraftShipIds.filter(id => view.ships.some(s => s.id === id && s.isOwn));
    const pickShipsBtn = document.createElement('button');
    pickShipsBtn.type = 'button';
    pickShipsBtn.className = 'picker-trigger';
    pickShipsBtn.textContent = validDraftShips.length > 0
        ? `Ships Selected: ${validDraftShips.length} (Edit on Map...)`
        : 'Pick Ships on Map...';
    pickShipsBtn.onclick = () => {
        openShipPickerModal(view, 'SELECT SHIPS FOR STRATEGY STEP', validDraftShips, ctx.controlGroups, ctx.accentHex, ctx.accentDim, ids => {
            ctx.strategyDraftShipIds = ids;
            lastDrawerSig = '';
            ctx.onRedraw();
        });
    };

    const addFleetBtn = document.createElement('button');
    addFleetBtn.type = 'button';
    addFleetBtn.textContent = `Add Fleet Strike (${validDraftShips.length} ships)`;
    addFleetBtn.disabled = validDraftShips.length === 0 || !targetStar;
    addFleetBtn.onclick = () => {
        if (!targetStar) return;
        for (const sid of validDraftShips) {
            ctx.strategySteps.push({
                kind: 'order_fleet',
                sourceId: sid,
                targetStarId: targetStar.id
            });
        }
        ctx.strategyDraftShipIds = [];
        lastDrawerSig = '';
        ctx.onRedraw();
    };

    // Superweapon silos (optional)
    const ownSilos = view.buildings.filter(b => b.isOwn && b.completed && BUILDING_MAP[b.defId]?.isSuperweapon && !b.superweaponFired);
    const siloWrap = document.createElement('div');
    siloWrap.className = 'inline-row';
    if (ownSilos.length > 0) {
        const siloSel = document.createElement('select');
        for (const s of ownSilos) siloSel.add(new Option(`Silo: ${BUILDING_MAP[s.defId].shortName} (${s.id})`, s.id));
        if (!ctx.strategyDraftSiloId || !ownSilos.some(s => s.id === ctx.strategyDraftSiloId)) {
            ctx.strategyDraftSiloId = ownSilos[0].id;
        }
        siloSel.value = ctx.strategyDraftSiloId;
        siloSel.onchange = () => {
            ctx.strategyDraftSiloId = siloSel.value;
        };
        const addSiloBtn = document.createElement('button');
        addSiloBtn.type = 'button';
        addSiloBtn.disabled = !targetStar;
        addSiloBtn.textContent = '+ Silo Strike';
        addSiloBtn.onclick = () => {
            if (!targetStar || !ctx.strategyDraftSiloId) return;
            ctx.strategySteps.push({
                kind: 'launch_superweapon',
                sourceId: ctx.strategyDraftSiloId,
                targetStarId: targetStar.id
            });
            lastDrawerSig = '';
            ctx.onRedraw();
        };
        siloWrap.append(siloSel, addSiloBtn);
    }

    const stepsList = document.createElement('div');
    stepsList.className = 'strategy-steps';
    ctx.strategySteps.forEach((st, idx) => {
        const star = view.stars.find(x => x.id === st.targetStarId);
        const line = document.createElement('div');
        line.className = 'strategy-step-row';
        const txt = document.createElement('span');
        txt.textContent = `${st.kind === 'launch_superweapon' ? 'LAUNCH' : 'STRIKE'} ${st.sourceId} -> ${star?.coord ?? st.targetStarId}`;
        const rm = document.createElement('button');
        rm.type = 'button';
        rm.textContent = '×';
        rm.onclick = () => {
            ctx.strategySteps.splice(idx, 1);
            lastDrawerSig = '';
            ctx.onRedraw();
        };
        line.append(txt, rm);
        stepsList.append(line);
    });

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'btn-primary';
    saveBtn.disabled = ctx.strategySteps.length === 0;
    saveBtn.textContent = 'Save Plan';
    saveBtn.onclick = () => {
        ctx.sendAction({
            type: 'save_strategy',
            playerId: me.id,
            strategy: {
                id: `plan_${Date.now()}`,
                name: ctx.strategyName.trim() || 'Dead-Hand Alpha',
                deadHand: ctx.strategyDeadHand,
                steps: [...ctx.strategySteps]
            }
        });
        ctx.strategyName = '';
        ctx.strategySteps = [];
        ctx.strategyDraftShipIds = [];
        ctx.strategyDraftTargetStarId = '';
        lastDrawerSig = '';
        ctx.onRedraw();
    };

    builder.append(bHead, nameInput, dhLabel, pickTargetBtn, pickShipsBtn, addFleetBtn);
    if (ownSilos.length > 0) builder.append(siloWrap);
    builder.append(stepsList, saveBtn);
    body.append(builder);
}
