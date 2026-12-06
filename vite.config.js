import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { defineConfig } from "vite";

const projectRoot = fileURLToPath(new URL(".", import.meta.url));
const pages = [
  "index.html",
  "account.html",
  "for-you.html",
  "favorites.html",
  "tips-and-tricks.html",
  "my-notes.html"
];

export default defineConfig({
  build: {
    rollupOptions: {
      input: pages.map((page) => resolve(projectRoot, page))
    }
  }
});
