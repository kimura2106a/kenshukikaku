
// ====== シンプルなデータ層（localStorage） ======
const KEYS = {
  trainings: "tb_trainings_v1",
  registrations: "tb_registrations_v1",
  adminMode: "tb_admin_mode_v1",
  trash: "tb_trash_v1", // ゴミ箱
};
const db = {
  load(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  },
  save(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }
};

// ====== ゴミ箱ヘルパ ======
function getTrash()     { return db.load(KEYS.trash, []); }
function saveTrash(arr) { db.save(KEYS.trash, arr); }
function isTrashed(id)  { return getTrash().some(x => x?.training?.id === id); }

// ====== 添付ファイル（IndexedDB） ======
const IDB_NAME = "tb_files_v1";
const IDB_VERSION = 1;
const IDB_STORE = "files";
function idbOpen() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = (ev) => {
      const idb = ev.target.result;
      if (!idb.objectStoreNames.contains(IDB_STORE)) {
        const store = idb.createObjectStore(IDB_STORE, { keyPath: "id" });
        store.createIndex("trainingId", "trainingId", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror   = () => reject(req.error);
  });
}
async function idbPutFile(rec) {
  const idb = await idbOpen();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).put(rec);
    tx.oncomplete = () => resolve(rec.id);
    tx.onerror    = () => reject(tx.error);
  });
}
async function idbListMetaByTraining(trainingId) {
  const idb = await idbOpen();
  return new Promise((resolve, reject) => {
    const out = [];
    const tx  = idb.transaction(IDB_STORE, "readonly");
    const idx = tx.objectStore(IDB_STORE).index("trainingId");
    const req = idx.openCursor(IDBKeyRange.only(trainingId));
    req.onsuccess = (ev) => {
      const cur = ev.target.result;
      if (cur) {
        const { id, name, type, size, createdAt } = cur.value;
        out.push({ id, name, type, size, createdAt });
        cur.continue();
      } else resolve(out);
    };
    req.onerror = () => reject(req.error);
  });
}
async function idbGetFile(id) {
  const idb = await idbOpen();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, "readonly");
    const req = tx.objectStore(IDB_STORE).get(id);
    req.onsuccess = () => resolve(req.result);
    req.onerror   = () => reject(req.error);
  });
}
async function idbDeleteFile(id) {
  const idb = await idbOpen();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).delete(id);
    tx.oncomplete = () => resolve(true);
    tx.onerror    = () => reject(tx.error);
  });
}

// ====== 初期データ ======
function seedIfEmpty() {
  const trainings = db.load(KEYS.trainings, []);
  if (trainings.length) return;
  const now = new Date();
  const addDays = (n) => new Date(now.getTime() + n*24*60*60*1000);
  const nextWeek = addDays(7);
  const twoWeeks = addDays(14);
  const sample = [
    {
      id: crypto.randomUUID(),
      title: "Power BI 基礎",
      start: new Date(new Date(nextWeek).setHours(10,0,0,0)).toISOString(),
      end:   new Date(new Date(nextWeek).setHours(12,0,0,0)).toISOString(),
      location: "第1会議室",
      capacity: 20,
      description: "データ可視化の基本、レポート作成のハンズオン。",
      owner: "佐藤",
      status: "公開",
      createdAt: new Date().toISOString(),
    },
    {
      id: crypto.randomUUID(),
      title: "Excel 関数・関数設計 実践",
      start: new Date(new Date(twoWeeks).setHours(14,0,0,0)).toISOString(),
      end:   new Date(new Date(twoWeeks).setHours(17,0,0,0)).toISOString(),
      location: "オンライン（Teams）",
      capacity: 30,
      description: "ケーススタディで学ぶ実務的な関数設計。",
      owner: "田中",
      status: "公開",
      createdAt: new Date().toISOString(),
    }
  ];
  db.save(KEYS.trainings, sample);
  db.save(KEYS.registrations, []);
}

