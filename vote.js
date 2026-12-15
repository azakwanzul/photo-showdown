const $ = (id) => document.getElementById(id);

function newVoter() {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => (n % 36).toString(36)).join("");
}

// Progress is saved, so closing the page doesn't lose any votes
let state = store.get("ballot");
if (state?.set !== PHOTOS.set) state = null;
state ??= { set: PHOTOS.set, voter: newVoter(), matchups: drawMatchups(PHOTOS.count), votes: [] };

function show() {
  const { matchups, votes } = state;
  $("vote").hidden = false;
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
      setTimeout(() => {
        if (hasVoted(state)) location.href = "ranking.html"; // saves the votes, then shows the ranking
        else show();
      }, 220);
    });
    return button;
  });
  $("pair").replaceChildren(...buttons);

  // Load the next two pairs ahead, so they appear at once
  for (const photo of matchups.slice(votes.length + 1, votes.length + 3).flat()) loadPhoto(photo).catch(() => {});
}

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

openPhotos().then((ready) => {
  if (!ready) return;
  if (hasVoted(state)) $("done").hidden = false;
  else show();
});

// Coming back with the browser's Back button after the last vote
addEventListener("pageshow", (event) => event.persisted && location.reload());
