import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const config = window.TRIV_SUPABASE_CONFIG;
const authView = document.getElementById("auth-view");
const portalView = document.getElementById("portal-view");
const authNotice = document.getElementById("auth-notice");
const portalNotice = document.getElementById("portal-notice");
const projectList = document.getElementById("project-list");
const messageList = document.getElementById("message-list");
const progressSteps = document.getElementById("progress-steps");
const progressSummary = document.getElementById("progress-summary");
const progressWalker = document.getElementById("progress-walker");
const completionNote = document.getElementById("completion-note");
const statusOptions = ["Consultation", "Design", "Approval", "Procurement", "Execution", "Completed"];
let supabase;
let currentUser;
let currentProfile;
let projects = [];
let selectedProjectId;

document.getElementById("year").textContent = String(new Date().getFullYear());

function showNotice(element, message) {
  element.textContent = message;
}

function showAuth() {
  authView.hidden = false;
  portalView.hidden = true;
}

function showPortal() {
  authView.hidden = true;
  portalView.hidden = false;
}

function formatDate(value) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));
}

function makeStatusSelect(project) {
  const wrapper = document.createElement("div");
  wrapper.className = "project-status-control";
  const label = document.createElement("label");
  label.textContent = "Update status";
  const select = document.createElement("select");
  select.setAttribute("aria-label", `Update status for ${project.title}`);
  statusOptions.forEach((status) => {
    const option = new Option(status, status, false, status === project.status);
    select.add(option);
  });
  select.addEventListener("change", async () => {
    const { error } = await supabase
      .from("projects")
      .update({ status: select.value })
      .eq("id", project.id);
    if (error) {
      showNotice(portalNotice, `Could not update the project status: ${error.message}`);
      select.value = project.status;
      return;
    }
    showNotice(portalNotice, "Project status updated.");
    await refreshPortal();
  });
  label.append(select);
  wrapper.append(label);
  return wrapper;
}

function renderProgress(status) {
  const foundIndex = statusOptions.indexOf(status);
  const currentIndex = foundIndex >= 0 ? foundIndex : 0;
  progressSteps.replaceChildren();
  statusOptions.forEach((stage, index) => {
    const step = document.createElement("li");
    step.className = "progress-step";
    if (index < currentIndex) step.classList.add("is-complete");
    if (index === currentIndex) {
      step.classList.add("is-current");
      step.setAttribute("aria-current", "step");
    }

    const marker = document.createElement("span");
    marker.className = "progress-marker";
    marker.setAttribute("aria-hidden", "true");
    marker.textContent = String(index + 1);

    const label = document.createElement("span");
    label.className = "progress-label";
    label.textContent = stage;
    step.append(marker, label);
    progressSteps.append(step);
  });

  progressWalker.style.left = `${((currentIndex + 0.5) / statusOptions.length) * 100}%`;
  progressWalker.classList.toggle("is-celebrating", status === "Completed");
  completionNote.hidden = status !== "Completed";
  progressSummary.textContent = `Stage ${currentIndex + 1} of ${statusOptions.length}`;
}

function renderProjects() {
  projectList.replaceChildren();
  document.getElementById("project-count").textContent = String(projects.length);
  document.getElementById("projects-empty").hidden = projects.length > 0;

  projects.forEach((project) => {
    const item = document.createElement("article");
    item.className = `project-item${project.id === selectedProjectId ? " selected" : ""}`;
    const openButton = document.createElement("button");
    openButton.className = "project-open";
    openButton.type = "button";
    openButton.setAttribute("aria-label", `Open ${project.title}`);

    const title = document.createElement("span");
    title.className = "project-name";
    title.textContent = project.title;
    const subtitle = document.createElement("span");
    subtitle.className = "project-subtitle";
    subtitle.textContent = project.location || "Interior design project";
    openButton.append(title, subtitle);

    if (currentProfile.role === "staff") {
      const customer = document.createElement("span");
      customer.className = "project-customer";
      customer.textContent = project.customer_email || "Customer";
      openButton.append(customer);
    }

    const badge = document.createElement("span");
    badge.className = "status-badge";
    badge.textContent = project.status;
    openButton.append(badge);
    openButton.addEventListener("click", () => selectProject(project.id));
    item.append(openButton);
    if (currentProfile.role === "staff") item.append(makeStatusSelect(project));
    projectList.append(item);
  });
}