// ====== ユーティリティ ======
const $  = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));
const fmtDateTime = (iso) => {
  const d = new Date(iso);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth()+1).padStart(2,"0");
  const dd = String(d.getDate()).padStart(2,"0");
  const hh = String(d.getHours()).padStart(2,"0");
  const mi = String(d.getMinutes()).padStart(2,"0");
  return `${yyyy}/${mm}/${dd} ${hh}:${mi}`;
};
function calcRemaining(training, registrations) {
  const count = registrations.filter(r => r.trainingId === training.id).length;
  const remaining = Math.max(0, training.capacity - count);
  return { count, remaining };
}
function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
function humanSize(bytes) {
  if (bytes == null) return "-";
  const units = ["B","KB","MB","GB","TB"];
  let v = bytes, i = 0;
  while (v >= 1024 && i < units.length-1) { v /= 1024; i++; }
  return `${(i ? v.toFixed(1) : v.toFixed(0))} ${units[i]}`;
}
function humanDate(iso) {
  const d = new Date(iso);
  const y = d.getFullYear(), m = String(d.getMonth()+1).padStart(2,"0"), day = String(d.getDate()).padStart(2,"0");
  const hh = String(d.getHours()).padStart(2,"0"), mm = String(d.getMinutes()).padStart(2,"0");
  return `${y}/${m}/${day} ${hh}:${mm}`;
}

// ====== 添付一覧の描画（カード用） ======
async function refreshAttachmentUI(trainingId, rootEl, isAdmin = false) {
  try {
    const metas = await idbListMetaByTraining(trainingId);
    const countEl = rootEl.querySelector(`.attach-count[data-id="${trainingId}"]`);
    if (countEl) countEl.textContent = `添付: ${metas.length}件`;
    const ul = rootEl.querySelector(`.attach-ul[data-id="${trainingId}"]`);
    if (!ul) return;
    ul.innerHTML = "";
    metas
      .sort((a,b) => (a.createdAt < b.createdAt ? 1 : -1))
      .forEach(m => {
        const li = document.createElement("li");
        li.className = "attach-item";

 li.innerHTML = `
   <div class="attach-meta">
     <strong>${escapeHtml(m.name)}</strong>
     <span>${humanSize(m.size)}</span>
   </div>
   <div class="actions">
     <button class="download-attach" data-file-id="${m.id}">DL</button>
     ${ isAdmin ? `<button class="delete-attach danger" data-file-id="${m.id}" data-training-id="${trainingId}">削除</button>` : `` }
   </div>
 `;

        ul.appendChild(li);
      });
  } catch (err) {
    console.error("Failed to load attachments:", err);
  }
}

