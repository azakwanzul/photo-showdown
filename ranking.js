const $ = (id) => document.getElementById(id);
const key = `results:${PHOTOS.set}`;
let collected = [];
let viewOnly = false;

const people = (n) => `${n} ${n === 1 ? "person" : "people"}`;

// Friends' votes, plus the votes cast in this browser once they are complete
function included() {
  const own = store.get("ballot");
  const finished = own?.set === PHOTOS.set && own.votes.length >= own.matchups.length;
  if (viewOnly || !finished) return collected;
  return [...collected.filter((b) => b.voter !== own.voter), { voter: own.voter, name: own.name, votes: own.votes, own: true }];
}

function show() {
  const ballots = included();
  const onlyOwn = ballots.length === 1 && ballots[0].own;
  const names = ballots.map((b) => (b.own ? "you" : b.name)).filter(Boolean);
  $("page").hidden = false;
  $("title").textContent = onlyOwn ? "Your ranking" : "Ranking";
  $("summary").textContent = !ballots.length
    ? "No votes yet. The ranking appears here after voting."
    : onlyOwn
      ? "Based on your own votes."
      : `Based on votes from ${people(ballots.length)}${names.length ? `${names.length < ballots.length ? ", including" : ":"} ${names.join(", ")}` : ""}.`;
  $("collect").hidden = viewOnly;
  $("share").hidden = !ballots.length;
  $("clear").hidden = !collected.length;

  $("list").replaceChildren(
    ...(ballots.length ? rank(ballots, PHOTOS.count) : []).map((photo, i) => {
      const item = document.createElement("li");
      const place = document.createElement("span");
      place.textContent = i + 1;
      item.append(photoImage(photo, `Number ${i + 1}`), place);
      return item;
    })
  );
}

function add(text) {
  const { ballots: found, otherPhotos } = readBallots(text, PHOTOS);
  if (!found.length) {
    $("status").textContent = otherPhotos
      ? "Those votes were for an older set of photos, so they can't be added."
      : "No votes found in that text.";
    return false;
  }
  // Pick up votes another tab may have added
  collected = store.get(key) ?? collected;
  const before = collected.length;
  const byVoter = new Map(collected.map((b) => [b.voter, b]));
  for (const ballot of found) byVoter.set(ballot.voter, ballot);
  collected = [...byVoter.values()];
  const saved = store.set(key, collected);
  const added = collected.length - before;
  $("status").textContent =
    (added ? `Added votes from ${people(added)}.` : "Those votes are already included.") +
    (saved ? "" : " This browser can't save them, so keep the links.");
  show();
  return true;
}

$("paste").addEventListener("input", () => {
  if ($("paste").value.trim() && add($("paste").value)) $("paste").value = "";
});

$("share").addEventListener("click", async () => {
  const codes = included().map((b) => encodeBallot(PHOTOS.set, b)).join("-");
  const link = new URL(`ranking.html#k=${photoKey}&show=${codes}`, location.href).href;
  $("status").textContent = (await copyText(link)) ? "Link copied." : link;
});

$("clear").addEventListener("click", () => {
  if (!confirm("Remove all friends' votes from this browser?")) return;
  collected = [];
  store.set(key, collected);
  $("status").textContent = "";
  show();
});

function openRanking() {
  const hash = location.hash;
  viewOnly = /[#&]show=/.test(hash);
  $("status").textContent = "";
  collected = viewOnly ? readBallots(hash, PHOTOS).ballots : store.get(key) ?? [];
  show();
  if (/[#&]v=/.test(hash)) {
    add(hash);
    history.replaceState(null, "", location.pathname + location.search);
  }
}

openPhotos().then((ready) => {
  if (!ready) return;
  addEventListener("hashchange", openRanking);
  openRanking();
});
