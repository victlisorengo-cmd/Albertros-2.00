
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

function safeApplicationUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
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
  $("dashboard").classList.remove("hidden");
  $("dashboard").scrollIntoView({ behavior: "smooth" });
};

async function loadNotifications() {
  if (!currentUser) return;
  const result = await db.from('notifications').select('id,type,title,message,is_read,created_at').eq('user_id', currentUser.id).order('created_at', {ascending:false}).limit(30);
  if (result.error) { $('notificationList').textContent = 'Notifications are temporarily unavailable.'; return; }
  const data = result.data || [];
  const unread = data.filter(n => !n.is_read).length;
  $('unreadCount').textContent = unread ? '(' + unread + ' unread)' : '(all caught up)';
  $('notificationList').innerHTML = data.length ? data.map(n => '<article class="application-card"><strong>' + safe(n.title) + '</strong><p>' + safe(n.message) + '</p><small>' + new Date(n.created_at).toLocaleString() + '</small>' + (n.is_read ? '' : '<button class="button outline" data-notification-read="' + safe(n.id) + '">Mark as read</button>') + '</article>').join('') : '<p>No notifications yet.</p>';
  document.querySelectorAll('[data-notification-read]').forEach(button => { button.onclick = async () => { const r = await db.from('notifications').update({is_read:true}).eq('id',button.dataset.notificationRead).eq('user_id',currentUser.id); if (r.error) alert('Could not update notification.'); else loadNotifications(); }; });
}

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
  if (currentProfile.account_status === "suspended") { $("dashboard").classList.add("hidden"); alert("This Albertros account is suspended. Please contact support."); return; }
  await loadNotifications();

  $("dashboard").classList.remove("hidden");
  $("welcomeText").textContent =
    "Welcome, " + (currentProfile.full_name || currentUser.email);

  const isEmployer = currentProfile.role === "employer";
  const isAdmin = currentProfile.role === "admin";
  $("employerPanel").classList.toggle("hidden", !isEmployer);
  $("jobseekerPanel").classList.toggle("hidden", isEmployer || isAdmin);
  $("jobSubmissionPanel").classList.toggle("hidden", isAdmin);
  $("adminPanel").classList.toggle("hidden", !isAdmin);

  if (isAdmin) {
    loadAdminSubmissions();
  } else {
    loadMyJobSubmissions();
    if (isEmployer) loadEmployerApplications();
    else loadMyApplications();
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
      ${safeApplicationUrl(job.application_url)
        ? `<a class="button primary" href="${safe(safeApplicationUrl(job.application_url))}" target="_blank" rel="noopener noreferrer">Apply on company website</a>`
        : `<button class="button outline" disabled type="button">Application link unavailable</button>`}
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
  $("applicantEmail").value = currentUser.email || "";
  $("applicantPhone").value = "";
  $("applyModal").classList.remove("hidden");
  showMessage("applyMessage", "");
}

$("closeApply").onclick = () => {
  $("applyModal").classList.add("hidden");
};

$("authForm").onsubmit = async event => {
  event.preventDefault();

  const submitButton = $("authSubmit");
  submitButton.disabled = true;
  submitButton.textContent = isSignup ? "Creating account..." : "Signing in...";
  showMessage("authMessage", "Please wait...");

  const email = $("authEmail").value.trim().toLowerCase();
  const password = $("authPassword").value;
  let result;

  try {
    if (isSignup) {
      const fullName = $("fullName").value.trim();
      if (fullName.length < 2) {
        showMessage("authMessage", "Please enter your full name (at least 2 characters).");
        return;
      }

      result = await db.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName },
          emailRedirectTo: "https://albertros-2-00.onrender.com/"
        }
      });

      if (result.error) {
        showMessage("authMessage", result.error.message);
        return;
      }

      // Supabase deliberately returns an obfuscated user for an existing
      // account in some confirmation configurations. Do not tell users
      // that a duplicate account was successfully created.
      if (result.data.user && Array.isArray(result.data.user.identities) &&
          result.data.user.identities.length === 0) {
        showMessage("authMessage", "We couldn't create a new account with this email. It may already be registered. Please sign in, or try another email address.");
        return;
      }

      if (!result.data.user) {
        showMessage("authMessage", "We couldn't confirm the account request. Please try again in a moment.");
        return;
      }

      if (!result.data.session) {
        showMessage("authMessage", "Your account has been created. Check your inbox (and spam folder) for the confirmation email. Confirm your email, then return here and sign in. If no email arrives, wait a minute before trying again.");
        return;
      }
    } else {
      result = await db.auth.signInWithPassword({ email, password });
      if (result.error) {
        showMessage("authMessage", result.error.message);
        return;
      }
    }

    closeAuth();
    currentUser = result.data.user;
    await updateAccountUI();
    await loadJobs();
  } catch (error) {
    console.error("Account authentication failed:", error);
    showMessage("authMessage", error?.message || "Something went wrong. Please check your connection and try again.");
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = isSignup ? "Create account" : "Sign in";
  }
};

$("jobForm").onsubmit = async event => {
  event.preventDefault();

  if (!currentUser || !currentProfile) {
    alert("Please sign in before submitting a job.");
    return;
  }

  const applicationUrl = $("applicationUrl").value.trim();
  if (!applicationUrl || !/^https:\/\//i.test(applicationUrl)) {
    alert("A company application link is required. Please enter a valid secure link starting with https://");
    return;
  }

  const submission = {
    submitted_by: currentUser.id,
    title: $("jobTitle").value.trim(),
    company: $("companyName").value.trim(),
    location: $("jobLocation").value.trim(),
    employment_type: $("employmentType").value,
    description: $("jobDescription").value.trim(),
    contact_email: currentUser.email,
    application_url: applicationUrl || null
  };

  const { error } = await db.from("job_submissions").insert(submission);

  if (error) {
    alert("Could not submit the job: " + error.message);
    return;
  }

  alert("Job submitted. It will appear publicly after administrator approval.");
  $("jobForm").reset();
  await loadMyJobSubmissions();
};