// ====== 一覧描画 ======
function renderList() {
  const listEl  = $("#trainingList");
  const emptyEl = $("#emptyMessage");
  const trainings = db.load(KEYS.trainings, []);
  const regs      = db.load(KEYS.registrations, []);
  const q    = $("#searchInput").value.trim().toLowerCase();
  const sort = $("#sortSelect").value;
  const admin = JSON.parse(localStorage.getItem(KEYS.adminMode) ?? "false");

  // ゴミ箱を除外
  const trashedIds = new Set(getTrash().map(x => x.training?.id));
  let filtered = trainings
    .filter(t => admin ? true : t.status === "公開")
    .filter(t => !trashedIds.has(t.id));

  if (q) {
    filtered = filtered.filter(t => {
      const hay = (t.title + " " + (t.location ?? "") + " " + (t.owner ?? "")).toLowerCase();
      return hay.includes(q);
    });
  }

  filtered.sort((a,b) => {
    if (sort === "dateAsc")  return new Date(a.start) - new Date(b.start);
    if (sort === "dateDesc") return new Date(b.start) - new Date(a.start);
    if (sort === "titleAsc") return a.title.localeCompare(b.title, "ja");
    if (sort === "seatDesc") {
      const ra = calcRemaining(a, regs).remaining;
      const rb = calcRemaining(b, regs).remaining;
      return rb - ra;
    }
    return 0;
  });

  listEl.innerHTML = "";
  filtered.forEach(t => {
    const { count, remaining } = calcRemaining(t, regs);
    const full = remaining <= 0;
    const soon = new Date(t.start) - new Date() < (3*24*60*60*1000);
    const li = document.createElement("li");
    li.className = "card";
    const badges = [];
    if (t.status === "非公開") badges.push(`<span class="badge">非公開</span>`);
    if (full) badges.push(`<span class="badge danger">満席</span>`);
    else if (remaining <= 5) badges.push(`<span class="badge warn">残り ${remaining}</span>`);
    else badges.push(`<span class="badge ok">残り ${remaining}</span>`);
    if (soon) badges.push(`<span class="badge warn">締切間近</span>`);

    li.innerHTML = `
      <h3>${escapeHtml(t.title)}</h3>
      <div class="meta">
        <span>📅 ${fmtDateTime(t.start)}〜${fmtDateTime(t.end)}</span>
        <span>📍 ${escapeHtml(t.location ?? "未設定")}</span>
        <span>👤 ${escapeHtml(t.owner ?? "担当未設定")}</span>
      </div>
      <div class="badges">${badges.join(" ")}</div>
      <p class="muted">${t.description ? escapeHtml(t.description) : ""}</p>
      <div class="meta">
        <span>定員 ${t.capacity}</span>
        <span>申込 ${count}</span>
      </div>

      <div class="attach-list" data-id="${t.id}" style="display:none;">
        <h4>添付ファイル</h4>
        <ul class="attach-ul" data-id="${t.id}"></ul>
      </div>

      <div class="actions">
        ${ !admin
            ? `<button class="applyBtn" ${ (full || t.status!=="公開") ? "disabled":"" } data-id="${t.id}">申込</button>`
            : `
              <button class="editBtn" data-id="${t.id}">編集</button>
              <button class="attach-btn" data-id="${t.id}">添付</button>
              <button class="show-attach-btn linklike" data-id="${t.id}" title="添付一覧の表示/非表示">添付一覧</button>
              <span class="muted small attach-count" data-id="${t.id}">添付: …</span>
              <button class="delBtn danger" data-id="${t.id}">削除</button>
              <button class="export-excel" data-training-id="${t.id}" data-training-title="${escapeHtml(t.title)}">Excel出力</button>
            `
          }
        ${ admin ? '' : `
            <button class="show-attach-btn linklike" data-id="${t.id}" title="添付一覧の表示/非表示">添付一覧</button>
            <span class="muted small attach-count" data-id="${t.id}">添付: …</span>
          `}
      </div>
    `;

    listEl.appendChild(li);

    // 添付一覧描画
    refreshAttachmentUI(t.id, li, admin);

    // 管理モード時はカードをドラッグ可能に（ゴミ箱へD&D）
    if (admin) {
      li.setAttribute('draggable', 'true');
      li.addEventListener('dragstart', (ev) => {
        ev.dataTransfer?.setData('text/plain', t.id);
        ev.dataTransfer?.setDragImage(li, 20, 20);
        li.classList.add('dragging');
      });
      li.addEventListener('dragend', () => li.classList.remove('dragging'));
    }
  });

  emptyEl.style.display = filtered.length ? "none" : "block";
  $$(".applyBtn").forEach(btn => btn.addEventListener("click", openApplyDialog));
  $$(".editBtn").forEach(btn => btn.addEventListener("click", openEdit));
  $$(".delBtn").forEach(btn => btn.addEventListener("click", delTraining));
}

