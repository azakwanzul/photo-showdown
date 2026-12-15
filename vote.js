const $ = (id) => document.getElementById(id);

function newVoter() {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => (n % 36).toString(36)).join("");
}

// Progress is saved, so closing the page doesn't lose any votes
let state = store.get("ballot");
if (state?.set !== PHOTOS.set) state = null;
state ??= { set: PHOTOS.set, voter: newVoter(), name: "", matchups: drawMatchups(PHOTOS.count), votes: [] };

function show() {
  const { matchups, votes } = state;
  const finished = votes.length >= matchups.length;
  $("vote").hidden = finished;
  $("done").hidden = !finished;
  if (finished) return showDone();

  $("count").textContent = `${votes.length + 1} / ${matchups.length}`;
  $("progress").max = matchups.length;
  $("progress").value = votes.length;

  const pair = matchups[votes.length];
  const buttons = pair.map((photo, side) => {
    const button = document.createElement("button");
    button.append(photoImage(photo, `Photo ${side + 1}`));
    button.addEventListener("click", () => {
      buttons.forEach((b) => (b.disabled = true));
      button.classList.add("picked");
      votes.push([photo, pair[1 - side]]);
      store.set("ballot", state);
      setTimeout(show, 220);
    });
    return button;
  });
  $("pair").replaceChildren(...buttons);

  // Load the next two pairs ahead, so they appear at once
  for (const photo of matchups.slice(votes.length + 1, votes.length + 3).flat()) loadPhoto(photo).catch(() => {});
}

function voteLink() {
  return new URL(`ranking.html#k=${photoKey}&v=${encodeBallot(PHOTOS.set, state)}`, location.href).href;
}

function showDone() {
  $("name").value = state.name;
  scrollTo(0, 0);
}

$("name").addEventListener("input", () => {
  state.name = $("name").value;
  store.set("ballot", state);
});

// Side by side on wide screens and stacked on tall ones, unless the voter chooses
const tall = matchMedia("(orientation: portrait)");
function setLayout() {
  const layout = store.get("layout") ?? (tall.matches ? "stack" : "side");
  $("pair").dataset.layout = layout;
  for (const id of ["side", "stack"]) $(id).setAttribute("aria-pressed", id === layout);
}
for (const id of ["side", "stack"]) {
  $(id).addEventListener("click", () => {
    store.set("layout", id);
    setLayout();
  });
}
tall.addEventListener("change", setLayout);
setLayout();

$("send").addEventListener("click", async () => {
  const text = `My Photo Showdown votes: ${voteLink()}`;
  if (navigator.share) {
    try {
      await navigator.share({ text });
      $("status").textContent = "Thanks! If you didn't finish sending, tap the button again.";
      return;
    } catch (error) {
      if (error.name === "AbortError") {
        $("status").textContent = "Not sent yet. Tap the button to try again.";
        return;
      }
    }
  }
  $("status").textContent = (await copyText(text))
    ? "Copied! Now paste it in a message to whoever shared this page."
    : `Copy this and send it back: ${text}`;
});

$("again").addEventListener("click", () => {
  // Same voter, so the new votes replace the old ones in the ranking
  state.matchups = drawMatchups(PHOTOS.count);
  state.votes = [];
  store.set("ballot", state);
  $("status").textContent = "";
  show();
});

openPhotos().then((ready) => ready && show());
