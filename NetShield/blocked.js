// Copyright (c) 2026 Mathias Harald Andersen - All Rights Reserved
// NetShield - Proprietær kode (må frit bruges via Chrome Web Store, men ikke kopieres eller genbruges uden tilladelse)
// Filnavn: blocked.js
document.addEventListener('DOMContentLoaded', async function() {
    // Find knapperne
    const backButton = document.getElementById('go-back-btn');
    const historyBackButton = document.getElementById('history-back-btn');
    
    // efter klik
    if (backButton) {
        backButton.addEventListener('click', function() {
            // Sender eleven direkte til en sikker startside
            window.location.replace("https://www.google.com");
        });
    }
    if (historyBackButton) {
        historyBackButton.addEventListener('click', function() {
            // background.js
            try {
                chrome.runtime.sendMessage({ action: 'goSafeBack' }, function(resp) {
                    void chrome.runtime.lastError;
                    if (!resp || !resp.ok) {
                        window.location.replace("https://www.google.com");
                    }
                });
            } catch (e) {
                window.location.replace("https://www.google.com");
            }
        });
    }

    try {
        const v = chrome.runtime.getManifest().version;
        const vl = document.getElementById('ver-line');
        if (vl) vl.textContent = `NetShield v${v} · Lokal beskyttelse uden overvågning · Udviklet i Thisted`;
    } catch(e) {}

    // Testlog
    try {
        const box = document.getElementById('dev-log'), pre = document.getElementById('dev-log-text');
        const render = async () => {
            const st = await chrome.storage.local.get(['ns_dev', 'recentBlocks']);
            if (!st.ns_dev || !box) return;
            const list = (st.recentBlocks || []).slice(0, 5);
            const payload = { version: chrome.runtime.getManifest().version, blokeringer: list };
            pre.textContent = JSON.stringify(payload, null, 1);
            box.style.display = 'block';
        };
        await render();
        setTimeout(render, 600);
        chrome.storage.onChanged.addListener((ch) => { if (ch.recentBlocks) render(); });
        const copy = document.getElementById('dev-log-copy');
        if (copy) copy.addEventListener('click', async () => {
            try { await navigator.clipboard.writeText(pre.textContent); document.getElementById('dev-log-ok').textContent = 'Kopieret - indsæt det i chatten.'; }
            catch (e) { document.getElementById('dev-log-ok').textContent = 'Kopiering mislykkedes - markér teksten og tryk Ctrl+C.'; }
        });
    } catch(e) {}

    // Vis skolenavn under "Udviklet i Thisted", hvis det er angivet i Google Admin
    try {
        const managed = await chrome.storage.managed.get(['schoolName']).catch(() => ({}));
        let name = managed?.schoolName;
        if (name && typeof name === 'object' && name.Value) name = name.Value;
        if (name && typeof name === 'string' && name.trim()) {
            const schoolTag = document.getElementById('school-managed-tag');
            if (schoolTag) {
                schoolTag.textContent = `Administreret af ${name.trim()}`;
                schoolTag.style.display = 'block';
            }
        }
    } catch(e) {}
});