// ====== 申込モーダル ======
function openApplyDialog(e) {
  const id = e.currentTarget.dataset.id;
  const trainings = db.load(KEYS.trainings, []);
  const t = trainings.find(x => x.id === id);
  if (!t) return;
  $("#applyTrainingId").value = id;
  $("#applyTitle").textContent = `研修申込：${t.title}`;
  $("#applyError").style.display = "none";
  $("#applyForm").reset();
  $("#applyDialog").showModal();
}
(function setupApplyDialog(){
  const applyDialog = $("#applyDialog");
  const applyForm   = $("#applyForm");
  const closeBtn    = $("#applyCloseBtn");
  const errEl       = $("#applyError");
  closeBtn?.addEventListener("click", () => applyDialog.close());
  applyForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    errEl.style.display = "none";
    errEl.textContent = "";
    if (!applyForm.checkValidity()) {
      applyForm.reportValidity();
      return;
    }
    const trainingId = $("#applyTrainingId").value;
    const name = $("#applicantName").value.trim();
    const dept = ($("#applicantDept")?.value ?? "").trim();
    const agree = $("#termsAgree").checked;

    const trainings = db.load(KEYS.trainings, []);
    const t = trainings.find(x => x.id === trainingId);
    if (!t) { errEl.textContent = "研修IDの取得に失敗しました。"; errEl.style.display = "block"; return; }
    if (!dept) { errEl.textContent = "部所を入力してください。"; errEl.style.display = "block"; return; }
    if (!agree){ errEl.textContent = "所属長の了承にチェックしてください。"; errEl.style.display = "block"; return; }

    const regs = db.load(KEYS.registrations, []);
    const { remaining } = calcRemaining(t, regs);
    const dup = regs.find(r => r.trainingId === trainingId && r.applicantName === name);
    if (dup) { errEl.textContent = "同一氏名で申込済みです。"; errEl.style.display = "block"; return; }
    if (remaining <= 0) { errEl.textContent = "満席のため申込できません。"; errEl.style.display = "block"; return; }

    regs.push({ id: crypto.randomUUID(), trainingId, applicantName: name, applicantDept: dept, createdAt: new Date().toISOString() });
    db.save(KEYS.registrations, regs);
    applyForm.reset();
    applyDialog.close();
    alert("申込を受け付けました。");
    renderList();
  });
})();

// ====== 管理モード（パスコード保護） ======
const ADMIN_FLAG_KEY = KEYS.adminMode;
const adminLoginDialog = document.getElementById('adminLoginDialog');
const adminLoginForm   = adminLoginDialog?.querySelector('form');
const adminLoginBtn    = document.getElementById('adminLoginBtn');
const adminCancelBtn   = adminLoginDialog?.querySelector('button[value="cancel"]');
const adminPasscode    = document.getElementById('adminPasscode');
const adminLoginError  = document.getElementById('adminLoginError');
const DEMO_PASSCODE_HASH_HEX = "3e824cd29a6b1d6ab366964b921640cf8361ccbc9d224f4240ca0dc9d20fbdd6";

