import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where
} from "firebase/firestore";
import { firebaseErrorMessage, watchAuth } from "./auth.js";
import { renderClipCard } from "./clip-card.js";
import { cloudinaryConfig, cloudinaryConfigured, db, firebaseConfigured } from "./firebase.js";

const MAX_FILE_BYTES = 25_000_000;
const MAX_FILE_SIZE_LABEL = "25 MB";
const allowedSports = new Set([
  "boxing", "jiu-jitsu", "kickboxing", "muay-thai", "wrestling", "judo",
  "karate", "taekwondo", "sambo", "combat-sambo", "krav-maga",
  "self-defense", "aikido", "kung-fu", "sanda", "hapkido", "capoeira",
  "savate", "pankration", "silat", "other"
]);

async function isMp4File(file) {
  if (!file.name.toLowerCase().endsWith(".mp4")) return false;
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (header.length !== 12 || String.fromCharCode(...header.slice(4, 8)) !== "ftyp") {
    return false;
  }
  return String.fromCharCode(...header.slice(8, 12)) !== "qt  ";
}

function getVideoDuration(file) {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    const objectUrl = URL.createObjectURL(file);
    const cleanup = () => {
      video.onloadedmetadata = null;
      video.onerror = null;
      URL.revokeObjectURL(objectUrl);
      video.removeAttribute("src");
      video.load();
    };
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      const duration = video.duration;
      cleanup();
      resolve(duration);
    };
    video.onerror = () => {
      cleanup();
      reject(new Error("This MP4 file could not be read."));
    };
    video.src = objectUrl;
  });
}

