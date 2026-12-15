const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

function only(id) {
  for (const part of ["loading", "message", "page"]) $(part).hidden = part !== id;
}

function message(heading, detail, button) {
  $("heading").textContent = heading;
  $("detail").textContent = detail;
  $("start").hidden = button !== "start";
  $("retry").hidden = button !== "retry";
  only("message");
}

// Google can be slow or briefly busy, so this tries a few times. Sending the same
// votes twice is safe: the sheet counts each voter once.
async function ask(ballot) {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(
        ballot ? BACKEND : `${BACKEND}?set=${PHOTOS.set}`,
        { ...(ballot && { method: "POST", body: ballot }), signal: AbortSignal.timeout(40000) }
      );
      const result = await response.json();
      if (!Array.isArray(result.votes)) throw new Error(result.error);
      return result;
    } catch (error) {
      if (attempt === 3 || error.message === "invalid") throw error;
      await wait(1000 * 2 ** attempt + Math.random() * 1000);
    }
  }
}

async function open() {
  const ballot = store.get("ballot");
  if (!hasVoted(ballot)) {
    message("Vote first", "The ranking appears once you've voted, so it can't influence your choices.", "start");
    return;
  }

  only("loading");
  $("step").textContent = ballot.sent ? "Counting everyone's votes…" : "Saving your votes…";
  const slow = setTimeout(() => ($("step").textContent = "Counting everyone's votes…"), 2500);
  try {
    const { people, votes } = await ask(ballot.sent ? null : encodeBallot(ballot));
    store.set("ballot", { ...ballot, sent: true });

    const order = rank(votes, PHOTOS.count);
    clearTimeout(slow);
    $("step").textContent = "Preparing the ranking…";
    // Show everything at once, but don't wait forever for a slow photo
    await Promise.race([Promise.allSettled(order.map((photo) => loadPhoto(photo))), wait(10000)]);

    $("people").textContent = `${people.toLocaleString("en")} ${people === 1 ? "person has" : "people have"} voted so far`;
    $("list").replaceChildren(
      ...order.map((photo, i) => {
        const item = document.createElement("li");
        const place = document.createElement("span");
        place.textContent = i + 1;
        item.append(photoImage(photo, `Number ${i + 1}`), place);
        return item;
      })
    );
    only("page");
  } catch {
    clearTimeout(slow);
    message(
      "The ranking couldn't be loaded",
      ballot.sent ? "Please try again in a moment." : "Your votes are safe on this device. Please try again in a moment.",
      "retry"
    );
  }
}

$("retry").addEventListener("click", open);
openPhotos().then((ready) => ready && open());
