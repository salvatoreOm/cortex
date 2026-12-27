const state = {
  apiKey: localStorage.getItem("cortex_api_key"),
  email: localStorage.getItem("cortex_email"),
  documents: [],
  sessions: [],
  currentSessionId: null,
};

const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function request(path, options = {}) {
  const headers = { ...options.headers };
  if (state.apiKey) headers["X-API-Key"] = state.apiKey;

  const response = await fetch(path, { ...options, headers });
  if (response.status === 401) {
    logout("Invalid API key. Please sign in again.");
    throw new Error("Invalid API key.");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const detail = body.detail;
    throw new Error(typeof detail === "string" ? detail : `Request failed (${response.status})`);
  }
  return response;
}

async function apiFetch(path, options) {
  const response = await request(path, options);
  return response.status === 204 ? null : response.json();
}

function showError(error) {
  $("app-error").textContent = error.message;
}

function showAuthScreen(errorMessage) {
  $("app-screen").classList.add("hidden");
  $("auth-screen").classList.remove("hidden");
  $("auth-error").textContent = errorMessage || "";
}

function showAppScreen() {
  $("auth-screen").classList.add("hidden");
  $("app-screen").classList.remove("hidden");
  $("user-email").textContent = state.email || "";
  Promise.all([loadDocuments(), loadSessions()]).catch(showError);
}

function logout(message) {
  localStorage.removeItem("cortex_api_key");
  localStorage.removeItem("cortex_email");
  state.apiKey = null;
  state.email = null;
  state.currentSessionId = null;
  clearTimeout(pollTimer);
  state.sessions = [];
  state.documents = [];
  $("chat-empty").classList.remove("hidden");
  $("chat-view").classList.add("hidden");
  for (const id of ["document-list", "session-list", "messages", "upload-status", "app-error"]) {
    $(id).replaceChildren();
  }
  for (const form of document.forms) form.reset();
  showAuthScreen(message);
}

$("signup-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("signup-email").value.trim();
  try {
    const user = await apiFetch("/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    state.apiKey = user.api_key;
    state.email = user.email;
    localStorage.setItem("cortex_api_key", state.apiKey);
    localStorage.setItem("cortex_email", state.email);
    showAppScreen();
  } catch (err) {
    $("auth-error").textContent = err.message;
  }
});

$("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const key = $("existing-key").value.trim();
  state.apiKey = key;
  try {
    await apiFetch("/documents");
    $("existing-key").value = "";
    state.email = "";
    localStorage.setItem("cortex_api_key", key);
    localStorage.setItem("cortex_email", "");
    showAppScreen();
  } catch (err) {
    state.apiKey = null;
    $("auth-error").textContent = err.message;
  }
});

$("logout-btn").addEventListener("click", () => logout());

$("copy-key").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  try {
    await navigator.clipboard.writeText(state.apiKey);
    button.textContent = "Copied";
    setTimeout(() => { button.textContent = "Copy API key"; }, 1500);
  } catch {
    showError(new Error("Allow clipboard access to copy your API key."));
  }
});

let pollTimer;

function renderDocuments() {
  const listEl = $("document-list");
  listEl.innerHTML = "";
  for (const doc of state.documents) {
    const item = el("li", "list-item");
    const title = el("span", "doc-title", doc.title);
    title.title = doc.title;
    item.appendChild(title);

    const right = el("span", "doc-actions");
    right.appendChild(el("span", `badge badge-${doc.status}`, doc.status));

    const del = el("button", "delete-btn", "×");
    del.title = "Delete document";
    del.addEventListener("click", async (e) => {
      e.stopPropagation();
      if (!confirm(`Delete "${doc.title}"?`)) return;
      try {
        await apiFetch(`/documents/${doc.id}`, { method: "DELETE" });
        await loadDocuments();
      } catch (err) {
        showError(err);
      }
    });
    right.appendChild(del);
    item.appendChild(right);
    listEl.appendChild(item);
  }

  const stillWorking = state.documents.some(
    (d) => d.status === "pending" || d.status === "processing"
  );
  clearTimeout(pollTimer);
  if (stillWorking) {
    pollTimer = setTimeout(() => loadDocuments().catch(showError), 2000);
  }
}

async function loadDocuments() {
  const key = state.apiKey;
  const documents = await apiFetch("/documents");
  if (key !== state.apiKey) return;
  state.documents = documents;
  renderDocuments();
}