function renderMessages(messages) {
  messageList.replaceChildren();
  if (!messages.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "No messages yet. Send us a question to start the conversation.";
    messageList.append(empty);
    return;
  }

  messages.forEach((message) => {
    const entry = document.createElement("article");
    entry.className = `message${message.author_id === currentUser.id ? " mine" : ""}`;
    const meta = document.createElement("div");
    meta.className = "message-meta";
    const author = document.createElement("span");
    author.textContent = message.author_id === currentUser.id
      ? "You"
      : currentProfile.role === "staff" ? "Customer" : "Triv Interiors";
    const date = document.createElement("time");
    date.dateTime = message.created_at;
    date.textContent = formatDate(message.created_at);
    meta.append(author, date);
    const body = document.createElement("p");
    body.className = "message-body";
    body.textContent = message.body;
    entry.append(meta, body);
    messageList.append(entry);
  });
  messageList.scrollTop = messageList.scrollHeight;
}

async function selectProject(projectId) {
  selectedProjectId = projectId;
  const project = projects.find((item) => item.id === projectId);
  if (!project) return;

  renderProjects();
  document.getElementById("thread-empty").hidden = true;
  document.getElementById("thread-view").hidden = false;
  document.getElementById("thread-project-title").textContent = project.title;
  document.getElementById("thread-location").textContent = project.location || "Project updates";
  document.getElementById("thread-status").textContent = project.status;
  renderProgress(project.status);
  const statusUpdate = document.getElementById("status-update");
  statusUpdate.textContent = project.status_note || `Current stage: ${project.status}.`;

  const { data: messages, error } = await supabase
    .from("case_messages")
    .select("id, author_id, body, created_at")
    .eq("project_id", project.id)
    .order("created_at", { ascending: true });
  if (error) {
    showNotice(portalNotice, `Could not load this conversation: ${error.message}`);
    return;
  }
  renderMessages(messages);
}

async function loadCustomers() {
  const { data: customers, error } = await supabase
    .from("profiles")
    .select("id, email, full_name")
    .eq("role", "customer")
    .order("email");
  if (error) {
    showNotice(portalNotice, `Could not load customers: ${error.message}`);
    return;
  }
  const select = document.getElementById("customer-select");
  select.replaceChildren(new Option("Choose a customer", ""));
  customers.forEach((customer) => {
    const label = customer.full_name
      ? `${customer.full_name} (${customer.email})`
      : customer.email;
    select.add(new Option(label, customer.id));
  });
}

async function refreshPortal() {
  showNotice(portalNotice, "");
  let query = supabase
    .from("projects")
    .select("id, customer_id, title, location, status, status_note, updated_at");
  if (currentProfile.role === "staff") {
    query = supabase
      .from("projects")
      .select("id, customer_id, title, location, status, status_note, updated_at, profiles!projects_customer_id_fkey(email, full_name)");
  }
  const { data, error } = await query.order("updated_at", { ascending: false });
  if (error) {
    showNotice(portalNotice, `Could not load projects: ${error.message}`);
    return;
  }
  projects = data.map((project) => ({
    ...project,
    customer_email: project.profiles ? project.profiles.email : ""
  }));
  if (!projects.some((project) => project.id === selectedProjectId)) {
    selectedProjectId = projects.length ? projects[0].id : undefined;
  }
  renderProjects();
  if (selectedProjectId) {
    await selectProject(selectedProjectId);
  } else {
    document.getElementById("thread-view").hidden = true;
    document.getElementById("thread-empty").hidden = false;
  }
}

async function openPortal(user) {
  currentUser = user;
  showNotice(authNotice, "");
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, email, full_name, role")
    .eq("id", user.id)
    .single();
  if (error) {
    showAuth();
    showNotice(authNotice, `Could not load your account: ${error.message}`);
    return;
  }
  currentProfile = profile;
  document.getElementById("account-label").textContent = profile.role === "staff"
    ? "Staff workspace"
    : "Client portal";
  document.getElementById("welcome-title").textContent = profile.full_name
    ? `Welcome, ${profile.full_name}`
    : "Your projects";
  document.getElementById("admin-create").hidden = profile.role !== "staff";
  showPortal();
  if (profile.role === "staff") await loadCustomers();
  await refreshPortal();
}

document.getElementById("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  showNotice(authNotice, "");
  const email = document.getElementById("login-email").value.trim();
  const password = document.getElementById("login-password").value;
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    showNotice(authNotice, `Could not sign in: ${error.message}`);
    return;
  }
  await openPortal(data.user);
});

