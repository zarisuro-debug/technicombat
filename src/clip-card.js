import { firebaseErrorMessage } from "./auth.js";

const sportNames = {
  boxing: "Boxing",
  "jiu-jitsu": "Jiu-Jitsu",
  kickboxing: "Kickboxing",
  "muay-thai": "Muay Thai",
  wrestling: "Wrestling",
  judo: "Judo",
  karate: "Karate",
  taekwondo: "Taekwondo",
  sambo: "Sambo",
  "combat-sambo": "Combat Sambo",
  "krav-maga": "Krav Maga",
  "self-defense": "Self-Defense",
  aikido: "Aikido",
  "kung-fu": "Kung Fu",
  sanda: "Sanda",
  hapkido: "Hapkido",
  capoeira: "Capoeira",
  savate: "Savate",
  pankration: "Pankration",
  silat: "Silat",
  other: "Other"
};

export function sportName(sport) {
  return sportNames[sport] || "Other";
}

export function renderClipCard(clip, { user, favorite, onFavorite, onReport }) {
  const card = document.createElement("article");
  card.className = "video-card";
  card.dataset.sport = clip.sport;
  card.dataset.difficulty = String(clip.difficulty);

  const video = document.createElement("video");
  video.src = clip.videoUrl;
  video.controls = true;
  video.playsInline = true;
  video.preload = "metadata";
  video.setAttribute("aria-label", `${clip.title} technique video`);

  const details = document.createElement("div");
  details.className = "video-details";

  const title = document.createElement("h2");
  title.textContent = clip.title;

  const meta = document.createElement("div");
  meta.className = "video-meta";

  const sport = document.createElement("span");
  sport.textContent = sportName(clip.sport);
  const timestamp = document.createElement("time");
  if (clip.createdAt?.toDate) {
    timestamp.dateTime = clip.createdAt.toDate().toISOString();
    timestamp.textContent = clip.createdAt.toDate().toLocaleDateString();
  }
  const difficulty = document.createElement("span");
  difficulty.className = "difficulty-stars";
  difficulty.setAttribute("aria-label", `${clip.difficulty} out of 5 stars`);
  difficulty.textContent = `${"★".repeat(clip.difficulty)}${"☆".repeat(5 - clip.difficulty)}`;
  meta.append(sport, timestamp, difficulty);

  const actions = document.createElement("div");
  actions.className = "video-actions";
  const actionStatus = document.createElement("p");
  actionStatus.className = "clip-action-status";
  actionStatus.setAttribute("role", "status");
  actionStatus.setAttribute("aria-live", "polite");

  const favoriteButton = document.createElement("button");
  favoriteButton.className = "clip-action";
  favoriteButton.type = "button";
  let isFavorite = favorite;
  favoriteButton.textContent = isFavorite ? "♥ Saved" : "♡ Favorite";
  favoriteButton.disabled = !user;
  favoriteButton.setAttribute("aria-pressed", String(isFavorite));
  favoriteButton.title = user ? "Toggle favorite" : "Sign in to save favorites";
  favoriteButton.addEventListener("click", async () => {
    favoriteButton.disabled = true;
    try {
      isFavorite = !isFavorite;
      await onFavorite(clip, isFavorite);
      favoriteButton.textContent = isFavorite ? "♥ Saved" : "♡ Favorite";
      favoriteButton.setAttribute("aria-pressed", String(isFavorite));
      actionStatus.textContent = isFavorite ? "Added to favorites." : "Removed from favorites.";
    } catch (error) {
      isFavorite = !isFavorite;
      actionStatus.textContent = firebaseErrorMessage(error);
    } finally {
      favoriteButton.disabled = false;
    }
  });

  const reportButton = document.createElement("button");
  reportButton.className = "clip-action";
  reportButton.type = "button";
  reportButton.textContent = "Report";
  reportButton.disabled = !user;
  reportButton.title = user ? "Report this clip" : "Sign in to report clips";
  reportButton.addEventListener("click", () => onReport(clip));

  actions.append(favoriteButton, reportButton);
  details.append(title, meta, actions, actionStatus);
  card.append(video, details);
  return card;
}