async function sha256Hex(text){
  const enc = new TextEncoder().encode(text);
  const buf = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,'0')).join('');
}
function refreshAdminView() {
  const isAdmin = JSON.parse(localStorage.getItem(ADMIN_FLAG_KEY) ?? "false");
  $("#adminPanel").style.display = isAdmin ? "block" : "none";
  const tgl = $("#adminToggle");
  if (tgl) tgl.textContent = isAdmin ? "管理モード（ON）" : "管理モード（OFF）";
  refreshTrashDock(); // ゴミ箱ドックも同期
}
// 共通ログイン処理
async function handleAdminLogin(e) {
  if (e) e.preventDefault(); // method="dialog" の自動closeを抑止
  if (adminLoginError) adminLoginError.style.display = 'none';
  const input = adminPasscode?.value.trim();
  if (!input) {
    if (adminLoginError) {
      adminLoginError.textContent = 'パスコードを入力してください。';
      adminLoginError.style.display = 'block';
    }
    return;
  }
  const hash = await sha256Hex(input);
  const ok = (hash === DEMO_PASSCODE_HASH_HEX);
  if (ok) {
    localStorage.setItem(ADMIN_FLAG_KEY, JSON.stringify(true));
    adminLoginDialog?.close('ok');
    refreshAdminView();
    renderList();
  } else {
    if (adminLoginError) {
      adminLoginError.textContent = 'パスコードが違います。';
      adminLoginError.style.display = 'block';
    }
  }
}
// トグル
document.getElementById("adminToggle")?.addEventListener("click", () => {
  const isAdmin = JSON.parse(localStorage.getItem(ADMIN_FLAG_KEY) ?? "false");
  if (!isAdmin) {
    adminLoginError && (adminLoginError.style.display = 'none');
    adminPasscode && (adminPasscode.value = '');
    adminLoginDialog?.showModal();
    setTimeout(() => adminPasscode?.focus(), 0);
  } else {
    localStorage.setItem(ADMIN_FLAG_KEY, JSON.stringify(false));
    refreshAdminView();
    renderList();
  }
});
// ログイン ボタン／submit／Enter／キャンセル
adminLoginBtn?.addEventListener('click', handleAdminLogin);
adminLoginForm?.addEventListener('submit', handleAdminLogin);
adminPasscode?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.isComposing) {
    e.preventDefault();
    handleAdminLogin(e);
  }
});
adminCancelBtn?.addEventListener('click', () => {
  adminLoginError && (adminLoginError.style.display = 'none');
  adminPasscode && (adminPasscode.value = '');
  adminLoginDialog?.close('cancel');
});

// ====== 研修追加 ======
$("#createTrainingForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const trainings = db.load(KEYS.trainings, []);
  const t = {
    id: crypto.randomUUID(),
    title: $("#tTitle").value.trim(),
    start: new Date($("#tStart").value).toISOString(),
    end:   new Date($("#tEnd").value).toISOString(),
    location: $("#tLocation").value.trim(),
    capacity: Number($("#tCapacity").value),
    description: $("#tDescription").value.trim(),
    owner: $("#tOwner").value.trim(),
    status: $("#tStatus").value,
    createdAt: new Date().toISOString(),
  };
  if (!t.title || !t.start || !t.end || !t.capacity) { alert("必須項目の入力が不足しています"); return; }
  if (new Date(t.end) <= new Date(t.start)) { alert("終了は開始より後の時刻を指定してください"); return; }
  trainings.push(t);
  db.save(KEYS.trainings, trainings);
  e.target.reset();
  renderList();
});

// ====== 編集 / 削除（削除＝ゴミ箱へ移動） ======
function openEdit(e) {
  const id = e.currentTarget.dataset.id;
  const trainings = db.load(KEYS.trainings, []);
  const idx = trainings.findIndex(x => x.id === id);
  if (idx < 0) return;
  const t = trainings[idx];

  const title     = prompt("タイトル", t.title);                   if (title === null) return;
  const start     = prompt("開始（YYYY-MM-DDTHH:mm）", t.start.slice(0,16)); if (start === null) return;
  const end       = prompt("終了（YYYY-MM-DDTHH:mm）", t.end.slice(0,16));   if (end === null) return;
  const location  = prompt("会場", t.location ?? "");              if (location === null) return;
  const cap       = prompt("定員", String(t.capacity));            if (cap === null) return;
  const desc      = prompt("詳細", t.description ?? "");           if (desc === null) return;
  const status    = prompt("状態（公開/非公開）", t.status ?? "公開"); if (status === null) return;

  const next = {
    ...t,
    title: title.trim(),
    start: new Date(start).toISOString(),
    end:   new Date(end).toISOString(),
    location: location.trim(),
    capacity: Number(cap),
    description: desc.trim(),
    status: (status === "非公開" ? "非公開" : "公開"),
  };
  trainings[idx] = next;
  db.save(KEYS.trainings, trainings);
  renderList();
}
function delTraining(e) {
  const id = e.currentTarget.dataset.id;
  if (!confirm("この研修をゴミ箱に移動しますか？（一覧から非表示になります）")) return;
  moveTrainingToTrash(id).then(() => {
    renderList();
    refreshTrashDock();
  });
}

