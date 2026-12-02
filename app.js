
const SUPABASE_URL = "https://dwqwneqjijrdgfvasfea.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImR3cXduZXFqaWpyZGdmdmFzZmVhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYyMjcwNzgsImV4cCI6MjExMTgwMzA3OH0.Nu7PgA6_yOwHKvUXSa587UJB6y1raqYcXFE3xKA78Kw";

const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let currentUser = null;
let currentProfile = null;
let selectedJob = null;
let isSignup = false;

const $ = id => document.getElementById(id);

function safe(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;",
    '"': "&quot;", "'": "&#39;"
  })[char]);
}

function showMessage(id, message) {
  $(id).textContent = message;
}

function openAuth(signup = false) {
  isSignup = signup;
  $("authTitle").textContent = signup ? "Create your account" : "Welcome back";
  $("authDescription").textContent = signup
    ? "Join Albertros and discover opportunities."
    : "Sign in to your Albertros account.";
  $("fullName").classList.toggle("hidden", !signup);
  $("fullName").required = signup;
  $("authSubmit").textContent = signup ? "Create account" : "Sign in";
  $("switchAuth").classList.remove("hidden");
  $("switchAuth").innerHTML = signup
    ? 'Already registered? <button id="switchButton">Sign in</button>'
    : 'New here? <button id="switchButton">Create an account</button>';
  $("authModal").classList.remove("hidden");
  showMessage("authMessage", "");
  $("switchButton").onclick = () => openAuth(!isSignup);
}

function closeAuth() {
  $("authModal").classList.add("hidden");
}

$("authButton").onclick = () => openAuth(false);
$("closeModal").onclick = closeAuth;
$("logoutButton").onclick = async () => {
  await db.auth.signOut();
  location.reload();
};

$("employerButton").onclick = () => {
  if (!currentUser) {
    openAuth(false);
    showMessage("authMessage", "Sign in first. Employer accounts require approval.");
    return;
  }
  if (currentProfile?.role !== "employer") {
    alert("Employer access is currently restricted to approved employer accounts. Please contact Albertros to request approval.");
    return;
  }
  $("dashboard").classList.remove("hidden");
  $("dashboard").scrollIntoView({ behavior: "smooth" });
};

async function loadProfile() {
  const { data, error } = await db
    .from("profiles")
    .select("*")
    .eq("id", currentUser.id)
    .single();

  if (error) {
    console.error("Profile error:", error.message);
    currentProfile = null;
    return;
  }
  currentProfile = data;
}

async function updateAccountUI() {
  $("authButton").classList.toggle("hidden", !!currentUser);
  $("logoutButton").classList.toggle("hidden", !currentUser);

  if (!currentUser) {
    $("dashboard").classList.add("hidden");
    return;
  }

  await loadProfile();

  if (!currentProfile) return;

  $("dashboard").classList.remove("hidden");
  $("welcomeText").textContent =
    "Welcome, " + (currentProfile.full_name || currentUser.email);

  const isEmployer = currentProfile.role === "employer";
  $("employerPanel").classList.toggle("hidden", !isEmployer);
  $("jobseekerPanel").classList.toggle("hidden", isEmployer);

  if (isEmployer) {
    loadEmployerApplications();
  } else {
    loadMyApplications();
  }
}

async function loadJobs() {
  const search = $("searchInput").value.trim();
  const location = $("locationInput").value.trim();

  let query = db.from("jobs")
    .select("*")
    .eq("status", "active")
    .order("created_at", { ascending: false });

  if (search) {
    query = query.or(
      `title.ilike.%${search}%,company.ilike.%${search}%,description.ilike.%${search}%`
    );
  }

  if (location) {
    query = query.ilike("location", `%${location}%`);
  }

  const { data, error } = await query;

  if (error) {
    $("jobList").textContent = "Unable to load jobs. Please try again.";
    console.error(error.message);
    return;
  }

  if (!data.length) {
    $("jobList").innerHTML = "<p>No jobs found yet. Check again soon.</p>";
    return;
  }

  $("jobList").innerHTML = data.map(job => `
    <article class="job-card">
      <h3>${safe(job.title)}</h3>
      <strong>${safe(job.company)}</strong>
      <div class="job-meta">
        ${safe(job.location)} · ${safe(job.employment_type)}
      </div>
      <p>${safe((job.description || "").slice(0, 150))}</p>
      <button class="button primary" data-apply="${safe(job.id)}">
        Apply now
      </button>
    </article>
  `).join("");

  document.querySelectorAll("[data-apply]").forEach(button => {
    button.onclick = () => openApplication(button.dataset.apply, data);
  });
}

function openApplication(jobId, jobs) {
  selectedJob = jobs.find(job => job.id === jobId);

  if (!currentUser) {
    openAuth(false);
    showMessage("authMessage", "Sign in or create an account before applying.");
    return;
  }

  if (currentProfile?.role === "employer") {
    alert("Employer accounts cannot apply for jobs.");
    return;
  }

  $("applyJobTitle").textContent =
    selectedJob.title + " at " + selectedJob.company;
  $("applyModal").classList.remove("hidden");
  showMessage("applyMessage", "");
}

