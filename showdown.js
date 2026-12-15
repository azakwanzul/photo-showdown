// Shared by both pages: photos, matchups, vote links and ranking. No server involved.
const VOTES_EACH = 20;
const LETTERS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const BALLOT = /1\.[0-9a-f]{6}\.[0-9a-z]{8}\.[0-9a-f]+\.[0-9A-Za-z]+/g;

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

// A ballot is { voter, name, votes: [[winner, loser], ...] }, written as short text
// that survives being sent through chat apps: 1.<photo set>.<voter>.<name>.<votes>
function encodeBallot(set, { voter, name, votes }) {
  const hex = [...new TextEncoder().encode(name.trim().slice(0, 30))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return `1.${set}.${voter}.${hex || "0"}.${votes.flat().map((i) => LETTERS[i]).join("")}`;
}

// Finds every ballot in a text, such as a link or a whole copied chat.
function readBallots(text, { set, count }) {
  const ballots = [];
  let otherPhotos = 0;
  for (const code of text.match(BALLOT) ?? []) {
    const [, ballotSet, voter, hex, letters] = code.split(".");
    if (ballotSet !== set) {
      otherPhotos++;
      continue;
    }
    const numbers = [...letters].map((c) => LETTERS.indexOf(c));
    const votes = [];
    for (let i = 0; i + 1 < numbers.length; i += 2) votes.push([numbers[i], numbers[i + 1]]);
    const pairs = new Set(votes.map((v) => [...v].sort((a, b) => a - b).join()));
    const valid =
      numbers.length % 2 === 0 &&
      votes.length <= VOTES_EACH &&
      pairs.size === votes.length &&
      votes.every(([w, l]) => w !== l && w < count && l < count);
    if (!valid) continue;
    const bytes = (hex.match(/../g) ?? []).map((h) => parseInt(h, 16));
    ballots.push({ voter, name: new TextDecoder().decode(new Uint8Array(bytes)).slice(0, 30), votes });
  }
  return { ballots, otherPhotos };
}

// Best photo first. Votes are replayed in many fixed orders and averaged, so it makes
// no difference whose votes arrive first, and the same votes always give the same ranking.
function rank(ballots, count) {
  const votes = [...ballots].sort((a, b) => (a.voter < b.voter ? -1 : 1)).flatMap((b) => b.votes);
  const totals = Array(count).fill(0);
  let seed = 1;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let round = 0; round < 200; round++) {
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

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = document.createElement("textarea");
    box.value = text;
    document.body.append(box);
    box.select();
    const done = document.execCommand("copy");
    box.remove();
    return done;
  }
}

// Opening a link with another key in the same tab doesn't reload the page by itself
addEventListener("hashchange", () => {
  if (linkKey() && linkKey() !== photoKey) location.reload();
});