// ゴミ箱：移動／復元／完全削除
async function moveTrainingToTrash(trainingId) {
  const trainings = db.load(KEYS.trainings, []);
  const idx = trainings.findIndex(x => x.id === trainingId);
  if (idx < 0) return false;
  const training = trainings[idx];

  trainings.splice(idx, 1);
  db.save(KEYS.trainings, trainings);

  const trash = getTrash();
  trash.unshift({ training, trashedAt: new Date().toISOString() });
  saveTrash(trash);
  return true;
}
async function restoreTrainingFromTrash(trainingId) {
  const trash = getTrash();
  const idx = trash.findIndex(x => x.training?.id === trainingId);
  if (idx < 0) return false;

  const item = trash.splice(idx, 1)[0];
  saveTrash(trash);

  const trainings = db.load(KEYS.trainings, []);
  trainings.push(item.training);
  db.save(KEYS.trainings, trainings);
  return true;
}
async function purgeTraining(trainingId) {
  const trash = getTrash();
  const idx = trash.findIndex(x => x.training?.id === trainingId);
  if (idx < 0) return false;

  // ゴミ箱から除去
  trash.splice(idx, 1);
  saveTrash(trash);

  // 添付を削除（IndexedDB）
  const metas = await idbListMetaByTraining(trainingId);
  for (const m of metas) { await idbDeleteFile(m.id); }

  // 申込データも削除
  const regs = db.load(KEYS.registrations, []);
  db.save(KEYS.registrations, regs.filter(r => r.trainingId !== trainingId));

  return true;
}

// ====== 検索・ソート ======
$("#searchInput").addEventListener("input", renderList);
$("#sortSelect").addEventListener("change", renderList);

