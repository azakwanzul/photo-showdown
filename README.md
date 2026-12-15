# Photo Showdown

Friends compare my photos two at a time, and their votes decide the best three.
It is a plain website on GitHub Pages: no server, no database, no accounts.

1. Friends open the link I send them and vote straight away, 20 pairs each.
2. They tap **Send my votes**, which makes a link containing their votes, and send it back to me.
3. I open each link, or paste them all under **Manage votes** on the Ranking page, to see the combined ranking.

Votes are saved in the browser where I open or paste the links, so always use the same one.
**Copy link to this ranking** makes a link that shows the ranking to anyone.

## Private photos

The photos in `web/` are encrypted (AES-256). The key is in the part of the link after `#`, so only people with
the full link can see them. It is kept in `secret-key.txt`, which must never be published.
Anyone who has the link can pass it on or save the photos.

## Changing the photos

1. Add or remove pictures in `photos/` (this folder stays on my computer).
2. Run `python3 update_photos.py` (needs `pip3 install pillow cryptography`). It also prints the link for friends.
3. Commit and push.

New photos start a new contest, so collect all votes first.
