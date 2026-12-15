/**
 * Photo Showdown: saves votes in this Google Sheet and returns the totals.
 * The site only ever receives totals, never individual people's votes.
 *
 * @OnlyCurrentDoc  (limits this script's access to this one spreadsheet)
 */
const BALLOT = /^1\.([0-9a-f]{6})\.([0-9a-z]{8})\.0\.([0-9A-Za-z]{2,40})$/;
const LETTERS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

// Opening the ranking: ?set=<photo set>
function doGet(e) {
  return answer(() => totals(readRows(), String((e && e.parameter.set) || "")));
}

// Finishing a vote: the request body is the ballot
function doPost(e) {
  return answer(() => {
    const text = String((e && e.postData && e.postData.contents) || "");
    const ballot = parse(text);
    if (!ballot) return { error: "invalid" };

    // One at a time, so votes arriving together can't overwrite each other
    const lock = LockService.getScriptLock();
    lock.waitLock(25000);
    let rows;
    try {
      rows = readRows();
      const repeated = rows.some((row) => {
        const other = parse(row);
        return other && other.set === ballot.set && other.voter === ballot.voter;
      });
      if (!repeated) {
        votesSheet().appendRow([new Date(), text]);
        SpreadsheetApp.flush();
        rows.push(text);
      }
    } finally {
      lock.releaseLock();
    }
    return totals(rows, ballot.set);
  });
}

function answer(work) {
  let result;
  try {
    result = work();
  } catch (error) {
    console.error(error);
    result = { error: "busy" };
  }
  return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
}

function votesSheet() {
  const file = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = file.getSheetByName("Votes");
  if (!sheet) {
    sheet = file.insertSheet("Votes");
    sheet.appendRow(["Time", "Votes (one row per person)"]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function readRows() {
  const sheet = votesSheet();
  const count = sheet.getLastRow() - 1;
  return count < 1 ? [] : sheet.getRange(2, 2, count, 1).getValues().map((row) => String(row[0]));
}

// Returns null unless it is a real ballot: 1 to 20 different pairs of different photos
function parse(text) {
  const match = text.match(BALLOT);
  if (!match || match[3].length % 2) return null;
  const numbers = match[3].split("").map((letter) => LETTERS.indexOf(letter));
  const votes = [];
  const pairs = {};
  for (let i = 0; i < numbers.length; i += 2) {
    const winner = numbers[i];
    const loser = numbers[i + 1];
    const pair = Math.min(winner, loser) + "-" + Math.max(winner, loser);
    if (winner === loser || pairs[pair]) return null;
    pairs[pair] = true;
    votes.push([winner, loser]);
  }
  return { set: match[1], voter: match[2], votes: votes };
}

// { people, votes: [[winner, loser, times], ...] }
function totals(rows, set) {
  const times = {};
  let people = 0;
  rows.forEach((row) => {
    const ballot = parse(row);
    if (!ballot || ballot.set !== set) return;
    people++;
    ballot.votes.forEach((vote) => {
      times[vote] = (times[vote] || 0) + 1;
    });
  });
  return { people: people, votes: Object.keys(times).map((key) => key.split(",").map(Number).concat(times[key])) };
}
