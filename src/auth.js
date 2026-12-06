import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  updateProfile
} from "firebase/auth";
import { doc, serverTimestamp, setDoc } from "firebase/firestore";
import { auth, db } from "./firebase.js";

export function watchAuth(callback, onError) {
  if (!auth) {
    onError(new Error("Firebase is not configured."));
    return () => {};
  }
  return onAuthStateChanged(auth, callback, onError);
}

export async function registerAccount({ displayName, email, password }) {
  const credential = await createUserWithEmailAndPassword(auth, email, password);
  await updateProfile(credential.user, { displayName });
  await setDoc(doc(db, "users", credential.user.uid), {
    displayName,
    email: credential.user.email,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  });
  return credential.user;
}

export async function signIn(email, password) {
  const credential = await signInWithEmailAndPassword(auth, email, password);
  return credential.user;
}

export function signOutAccount() {
  return signOut(auth);
}

export function firebaseErrorMessage(error) {
  const messages = {
    "auth/email-already-in-use": "An account already uses this email.",
    "auth/invalid-email": "Enter a valid email address.",
    "auth/invalid-credential": "Email or password is incorrect.",
    "auth/weak-password": "Choose a password with at least 6 characters.",
    "auth/too-many-requests": "Too many attempts. Try again later.",
    "auth/network-request-failed": "Network error. Check your connection and try again.",
    "permission-denied": "You do not have permission to perform this action."
  };
  return messages[error.code] || error.message || "Something went wrong. Please try again.";
}
