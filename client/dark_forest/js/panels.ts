/** Slide-over terminal drawers for Tech & Loyalty, Comms & Diplomacy, and Strategy/Dead-Hand Planning. */

import {
    BROADCAST_MEDIUMS,
    BUILDING_MAP,
    LOYALTY_DOCTRINES,
    TECH_MAP,
    TECH_TREE,
    type BroadcastMedium,
    type TechCategory
} from './config.js';
import { getMaxBroadcastChars } from './engine.js';
import type { GameAction, PlayerViewState, StrategyStep } from './types.js';

export type DrawerKind = null | 'tech' | 'comms' | 'strategy';
export type CommsTab = 'inbox' | 'broadcast' | 'diplomacy' | 'chat';

export interface ChatEntry {
    id: number;
    sender: string;
    text: string;
}

export interface PanelContext {
    drawer: DrawerKind;
    techCategory: TechCategory | 'loyalty';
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
    chatMessages: Array<ChatEntry>;
    sendAction: (action: GameAction) => void;
    sendChat: (text: string) => void;
    focusCoord: (coord: string) => void;
    onRedraw: () => void;
}

const TECH_CATEGORIES: ReadonlyArray<{ id: TechCategory | 'loyalty'; label: string }> = [
    { id: 'intelligence', label: 'Intel' },
    { id: 'communication', label: 'Comms' },
    { id: 'propulsion', label: 'Drive' },
    { id: 'weapons', label: 'Weapons' },
    { id: 'production', label: 'Prod' },
    { id: 'loyalty', label: 'Loyalty' }
];

export function renderDrawer(view: PlayerViewState, ctx: PanelContext): void {
    const drawerEl = document.getElementById('drawer')!;
    const tabsEl = document.getElementById('drawer-tabs')!;
    const bodyEl = document.getElementById('drawer-body')!;

    if (!ctx.drawer || !view.me) {
        drawerEl.hidden = true;
        return;
    }
    drawerEl.hidden = false;
    tabsEl.replaceChildren();
    bodyEl.replaceChildren();

    if (ctx.drawer === 'tech') {
        for (const cat of TECH_CATEGORIES) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.textContent = cat.label;
            if (ctx.techCategory === cat.id) btn.className = 'btn-active';
            btn.onclick = () => {
                ctx.techCategory = cat.id;
                ctx.onRedraw();
            };
            tabsEl.append(btn);
        }
        renderTechBody(bodyEl, view, ctx);
    } else if (ctx.drawer === 'comms') {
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
        title.style.fontWeight = '700';
        title.textContent = 'STRATEGY & DEAD-HAND PLANNER';
        tabsEl.append(title);
        renderStrategyBody(bodyEl, view, ctx);
    }
}