document.getElementById("password-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  showNotice(authNotice, "");
  const password = document.getElementById("new-password").value;
  const { data, error } = await supabase.auth.updateUser({ password });
  if (error) {
    showNotice(authNotice, `Could not set your password: ${error.message}`);
    return;
  }
  window.history.replaceState(null, "", window.location.pathname);
  document.getElementById("password-form").hidden = true;
  document.getElementById("login-form").hidden = false;
  showNotice(authNotice, "Password saved. You can now sign in.");
  await openPortal(data.user);
});

document.getElementById("reset-password").addEventListener("click", async () => {
  const email = document.getElementById("login-email").value.trim();
  if (!email) {
    showNotice(authNotice, "Enter your email address first, then choose Forgot your password.");
    return;
  }
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: window.location.href.split("#")[0]
  });
  showNotice(authNotice, error
    ? `Could not send a reset email: ${error.message}`
    : "If that account exists, a password reset email has been sent.");
});

document.getElementById("invite-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  showNotice(portalNotice, "");
  const form = event.currentTarget;
  const email = document.getElementById("invite-email").value.trim();
  const fullName = document.getElementById("invite-name").value.trim();
  const submitButton = form.querySelector('button[type="submit"]');
  submitButton.disabled = true;

  let result;
  try {
    result = await supabase.functions.invoke("invite-customer", {
      body: { email, fullName }
    });
  } catch (error) {
    submitButton.disabled = false;
    const detail = error instanceof Error ? error.message : "Unexpected request error.";
    showNotice(portalNotice, `Could not send the invitation: ${detail}`);
    return;
  }
  submitButton.disabled = false;

  if (result.error) {
    showNotice(portalNotice, `Could not send the invitation: ${result.error.message}`);
    return;
  }
  if (!result.data || result.data.success !== true) {
    const detail = result.data && typeof result.data.error === "string"
      ? result.data.error
      : "The invitation service returned an unexpected response.";
    showNotice(portalNotice, `Could not send the invitation: ${detail}`);
    return;
  }

  form.reset();
  showNotice(portalNotice, `Invitation sent to ${email}.`);
  await loadCustomers();
});

document.getElementById("project-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  showNotice(portalNotice, "");
  const customerId = document.getElementById("customer-select").value;
  const title = document.getElementById("project-title").value.trim();
  const location = document.getElementById("project-location").value.trim();
  const { error } = await supabase.from("projects").insert({
    customer_id: customerId,
    title,
    location: location || null
  });
  if (error) {
    showNotice(portalNotice, `Could not create the project: ${error.message}`);
    return;
  }
  event.currentTarget.reset();
  showNotice(portalNotice, "Project created.");
  await refreshPortal();
});

document.getElementById("message-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!selectedProjectId) return;
  showNotice(portalNotice, "");
  const input = document.getElementById("message-input");
  const body = input.value.trim();
  if (!body) return;
  const { error } = await supabase.from("case_messages").insert({
    project_id: selectedProjectId,
    author_id: currentUser.id,
    body
  });
  if (error) {
    showNotice(portalNotice, `Could not send your message: ${error.message}`);
    return;
  }
  input.value = "";
  await selectProject(selectedProjectId);
});

document.getElementById("refresh-button").addEventListener("click", refreshPortal);
document.getElementById("signout-button").addEventListener("click", async () => {
  const { error } = await supabase.auth.signOut();
  if (error) showNotice(portalNotice, `Could not sign out: ${error.message}`);
  else {
    currentUser = undefined;
    currentProfile = undefined;
    selectedProjectId = undefined;
    showAuth();
  }
});

async function initialize() {
  if (!config || !config.url || !config.publishableKey) {
    showAuth();
    showNotice(authNotice, "The client portal is not connected yet. Add the Supabase project URL and publishable key in assets/portal-config.js.");
    return;
  }
  supabase = createClient(config.url, config.publishableKey);
  const isPasswordSetup = /type=(invite|recovery)/.test(window.location.hash);
  if (isPasswordSetup) {
    document.getElementById("login-form").hidden = true;
    document.getElementById("password-form").hidden = false;
    document.getElementById("reset-password").hidden = true;
  }
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    showAuth();
    showNotice(authNotice, `Could not check your session: ${error.message}`);
    return;
  }
  if (data.session && !isPasswordSetup) {
    await openPortal(data.session.user);
  } else {
    showAuth();
  }
}

initialize();
