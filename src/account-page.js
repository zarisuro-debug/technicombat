import { firebaseErrorMessage, registerAccount, signIn, signOutAccount, watchAuth } from "./auth.js";
import { firebaseConfigured } from "./firebase.js";

const form = document.querySelector("#auth-form");
const authPanel = document.querySelector("#auth-panel");
const signedInPanel = document.querySelector("#signed-in");
const nameField = document.querySelector("#name-field");
const displayNameInput = document.querySelector("#display-name");
const formTitle = document.querySelector("#form-title");
const submitButton = document.querySelector("#submit-button");
const modeSwitch = document.querySelector("#mode-switch");
const status = document.querySelector("#status");
const userEmail = document.querySelector("#user-email");
let mode = "sign-in";

function setMode(nextMode) {
  mode = nextMode;
  const isRegistering = mode === "register";
  nameField.hidden = !isRegistering;
  displayNameInput.required = isRegistering;
  document.querySelector("#password").autocomplete = isRegistering ? "new-password" : "current-password";
  formTitle.textContent = isRegistering ? "Create account" : "Sign in";
  submitButton.textContent = formTitle.textContent;
  modeSwitch.replaceChildren();

  const text = document.createTextNode(isRegistering ? "Already have an account? " : "New to TECHNICOMBAT? ");
  const switchButton = document.createElement("button");
  switchButton.type = "button";
  switchButton.textContent = isRegistering ? "Sign in" : "Create account";
  switchButton.addEventListener("click", () => {
    status.textContent = "";
    setMode(isRegistering ? "sign-in" : "register");
  });
  modeSwitch.append(text, switchButton);
}

if (!firebaseConfigured) {
  status.textContent = "Firebase isn’t configured yet. Add your Firebase web app settings to .env and restart the app.";
  form.querySelectorAll("input, button").forEach((control) => {
    control.disabled = true;
  });
} else {
  setMode(mode);
  watchAuth((user) => {
    authPanel.hidden = Boolean(user);
    signedInPanel.hidden = !user;
    userEmail.textContent = user ? user.email || user.displayName || "Signed in" : "";
    status.textContent = "";
  }, (error) => {
    status.textContent = firebaseErrorMessage(error);
  });
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!firebaseConfigured) return;
  const formData = new FormData(form);
  submitButton.disabled = true;
  status.textContent = mode === "register" ? "Creating account…" : "Signing in…";

  try {
    if (mode === "register") {
      await registerAccount({
        displayName: String(formData.get("displayName")).trim(),
        email: String(formData.get("email")).trim(),
        password: String(formData.get("password"))
      });
    } else {
      await signIn(String(formData.get("email")).trim(), String(formData.get("password")));
    }
    form.reset();
    status.textContent = "";
  } catch (error) {
    status.textContent = firebaseErrorMessage(error);
  } finally {
    submitButton.disabled = false;
  }
});

document.querySelector("#sign-out").addEventListener("click", async () => {
  try {
    await signOutAccount();
  } catch (error) {
    status.textContent = firebaseErrorMessage(error);
  }
});