function renderTechBody(body: HTMLElement, view: PlayerViewState, ctx: PanelContext): void {
    const me = view.me!;
    const canSpend = view.phase === 'turn' && me.ap > 0;

    if (ctx.techCategory === 'loyalty') {
        for (const doc of LOYALTY_DOCTRINES) {
            const done = me.loyalty === doc.id;
            const locked = me.loyalty !== 'none' && !done;
            const prog = me.loyaltyProgress[doc.id] ?? 0;
            const card = document.createElement('div');
            card.className = `tech-item${done ? ' tech-item--done' : locked ? ' tech-item--locked' : ''}`;

            const top = document.createElement('div');
            top.className = 'tech-item__top';
            top.innerHTML = `<strong>${doc.name}</strong><span>${done ? 'ACTIVE' : `${prog}/${doc.apCost} AP`}</span>`;

            const eff = document.createElement('div');
            eff.className = 'tech-item__effect';
            eff.textContent = doc.summary;

            const track = document.createElement('div');
            track.className = 'progress-track';
            const fill = document.createElement('div');
            fill.className = 'progress-fill';
            fill.style.width = `${Math.min(100, Math.round(((done ? doc.apCost : prog) / doc.apCost) * 100))}%`;
            track.append(fill);

            card.append(top, eff, track);
            if (!done && !locked) {
                const row = document.createElement('div');
                row.style.display = 'flex';
                row.style.gap = '6px';
                for (const amt of [2, 5, me.ap]) {
                    const b = document.createElement('button');
                    b.type = 'button';
                    b.disabled = !canSpend || amt <= 0;
                    b.textContent = amt === me.ap ? `All (${me.ap})` : `+${amt} AP`;
                    b.onclick = () => ctx.sendAction({ type: 'spend_ap_loyalty', playerId: me.id, doctrineId: doc.id, amount: amt });
                    row.append(b);
                }
                card.append(row);
            }
            body.append(card);
        }
        return;
    }

    const items = TECH_TREE.filter(t => t.category === ctx.techCategory);
    for (const tech of items) {
        const done = me.completedTechs.includes(tech.id);
        const prereqsMet = tech.prereqs.every(r => me.completedTechs.includes(r));
        const prog = me.techProgress[tech.id] ?? 0;
        const discount = me.discountedTechs[tech.id] ? Math.round(me.discountedTechs[tech.id] * 100) : 0;
        const approxCost = Math.max(4, Math.round(tech.apCost * (1 - (me.discountedTechs[tech.id] ?? 0))));

        const card = document.createElement('div');
        card.className = `tech-item${done ? ' tech-item--done' : !prereqsMet ? ' tech-item--locked' : ''}`;

        const top = document.createElement('div');
        top.className = 'tech-item__top';
        const statusStr = done ? 'DONE' : `${prog}/${approxCost} AP${discount > 0 ? ` (-${discount}%)` : ''}`;
        top.innerHTML = `<strong>T${tech.tier} ${tech.name}</strong><span>${statusStr}</span>`;

        const eff = document.createElement('div');
        eff.className = 'tech-item__effect';
        eff.textContent = tech.effect;

        const track = document.createElement('div');
        track.className = 'progress-track';
        const fill = document.createElement('div');
        fill.className = 'progress-fill';
        fill.style.width = `${Math.min(100, Math.round(((done ? approxCost : prog) / Math.max(1, approxCost)) * 100))}%`;
        track.append(fill);

        card.append(top, eff, track);

        if (!prereqsMet && !done) {
            const req = document.createElement('div');
            req.className = 'tech-item__effect';
            req.textContent = `Requires: ${tech.prereqs.map(id => TECH_MAP[id]?.name ?? id).join(', ')}`;
            card.append(req);
        } else if (!done) {
            const row = document.createElement('div');
            row.style.display = 'flex';
            row.style.gap = '6px';
            for (const amt of [2, 6, me.ap]) {
                const b = document.createElement('button');
                b.type = 'button';
                b.disabled = !canSpend || amt <= 0;
                b.textContent = amt === me.ap ? `All (${me.ap})` : `+${amt} AP`;
                b.onclick = () => ctx.sendAction({ type: 'spend_ap_research', playerId: me.id, techId: tech.id, amount: amt });
                row.append(b);
            }
            card.append(row);
        }
        body.append(card);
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
            offerRow.style.display = 'flex';
            offerRow.style.gap = '6px';
            offerRow.style.alignItems = 'center';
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
        ctx.onRedraw();
    };
    medField.append(medLabel, medSel);

    // Recipient
    const recField = document.createElement('div');
    recField.className = 'field';
    const recLabel = document.createElement('label');
    recLabel.textContent = 'Recipient / Target Star';
    const recSel = document.createElement('select');
    recSel.add(new Option('All / Unaddressed', ''));
    for (const p of view.players) {
        if (p.id === me.id || !p.alive) continue;
        recSel.add(new Option(`${p.name}${p.keyExchanged ? ' [KEY OK]' : ''}`, p.id));
    }
    recSel.value = ctx.draftRecipientId;
    recSel.onchange = () => {
        ctx.draftRecipientId = recSel.value;
        ctx.onRedraw();
    };
    recField.append(recLabel, recSel);

    // Target star selector for point-to-point
    const starSel = document.createElement('select');
    starSel.add(new Option('No star target', ''));
    for (const s of view.stars) {
        starSel.add(new Option(`${s.coord} - ${s.name}`, s.id));
    }
    starSel.value = ctx.draftTargetStarId;
    starSel.onchange = () => {
        ctx.draftTargetStarId = starSel.value;
    };
    recField.append(starSel);

    // Encryption toggle
    const canEncrypt = Boolean(ctx.draftRecipientId && me.keyExchangedWith.includes(ctx.draftRecipientId));
    const encRow = document.createElement('label');
    encRow.style.display = 'flex';
    encRow.style.alignItems = 'center';
    encRow.style.gap = '8px';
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

    // Attached coordinates
    const coordWrap = document.createElement('div');
    coordWrap.style.display = 'flex';
    coordWrap.style.flexWrap = 'wrap';
    coordWrap.style.gap = '6px';
    coordWrap.style.alignItems = 'center';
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
            ctx.onRedraw();
        };
        coordWrap.append(b);
    }

    // Optional Research Share / Falsify
    const shareField = document.createElement('div');
    shareField.className = 'field';
    const shareLabel = document.createElement('label');
    shareLabel.textContent = 'Attach Research Data';
    const shareSel = document.createElement('select');
    shareSel.add(new Option('None', ''));
    for (const t of TECH_TREE) {
        const owned = me.completedTechs.includes(t.id);
        shareSel.add(new Option(`${t.name}${owned ? ' [KNOWN]' : ' [BLUFF ONLY]'}`, t.id));
    }
    shareSel.value = ctx.draftShareTechId;
    shareSel.onchange = () => {
        ctx.draftShareTechId = shareSel.value;
        if (shareSel.value && !me.completedTechs.includes(shareSel.value)) ctx.draftFalsify = true;
        ctx.onRedraw();
    };
    const falsifyRow = document.createElement('label');
    falsifyRow.style.display = 'flex';
    falsifyRow.style.alignItems = 'center';
    falsifyRow.style.gap = '8px';
    const falsifyCheck = document.createElement('input');
    falsifyCheck.type = 'checkbox';
    falsifyCheck.checked = ctx.draftFalsify;
    falsifyCheck.onchange = () => {
        ctx.draftFalsify = falsifyCheck.checked;
    };
    falsifyRow.append(falsifyCheck, 'Falsify data (sabotages completion)');
    shareField.append(shareLabel, shareSel, falsifyRow);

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
        ctx.draftFalsify = false;
        ctx.commsTab = 'inbox';
        ctx.onRedraw();
    };

    block.append(medField, recField, encRow, textField, coordWrap, shareField, sendBtn);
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
        row.style.display = 'flex';
        row.style.flexWrap = 'wrap';
        row.style.gap = '6px';

        // Key exchange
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

        // IFF Share toggle
        const sharing = me.iffSharedWith.includes(p.id);
        const iffBtn = document.createElement('button');
        iffBtn.type = 'button';
        iffBtn.className = sharing ? 'btn-active' : '';
        iffBtn.disabled = !p.alive;
        iffBtn.textContent = sharing ? 'IFF: Shared' : 'Share IFF';
        iffBtn.onclick = () => ctx.sendAction({ type: 'toggle_iff_share', playerId: me.id, otherPlayerId: p.id });

        // Donate AP (Turn phase)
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
        line.innerHTML = `<strong>${m.sender}:</strong> ${m.text}`;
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

    // Existing saved strategies
    for (const plan of me.strategies) {
        const card = document.createElement('div');
        card.className = 'term-block';
        const head = document.createElement('div');
        head.className = 'term-block__head';
        head.innerHTML = `<span>${plan.name}${plan.deadHand ? ' [DEAD-HAND]' : ''}</span><span>${plan.executed ? 'EXECUTED' : `${plan.steps.length} steps`}</span>`;

        const row = document.createElement('div');
        row.style.display = 'flex';
        row.style.gap = '6px';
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

    // Create new strategy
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
    dhLabel.style.display = 'flex';
    dhLabel.style.alignItems = 'center';
    dhLabel.style.gap = '8px';
    const dhCheck = document.createElement('input');
    dhCheck.type = 'checkbox';
    dhCheck.checked = ctx.strategyDeadHand;
    dhCheck.onchange = () => {
        ctx.strategyDeadHand = dhCheck.checked;
    };
    dhLabel.append(dhCheck, 'Trigger automatically if Coreworld is destroyed (Dead-Hand)');

    // Step adder
    const ownSilos = view.buildings.filter(b => b.isOwn && b.completed && BUILDING_MAP[b.defId]?.isSuperweapon && !b.superweaponFired);
    const ownShips = view.ships.filter(s => s.isOwn);
    const srcSel = document.createElement('select');
    for (const s of ownSilos) srcSel.add(new Option(`Silo: ${BUILDING_MAP[s.defId].shortName}`, `sw:${s.id}`));
    for (const u of ownShips.slice(0, 12)) srcSel.add(new Option(`Ship: ${u.defId} (${u.id})`, `sh:${u.id}`));

    const tgtSel = document.createElement('select');
    for (const st of view.stars) tgtSel.add(new Option(`${st.coord} ${st.name}`, st.id));

    const addStepBtn = document.createElement('button');
    addStepBtn.type = 'button';
    addStepBtn.textContent = 'Add Order Step';
    addStepBtn.disabled = srcSel.options.length === 0;
    addStepBtn.onclick = () => {
        const raw = srcSel.value;
        if (!raw || !tgtSel.value) return;
        const [prefix, id] = raw.split(':');
        ctx.strategySteps.push({
            kind: prefix === 'sw' ? 'launch_superweapon' : 'order_fleet',
            sourceId: id,
            targetStarId: tgtSel.value
        });
        ctx.onRedraw();
    };

    const stepsList = document.createElement('div');
    stepsList.style.fontSize = '12px';
    stepsList.style.color = 'var(--ink-muted)';
    for (const st of ctx.strategySteps) {
        const star = view.stars.find(x => x.id === st.targetStarId);
        const line = document.createElement('div');
        line.textContent = `- ${st.kind === 'launch_superweapon' ? 'LAUNCH' : 'STRIKE'} ${st.sourceId} -> ${star?.coord ?? st.targetStarId}`;
        stepsList.append(line);
    }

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
        ctx.onRedraw();
    };

    builder.append(bHead, nameInput, dhLabel, srcSel, tgtSel, addStepBtn, stepsList, saveBtn);
    body.append(builder);
}
