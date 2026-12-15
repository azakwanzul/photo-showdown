// Shared by both pages: photos, matchups and ranking
const VOTES_EACH = 20;
const LETTERS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

// The photos are encrypted. The key is in the part of the link after #, which
// browsers never send to the server. It is remembered for later visits.
const linkKey = () => location.hash.match(/[#&]k=([0-9A-Za-z]+)/)?.[1];

let photoKey = "";
let unlocked = null;
const loaded = new Map();

async function unlock() {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(photoKey));
  return crypto.subtle.importKey("raw", hash, "AES-GCM", false, ["decrypt"]);
}

// Resolves to an address for the decrypted photo
function loadPhoto(i, small) {
  const file = `web/${i + 1}${small ? "-small" : ""}.bin`;
  if (!loaded.has(file)) {
    const job = (async () => {
      const response = await fetch(`${file}?${PHOTOS.set}`);
      if (!response.ok) throw new Error(`${file}: ${response.status}`);
      const data = await response.arrayBuffer();
      const photo = await crypto.subtle.decrypt({ name: "AES-GCM", iv: data.slice(0, 12) }, await unlocked, data.slice(12));
      return URL.createObjectURL(new Blob([photo], { type: "image/webp" }));
    })();
    job.catch(() => loaded.delete(file)); // so it can be tried again
    loaded.set(file, job);
  }
  return loaded.get(file);
}

function photoImage(i, alt, small) {
  const img = Object.assign(new Image(), { alt });
  loadPhoto(i, small).then(
    (src) => (img.src = src),
    () => setTimeout(() => loadPhoto(i, small).then((src) => (img.src = src), () => {}), 1500)
  );
  return img;
}

// Tries the key in the link, then the remembered one, on a small photo.
// Without a working key, the page only shows a message.
async function openPhotos() {
  let offline = false;
  for (const key of new Set([linkKey(), store.get("key")].filter(Boolean))) {
    photoKey = key;
    unlocked = unlock();
    try {
      await loadPhoto(0, true);
      store.set("key", key);
      return true;
    } catch (error) {
      offline ||= error.name !== "OperationError";
    }
  }
  const main = document.createElement("main");
  main.className = "page";
  const title = document.createElement("h1");
  title.textContent = offline ? "The photos couldn't be loaded" : "These photos are private";
  const text = document.createElement("p");
  text.textContent = offline
    ? "Check your connection and reload the page."
    : "Please open the full link you were sent. If you typed it or copied part of it, tap the original link instead.";
  main.append(title, text);
  document.querySelectorAll("main").forEach((m) => (m.hidden = true));
  document.body.append(main);
  return false;
}

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// Random pairs, but every photo appears about equally often and, where possible,
// never twice in a row. Left and right are random.
function drawMatchups(count, wanted = VOTES_EACH) {
  const pairs = [];
  for (let a = 0; a < count; a++) for (let b = a + 1; b < count; b++) pairs.push([a, b]);
  shuffle(pairs);
  const seen = Array(count).fill(0);
  const drawn = [];
  while (drawn.length < wanted && pairs.length) {
    const last = drawn[drawn.length - 1] ?? [];
    const cost = ([a, b]) =>
      10 * Math.max(seen[a], seen[b]) + seen[a] + seen[b] + (last.includes(a) || last.includes(b) ? 15 : 0);
    let best = 0;
    for (let i = 1; i < pairs.length; i++) if (cost(pairs[i]) < cost(pairs[best])) best = i;
    const [a, b] = pairs.splice(best, 1)[0];
    seen[a]++;
    seen[b]++;
    drawn.push(Math.random() < 0.5 ? [a, b] : [b, a]);
  }
  return drawn;
}

// One person's votes as short text: 1.<photo set>.<voter>.0.<winner, loser, winner, loser...>
function encodeBallot({ set, voter, votes }) {
  return `1.${set}.${voter}.0.${votes.flat().map((i) => LETTERS[i]).join("")}`;
}

const hasVoted = (ballot) =>
  ballot?.set === PHOTOS.set && ballot.votes.length > 0 && ballot.votes.length >= ballot.matchups.length;

// Best photo first. Votes are replayed in many fixed orders and averaged, so it makes
// no difference whose votes arrive first, and the same votes always give the same ranking.
// results: [[winner, loser, times], ...]
function rank(results, count) {
  const votes = results
    .filter(([w, l]) => w !== l && w < count && l < count)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .flatMap(([w, l, times]) => Array(times).fill([w, l]));
  const rounds = Math.max(20, Math.min(200, Math.round(1e6 / (votes.length || 1))));
  const totals = Array(count).fill(0);
  let seed = 1;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let round = 0; round < rounds; round++) {
    for (let i = votes.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [votes[i], votes[j]] = [votes[j], votes[i]];
    }
    const rating = Array(count).fill(1000);
    for (const [w, l] of votes) {
      const change = 32 * (1 - 1 / (1 + 10 ** ((rating[l] - rating[w]) / 400)));
      rating[w] += change;
      rating[l] -= change;
    }
    rating.forEach((value, i) => (totals[i] += value));
  }
  return totals.map((_, i) => i).sort((a, b) => totals[b] - totals[a] || a - b);
}

// Browser storage, kept separate from the other sites on the same address
const store = {
  get(key) {
    try {
      return JSON.parse(localStorage.getItem(`photo-showdown:${key}`));
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(`photo-showdown:${key}`, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },
};

// Opening a link with another key in the same tab doesn't reload the page by itself
addEventListener("hashchange", () => {
  if (linkKey() && linkKey() !== photoKey) location.reload();
});
