/* DEVELOPER: Johnathan Fullman, IS117-011, Fall 2026 */
/* ============================================================
   auth.js: user accounts (register, log in, log out, profile)
   ------------------------------------------------------------
   Accounts and data are stored in Supabase, a free online
   database. The publishable key below is meant to be public:
   database rules (Row Level Security) make sure each user can
   only see and change their own data.

   Used by: every page (it also updates the navbar)
   Load after: the Supabase library
   ============================================================ */

// ------------------------------------------------------------
// 1. CONNECTING TO SUPABASE
// ------------------------------------------------------------

const SUPABASE_URL = "https://bgaaqqvebhgrbqdpzgzd.supabase.co";
const SUPABASE_KEY = "sb_publishable_11Y7EGKw_UpkBlxtP5wz_w_bGsT4PL7";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// ------------------------------------------------------------
// 2. MESSAGES
// ------------------------------------------------------------

// Turns Supabase's technical error messages into plain ones
function friendlyError(error) {
    const msg = (error && error.message) ? error.message : String(error);
    if (/invalid login credentials/i.test(msg)) return "Wrong email or password.";
    if (/already registered/i.test(msg)) return "An account with that email already exists.";
    if (/database error saving new user/i.test(msg)) return "That username is taken or invalid. Try another.";
    if (/email not confirmed/i.test(msg)) return "Check your inbox and confirm your email first.";
    if (/password should be/i.test(msg)) return "Password is too short.";
    if (/rate limit/i.test(msg)) return "Too many attempts. Wait a minute and try again.";
    return msg;
}

// Shows a green (success) or red (error) Bootstrap alert in the given element.
// (Named showAuthMessage so it doesn't clash with showMessage in api.js)
function showAuthMessage(el, text, ok) {
    el.textContent = text;
    el.className = "alert " + (ok ? "alert-success" : "alert-danger");
    el.setAttribute("role", "alert");
    el.style.display = "block";
}

// ------------------------------------------------------------
// 3. REGISTER, LOG IN, LOG OUT
// ------------------------------------------------------------

// Creates a new account. The database saves the username to the profiles table automatically.
async function registerUser(username, email, password) {
    const { data, error } = await sb.auth.signUp({
        email: email,
        password: password,
        options: { data: { username: username } }
    });
    if (error) throw new Error(friendlyError(error));
    return data; // data.session is null if "Confirm email" is turned on
}

// Logs in with email and password
async function loginUser(email, password) {
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error(friendlyError(error));
    return data;
}

// Logs the current user out
async function logoutUser() {
    await sb.auth.signOut();
}

// Returns the logged-in user, or null if nobody is logged in
async function getCurrentUser() {
    const { data } = await sb.auth.getUser();
    return data ? data.user : null;
}

// Sends visitors who aren't logged in to the login page
async function requireLogin() {
    const user = await getCurrentUser();
    if (!user) {
        window.location.href = "login.html";
        return null;
    }
    return user;
}

// ------------------------------------------------------------
// 4. PROFILE AND ACCOUNT SETTINGS
// ------------------------------------------------------------

// Gets the user's username and join date from the profiles table
async function getProfile(user) {
    const { data, error } = await sb
        .from("profiles")
        .select("username, created_at")
        .eq("id", user.id)
        .single();
    if (error) throw new Error(friendlyError(error));
    return data;
}

// Changes the username (with a clear message if it's already taken)
async function updateUsername(user, newUsername) {
    const { error } = await sb
        .from("profiles")
        .update({ username: newUsername })
        .eq("id", user.id);
    if (error) {
        if (/duplicate key|unique/i.test(error.message)) throw new Error("That username is taken.");
        if (/check constraint/i.test(error.message)) throw new Error("Usernames are 3-30 letters, numbers, or underscores.");
        throw new Error(friendlyError(error));
    }
}

// Changes the password
async function updatePassword(newPassword) {
    const { error } = await sb.auth.updateUser({ password: newPassword });
    if (error) throw new Error(friendlyError(error));
}

// ------------------------------------------------------------
// 5. NAVBAR
// ------------------------------------------------------------

// Shows Login/Register when logged out, and the username menu when logged in.
// Navbar items are marked with data-auth="out" or data-auth="in".
async function setupNav() {
    const user = await getCurrentUser();
    document.querySelectorAll("[data-auth]").forEach(function (node) {
        const show = node.dataset.auth === (user ? "in" : "out");
        node.classList.toggle("d-none", !show);
    });
    if (!user) return;
    const name = document.getElementById("nav-username");
    if (!name) return;
    name.textContent = user.email ? user.email.split("@")[0] : "Account";
    try {
        const profile = await getProfile(user);
        if (profile && profile.username) name.textContent = profile.username;
    } catch (err) {
        // Keep the email name if the profile can't load
    }
}

document.addEventListener("DOMContentLoaded", setupNav);