$("applyForm").onsubmit = async event => {
  event.preventDefault();

  if (!currentUser || !selectedJob) return;

  const applicantPhone = $("applicantPhone").value.trim();
  if (applicantPhone.length < 7) {
    showMessage("applyMessage", "Please enter a valid phone number so the employer can contact you.");
    return;
  }

  const application = {
    job_id: selectedJob.id,
    applicant_id: currentUser.id,
    message: $("applicationMessage").value.trim(),
    applicant_email: currentUser.email,
    applicant_phone: applicantPhone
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

async function loadMyJobSubmissions() {
  if (!currentUser) return;
  const { data, error } = await db
    .from("job_submissions")
    .select("id, title, company, location, status, review_note, created_at")
    .eq("submitted_by", currentUser.id)
    .order("created_at", { ascending: false });

  if (error) {
    $("myJobSubmissions").textContent = "Could not load your job submissions.";
    return;
  }

  $("myJobSubmissions").innerHTML = data.length
    ? data.map(item => `
      <div class="application-card">
        <strong>${safe(item.title)} — ${safe(item.company)}</strong>
        <p>${safe(item.location)} · Status: <strong>${safe(item.status)}</strong></p>
        ${item.review_note ? `<p>${safe(item.review_note)}</p>` : ""}
      </div>
    `).join("")
    : "<p>You have not submitted any jobs yet.</p>";
}

async function loadAdminSubmissions() {
  const { data, error } = await db
    .from("job_submissions")
    .select("id, submitted_by, title, company, location, employment_type, description, contact_email, application_url, status, created_at")
    .eq("status", "pending")
    .order("created_at", { ascending: true });

  if (error) {
    $("adminSubmissions").textContent = "Could not load submissions: " + error.message;
    return;
  }

  if (!data.length) {
    $("adminSubmissions").innerHTML = "<p>No jobs are waiting for approval.</p>";
    return;
  }

  $("adminSubmissions").innerHTML = data.map(item => `
    <article class="application-card">
      <h4>${safe(item.title)} — ${safe(item.company)}</h4>
      <p>${safe(item.location)} · ${safe(item.employment_type)}</p>
      <p>${safe(item.description)}</p>
      <p>Contact: ${safe(item.contact_email)}</p>
      ${item.application_url ? `<p>External application link: ${safe(item.application_url)}</p>` : ""}
      <p>Submitted: ${new Date(item.created_at).toLocaleString()}</p>
      <div class="admin-actions">
        <button class="button primary" data-approve="${safe(item.id)}">Approve & publish</button>
        <button class="button outline" data-reject="${safe(item.id)}">Reject</button>
      </div>
    </article>
  `).join("");

  document.querySelectorAll("[data-approve]").forEach(button => {
    button.onclick = () => approveSubmission(button.dataset.approve, data);
  });
  document.querySelectorAll("[data-reject]").forEach(button => {
    button.onclick = () => rejectSubmission(button.dataset.reject);
  });
}

async function approveSubmission(id, submissions) {
  const item = submissions.find(row => row.id === id);
  if (!item || currentProfile?.role !== "admin") {
    alert("Administrator access is required.");
    return;
  }
  if (!confirm("Approve and publish this job?")) return;

  const button = document.querySelector(`[data-approve="${CSS.escape(id)}"]`);
  if (button) {
    button.disabled = true;
    button.textContent = "Publishing...";
  }

  try {
    const { data: newJobId, error } = await db.rpc("approve_job_submission", {
      submission_id: id
    });

    if (error) {
      console.error("Job approval failed:", error);
      alert("Approval failed: " + error.message + (error.code ? " (Code: " + error.code + ")" : ""));
      if (button) {
        button.disabled = false;
        button.textContent = "Approve & publish";
      }
      return;
    }

    if (!newJobId) {
      alert("Approval returned no job ID. Refresh the page and check the job list before trying again.");
      if (button) {
        button.disabled = false;
        button.textContent = "Approve & publish";
      }
      return;
    }

    alert("Approved. The job is now live on Albertros.");
    await loadAdminSubmissions();
    await loadJobs();
  } catch (error) {
    console.error("Unexpected approval error:", error);
    alert("Unexpected approval error: " + (error?.message || String(error)));
    if (button) {
      button.disabled = false;
      button.textContent = "Approve & publish";
    }
  }
}

async function rejectSubmission(id) {
  if (currentProfile?.role !== "admin") return;
  const note = prompt("Reason for rejection (optional):") || "Not approved.";
  const { error } = await db
    .from("job_submissions")
    .update({ status: "rejected", reviewed_at: new Date().toISOString(), review_note: note })
    .eq("id", id);

  if (error) {
    alert("Could not reject this submission: " + error.message);
    return;
  }
  await loadAdminSubmissions();
}

async function loadEmployerApplications() {
  const { data, error } = await db
    .from("applications")
    .select("id, status, message, applicant_email, applicant_phone, created_at, jobs!inner(title, employer_id), profiles!applications_applicant_id_fkey(full_name)")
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
        <p>Email: ${safe(app.applicant_email || "Not provided")}</p>
        <p>Phone: ${safe(app.applicant_phone || "Not provided")}</p>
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
