// js/auth.js - MyStacks accounts (Supabase)
// Load order on a page:
//   <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
//   <script src="js/auth.js"></script>
//
// The publishable key is meant to be public. Row Level Security in the
// database is what keeps each user's data private.

const SUPABASE_URL = "https://bgaaqqvebhgrbqdpzgzd.supabase.co";
const SUPABASE_KEY = "sb_publishable_11Y7EGKw_UpkBlxtP5wz_w_bGsT4PL7";

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// Turn Supabase errors into plain messages for the page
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

// Show a success or error message in an element on the page
// (named showAuthMessage so it doesn't clash with showMessage in js/api.js)
function showAuthMessage(el, text, ok) {
    el.textContent = text;
    el.style.display = "block";
    el.style.padding = "10px";
    el.style.margin = "10px 0";
    el.style.borderRadius = "6px";
    el.style.border = ok ? "1px solid #2e7d32" : "1px solid #c62828";
    el.style.color = ok ? "#2e7d32" : "#c62828";
}

async function registerUser(username, email, password) {
    const { data, error } = await sb.auth.signUp({
        email: email,
        password: password,
        options: { data: { username: username } }
    });
    if (error) throw new Error(friendlyError(error));
    return data; // data.session is null if "Confirm email" is turned on
}

async function loginUser(email, password) {
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error(friendlyError(error));
    return data;
}

async function logoutUser() {
    await sb.auth.signOut();
}

async function getCurrentUser() {
    const { data } = await sb.auth.getUser();
    return data ? data.user : null;
}

// Send visitors who aren't logged in to the login page
async function requireLogin() {
    const user = await getCurrentUser();
    if (!user) {
        window.location.href = "login.html";
        return null;
    }
    return user;
}

async function getProfile(user) {
    const { data, error } = await sb
        .from("profiles")
        .select("username, created_at")
        .eq("id", user.id)
        .single();
    if (error) throw new Error(friendlyError(error));
    return data;
}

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

async function updatePassword(newPassword) {
    const { error } = await sb.auth.updateUser({ password: newPassword });
    if (error) throw new Error(friendlyError(error));
}
