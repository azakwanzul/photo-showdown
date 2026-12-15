# Photo Showdown

Friends compare my photos two at a time, and their votes decide the ranking.

1. Friends open the link and vote on 20 pairs.
2. Their votes are saved automatically, once per browser.
3. They see the ranking and how many people have voted.

The site runs on GitHub Pages. Votes are stored in a Google Sheet, through the small script in `backend/Code.gs`.

## Connecting the Google Sheet

1. Create a Google Sheet, then open **Extensions > Apps Script**.
2. Replace everything there with `backend/Code.gs` and save.
3. **Deploy > New deployment > Web app**. Execute as: **Me**. Who has access: **Anyone**.
4. Put the address it gives (ending in `/exec`) in `config.js`.

To remove someone's votes, delete their row in the **Votes** tab.
After changing the script, use **Deploy > Manage deployments > Edit > New version**, which keeps the same address.

## Private photos

The photos in `web/` are encrypted (AES-256). The key is in the part of the link after `#`, so only people with
the full link can see them. It is kept in `secret-key.txt`, which must never be published.
Anyone who has the link can pass it on or save the photos.

## Changing the photos

1. Add or remove pictures in `photos/` (this folder stays on my computer).
2. Run `python3 update_photos.py` (needs `pip3 install pillow cryptography`). It also prints the link for friends.
3. Commit and push.

New photos start a new contest. Old votes stay in the sheet but no longer count.