$("upload-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fileInput = $("file-input");
  const file = fileInput.files[0];
  if (!file) return;

  const statusEl = $("upload-status");
  statusEl.textContent = `Uploading ${file.name}...`;

  const formData = new FormData();
  formData.append("file", file);

  try {
    await apiFetch("/documents/upload", { method: "POST", body: formData });
    statusEl.textContent = "";
    fileInput.value = "";
    await loadDocuments();
  } catch (err) {
    statusEl.textContent = err.message;
  }
});

function renderSessions() {
  const listEl = $("session-list");
  listEl.innerHTML = "";
  for (const session of state.sessions) {
    const item = el(
      "li",
      "list-item" + (session.id === state.currentSessionId ? " active" : ""),
      session.title || "Untitled chat"
    );
    item.addEventListener("click", () => selectSession(session.id).catch(showError));
    listEl.appendChild(item);
  }
}

async function loadSessions() {
  const key = state.apiKey;
  const sessions = await apiFetch("/chat/sessions");
  if (key !== state.apiKey) return;
  state.sessions = sessions;
  renderSessions();
}

$("new-chat-btn").addEventListener("click", async () => {
  const title = prompt("Name this chat (optional)");
  if (title === null) return;
  try {
    const session = await apiFetch("/chat/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: title.trim() || null }),
    });
    state.sessions.unshift(session);
    await selectSession(session.id);
  } catch (err) {
    showError(err);
  }
});

async function selectSession(sessionId) {
  state.currentSessionId = sessionId;
  renderSessions();
  $("chat-empty").classList.add("hidden");
  $("chat-view").classList.remove("hidden");
  $("messages").replaceChildren();
  await loadMessages(sessionId);
}

function citationChips(citations) {
  if (!citations || citations.length === 0) return null;
  const wrap = el("div", "citations");
  const seen = new Set();
  for (const c of citations) {
    if (seen.has(c.document_id)) continue;
    seen.add(c.document_id);
    wrap.appendChild(el("span", "citation-chip", c.document_title));
  }
  return wrap;
}

function appendMessage(role, content) {
  const bubble = el("div", `message ${role}`);
  const textNode = el("span", null, content);
  bubble.appendChild(textNode);
  $("messages").appendChild(bubble);
  $("messages").scrollTop = $("messages").scrollHeight;
  return { bubble, textNode };
}

async function loadMessages(sessionId) {
  const messages = await apiFetch(`/chat/sessions/${sessionId}/messages`);
  if (sessionId !== state.currentSessionId) return;
  for (const m of messages) {
    const { bubble } = appendMessage(m.role, m.content);
    const chips = citationChips(m.citations);
    if (chips) bubble.appendChild(chips);
  }
}

$("message-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = $("message-input");
  const content = input.value.trim();
  if (!content || !state.currentSessionId) return;
  input.value = "";
  input.disabled = true;

  appendMessage("user", content);
  const { bubble, textNode } = appendMessage("assistant", "");

  try {
    await streamChat(state.currentSessionId, content, {
      onToken: (delta) => {
        textNode.textContent += delta;
        $("messages").scrollTop = $("messages").scrollHeight;
      },
      onDone: (payload) => {
        const chips = citationChips(payload.citations);
        if (chips) bubble.appendChild(chips);
      },
      onError: (detail) => {
        textNode.textContent = `Error: ${detail}`;
      },
    });
  } catch (err) {
    textNode.textContent = `Error: ${err.message}`;
  } finally {
    input.disabled = false;
    input.focus();
  }
});

// EventSource cannot send a POST body or an API key header.
async function streamChat(sessionId, content, { onToken, onDone, onError }) {
  const resp = await request(`/chat/sessions/${sessionId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content }),
  });

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sepIndex;
    while ((sepIndex = buffer.indexOf("\n\n")) !== -1) {
      const rawEvent = buffer.slice(0, sepIndex);
      buffer = buffer.slice(sepIndex + 2);

      const eventMatch = rawEvent.match(/^event: (.+)$/m);
      const dataMatch = rawEvent.match(/^data: (.+)$/m);
      if (!dataMatch) continue;

      const eventType = eventMatch ? eventMatch[1] : "message";
      const payload = JSON.parse(dataMatch[1]);

      if (eventType === "token") onToken(payload.delta);
      else if (eventType === "done") return onDone(payload);
      else if (eventType === "error") return onError(payload.detail);
    }
  }
  onError("The connection closed before the answer was complete.");
}

if (state.apiKey) {
  showAppScreen();
} else {
  showAuthScreen();
}