$("closeApply").onclick = () => {
  $("applyModal").classList.add("hidden");
};

$("authForm").onsubmit = async event => {
  event.preventDefault();
  showMessage("authMessage", "Please wait...");

  const email = $("authEmail").value.trim();
  const password = $("authPassword").value;
  let result;

  if (isSignup) {
    result = await db.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: $("fullName").value.trim() }
      }
    });
  } else {
    result = await db.auth.signInWithPassword({ email, password });
  }

  if (result.error) {
    showMessage("authMessage", result.error.message);
    return;
  }

  if (isSignup && !result.data.session) {
    showMessage("authMessage", "Account created. Check your email to confirm your account, then sign in.");
    return;
  }

  closeAuth();
  currentUser = result.data.user;
  await updateAccountUI();
  await loadJobs();
};

$("jobForm").onsubmit = async event => {
  event.preventDefault();

  if (currentProfile?.role !== "employer") {
    alert("Only approved employers can post jobs.");
    return;
  }

  const job = {
    employer_id: currentUser.id,
    title: $("jobTitle").value.trim(),
    company: $("companyName").value.trim(),
    location: $("jobLocation").value.trim(),
    employment_type: $("employmentType").value,
    description: $("jobDescription").value.trim(),
    status: "active"
  };

  const { error } = await db.from("jobs").insert(job);

  if (error) {
    alert("Could not publish job: " + error.message);
    return;
  }

  alert("Your job has been published!");
  $("jobForm").reset();
  await loadJobs();
};

$("applyForm").onsubmit = async event => {
  event.preventDefault();

  if (!currentUser || !selectedJob) return;

  const application = {
    job_id: selectedJob.id,
    applicant_id: currentUser.id,
    message: $("applicationMessage").value.trim()
  };

  const { error } = await db.from("applications").insert(application);

  if (error) {
    showMessage("applyMessage",
      error.code === "23505"
        ? "You have already applied for this job."
        : "Application failed: " + error.message
    );
    return;
  }

  showMessage("applyMessage", "Application submitted successfully!");
  $("applicationMessage").value = "";
  setTimeout(() => {
    $("applyModal").classList.add("hidden");
    loadMyApplications();
  }, 1200);
};

async function loadMyApplications() {
  const { data, error } = await db
    .from("applications")
    .select("id, status, created_at, jobs(title, company, location)")
    .eq("applicant_id", currentUser.id)
    .order("created_at", { ascending: false });

  if (error) {
    $("myApplications").textContent = "Could not load applications.";
    return;
  }

  $("myApplications").innerHTML = data.length
    ? data.map(app => `
      <div class="application-card">
        <strong>${safe(app.jobs?.title || "Job")}</strong>
        <p>${safe(app.jobs?.company || "")} · ${safe(app.jobs?.location || "")}</p>
        <p>Status: ${safe(app.status)}</p>
      </div>
    `).join("")
    : "<p>You haven't applied for any jobs yet.</p>";
}

async function loadEmployerApplications() {
  const { data, error } = await db
    .from("applications")
    .select("id, status, message, created_at, jobs!inner(title, employer_id), profiles!applications_applicant_id_fkey(full_name)")
    .eq("jobs.employer_id", currentUser.id)
    .order("created_at", { ascending: false });

  if (error) {
    console.error(error.message);
    $("receivedApplications").textContent =
      "Could not load applications. Please check the database permissions.";
    return;
  }

  $("receivedApplications").innerHTML = data.length
    ? data.map(app => `
      <div class="application-card">
        <strong>${safe(app.profiles?.full_name || "Applicant")}</strong>
        <p>Job: ${safe(app.jobs?.title || "")}</p>
        <p>${safe(app.message || "No introduction provided.")}</p>
        <p>Current status: ${safe(app.status)}</p>
        <select data-status="${safe(app.id)}">
          <option value="submitted" ${app.status === "submitted" ? "selected" : ""}>Submitted</option>
          <option value="reviewing" ${app.status === "reviewing" ? "selected" : ""}>Reviewing</option>
          <option value="accepted" ${app.status === "accepted" ? "selected" : ""}>Accepted</option>
          <option value="rejected" ${app.status === "rejected" ? "selected" : ""}>Rejected</option>
        </select>
      </div>
    `).join("")
    : "<p>No applications received yet.</p>";

  document.querySelectorAll("[data-status]").forEach(select => {
    select.onchange = async () => {
      const { error } = await db
        .from("applications")
        .update({ status: select.value })
        .eq("id", select.dataset.status);

      if (error) alert("Could not update application status.");
      else alert("Application status updated.");
    };
  });
}

$("searchButton").onclick = loadJobs;
$("searchInput").addEventListener("keydown", event => {
  if (event.key === "Enter") loadJobs();
});
$("locationInput").addEventListener("keydown", event => {
  if (event.key === "Enter") loadJobs();
});

async function startApp() {
  const { data } = await db.auth.getSession();
  currentUser = data.session?.user || null;

  await updateAccountUI();
  await loadJobs();

  db.auth.onAuthStateChange((_event, session) => {
    currentUser = session?.user || null;
    setTimeout(async () => {
      await updateAccountUI();
      await loadJobs();
    }, 0);
  });
}

startApp();
