(() => {
  const KEY = "freq_friends_state_v1";

  function genCode() {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    try {
      const bytes = new Uint8Array(6);
      window.crypto.getRandomValues(bytes);
      let code = "";
      for (let i = 0; i < bytes.length; i++) code += alphabet[bytes[i] % alphabet.length];
      return "FREQ-" + code;
    } catch {
      return "FREQ-" + Math.random().toString(36).slice(2, 8).toUpperCase();
    }
  }

  function defaultState() {
    return {
      enabled: false,
      handle: "",
      inviteCode: genCode(),
      lobbyCode: "",
      lobbyRole: "host",
      lobbyCollapsed: false,
      lobbyAutoSync: true,
      lobbyMessages: [],
      friends: [],
      activeFriendId: null,
      messages: {},
      claimedHandleKey: "",
      claimedCodeKey: ""
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return { ...defaultState(), ...JSON.parse(raw) };
    } catch {}
    return defaultState();
  }

  function saveState(st) {
    try { localStorage.setItem(KEY, JSON.stringify(st)); } catch {}
  }

  function esc(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function normHandle(raw) {
    const clean = String(raw || "").trim().replace(/\s+/g, "");
    if (!clean) return "";
    return clean.startsWith("@") ? clean : "@" + clean;
  }

  function handleToKey(raw) {
    const clean = String(raw || "").trim().toLowerCase().replace(/^@+/, "").replace(/\s+/g, "");
    if (!clean) return "";
    return encodeURIComponent(clean).replace(/\./g, "%2E").replace(/[%]/g, "_");
  }

  function normCode(raw) {
    let clean = String(raw || "").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
    if (!clean) return "";
    if (!clean.startsWith("FREQ-")) clean = "FREQ-" + clean;
    return clean;
  }

  function dmThreadId(uidA, uidB) {
    return [String(uidA), String(uidB)].sort().join("__");
  }

  function extractLobbyCode(text) {
    const m = String(text || "").toUpperCase().match(/FREQ-[A-Z0-9]{4,10}/);
    return m ? m[0] : "";
  }

  function formatTrackMeta(meta) {
    if (!meta) return "";
    if (typeof meta === "string") return meta.trim();
    if (typeof meta === "object") {
      if (meta.display && typeof meta.display === "string") return meta.display.trim();
      const title = String(meta.title || meta.name || meta.track || "").trim();
      const artist = String(meta.artist || meta.author || meta.subtitle || "").trim();
      if (title && artist) return `${title} \u2014 ${artist}`;
      return title || artist || "";
    }
    return "";
  }

  function getNowPlayingText() {
    const live = typeof window.freqGetLivePlayback === "function" ? window.freqGetLivePlayback() : null;
    if (live && live.video_id && live.title) {
      return live.artist ? `${live.title} \u2014 ${live.artist}` : live.title;
    }
    const t = document.querySelector("#mini-title, .mini-title, .now-title, .player-title")?.textContent?.trim();
    const a = document.querySelector("#mini-sub, .mini-sub, .now-artist, .player-artist")?.textContent?.trim();
    if (!t || t === "Nothing playing" || t === "Search or pick a song to start listening") return null;
    const cleanSub = (a && a !== "Search or pick a song to start listening") ? a : "";
    return cleanSub ? `${t} \u2014 ${cleanSub}` : t;
  }

  let state = loadState();
  let cloudStatusError = "";
  let warnedPermError = false;
  let lastCapturedTrackMeta = null;

  let socialGraphUnsub = [];
  let perFriendUnsubs = {};
  let lobbyUnsubs = [];
  let activeCloudLobbyCode = "";
  let cloudLobbyMembers = [];
  let cloudLobbyNowPlaying = null;
  let lastBroadcastSig = "";
  let lastBroadcastPos = 0;
  let lastBroadcastMs = 0;

  function getCloud() { return window.FreqCloud || null; }
  function getRtdb() { return window.FreqCloud?.rtdb || null; }
  function getUid() { return window.FreqCloud?.getUser?.()?.uid || ""; }
  function serverTs() {
    return window.firebase?.database?.ServerValue?.TIMESTAMP || Date.now();
  }

  function handleRtdbError(err, context) {
    console.warn(`[FreqFriends] RTDB error (${context}):`, err);
    const code = String(err?.code || err?.message || "");
    if (code.toUpperCase().includes("PERMISSION_DENIED")) {
      cloudStatusError = "Firebase RTDB Rules blocked sync (update Rules on frequency1)";
      if (!warnedPermError) {
        warnedPermError = true;
        showSocialToast({
          title: "FREQ Cloud Rules Update Needed",
          body: "Realtime Database returned PERMISSION_DENIED for social/lobbies. Publish the updated RTDB rules in Firebase Console."
        });
      }
      renderLobbyDock();
      renderCard();
    }
  }

  function showSocialToast({ title, body, actionLabel, onAction }) {
    let wrap = document.getElementById("freq-social-toasts");
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.id = "freq-social-toasts";
      wrap.className = "freq-social-toasts";
      document.body.appendChild(wrap);
    }
    const item = document.createElement("div");
    item.className = "fr-toast";
    item.innerHTML = `
      <div class="fr-toast-main">
        <div class="fr-toast-title">${esc(title || "FREQ Friends")}</div>
        ${body ? `<div class="fr-toast-body">${esc(body)}</div>` : ""}
      </div>
      <div class="fr-toast-Side">
        ${actionLabel ? `<button type="button" class="fr-btn primary fr-toast-act">${esc(actionLabel)}</button>` : ""}
        <button type="button" class="fr-icon-btn fr-toast-close" aria-label="Dismiss">&times;</button>
      </div>
    `;
    wrap.appendChild(item);

    const remove = () => { item.remove(); };
    const timer = setTimeout(remove, 8500);
    item.querySelector(".fr-toast-close")?.addEventListener("click", () => {
      clearTimeout(timer);
      remove();
    });
    item.querySelector(".fr-toast-act")?.addEventListener("click", () => {
      clearTimeout(timer);
      remove();
      if (typeof onAction === "function") onAction();
    });
  }

  function preserveFocusRender(container, renderFn) {
    const active = document.activeElement;
    const isInside = container && active && container.contains(active) && active.id;
    const activeId = isInside ? active.id : null;
    const val = isInside && "value" in active ? active.value : null;
    const selStart = isInside && typeof active.selectionStart === "number" ? active.selectionStart : null;
    const selEnd = isInside && typeof active.selectionEnd === "number" ? active.selectionEnd : null;

    renderFn();

    if (activeId) {
      const next = document.getElementById(activeId);
      if (next) {
        if (val !== null && "value" in next) next.value = val;
        next.focus();
        try {
          if (selStart !== null && selEnd !== null) next.setSelectionRange(selStart, selEnd);
        } catch {}
      }
    }
  }

  function isAlreadyFriend(handle, uid = "") {
    const myUid = getUid();
    if (uid && myUid && uid === myUid) return true;
    if (uid && state.friends.some((f) => f.uid && f.uid === uid)) return true;
    const norm = String(handle || "").trim().toLowerCase();
    if (!norm) return true;
    const me = String(state.handle || "@you").trim().toLowerCase();
    if (norm === me || norm === "@you") return true;
    return state.friends.some((f) => String(f.handle || "").trim().toLowerCase() === norm);
  }

  function syncFriendsAch() {
    window.FreqAchievements?.setMax?.("friendsCount", Array.isArray(state.friends) ? state.friends.length : 0);
  }

  async function publishIdentity() {
    const rtdb = getRtdb();
    const uid = getUid();
    if (!rtdb || !uid) return false;

    const user = getCloud()?.getUser?.();
    if (!state.handle && user?.displayName) {
      const auto = "@" + String(user.displayName).trim().toLowerCase().replace(/[^a-z0-9_.-]/g, "");
      if (auto.length > 1) {
        state.handle = auto;
        saveState(state);
      }
    }

    const hDisplay = normHandle(state.handle);
    const hKey = handleToKey(hDisplay);
    const cKey = normCode(state.inviteCode);

    try {
      if (hKey) {
        const existingSnap = await rtdb.ref(`social/handles/${hKey}`).once("value");
        const owner = existingSnap.val();
        if (owner && owner !== uid) {
          showSocialToast({
            title: "Handle Already Claimed",
            body: `${hDisplay} is already linked to another FREQ Cloud account. Pick a unique @handle.`
          });
          return false;
        }
        if (state.claimedHandleKey && state.claimedHandleKey !== hKey) {
          const oldRef = rtdb.ref(`social/handles/${state.claimedHandleKey}`);
          const oldSnap = await oldRef.once("value");
          if (oldSnap.val() === uid) await oldRef.remove().catch(() => {});
        }
        await rtdb.ref(`social/handles/${hKey}`).set(uid);
        state.claimedHandleKey = hKey;
      }

      if (cKey) {
        if (state.claimedCodeKey && state.claimedCodeKey !== cKey) {
          const oldCodeRef = rtdb.ref(`social/codes/${state.claimedCodeKey}`);
          const oldCodeSnap = await oldCodeRef.once("value");
          if (oldCodeSnap.val() === uid) await oldCodeRef.remove().catch(() => {});
        }
        await rtdb.ref(`social/codes/${cKey}`).set(uid);
        state.claimedCodeKey = cKey;
      }

      await rtdb.ref(`social/users/${uid}`).set({
        uid,
        handle: hDisplay || "@freq_listener",
        inviteCode: cKey,
        updatedAt: serverTs()
      });

      cloudStatusError = "";
      saveState(state);
      return true;
    } catch (err) {
      handleRtdbError(err, "publishIdentity");
      return false;
    }
  }

  async function resolveUserInCloud(handleOrCode) {
    const rtdb = getRtdb();
    if (!rtdb) return null;
    const raw = String(handleOrCode || "").trim();
    if (!raw) return null;

    try {
      let targetUid = "";
      if (raw.toUpperCase().startsWith("FREQ-")) {
        const cKey = normCode(raw);
        const snap = await rtdb.ref(`social/codes/${cKey}`).once("value");
        targetUid = snap.val() || "";
      } else {
        const hKey = handleToKey(raw);
        if (hKey) {
          const snap = await rtdb.ref(`social/handles/${hKey}`).once("value");
          targetUid = snap.val() || "";
        }
      }
      if (!targetUid) return null;
      const profSnap = await rtdb.ref(`social/users/${targetUid}`).once("value");
      const prof = profSnap.val() || {};
      return {
        uid: targetUid,
        handle: normHandle(prof.handle || raw) || "@friend",
        inviteCode: prof.inviteCode || ""
      };
    } catch (err) {
      handleRtdbError(err, "resolveUserInCloud");
      return null;
    }
  }

  async function pushInboxNotification(targetUid, payload) {
    const rtdb = getRtdb();
    const myUid = getUid();
    if (!rtdb || !myUid || !targetUid || targetUid === myUid) return;
    try {
      await rtdb.ref(`social/inbox/${targetUid}`).push({
        ...payload,
        fromUid: myUid,
        fromHandle: normHandle(state.handle) || "@freq_user",
        ts: Date.now()
      });
    } catch (err) {
      handleRtdbError(err, "pushInboxNotification");
    }
  }

  function upsertLocalFriend({ uid, handle, online = false, listening = "" }) {
    const cleanH = normHandle(handle) || "@friend";
    let existing = uid ? state.friends.find((f) => f.uid === uid) : null;
    if (!existing) {
      existing = state.friends.find((f) => String(f.handle || "").toLowerCase() === cleanH.toLowerCase());
    }
    if (existing) {
      const oldId = existing.id;
      if (uid) {
        existing.uid = uid;
        const canonicalId = "u_" + uid;
        if (oldId !== canonicalId) {
          existing.id = canonicalId;
          if (state.messages[oldId] && !state.messages[canonicalId]) {
            state.messages[canonicalId] = state.messages[oldId];
          }
          delete state.messages[oldId];
          if (state.activeFriendId === oldId) state.activeFriendId = canonicalId;
        }
      }
      existing.handle = cleanH;
      if (typeof online === "boolean") existing.online = online;
      if (listening !== undefined) existing.listening = listening;
    } else {
      const id = uid ? "u_" + uid : ("f_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5));
      existing = { id, uid: uid || "", handle: cleanH, online: Boolean(online), listening: listening || "" };
      state.friends.push(existing);
      if (!state.messages[id]) state.messages[id] = [];
      if (!state.activeFriendId) state.activeFriendId = id;
    }
    saveState(state);
    syncFriendsAch();
    return existing;
  }

  async function reconcileUnlinkedFriends() {
    const myUid = getUid();
    const rtdb = getRtdb();
    if (!myUid || !rtdb) return;
    const unlinked = state.friends.filter((f) => f && !f.uid && f.handle);
    for (const f of unlinked) {
      const resolved = await resolveUserInCloud(f.handle);
      if (resolved && resolved.uid && resolved.uid !== myUid) {
        const linked = upsertLocalFriend({ uid: resolved.uid, handle: resolved.handle, online: false });
        const myHandle = normHandle(state.handle) || "@freq_user";
        await rtdb.ref(`social/friends/${myUid}/${resolved.uid}`).set({
          uid: resolved.uid,
          handle: resolved.handle,
          addedAt: Date.now()
        }).catch(() => {});
        await rtdb.ref(`social/friends/${resolved.uid}/${myUid}`).set({
          uid: myUid,
          handle: myHandle,
          addedAt: Date.now()
        }).catch(() => {});
        await pushInboxNotification(resolved.uid, {
          type: "friend_add",
          text: `${myHandle} added you as a friend!`
        });
        attachFriendListeners(linked);
      }
    }
  }

  async function addFriendByHandle(handleOrCode) {
    let val = String(handleOrCode || "").trim();
    if (!val) return false;
    const isCode = val.toUpperCase().startsWith("FREQ-");
    const displayVal = isCode ? normCode(val) : normHandle(val);

    const myUid = getUid();
    const rtdb = getRtdb();

    if (!myUid || !rtdb) {
      showSocialToast({
        title: "Sign In to FREQ Cloud",
        body: "Sign in via the top-right FREQ Cloud button so friend requests and lobbies sync live."
      });
      if (isAlreadyFriend(displayVal)) return false;
      const localF = upsertLocalFriend({ uid: "", handle: displayVal, online: false });
      state.activeFriendId = localF.id;
      saveState(state);
      renderLobbyDock();
      renderCard();
      return true;
    }

    await publishIdentity();
    const resolved = await resolveUserInCloud(displayVal);
    if (!resolved || !resolved.uid) {
      if (!isCode && !isAlreadyFriend(displayVal)) {
        const pendingF = upsertLocalFriend({ uid: "", handle: displayVal, online: false, listening: "Waiting for cloud sync..." });
        state.activeFriendId = pendingF.id;
        renderCard();
      }
      showSocialToast({
        title: `Couldn't find ${displayVal} in Cloud yet`,
        body: "Make sure your friend is on v0.5.75+, signed into FREQ Cloud, and has saved their @handle in Socials."
      });
      return true;
    }

    if (resolved.uid === myUid) {
      showSocialToast({ title: "That's You!", body: "Share your handle or invite code with a friend instead." });
      return false;
    }

    const friendObj = upsertLocalFriend({ uid: resolved.uid, handle: resolved.handle, online: false });
    state.activeFriendId = friendObj.id;
    saveState(state);

    const myHandle = normHandle(state.handle) || "@freq_user";
    try {
      await rtdb.ref(`social/friends/${myUid}/${resolved.uid}`).set({
        uid: resolved.uid,
        handle: resolved.handle,
        addedAt: Date.now()
      });
      await rtdb.ref(`social/friends/${resolved.uid}/${myUid}`).set({
        uid: myUid,
        handle: myHandle,
        addedAt: Date.now()
      });
      await pushInboxNotification(resolved.uid, {
        type: "friend_add",
        text: `${myHandle} added you as a friend!`
      });
      attachFriendListeners(friendObj);
      showSocialToast({
        title: "Friend Linked!",
        body: `Connected with ${resolved.handle} on FREQ Cloud.`
      });
    } catch (err) {
      handleRtdbError(err, "addFriendByHandle");
    }

    renderLobbyDock();
    renderCard();
    return true;
  }

  async function removeFriendById(id) {
    const idx = state.friends.findIndex((f) => f.id === id);
    if (idx < 0) return;
    const removed = state.friends[idx];
    state.friends.splice(idx, 1);
    delete state.messages[id];
    if (state.activeFriendId === id) {
      state.activeFriendId = state.friends[0]?.id || null;
    }
    saveState(state);

    if (removed?.uid) {
      detachFriendListeners(removed.uid);
      const rtdb = getRtdb();
      const myUid = getUid();
      if (rtdb && myUid) {
        rtdb.ref(`social/friends/${myUid}/${removed.uid}`).remove().catch(() => {});
      }
    }
    renderLobbyDock();
    renderCard();
  }

  function detachFriendListeners(friendUid) {
    const list = perFriendUnsubs[friendUid];
    if (Array.isArray(list)) list.forEach((fn) => { try { fn(); } catch {} });
    delete perFriendUnsubs[friendUid];
  }

  function attachFriendListeners(friend) {
    const rtdb = getRtdb();
    const myUid = getUid();
    if (!rtdb || !myUid || !friend?.uid) return;
    if (perFriendUnsubs[friend.uid]) return;

    const fUid = friend.uid;
    const unsubs = [];

    const presRef = rtdb.ref(`presence/${fUid}`);
    const presCb = (snap) => {
      const val = snap.val() || {};
      const target = state.friends.find((x) => x.uid === fUid);
      if (!target) return;
      target.online = Boolean(val.online);
      target.listening = target.online ? formatTrackMeta(val.nowPlaying) : "";
      saveState(state);
      renderLauncherFriendsPill(isLauncherVisible());
      renderCard();
    };
    presRef.on("value", presCb, (err) => handleRtdbError(err, "friendPresence"));
    unsubs.push(() => presRef.off("value", presCb));

    const userRef = rtdb.ref(`social/users/${fUid}`);
    const userCb = (snap) => {
      const val = snap.val();
      const target = state.friends.find((x) => x.uid === fUid);
      if (!target || !val?.handle) return;
      const nh = normHandle(val.handle);
      if (nh && target.handle !== nh) {
        target.handle = nh;
        saveState(state);
        renderCard();
      }
    };
    userRef.on("value", userCb);
    unsubs.push(() => userRef.off("value", userCb));

    const tid = dmThreadId(myUid, fUid);
    const dmRef = rtdb.ref(`social/dms/${tid}/messages`).limitToLast(80);
    const dmCb = (snap) => {
      const raw = snap.val() || {};
      const list = Object.entries(raw)
        .map(([k, v]) => ({
          id: k,
          from: v.senderUid === myUid ? "me" : "them",
          sender: v.senderHandle || "",
          kind: v.kind || "text",
          text: v.text || "",
          lobbyCode: v.lobbyCode || extractLobbyCode(v.text),
          ts: Number(v.ts) || 0
        }))
        .sort((a, b) => a.ts - b.ts);
      const target = state.friends.find((x) => x.uid === fUid);
      if (!target) return;
      state.messages[target.id] = list;
      saveState(state);
      renderCard();
    };
    dmRef.on("value", dmCb, (err) => handleRtdbError(err, "dmStream"));
    unsubs.push(() => dmRef.off("value", dmCb));

    perFriendUnsubs[fUid] = unsubs;
  }

  function stopSocialGraphListeners() {
    socialGraphUnsub.forEach((fn) => { try { fn(); } catch {} });
    socialGraphUnsub = [];
    Object.keys(perFriendUnsubs).forEach(detachFriendListeners);
  }

  function startSocialGraphListeners() {
    stopSocialGraphListeners();
    const rtdb = getRtdb();
    const myUid = getUid();
    if (!rtdb || !myUid) return;

    const friendsRef = rtdb.ref(`social/friends/${myUid}`);
    const friendsCb = (snap) => {
      const map = snap.val() || {};
      let changed = false;
      for (const [fUid, meta] of Object.entries(map)) {
        if (!fUid || fUid === myUid) continue;
        const fObj = upsertLocalFriend({
          uid: fUid,
          handle: meta?.handle || "@friend"
        });
        attachFriendListeners(fObj);
        changed = true;
      }
      if (changed) {
        renderLauncherFriendsPill(isLauncherVisible());
        renderCard();
      }
    };
    friendsRef.on("value", friendsCb, (err) => handleRtdbError(err, "friendsGraph"));
    socialGraphUnsub.push(() => friendsRef.off("value", friendsCb));

    state.friends.filter((f) => f?.uid).forEach(attachFriendListeners);

    const inboxRef = rtdb.ref(`social/inbox/${myUid}`);
    const inboxCb = (snap) => {
      const n = snap.val();
      const key = snap.key;
      if (key) rtdb.ref(`social/inbox/${myUid}/${key}`).remove().catch(() => {});
      if (!n) return;
      const ageMs = Date.now() - (Number(n.ts) || Date.now());
      if (ageMs > 86400000) return;

      const sender = normHandle(n.fromHandle) || "@friend";
      if (n.type === "friend_add") {
        if (!state.enabled) {
          state.enabled = true;
          saveState(state);
        }
        const fObj = upsertLocalFriend({ uid: n.fromUid, handle: sender });
        attachFriendListeners(fObj);
        renderCard();
        showSocialToast({
          title: "New FREQ Friend!",
          body: `${sender} added you as a friend.`,
          actionLabel: "Chat",
          onAction: () => {
            state.activeFriendId = fObj.id;
            saveState(state);
            document.querySelector('[data-view="socials"], #nav-socials')?.click?.();
            renderCard();
          }
        });
      } else if (n.type === "lobby_invite" && n.lobbyCode) {
        showSocialToast({
          title: `Lobby Invite from ${sender}`,
          body: `Join Listening Lobby ${n.lobbyCode}`,
          actionLabel: "Join Lobby",
          onAction: () => joinLobbyByCode(n.lobbyCode)
        });
      } else if (n.type === "dm") {
        const fObj = n.fromUid ? state.friends.find((x) => x.uid === n.fromUid) : null;
        const cardVisible = !!document.getElementById("freq-friends-card");
        const alreadyViewing = cardVisible && fObj && state.activeFriendId === fObj.id && !document.hidden;
        if (!alreadyViewing) {
          showSocialToast({
            title: `Message from ${sender}`,
            body: String(n.text || "").slice(0, 120),
            actionLabel: "Reply",
            onAction: () => {
              if (fObj) state.activeFriendId = fObj.id;
              saveState(state);
              document.querySelector('[data-view="socials"], #nav-socials')?.click?.();
              renderCard();
            }
          });
        }
      }
    };
    inboxRef.on("child_added", inboxCb, (err) => handleRtdbError(err, "inbox"));
    socialGraphUnsub.push(() => inboxRef.off("child_added", inboxCb));
  }

  // ===== Live Cloud Lobby + Zero-Click Audio Sync =====
  function disconnectCloudLobby(removeMemberNode = true) {
    const rtdb = getRtdb();
    const myUid = getUid();
    const prevCode = activeCloudLobbyCode;
    lobbyUnsubs.forEach((fn) => { try { fn(); } catch {} });
    lobbyUnsubs = [];
    activeCloudLobbyCode = "";
    cloudLobbyMembers = [];
    cloudLobbyNowPlaying = null;
    lastBroadcastSig = "";
    lastBroadcastPos = 0;
    lastBroadcastMs = 0;

    if (removeMemberNode && rtdb && myUid && prevCode) {
      rtdb.ref(`lobbies/${prevCode}/members/${myUid}`).remove().catch(() => {});
    }
  }

  function broadcastHostNowPlaying(force = false) {
    const rtdb = getRtdb();
    const myUid = getUid();
    if (!rtdb || !myUid || !state.enabled || !state.lobbyCode || state.lobbyRole !== "host") return;
    const code = normCode(state.lobbyCode);
    if (!code) return;

    const live = typeof window.freqGetLivePlayback === "function" ? window.freqGetLivePlayback() : null;
    const mergedMeta = live && live.video_id
      ? live
      : (lastCapturedTrackMeta || null);

    const domText = getNowPlayingText() || "";
    const metaText = formatTrackMeta(mergedMeta);
    const display = domText || metaText || "";

    const vid = mergedMeta?.video_id || "";
    const playing = mergedMeta ? Boolean(mergedMeta.playing) : Boolean(display);
    const posSec = Math.max(0, Math.floor(Number(mergedMeta?.position_sec) || 0));
    const now = Date.now();

    const sig = `${vid}|${playing ? 1 : 0}|${display}`;
    const expectedElapsed = (lastBroadcastMs > 0 && playing) ? ((now - lastBroadcastMs) / 1000) : 0;
    const scrubbed = Math.abs(posSec - (lastBroadcastPos + expectedElapsed)) > 3.5;
    const heartbeatDue = playing && (now - lastBroadcastMs) > 10000;

    if (!force && sig === lastBroadcastSig && !scrubbed && !heartbeatDue) return;

    lastBroadcastSig = sig;
    lastBroadcastPos = posSec;
    lastBroadcastMs = now;

    rtdb.ref(`lobbies/${code}/nowPlaying`).set({
      display: display || "Nothing playing yet",
      trackMeta: mergedMeta || null,
      hostUid: myUid,
      hostHandle: normHandle(state.handle) || "@host",
      hostTsMs: now,
      updatedAt: serverTs()
    }).catch((err) => handleRtdbError(err, "broadcastNowPlaying"));
  }

  async function syncGuestToHostAudio(npObj, force = false) {
    if (!npObj) return;
    if (typeof window.freqPlayLobbyTrack === "function" && npObj.trackMeta?.video_id) {
      const ok = await window.freqPlayLobbyTrack(npObj, { force });
      if (ok) return;
    }
    if (!force) return;
    // Fallback search only if user explicitly clicked Re-Sync and no video_id was available
    const query = (npObj.display && npObj.display !== "Nothing playing yet")
      ? npObj.display.replace(/\s+\u2014\s+/g, " ")
      : formatTrackMeta(npObj.trackMeta).replace(/\s+\u2014\s+/g, " ");
    if (!query) return;
    const searchInp = document.querySelector('#search-input, input[placeholder*="Search songs"]');
    if (searchInp) {
      searchInp.value = query;
      searchInp.dispatchEvent(new Event("input", { bubbles: true }));
      searchInp.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true }));
      searchInp.focus();
    }
  }

  function connectCloudLobby() {
    const rtdb = getRtdb();
    const myUid = getUid();
    const code = normCode(state.lobbyCode);
    if (!state.enabled || !code) {
      disconnectCloudLobby(true);
      return;
    }
    if (!rtdb || !myUid) {
      disconnectCloudLobby(false);
      return;
    }
    if (activeCloudLobbyCode === code && lobbyUnsubs.length > 0) {
      const myRole = state.lobbyRole === "host" ? "Host" : "Synced";
      rtdb.ref(`lobbies/${code}/members/${myUid}`).update({
        uid: myUid,
        handle: normHandle(state.handle) || "@you",
        role: myRole,
        updatedAt: serverTs()
      }).catch(() => {});
      return;
    }

    disconnectCloudLobby(true);
    activeCloudLobbyCode = code;

    const myHandle = normHandle(state.handle) || "@you";
    const memberRef = rtdb.ref(`lobbies/${code}/members/${myUid}`);

    const connRef = rtdb.ref(".info/connected");
    const connCb = (snap) => {
      if (snap.val() !== true) return;
      memberRef.onDisconnect().remove();
      memberRef.set({
        uid: myUid,
        handle: normHandle(state.handle) || "@you",
        role: state.lobbyRole === "host" ? "Host" : "Synced",
        updatedAt: serverTs()
      }).catch((err) => handleRtdbError(err, "lobbyMemberJoin"));
    };
    connRef.on("value", connCb);
    lobbyUnsubs.push(() => connRef.off("value", connCb));

    if (state.lobbyRole === "host") {
      rtdb.ref(`lobbies/${code}/meta`).update({
        code,
        hostUid: myUid,
        hostHandle: myHandle,
        updatedAt: serverTs()
      }).catch((err) => handleRtdbError(err, "lobbyMeta"));
      broadcastHostNowPlaying(true);
    }

    const membersRef = rtdb.ref(`lobbies/${code}/members`);
    const membersCb = (snap) => {
      const raw = snap.val() || {};
      cloudLobbyMembers = Object.values(raw)
        .filter((m) => m && m.uid)
        .sort((a, b) => (a.role === "Host" ? -1 : b.role === "Host" ? 1 : 0));
      renderLobbyDock();
    };
    membersRef.on("value", membersCb, (err) => handleRtdbError(err, "lobbyMembers"));
    lobbyUnsubs.push(() => membersRef.off("value", membersCb));

    const msgRef = rtdb.ref(`lobbies/${code}/messages`).limitToLast(100);
    const msgCb = (snap) => {
      const raw = snap.val() || {};
      state.lobbyMessages = Object.entries(raw)
        .map(([k, m]) => ({
          id: k,
          from: m.senderUid === myUid ? "me" : "them",
          sender: m.senderHandle || "@listener",
          kind: m.kind || "text",
          text: m.text || "",
          ts: Number(m.ts) || 0
        }))
        .sort((a, b) => a.ts - b.ts);
      saveState(state);
      renderLobbyDock();
    };
    msgRef.on("value", msgCb, (err) => handleRtdbError(err, "lobbyMessages"));
    lobbyUnsubs.push(() => msgRef.off("value", msgCb));

    const npRef = rtdb.ref(`lobbies/${code}/nowPlaying`);
    const npCb = (snap) => {
      cloudLobbyNowPlaying = snap.val() || null;
      renderLobbyDock();
      if (state.lobbyRole !== "host" && state.lobbyAutoSync !== false && cloudLobbyNowPlaying) {
        syncGuestToHostAudio(cloudLobbyNowPlaying, false);
      }
    };
    npRef.on("value", npCb, (err) => handleRtdbError(err, "lobbyNowPlaying"));
    lobbyUnsubs.push(() => npRef.off("value", npCb));
  }

  function joinLobbyByCode(rawCode) {
    const code = normCode(rawCode);
    if (!code) return;
    state.enabled = true;
    state.lobbyCode = code;
    state.lobbyRole = "guest";
    state.lobbyCollapsed = false;
    state.lobbyMessages = [];
    saveState(state);
    window.FreqAchievements?.bump?.("lobbiesJoined");
    connectCloudLobby();
    renderCard();
  }

  function hostNewLobby() {
    state.enabled = true;
    state.lobbyCode = genCode();
    state.lobbyRole = "host";
    state.lobbyCollapsed = false;
    state.lobbyMessages = [];
    saveState(state);
    window.FreqAchievements?.bump?.("lobbiesHosted");
    connectCloudLobby();
    renderCard();
  }

  function leaveCurrentLobby() {
    disconnectCloudLobby(true);
    state.lobbyCode = "";
    state.lobbyMessages = [];
    state.lobbyCollapsed = false;
    saveState(state);
    renderLobbyDock();
    renderCard();
  }

  function hookFreqCloudPlayback() {
    const fc = getCloud();
    if (!fc || fc.__friendsPlaybackHooked) return;
    fc.__friendsPlaybackHooked = true;
    if (typeof fc.updateNowPlayingPresence === "function") {
      const orig = fc.updateNowPlayingPresence.bind(fc);
      fc.updateNowPlayingPresence = (trackMeta) => {
        if (trackMeta && typeof trackMeta === "object") lastCapturedTrackMeta = { ...(lastCapturedTrackMeta || {}), ...trackMeta };
        else if (typeof trackMeta === "string") lastCapturedTrackMeta = { display: trackMeta };
        else if (!trackMeta) lastCapturedTrackMeta = null;
        const r = orig(trackMeta);
        broadcastHostNowPlaying(true);
        return r;
      };
    }
    if (typeof fc.syncHandoff === "function") {
      const origHo = fc.syncHandoff.bind(fc);
      fc.syncHandoff = (handoff, immediate) => {
        if (handoff && typeof handoff === "object") {
          lastCapturedTrackMeta = { ...(lastCapturedTrackMeta || {}), ...handoff };
          broadcastHostNowPlaying(true);
        }
        return origHo(handoff, immediate);
      };
    }
  }

  function closeHandleMenu() {
    document.getElementById("fr-handle-menu")?.remove();
  }

  function openHandleMenu(e, handle) {
    e.preventDefault();
    closeHandleMenu();
    const norm = String(handle || "").trim();
    if (!norm) return;
    const canAdd = !isAlreadyFriend(norm);

    const menu = document.createElement("div");
    menu.id = "fr-handle-menu";
    menu.className = "fr-context-menu";
    menu.style.left = Math.min(e.clientX, window.innerWidth - 190) + "px";
    menu.style.top = Math.min(e.clientY, window.innerHeight - 130) + "px";
    menu.innerHTML = `
      <div class="fr-ctx-head">${esc(norm)}</div>
      ${canAdd ? `<button type="button" class="fr-ctx-item" data-act="add">+ Add Friend</button>` : `<div class="fr-ctx-muted">Already in Friends / You</div>`}
      <button type="button" class="fr-ctx-item" data-act="copy">Copy @handle</button>
    `;
    document.body.appendChild(menu);

    menu.querySelector('[data-act="add"]')?.addEventListener("click", () => {
      addFriendByHandle(norm);
      closeHandleMenu();
    });
    menu.querySelector('[data-act="copy"]')?.addEventListener("click", () => {
      navigator.clipboard?.writeText(norm).catch(() => {});
      closeHandleMenu();
    });
    setTimeout(() => {
      document.addEventListener("click", closeHandleMenu, { once: true });
      document.addEventListener("contextmenu", closeHandleMenu, { once: true });
    }, 0);
  }

  function isLauncherVisible() {
    const el = document.getElementById("launcher-screen");
    if (!el || el.classList.contains("hidden")) return false;
    const cs = getComputedStyle(el);
    return cs.display !== "none" && cs.visibility !== "hidden" && cs.opacity !== "0";
  }

  function renderLauncherFriendsPill(launcherOpen) {
    let pill = document.getElementById("freq-launcher-friends-pill");
    if (!launcherOpen || !state.enabled) {
      pill?.remove();
      return;
    }
    if (!pill) {
      pill = document.createElement("div");
      pill.id = "freq-launcher-friends-pill";
      pill.className = "freq-launcher-friends-pill";
      document.body.appendChild(pill);
    }
    const friends = Array.isArray(state.friends) ? state.friends : [];
    const total = friends.length;
    const onlineList = friends.filter((f) => f && f.online);
    const listeningList = onlineList.filter((f) => f.listening && String(f.listening).trim());
    const onlineCount = onlineList.length;
    const listeningCount = listeningList.length;

    const label = listeningCount > 0
      ? `${onlineCount}/${total} friends online \u2022 ${listeningCount} listening`
      : `${onlineCount}/${total} friends online`;

    const tip = onlineList.length
      ? onlineList.map((f) => f.listening ? `${f.handle}: ${f.listening}` : `${f.handle} (Online)`).join("\n")
      : (total > 0 ? "No friends online right now" : "No friends added yet");

    pill.title = tip;
    pill.innerHTML = `
      <span class="fr-launcher-dot ${onlineCount > 0 ? "is-online" : ""}"></span>
      <span class="fr-launcher-text">${esc(label)}</span>
    `;
  }

  function renderLobbyDock() {
    let dock = document.getElementById("freq-lobby-dock");
    const launcherOpen = isLauncherVisible();
    renderLauncherFriendsPill(launcherOpen);
    if (launcherOpen || !state.enabled || !state.lobbyCode) {
      dock?.remove();
      return;
    }

    if (!dock) {
      dock = document.createElement("aside");
      dock.id = "freq-lobby-dock";
      dock.className = "freq-lobby-dock";
      document.body.appendChild(dock);
    }

    preserveFocusRender(dock, () => {
      const myUid = getUid();
      const signedIn = Boolean(myUid);
      const meLabel = normHandle(state.handle) || "@you";
      const roleTag = state.lobbyRole === "host" ? "Host" : "Synced";

      const members = (signedIn && cloudLobbyMembers.length > 0)
        ? cloudLobbyMembers.map((m) => ({
            uid: m.uid,
            handle: normHandle(m.handle) || "@listener",
            role: m.role || "Synced",
            self: m.uid === myUid
          }))
        : [{ uid: myUid, handle: meLabel, role: roleTag, self: true }];

      const memberCount = members.length;
      const hostPaused = state.lobbyRole !== "host" && cloudLobbyNowPlaying?.trackMeta && cloudLobbyNowPlaying.trackMeta.playing === false;
      const rawNp = state.lobbyRole === "host"
        ? (getNowPlayingText() || cloudLobbyNowPlaying?.display || "Nothing playing yet")
        : (cloudLobbyNowPlaying?.display || getNowPlayingText() || "Nothing playing yet");
      const np = (hostPaused && rawNp !== "Nothing playing yet") ? `${rawNp} (Paused)` : rawNp;

      const statusSub = cloudStatusError
        ? `${roleTag} \u2022 ${cloudStatusError}`
        : signedIn
          ? `${roleTag} \u2022 Cloud Live \u2022 ${memberCount} listening`
          : `${roleTag} \u2022 Sign in to FREQ Cloud to sync`;

      if (state.lobbyCollapsed) {
        dock.classList.add("is-collapsed");
        dock.innerHTML = `
          <button type="button" id="fr-dock-expand" class="fr-dock-pill" title="Expand Listening Lobby">
            <span class="fr-live-dot"></span>
            <span class="fr-pill-code">Lobby ${esc(state.lobbyCode)}</span>
            <span class="fr-pill-meta">&bull; ${memberCount} listening</span>
            <span class="fr-pill-chev">&#9650;</span>
          </button>
        `;
        document.getElementById("fr-dock-expand")?.addEventListener("click", () => {
          state.lobbyCollapsed = false;
          saveState(state);
          renderLobbyDock();
        });
        return;
      }

      dock.classList.remove("is-collapsed");
      const msgs = Array.isArray(state.lobbyMessages) ? state.lobbyMessages : [];
      const msgHtml = msgs.length
        ? msgs.map((m) => `
            <div class="fr-dock-msg ${m.from === "me" ? "me" : ""}">
              <div class="fr-dock-msg-meta">
                <strong class="fr-handle-target" data-fr-handle="${esc(m.sender || meLabel)}" title="Right-click for options">${esc(m.sender || meLabel)}</strong>
                ${m.kind === "track" ? `<span class="fr-tag">Track</span>` : ""}
              </div>
              <div>${esc(m.text)}</div>
            </div>
          `).join("")
        : `<div class="fr-empty">Lobby is live. Share code <code>${esc(state.lobbyCode)}</code> with friends or drop a message below.</div>`;

      const isGuest = state.lobbyRole !== "host";
      const autoOn = state.lobbyAutoSync !== false;

      dock.innerHTML = `
        <div class="fr-dock-head">
          <div class="fr-dock-title">
            <span class="fr-live-dot"></span>
            <div>
              <div class="fr-dock-name">Listening Lobby <code>${esc(state.lobbyCode)}</code></div>
              <div class="fr-dock-sub">${esc(statusSub)}</div>
            </div>
          </div>
          <div class="fr-dock-controls">
            <button type="button" id="fr-dock-copy" class="fr-icon-btn" title="Copy Lobby Code">Copy</button>
            <button type="button" id="fr-dock-collapse" class="fr-icon-btn" title="Collapse Lobby">&mdash;</button>
            <button type="button" id="fr-dock-leave" class="fr-icon-btn danger" title="Leave Lobby">&times;</button>
          </div>
        </div>

        <div class="fr-dock-np">
          <div class="fr-dock-np-row">
            <div style="min-width:0;flex:1;">
              <span class="fr-dock-np-label">NOW SPINNING</span>
              <div id="fr-dock-np-text" class="fr-dock-np-text">${esc(np)}</div>
            </div>
            ${isGuest ? `
              <div class="fr-guest-sync-btns">
                <button type="button" id="fr-dock-autosync" class="fr-btn fr-tune-btn ${autoOn ? "primary" : ""}" title="Toggle automatic host audio sync">${autoOn ? "Auto: ON" : "Auto: OFF"}</button>
                <button type="button" id="fr-dock-tune-in" class="fr-btn fr-tune-btn" title="Force re-sync to host timestamp">Re-Sync</button>
              </div>
            ` : ""}
          </div>
        </div>

        <div class="fr-dock-members">
          ${members.map((m) => {
            const showAdd = !m.self && !isAlreadyFriend(m.handle, m.uid);
            return `
              <span class="fr-member-chip" data-fr-handle="${esc(m.handle)}" title="Right-click for options">
                <span class="fr-dot online"></span>
                <span>${esc(m.handle)} (${esc(m.role)})</span>
                ${showAdd ? `<button type="button" class="fr-add-mini" data-fr-quick-add="${esc(m.handle)}" title="Add ${esc(m.handle)} as friend"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="23" y1="11" x2="17" y2="11"/></svg></button>` : ""}
              </span>
            `;
          }).join("")}
        </div>

        <div id="fr-dock-messages" class="fr-dock-messages">${msgHtml}</div>

        <div class="fr-dock-footer">
          <button type="button" id="fr-dock-share-np" class="fr-btn" title="Share currently playing track to lobby">Share Track</button>
          <input id="fr-dock-input" class="fr-input" type="text" placeholder="Message lobby..." />
          <button type="button" id="fr-dock-send" class="fr-btn primary">Send</button>
        </div>
      `;

      const msgBox = document.getElementById("fr-dock-messages");
      if (msgBox) msgBox.scrollTop = msgBox.scrollHeight;

      document.getElementById("fr-dock-copy")?.addEventListener("click", () => {
        navigator.clipboard?.writeText(state.lobbyCode).catch(() => {});
      });

      document.getElementById("fr-dock-collapse")?.addEventListener("click", () => {
        state.lobbyCollapsed = true;
        saveState(state);
        renderLobbyDock();
      });

      document.getElementById("fr-dock-leave")?.addEventListener("click", () => {
        leaveCurrentLobby();
      });

      document.getElementById("fr-dock-autosync")?.addEventListener("click", () => {
        state.lobbyAutoSync = state.lobbyAutoSync === false ? true : false;
        saveState(state);
        if (state.lobbyAutoSync && cloudLobbyNowPlaying) {
          syncGuestToHostAudio(cloudLobbyNowPlaying, true);
        }
        renderLobbyDock();
      });

      document.getElementById("fr-dock-tune-in")?.addEventListener("click", () => {
        syncGuestToHostAudio(cloudLobbyNowPlaying || { display: rawNp }, true);
      });

      const pushLobbyMsg = (kind, text) => {
        const clean = String(text || "").trim();
        if (!clean) return;
        const rtdb = getRtdb();
        const uid = getUid();
        const code = normCode(state.lobbyCode);
        const sender = normHandle(state.handle) || "@you";

        if (rtdb && uid && code) {
          rtdb.ref(`lobbies/${code}/messages`).push({
            senderUid: uid,
            senderHandle: sender,
            kind,
            text: clean,
            ts: serverTs()
          }).catch((err) => handleRtdbError(err, "sendLobbyMessage"));
        } else {
          if (!Array.isArray(state.lobbyMessages)) state.lobbyMessages = [];
          state.lobbyMessages.push({ from: "me", sender, kind, text: clean, ts: Date.now() });
          saveState(state);
          renderLobbyDock();
        }
        window.FreqAchievements?.bump?.("socialMessages");
        if (kind === "track") window.FreqAchievements?.bump?.("tracksShared");
      };

      document.getElementById("fr-dock-share-np")?.addEventListener("click", () => {
        const cur = getNowPlayingText();
        pushLobbyMsg("track", cur ? `Spinning: ${cur}` : "Nothing playing yet.");
      });

      const sendLobbyInput = () => {
        const inp = document.getElementById("fr-dock-input");
        if (inp && inp.value.trim()) {
          const v = inp.value;
          inp.value = "";
          pushLobbyMsg("text", v);
          inp.focus();
        }
      };

      document.getElementById("fr-dock-send")?.addEventListener("click", sendLobbyInput);
      document.getElementById("fr-dock-input")?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          sendLobbyInput();
        }
      });
    });
  }

  function ensureCardMounted() {
    const main = document.getElementById("main-view");
    if (!main) return null;
    const isSocials = !!main.querySelector(".dc-connect-panel, .dc-account-bar, .socials-grid, .socials-field");
    if (!isSocials) {
      document.getElementById("freq-friends-card")?.remove();
      return null;
    }
    let card = document.getElementById("freq-friends-card");
    if (!card) {
      card = document.createElement("section");
      card.id = "freq-friends-card";
      card.className = "panel-box freq-friends-card";
      const grid = main.querySelector(".socials-grid");
      if (grid && grid.parentNode) {
        grid.parentNode.insertBefore(card, grid);
      } else {
        main.appendChild(card);
      }
    }
    return card;
  }

  function renderCard() {
    renderLobbyDock();
    const card = ensureCardMounted();
    if (!card) return;

    preserveFocusRender(card, () => {
      if (!state.enabled) {
        card.innerHTML = `
          <div class="fr-invite-hero">
            <div class="fr-hero-badge" aria-hidden="true">
              <svg viewBox="0 0 64 64" width="44" height="44" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
                <path d="M26 15V7l11-2v8" />
                <circle cx="23.5" cy="15.5" r="2.5" fill="currentColor" stroke="none" />
                <circle cx="34.5" cy="13.5" r="2.5" fill="currentColor" stroke="none" />
                <path d="M46 17v-6l5-1.2" />
                <circle cx="44" cy="17.5" r="2" fill="currentColor" stroke="none" />
                <circle cx="15" cy="31" r="4.5" />
                <path d="M7.5 47c0-4.6 3.4-8 7.5-8 2.1 0 4 .9 5.3 2.3" />
                <circle cx="49" cy="31" r="4.5" />
                <path d="M56.5 47c0-4.6-3.4-8-7.5-8-2.1 0-4 .9-5.3 2.3" />
                <circle cx="32" cy="27.5" r="5.5" />
                <path d="M21.5 50c0-6 4.7-10.5 10.5-10.5S42.5 44 42.5 50" />
              </svg>
            </div>
            <div class="fr-hero-copy">
              <h3>Listen Together with FREQ Friends</h3>
              <p class="fr-sub">Add friends by <code>@handle</code>, see what they're spinning live, quick-share tracks, and sync up in shared listening lobbies.</p>
              <div class="fr-hero-pills">
                <span>Live Listening Status</span>
                <span>Synced Lobbies</span>
                <span>Quick Track Share</span>
                <span>Lightweight Chat</span>
              </div>
            </div>
            <button type="button" id="fr-btn-enable" class="fr-btn primary fr-hero-cta">Enable Friends</button>
          </div>
        `;
        document.getElementById("fr-btn-enable")?.addEventListener("click", async () => {
          state.enabled = true;
          saveState(state);
          await publishIdentity();
          startSocialGraphListeners();
          connectCloudLobby();
          renderCard();
        });
        return;
      }

      const signedIn = Boolean(getUid());
      const cloudBadge = cloudStatusError
        ? `<span class="fr-cloud-warn">&bull; ${esc(cloudStatusError)}</span>`
        : signedIn
          ? `<span class="fr-cloud-ok">&bull; Cloud Live</span>`
          : `<span class="fr-cloud-warn">&bull; Sign in to FREQ Cloud (top-right) to sync</span>`;

      const activeFriend = state.friends.find((f) => f.id === state.activeFriendId) || state.friends[0] || null;
      if (activeFriend && !state.activeFriendId) state.activeFriendId = activeFriend.id;
      const thread = activeFriend ? (state.messages[activeFriend.id] || []) : [];

      const friendRows = state.friends.length
        ? state.friends.map((f) => `
            <div class="fr-friend-row ${activeFriend?.id === f.id ? "active" : ""}" data-fr-id="${esc(f.id)}" data-fr-handle="${esc(f.handle)}" role="button" tabindex="0" title="Click to chat \u00b7 Right-click for options">
              <span class="fr-dot ${f.online ? "online" : ""}"></span>
              <div class="fr-f-meta">
                <div class="fr-f-name">${esc(f.handle)}</div>
                <div class="fr-f-status">${esc(f.listening || (f.online ? "Online" : (f.uid ? "Offline" : "Pending cloud link")))}</div>
              </div>
              <button type="button" class="fr-icon-btn danger fr-rm-friend" data-fr-remove="${esc(f.id)}" title="Remove ${esc(f.handle)}" aria-label="Remove ${esc(f.handle)}">&times;</button>
            </div>
          `).join("")
        : `<div class="fr-empty">No friends added yet. Share your invite code or add a friend's <code>@handle</code>.</div>`;

      const msgRows = thread.length
        ? thread.map((m) => {
            const invCode = m.kind === "lobby" ? (m.lobbyCode || extractLobbyCode(m.text)) : "";
            const showJoinBtn = invCode && normCode(state.lobbyCode) !== normCode(invCode);
            return `
              <div class="fr-msg ${m.from === "me" ? "me" : "them"}">
                <span class="fr-msg-kind">${m.kind === "track" ? "Track" : m.kind === "lobby" ? "Lobby Invite" : ""}</span>
                <div>${esc(m.text)}</div>
                ${showJoinBtn ? `<div style="margin-top:6px;"><button type="button" class="fr-btn primary" data-fr-join-code="${esc(invCode)}">Join ${esc(invCode)}</button></div>` : ""}
              </div>
            `;
          }).join("")
        : `<div class="fr-empty">No messages yet. Quick-share your current track or send a lobby invite.</div>`;

      card.innerHTML = `
        <div class="fr-header">
          <div>
            <h3>FREQ Friends &amp; Listening Lobbies</h3>
            <p class="fr-sub">Handle: <strong>${esc(state.handle || "Not set yet")}</strong> &bull; Invite code: <code>${esc(state.inviteCode)}</code> ${cloudBadge}</p>
          </div>
          <div class="fr-actions">
            <button type="button" id="fr-btn-copy-invite" class="fr-btn">Copy Invite</button>
            <button type="button" id="fr-btn-rotate-invite" class="fr-btn" title="Invalidate old invite code for privacy">Rotate Code</button>
            <button type="button" id="fr-btn-disable" class="fr-btn">Disable</button>
          </div>
        </div>

        <div class="fr-setup-row">
          <input id="fr-handle-input" class="fr-input" type="text" placeholder="Change your @handle anytime" value="${esc(state.handle)}" />
          <button type="button" id="fr-btn-save-handle" class="fr-btn">Save Handle</button>
          <input id="fr-add-input" class="fr-input" type="text" placeholder="Add friend @handle or code" />
          <button type="button" id="fr-btn-add" class="fr-btn primary">+ Add Friend</button>
        </div>

        <div class="fr-lobby-bar">
          <span><strong>Listening Lobby:</strong> ${state.lobbyCode ? `Active (<code>${esc(state.lobbyCode)}</code>)` : "No active lobby"}</span>
          <div class="fr-actions">
            ${state.lobbyCode ? `
              <button type="button" id="fr-btn-open-lobby" class="fr-btn primary">${state.lobbyCollapsed ? "Open Lobby" : "Lobby Open"}</button>
              <button type="button" id="fr-btn-host-lobby" class="fr-btn">New Code</button>
              <button type="button" id="fr-btn-leave-lobby" class="fr-btn">Leave</button>
            ` : `
              <input id="fr-join-code-input" class="fr-input fr-join-input" type="text" placeholder="FREQ-XXXX" maxlength="12" />
              <button type="button" id="fr-btn-join-lobby" class="fr-btn">Join Lobby</button>
              <button type="button" id="fr-btn-host-lobby" class="fr-btn primary">Host Lobby</button>
            `}
          </div>
        </div>

        <div class="fr-grid">
          <div class="fr-list">${friendRows}</div>
          <div class="fr-chat">
            <div class="fr-chat-head">${activeFriend ? `Chat with <strong>${esc(activeFriend.handle)}</strong>` : "Select or add a friend to chat"}</div>
            <div id="fr-dm-scroll" class="fr-messages">${msgRows}</div>
            ${activeFriend ? `
              <div class="fr-chat-actions">
                <button type="button" id="fr-btn-share-track" class="fr-btn">Quick Share Track</button>
                <button type="button" id="fr-btn-send-lobby" class="fr-btn">Invite to Lobby</button>
              </div>
              <div class="fr-chat-input-row">
                <input id="fr-msg-input" class="fr-input" type="text" placeholder="Send a quick message..." />
                <button type="button" id="fr-btn-send-msg" class="fr-btn primary">Send</button>
              </div>
            ` : ""}
          </div>
        </div>
      `;

      const dmScroll = document.getElementById("fr-dm-scroll");
      if (dmScroll) dmScroll.scrollTop = dmScroll.scrollHeight;

      document.getElementById("fr-btn-disable")?.addEventListener("click", () => {
        disconnectCloudLobby(true);
        stopSocialGraphListeners();
        state.enabled = false;
        saveState(state);
        renderCard();
      });

      document.getElementById("fr-btn-copy-invite")?.addEventListener("click", () => {
        const txt = `Join me on FREQ! Add me with code ${state.inviteCode}${state.handle ? ` (${state.handle})` : ""}`;
        navigator.clipboard?.writeText(txt).catch(() => {});
      });

      document.getElementById("fr-btn-rotate-invite")?.addEventListener("click", async () => {
        state.inviteCode = genCode();
        saveState(state);
        await publishIdentity();
        renderCard();
      });

      document.getElementById("fr-btn-save-handle")?.addEventListener("click", async () => {
        const h = normHandle(document.getElementById("fr-handle-input")?.value || "");
        state.handle = h;
        saveState(state);
        const ok = await publishIdentity();
        if (ok && getUid()) {
          showSocialToast({ title: "Handle Saved", body: `Registered ${h || "profile"} on FREQ Cloud.` });
        }
        connectCloudLobby();
        renderCard();
      });

      document.getElementById("fr-btn-add")?.addEventListener("click", async () => {
        const inp = document.getElementById("fr-add-input");
        const val = (inp?.value || "").trim();
        if (!val) return;
        if (inp) inp.value = "";
        await addFriendByHandle(val);
      });

      document.getElementById("fr-add-input")?.addEventListener("keydown", async (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          const inp = e.currentTarget;
          const val = (inp?.value || "").trim();
          if (!val) return;
          inp.value = "";
          await addFriendByHandle(val);
        }
      });

      document.getElementById("fr-btn-open-lobby")?.addEventListener("click", () => {
        state.lobbyCollapsed = false;
        saveState(state);
        connectCloudLobby();
        renderCard();
      });

      document.getElementById("fr-btn-host-lobby")?.addEventListener("click", () => {
        hostNewLobby();
      });

      document.getElementById("fr-btn-join-lobby")?.addEventListener("click", () => {
        const code = document.getElementById("fr-join-code-input")?.value || "";
        joinLobbyByCode(code);
      });

      document.getElementById("fr-join-code-input")?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          joinLobbyByCode(e.currentTarget?.value || "");
        }
      });

      document.getElementById("fr-btn-leave-lobby")?.addEventListener("click", () => {
        leaveCurrentLobby();
      });

      card.querySelectorAll("[data-fr-join-code]").forEach((jBtn) => {
        jBtn.addEventListener("click", () => {
          joinLobbyByCode(jBtn.dataset.frJoinCode);
        });
      });

      card.querySelectorAll("[data-fr-remove]").forEach((rmBtn) => {
        rmBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          removeFriendById(rmBtn.dataset.frRemove);
        });
      });

      card.querySelectorAll("[data-fr-id]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.activeFriendId = btn.dataset.frId;
          saveState(state);
          renderCard();
        });
      });

      const pushMsg = async (kind, text, extra = {}) => {
        const clean = String(text || "").trim();
        if (!activeFriend || !clean) return;

        const rtdb = getRtdb();
        const myUid = getUid();

        if (rtdb && myUid && !activeFriend.uid) {
          await reconcileUnlinkedFriends();
        }

        const refreshedFriend = state.friends.find((f) => f.id === state.activeFriendId) || activeFriend;
        if (rtdb && myUid && refreshedFriend.uid) {
          const tid = dmThreadId(myUid, refreshedFriend.uid);
          const sender = normHandle(state.handle) || "@you";
          try {
            await rtdb.ref(`social/dms/${tid}/messages`).push({
              senderUid: myUid,
              senderHandle: sender,
              kind,
              text: clean,
              lobbyCode: extra.lobbyCode || null,
              ts: serverTs()
            });
            await pushInboxNotification(refreshedFriend.uid, {
              type: kind === "lobby" ? "lobby_invite" : "dm",
              lobbyCode: extra.lobbyCode || null,
              text: clean
            });
          } catch (err) {
            handleRtdbError(err, "sendDm");
          }
        } else {
          if (!state.messages[refreshedFriend.id]) state.messages[refreshedFriend.id] = [];
          state.messages[refreshedFriend.id].push({
            from: "me",
            kind,
            text: clean,
            lobbyCode: extra.lobbyCode || "",
            ts: Date.now()
          });
          saveState(state);
          showSocialToast({
            title: `${refreshedFriend.handle} isn't cloud-linked yet`,
            body: "Message saved locally. Once both of you are signed into FREQ Cloud on v0.5.75+, re-add or refresh to chat live."
          });
          renderCard();
        }

        window.FreqAchievements?.bump?.("socialMessages");
        if (kind === "track") window.FreqAchievements?.bump?.("tracksShared");
      };

      document.getElementById("fr-btn-share-track")?.addEventListener("click", () => {
        const np = getNowPlayingText();
        pushMsg("track", np ? `Check out: ${np}` : "Sharing my current track (nothing playing yet).");
      });

      document.getElementById("fr-btn-send-lobby")?.addEventListener("click", () => {
        if (!state.lobbyCode) {
          hostNewLobby();
        } else {
          connectCloudLobby();
        }
        pushMsg("lobby", `Join my Listening Lobby: ${state.lobbyCode}`, { lobbyCode: state.lobbyCode });
      });

      const sendFriendMsg = () => {
        const inp = document.getElementById("fr-msg-input");
        if (inp && inp.value.trim()) {
          const v = inp.value;
          inp.value = "";
          pushMsg("text", v);
          inp.focus();
        }
      };

      document.getElementById("fr-btn-send-msg")?.addEventListener("click", sendFriendMsg);
      document.getElementById("fr-msg-input")?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          sendFriendMsg();
        }
      });
    });
  }

  function injectCompactLobbyCss() {
    if (document.getElementById("freq-compact-lobby-css")) return;
    const st = document.createElement("style");
    st.id = "freq-compact-lobby-css";
    st.textContent = `
      #freq-friends-card { margin-bottom: 18px; }
      #freq-friends-card .fr-lobby-bar {
        max-width: 560px;
        padding: 9px 13px !important;
        border-radius: 11px !important;
        gap: 10px !important;
        margin: 10px 0 12px !important;
        display: inline-flex !important;
        flex-wrap: wrap;
        align-items: center;
      }
      #freq-friends-card .fr-join-input { width: 112px !important; height: 30px !important; font-size: 12px !important; }
      .fr-cloud-ok { color: #34d399; font-weight: 600; margin-left: 4px; }
      .fr-cloud-warn { color: #fbbf24; font-weight: 600; margin-left: 4px; }
      .fr-dock-np-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .fr-guest-sync-btns { display: flex; align-items: center; gap: 5px; flex-shrink: 0; }
      .fr-tune-btn { padding: 4px 8px !important; font-size: 11px !important; white-space: nowrap; }
      .freq-social-toasts {
        position: fixed;
        top: 58px;
        right: 18px;
        z-index: 99999;
        display: flex;
        flex-direction: column;
        gap: 10px;
        max-width: 340px;
        pointer-events: none;
      }
      .fr-toast {
        pointer-events: auto;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 11px 14px;
        border-radius: 12px;
        background: rgba(18, 14, 28, 0.96);
        border: 1px solid rgba(217, 70, 239, 0.45);
        box-shadow: 0 12px 30px rgba(0, 0, 0, 0.45);
        color: #f8fafc;
        font-size: 12.5px;
      }
      .fr-toast-title { font-weight: 700; margin-bottom: 2px; }
      .fr-toast-body { opacity: 0.85; line-height: 1.35; word-break: break-word; }
      .fr-toast-Side { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
    `;
    document.head.appendChild(st);
  }

  async function onCloudAuthChanged(user) {
    hookFreqCloudPlayback();
    if (!user) {
      disconnectCloudLobby(false);
      stopSocialGraphListeners();
      renderLobbyDock();
      renderCard();
      return;
    }
    await publishIdentity();
    startSocialGraphListeners();
    await reconcileUnlinkedFriends();
    if (state.enabled && state.lobbyCode) {
      connectCloudLobby();
    }
    renderLobbyDock();
    renderCard();
  }

  function init() {
    injectCompactLobbyCss();
    syncFriendsAch();
    hookFreqCloudPlayback();

    window.addEventListener("freq:cloud-auth", (e) => {
      onCloudAuthChanged(e.detail?.user || null);
    });
    if (getCloud()?.getUser?.()) {
      onCloudAuthChanged(getCloud().getUser());
    }

    document.addEventListener("contextmenu", (e) => {
      const target = e.target?.closest?.("[data-fr-handle]");
      if (target?.dataset?.frHandle) {
        openHandleMenu(e, target.dataset.frHandle);
      }
    });
    document.addEventListener("click", (e) => {
      const quickAdd = e.target?.closest?.("[data-fr-quick-add]");
      if (quickAdd?.dataset?.frQuickAdd) {
        e.stopPropagation();
        addFriendByHandle(quickAdd.dataset.frQuickAdd);
      }
    });

    const main = document.getElementById("main-view");
    if (main) {
      const obs = new MutationObserver(() => {
        const isSocials = !!main.querySelector(".dc-connect-panel, .dc-account-bar, .socials-grid, .socials-field");
        const hasCard = !!document.getElementById("freq-friends-card");
        if (isSocials && !hasCard) {
          renderCard();
        } else if (!isSocials && hasCard) {
          document.getElementById("freq-friends-card")?.remove();
        }
      });
      obs.observe(main, { childList: true });
    }
    renderCard();

    let _lastLauncherState = isLauncherVisible();
    const launcherEl = document.getElementById("launcher-screen");
    if (launcherEl) {
      const lObs = new MutationObserver(() => {
        const nowLauncher = isLauncherVisible();
        if (nowLauncher !== _lastLauncherState) {
          _lastLauncherState = nowLauncher;
          renderLobbyDock();
        } else if (nowLauncher && state.enabled) {
          renderLauncherFriendsPill(true);
        }
      });
      lObs.observe(launcherEl, { attributes: true, attributeFilter: ["class", "style"] });
    }

    // Runs every 2s even when window is minimized/backgrounded so host sync stays tight
    setInterval(() => {
      if (!state.enabled || !state.lobbyCode) return;
      if (state.lobbyRole === "host") {
        broadcastHostNowPlaying(false);
        if (!document.hidden) {
          const npEl = document.getElementById("fr-dock-np-text");
          if (npEl) npEl.textContent = getNowPlayingText() || "Nothing playing yet";
        }
      }
    }, 2000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();