function uploadToCloudinary(file, onProgress) {
  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudinaryConfig.cloudName)}/video/upload`;
  const body = new FormData();
  body.append("file", file);
  body.append("upload_preset", cloudinaryConfig.uploadPreset);

  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", endpoint);
    request.timeout = 120000;
    request.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    });
    request.addEventListener("error", () => {
      reject(new Error("Cloudinary upload failed. Check your connection and try again."));
    });
    request.addEventListener("timeout", () => {
      reject(new Error("Cloudinary upload timed out. Check your connection and try again."));
    });
    request.addEventListener("load", () => {
      let response;
      try {
        response = JSON.parse(request.responseText);
      } catch {
        reject(new Error("Cloudinary returned an unreadable response."));
        return;
      }

      if (request.status < 200 || request.status >= 300) {
        reject(new Error(response.error?.message || "Cloudinary could not accept this video."));
        return;
      }
      if (!response.secure_url || response.resource_type !== "video") {
        reject(new Error("Cloudinary did not return a valid video URL."));
        return;
      }
      resolve(response);
    });
    request.send(body);
  });
}

export function initializeClipFeed({ favoritesOnly = false } = {}) {
  const sportFilter = document.querySelector("#sport-filter");
  const difficultyFilter = document.querySelector("#difficulty-filter");
  const videoGrid = document.querySelector("#video-grid");
  const emptyState = document.querySelector("#empty-state");
  const emptyTitle = document.querySelector("#empty-title");
  const status = document.querySelector("#feed-status");
  const uploadForm = document.querySelector("#upload-form");
  const signInPrompt = document.querySelector("#sign-in-prompt");
  const uploadButton = document.querySelector("#upload-button");
  const progress = document.querySelector("#upload-progress");
  const uploadStatus = document.querySelector("#upload-status");
  const dialog = document.querySelector("#report-dialog");
  const reportForm = document.querySelector("#report-form");
  const reportStatus = document.querySelector("#report-status");
  let user = null;
  let clips = [];
  let favoriteIds = new Set();
  let unsubscribeClips = () => {};
  let unsubscribeFavorites = () => {};

  function applyFilters() {
    videoGrid.querySelectorAll(".video-card").forEach((card) => card.remove());
    const visibleClips = clips.filter((clip) =>
      (sportFilter.value === "all" || clip.sport === sportFilter.value) &&
      (difficultyFilter.value === "all" || String(clip.difficulty) === difficultyFilter.value)
    );

    emptyState.hidden = visibleClips.length > 0;
    if (visibleClips.length === 0) {
      const sport = sportFilter.selectedOptions[0].textContent;
      const difficulty = difficultyFilter.selectedOptions[0].textContent.toLowerCase();
      if (sportFilter.value !== "all" && difficultyFilter.value !== "all") {
        emptyTitle.textContent = `No ${sport} techniques at ${difficulty} yet`;
      } else if (sportFilter.value !== "all") {
        emptyTitle.textContent = favoritesOnly
          ? `No ${sport} favorites yet`
          : `No ${sport} techniques yet`;
      } else if (difficultyFilter.value !== "all") {
        emptyTitle.textContent = `No techniques at ${difficulty} yet`;
      } else {
        emptyTitle.textContent = favoritesOnly
          ? "No favorite techniques yet"
          : "No technique videos yet";
      }
      return;
    }

    visibleClips.forEach((clip) => {
      videoGrid.append(renderClipCard(clip, {
        user,
        favorite: favoriteIds.has(clip.id),
        onFavorite: toggleFavorite,
        onReport: openReport
      }));
    });
  }

  async function toggleFavorite(clip, shouldFavorite) {
    if (!user) throw new Error("Sign in to save favorite techniques.");
    const favoriteRef = doc(db, "users", user.uid, "favorites", clip.id);
    if (shouldFavorite) {
      await setDoc(favoriteRef, { clipId: clip.id, createdAt: serverTimestamp() });
    } else {
      await deleteDoc(favoriteRef);
    }
  }

  function openReport(clip) {
    if (!user) {
      window.location.href = "account.html";
      return;
    }
    reportForm.dataset.clipId = clip.id;
    reportStatus.textContent = "";
    dialog.showModal();
  }

  async function loadFavorites(snapshot) {
    const favoriteSnapshots = snapshot.docs.slice(0, 100);
    favoriteIds = new Set(favoriteSnapshots.map((favorite) => favorite.id));
    try {
      const clipSnapshots = await Promise.all(favoriteSnapshots.map((favorite) =>
        getDoc(doc(db, "techniqueClips", favorite.id))
      ));
      clips = clipSnapshots
        .filter((clipSnapshot) => clipSnapshot.exists() && clipSnapshot.data().status === "published")
        .map((clipSnapshot) => ({ id: clipSnapshot.id, ...clipSnapshot.data() }))
        .sort((a, b) => (b.createdAt?.toMillis() || 0) - (a.createdAt?.toMillis() || 0));
      status.textContent = "";
      applyFilters();
    } catch (error) {
      status.textContent = firebaseErrorMessage(error);
    }
  }

  sportFilter.addEventListener("change", applyFilters);
  difficultyFilter.addEventListener("change", applyFilters);

  if (!firebaseConfigured) {
    status.textContent = "Firebase isn’t configured. Add your Firebase web app settings to .env and restart the app.";
    if (uploadForm) uploadForm.hidden = true;
    if (signInPrompt) signInPrompt.hidden = false;
    return;
  }

  if (!cloudinaryConfigured && uploadStatus) {
    uploadStatus.textContent = "Add your Cloudinary cloud name and unsigned upload preset to .env to enable uploads.";
  }

  watchAuth((currentUser) => {
    user = currentUser;
    unsubscribeFavorites();
    favoriteIds = new Set();
    if (uploadForm) uploadForm.hidden = !user;
    if (signInPrompt) signInPrompt.hidden = Boolean(user);

    if (favoritesOnly && !user) {
      unsubscribeClips();
      clips = [];
      status.textContent = "Sign in to see your saved techniques.";
      applyFilters();
      return;
    }

    unsubscribeClips();
    if (favoritesOnly) {
      const favoritesRef = collection(db, "users", user.uid, "favorites");
      unsubscribeFavorites = onSnapshot(query(favoritesRef, orderBy("createdAt", "desc"), limit(100)),
        (snapshot) => void loadFavorites(snapshot),
        (error) => { status.textContent = firebaseErrorMessage(error); });
      return;
    }

    const clipsRef = collection(db, "techniqueClips");
    const feedQuery = query(
      clipsRef,
      where("status", "==", "published"),
      orderBy("createdAt", "desc"),
      limit(50)
    );
    unsubscribeClips = onSnapshot(feedQuery, (snapshot) => {
      clips = snapshot.docs.map((clip) => ({ id: clip.id, ...clip.data() }));
      status.textContent = "";
      applyFilters();
    }, (error) => {
      status.textContent = firebaseErrorMessage(error);
    });

    if (user) {
      const favoritesRef = collection(db, "users", user.uid, "favorites");
      unsubscribeFavorites = onSnapshot(favoritesRef, (snapshot) => {
        favoriteIds = new Set(snapshot.docs.map((favorite) => favorite.id));
        applyFilters();
      }, (error) => {
        status.textContent = firebaseErrorMessage(error);
      });
    } else {
      applyFilters();
    }
  }, (error) => {
    status.textContent = firebaseErrorMessage(error);
  });

  if (reportForm) {
    reportForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!user) return;
      const clipId = reportForm.dataset.clipId;
      const reportRef = doc(db, "reports", `${clipId}_${user.uid}`);
      const submit = reportForm.querySelector('button[type="submit"]');
      submit.disabled = true;
      reportStatus.textContent = "Sending report…";
      try {
        await setDoc(reportRef, {
          clipId,
          userId: user.uid,
          reason: document.querySelector("#report-reason").value,
          createdAt: serverTimestamp()
        });
        reportStatus.textContent = "Report received. Thank you.";
        window.setTimeout(() => dialog.close(), 700);
      } catch (error) {
        reportStatus.textContent = error.code === "permission-denied"
          ? "You’ve already reported this clip, or it is no longer available."
          : firebaseErrorMessage(error);
      } finally {
        submit.disabled = false;
      }
    });
  }

  if (uploadForm) {
    uploadForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!user) return;

      const title = document.querySelector("#clip-title").value.trim();
      const sport = document.querySelector("#upload-sport").value;
      const difficulty = Number(document.querySelector("#upload-difficulty").value);
      const file = document.querySelector("#clip-file").files[0];
      if (!file) {
        uploadStatus.textContent = "Choose an MP4 video to upload.";
        return;
      }
      if (!allowedSports.has(sport) || !Number.isInteger(difficulty) || difficulty < 1 || difficulty > 5) {
        uploadStatus.textContent = "Select a valid sport and difficulty.";
        return;
      }
      if (title.length < 3 || title.length > 80) {
        uploadStatus.textContent = "Technique names must be between 3 and 80 characters.";
        return;
      }
      if (file.size === 0 || file.size > MAX_FILE_BYTES) {
        uploadStatus.textContent = `Videos must be ${MAX_FILE_SIZE_LABEL} or smaller.`;
        return;
      }
      if (!cloudinaryConfigured) {
        uploadStatus.textContent = "Cloudinary is not configured. Add its cloud name and unsigned upload preset to .env.";
        return;
      }

      uploadButton.disabled = true;
      uploadStatus.textContent = "Checking video duration…";
      let cloudinaryUploaded = false;

      try {
        if (!(await isMp4File(file))) {
          throw new Error("Choose a valid MP4 video.");
        }
        const duration = await getVideoDuration(file);
        if (!Number.isFinite(duration) || duration < 1 || duration > 10) {
          throw new Error("Videos must be between 1 and 10 seconds long.");
        }

        uploadStatus.textContent = "Uploading video…";
        progress.hidden = false;
        progress.value = 0;
        const cloudinaryVideo = await uploadToCloudinary(file, (fraction) => {
          progress.value = fraction;
        });
        cloudinaryUploaded = true;
        uploadStatus.textContent = "Saving your technique…";
        await addDoc(collection(db, "techniqueClips"), {
          title,
          sport,
          difficulty,
          userId: user.uid,
          status: "published",
          videoUrl: cloudinaryVideo.secure_url,
          durationSeconds: duration,
          fileSize: file.size,
          createdAt: serverTimestamp()
        });
        uploadStatus.textContent = "Your technique is live.";
        uploadForm.reset();
        progress.hidden = true;
      } catch (error) {
        uploadStatus.textContent = cloudinaryUploaded
          ? `Video uploaded, but Firestore could not publish it: ${firebaseErrorMessage(error)}`
          : firebaseErrorMessage(error);
        progress.hidden = true;
      } finally {
        uploadButton.disabled = false;
      }
    });
  }
}