// ====== 申込者 Excel（.xlsx）出力 ======
function getApplicantsByTrainingId(trainingId){
  const regs = db.load(KEYS.registrations, []);
  return regs
    .filter(r => r.trainingId === trainingId)
    .map((r, idx) => ({
      no: idx + 1, name: r.applicantName ?? "", dept: r.applicantDept ?? "",
      email: "", appliedAt: r.createdAt ?? "", seats: 1
    }));
}
function exportApplicantsAsXLSX(training) {
  if (typeof XLSX === "undefined" || !XLSX.utils || !XLSX.writeFile) {
    alert("Excelライブラリの読込に失敗しました。画面を更新して再試行してください。");
    return;
  }
  const raw = getApplicantsByTrainingId(training.id) ?? [];
  const headers = ["No","氏名","部所","メール","申込日時"];
  const rows = raw.map((a, i) => ([
    a.no ?? (i + 1), a.name ?? "", a.dept ?? "", a.email ?? "",
    a.appliedAt ? new Date(a.appliedAt) : "",
  ]));
  const aoa = [headers, ...rows];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(aoa);

  ws['!cols'] = [ { wch: 6 }, { wch: 16 }, { wch: 16 }, { wch: 24 }, { wch: 20 } ];

  ["A1","B1","C1","D1","E1"].forEach(addr => {
    if (!ws[addr]) return;
    ws[addr].s = {
      font: { bold: true, color: { rgb: "FFFFFFFF" } },
      fill: { patternType: "solid", fgColor: { rgb: "FF0A66C2" } },
      alignment: { horizontal: "center", vertical: "center" }
    };
  });

  const lastRow = rows.length + 1;
  for (let r = 2; r <= lastRow; r++) {
    const addr = `E${r}`;
    const cell = ws[addr];
    if (cell && cell.v) ws[addr] = { t: "d", v: new Date(cell.v), z: "yyyy-mm-dd hh:mm" };
  }

  XLSX.utils.book_append_sheet(wb, ws, "申込者");
  const pad = (n) => String(n).padStart(2,"0");
  const d = new Date();
  const filename = `${training.title}_申込者_${d.getFullYear()}${pad(d.getMonth()+1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.xlsx`
    .replace(/[\\\/:*?"<>|]/g, "_");
  XLSX.writeFile(wb, filename);
}
document.addEventListener("click", (e) => {
  const btn = e.target.closest("button.export-excel");
  if (!btn) return;
  const trainingId = btn.dataset.trainingId;
  if (!trainingId) return;
  const title = btn.dataset.trainingTitle
    ?? (btn.closest(".card")?.querySelector("h3")?.textContent ?? "研修");
  exportApplicantsAsXLSX({ id: trainingId, title });
});

// ====== 添付: アップロード / 一覧トグル / DL / 削除（カード用） ======
let currentAttachTrainingId = null;
const attachInput = document.getElementById("attachFileInput");

// 添付（管理モードのみ）
document.addEventListener("click", (e) => {
  const btn = e.target.closest(".attach-btn");
  if (!btn) return;
  const trainingId = btn.dataset.id;
  const isAdmin = JSON.parse(localStorage.getItem(KEYS.adminMode) ?? "false");
  if (!isAdmin) return;
  currentAttachTrainingId = trainingId;
  attachInput?.click();
});
attachInput?.addEventListener("change", async (e) => {
  const files = Array.from(e.target.files ?? []);
  if (!currentAttachTrainingId || files.length === 0) return;
  try {
    for (const file of files) {
      const rec = {
        id: crypto.randomUUID(),
        trainingId: currentAttachTrainingId,
        name: file.name, type: file.type ?? "application/octet-stream",
        size: file.size, createdAt: new Date().toISOString(),
        blob: file
      };
      await idbPutFile(rec);
    }
    const card = document.querySelector(`.card .attach-count[data-id="${currentAttachTrainingId}"]`)?.closest(".card");
    if (card) await refreshAttachmentUI(currentAttachTrainingId, card, true);
    alert("添付しました。");
  } catch (err) {
    console.error(err);
    alert("添付に失敗しました。容量やブラウザの制限をご確認ください。");
  } finally {
    e.target.value = "";
    currentAttachTrainingId = null;
  }
});

// 添付一覧トグル（誰でも）
document.addEventListener("click", async (e) => {
  const btn = e.target.closest(".show-attach-btn");
  if (!btn) return;
  const trainingId = btn.dataset.id;
  const card = btn.closest(".card");
  const list = card?.querySelector(`.attach-list[data-id="${trainingId}"]`);
  if (!list) return;
  const isAdmin = JSON.parse(localStorage.getItem(KEYS.adminMode) ?? "false");
  if (list.style.display === "none") {
    await refreshAttachmentUI(trainingId, card, isAdmin);
    list.style.display = "block";
  } else {
    list.style.display = "none";
  }
});

// ダウンロード
document.addEventListener("click", async (e) => {
  const btn = e.target.closest(".download-attach");
  if (!btn) return;
  const id = btn.dataset.fileId;
  const rec = await idbGetFile(id);
  if (!rec || !rec.blob) { alert("ファイルを取得できませんでした。"); return; }
  const url = URL.createObjectURL(rec.blob);
  const a = document.createElement("a");
  a.href = url; a.download = rec.name ?? "attachment";
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
});

// 削除（管理モードのみ）
document.addEventListener("click", async (e) => {
  const btn = e.target.closest(".delete-attach");
  if (!btn) return;
  const id = btn.dataset.fileId;
  const trainingId = btn.dataset.trainingId;
  const isAdmin = JSON.parse(localStorage.getItem(KEYS.adminMode) ?? "false");
  if (!isAdmin) return;
  if (!confirm("この添付を削除しますか？")) return;
  await idbDeleteFile(id);
  const card = btn.closest(".card");
  if (card) await refreshAttachmentUI(trainingId, card, true);
});

// ====== ゴミ箱ドック：表示／件数更新／D&D／クリック ======
function refreshTrashDock() {
  const dock = document.getElementById('trashDock');
  const countEl = document.getElementById('trashCount');
  if (!dock || !countEl) return;
  const isAdmin = JSON.parse(localStorage.getItem(ADMIN_FLAG_KEY) ?? "false");
  dock.style.display = isAdmin ? "flex" : "none";
  countEl.textContent = String(getTrash().length);
}
function renderTrashDialog() {
  const list = document.getElementById('trashList');
  if (!list) return;
  const items = getTrash();
  list.innerHTML = "";
  if (!items.length) {
    const li = document.createElement('li');
    li.textContent = "ゴミ箱は空です。";
    list.appendChild(li);
    return;
  }
  items.forEach(item => {
    const t = item.training;
    const li = document.createElement('li');
    li.innerHTML = `
      <div>
        <strong>${escapeHtml(t.title)}</strong>
        <div class="meta">
          <span>開始: ${fmtDateTime(t.start)}</span>
          <span>会場: ${escapeHtml(t.location ?? "未設定")}</span>
          <span>削除: ${humanDate(item.trashedAt)}</span>
        </div>
      </div>
      <div class="actions">
        <button class="restore-btn" data-id="${t.id}">復元</button>
        <button class="purge-btn danger" data-id="${t.id}">完全削除</button>
      </div>
    `;
    list.appendChild(li);
  });
}
// D&D とクリックでの起動
(function setupTrashDock(){
  const dock = document.getElementById('trashDock');
  if (!dock) return;
  dock.addEventListener('dragover', (e) => { e.preventDefault(); dock.classList.add('is-dragover'); });
  dock.addEventListener('dragenter', (e) => { e.preventDefault(); dock.classList.add('is-dragover'); });
  dock.addEventListener('dragleave', () => dock.classList.remove('is-dragover'));
  dock.addEventListener('drop', async (e) => {
    e.preventDefault();
    dock.classList.remove('is-dragover');
    const id = e.dataTransfer?.getData('text/plain');
    if (!id) return;
    await moveTrainingToTrash(id);
    renderList();
    refreshTrashDock();
  });
  dock.addEventListener('click', () => {
    renderTrashDialog();
    document.getElementById('trashDialog')?.showModal();
  });
})();

// ダイアログ内の 復元／完全削除
document.addEventListener('click', async (e) => {
  const restore = e.target.closest('.restore-btn');
  const purge   = e.target.closest('.purge-btn');
  if (restore) {
    const id = restore.dataset.id;
    await restoreTrainingFromTrash(id);
    renderList(); refreshTrashDock(); renderTrashDialog();
  }
  if (purge) {
    const id = purge.dataset.id;
    if (!confirm("この研修を完全に削除します。元に戻せません。よろしいですか？")) return;
    await purgeTraining(id);
    renderList(); refreshTrashDock(); renderTrashDialog();
  }
});

// ====== 固定レイアウト用：ヘッダー/フッター高さを CSS 変数へ反映（簡易） ======
(function setupShellHeights(){
  const root = document.documentElement;
  function applyShellHeights() {
    const header = document.getElementById('pageHeader');
    const footer = document.querySelector('footer.container') || document.getElementById('pageFooter');
    const h = header ? Math.ceil(header.getBoundingClientRect().height) : 0;
    const f = footer ? Math.ceil(footer.getBoundingClientRect().height) : 0;
    root.style.setProperty('--header-height', `${h}px`);
    root.style.setProperty('--footer-height', `${f}px`);
  }
  window.addEventListener('load', applyShellHeights);
  window.addEventListener('resize', applyShellHeights);
  const _renderList = renderList;
  renderList = function() {
    _renderList();
    requestAnimationFrame(applyShellHeights);
  };
})();

// ====== 初期化 ======
console.info('[app.js] loaded');
seedIfEmpty();
// 起動時は必ず OFF
try { localStorage.setItem(KEYS.adminMode, JSON.stringify(false)); } catch (_) {}
refreshAdminView();
renderList();
refreshTrashDock(); // 起動時の件数反映
