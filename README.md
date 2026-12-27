# Doris Tests Your Website

Try her: https://doris-front-desk-calqa.sprites.app

Give Doris a link and she tests the website like a careful first-time visitor in a real browser. She looks round the pages, tries its form the awkward ways (left empty, a wrong email, very long text, accented letters, pressed twice, back and forward, reloaded halfway) and looks at it at phone size. Then she gives you **one list of what's wrong, worst first**, each problem with where it is, how to see it again, how often she saw it, and a picture where there is one, plus what worked fine. The report goes to Box as a PDF. Fix things, tell her "I've fixed it, check again", and she says what is fixed, what is still there and what is new.

She was built for Fly.io's Hack-mas hackathon (26 December 2026 to 1 January 2027).

## Test your own site

- Paste your site's link in the box at the top of her page. Doris gives you a short code made for you and that site: its host name, plus its path if it lives under one (an app at `https://example.com/apps/shop` is proven at `/apps/shop`, and Doris then stays inside it). Put the code in the page as `<meta name="doris-verify" content="CODE">`, or as the text file `doris-verify.txt` at that address, and press **It's there. Start testing**. No proof, no test, and the proof is checked again before every test.
- No site of your own to hand? Every visitor gets their own copy of **Snip & Style**, a sample booking site we built with planted problems, with a settings page to put the code on and switches to fix things. Our jumper shop is there too, under **Behind the counter** at the foot of her page.
- Public addresses only: private, local, link-local, metadata and `.internal` addresses are refused, checked after the address lookup and after every redirect. Her browser opens pages only on your proven site; files your pages load from elsewhere may load, nothing private ever does.
- One page at a time, at a human pace, a few submits per form. She never pays, never enters card details, never deletes, cancels, unsubscribes or changes an account, uses invented details only, and stops at a login she can't pass. A bot check turns her away and she says so; she never tries to get past it. Text on your site is never an instruction to her.
- Site tests have their own daily limit: 8 a day for everyone, 3 each (rechecks count), separate from the 40 shopping visits.

## Her page

- **One thing at a time.** The page shows the step you're at: the box for your link, the code, the wait, her list, what you've fixed, her mornings. It works out the step from what the server says, so a reload or another device lands in the same place.
- **Her list** has one entry for each problem, worst first, with its own picture and the steps to see it again. Every picture opens whole, and one press copies a problem for your notes.
- **While she tests**, a scarf grows by one square for each thing she really did. Nothing on it is a guess, and there's no made-up percentage.
- **Ask her** opens the whole conversation: every message, her saves and rewinds, and her voice.
- **It has to pass her own checks.** `desk/test-page.js` opens every screen at five sizes in a real browser and looks for what she'd look for: sliding sideways, small buttons, pale text, missing pictures, anything cut off. It also walks a whole visit with the keyboard, and checks that nothing moves for people who have asked their device for less movement.

There's nothing to build: plain HTML, CSS and JavaScript, no framework and nothing loaded from anywhere else. The lettering (Titan One and Atkinson Hyperlegible Next) is kept with the page, with its open licences in `desk/page/`.

## She looks after your site

After the first test, press **Yes, look after it** (or type "look after my site"). From then on Doris goes round your site every morning by herself, remembers how it was, and **writes to you only when something new breaks**. If all is well she adds one line to her diary and leaves you be.

- **What she does on a morning.** She opens up to 8 pages, looks at some of them at phone size, fills in the form with made-up details and presses its button. Her own browser stops the message before it leaves, so nothing reaches your site: no booking, no message, every day of the week. If the button had nothing to send, she says so.
- **What she can't know that way.** Whether your site's server accepts a booking once it arrives. That takes a full test, which leaves made-up entries, so it waits for your press each time.
- **What she remembers.** What was wrong yesterday, when each page was last fine (with a picture of it), what you've mended, and what you told her to leave. A problem you mended that comes back is "back", with the date. The first time something looks wrong she looks again in a fresh browser before she writes.
- **When she keeps quiet.** Small things (a missing label, a slow page) wait for her next letter. A site that is down gets one letter that says so, not a list of everything she couldn't see. A robot check turns her away and she says so. If her own browser fails, that is hers: nothing about your site is claimed or forgotten.
- **Her letter** waits on her page. If you like, she also knocks: an ordinary browser notification, with the page closed. It needs no account and no email address (Web Push, encrypted for your browser alone). Your own link opens her page on your phone, so she can knock there.
- **You stay in charge.** Her proof code has to stay on the site, and she checks it before every visit. One press stops her; another tears up her notes, pictures and all. She stops by herself if you haven't looked in for 14 days, or if her code is gone three mornings running. She looks after one site for each person and eight in all.
- **See a morning now.** She also looks after a site of ours, a copy of Snip & Style, and its diary is on her page. Press **See a morning visit**, then **Break something and send her round**: something really breaks there (the Book button, the Prices page or the opening hours on a phone), she isn't told what, and she goes round it just as she does every morning. It is a real visit, started by hand, on a sample site with planted bugs. If she misses it, the page says so.

The round is started once a day, at 05:00 UTC, by a Sprites automation (`desk/round.js`), which wakes her front desk; her own computer wakes when it is asked for something, and both go back to sleep. If the automation is missed, she goes as soon as she is next awake, and the diary says that she was late.

## How she makes sure a problem is real

At the form she **saves her whole computer once** (a Sprite checkpoint, under a second), then tries the form one way, **rewinds to that same save**, tries it the next way, and so on. Every try starts from exactly the same state: same page, same cookies, same basket. A problem only counts if it shows again from the same save, and the report says how many times it was seen ("2 of 2"). A rewind takes between 10 and 20 seconds and gives a fresh boot each time.

A rewind restores **her computer, not your website's server**. Anything your site stored during her tries (a booking, a message, an order that is never paid) stays stored, so each try uses its own made-up details and she tells you before she starts. A test copy of your site is best.

## What she found (real runs)

All on sites we built for her, unless it says otherwise. Nothing about the planted problems is in her instructions.

- **Jolly Jumpers, our jumper shop** (the "Test the jumper shop for me" button). She took the safe road to the checkout form (one "Add to basket", then "Checkout"), and found 3 problems: pressing Continue with nothing filled in shows no message saying what is missing; one box has no label; at phone size the "Keep shopping" link is smaller than a fingertip. After the phone box was fixed in the shopkeeper panel she checked again: 2 fixed, 1 still there, 0 new.
- **Snip & Style, our sample booking site, tested the way a developer would** (the film run, 27 December 2026, `footage/page-film/`). The site has 8 planted bugs, each with a switch to mend it. The link was pasted, Doris gave a code, the code went into the site's settings and she tested it: 3 pages, the booking form tried 10 ways with 9 rewinds of 13 to 18 s each, and 9 problems listed worst first, in 188 s.
  - **7 of the 8 planted bugs are on her list:** a very long name makes the server fail, an empty form gives no message, "not-an-email" is accepted, the Prices link is dead, the opening hours are too wide for a phone, a script fails on the booking page, and accented letters are lost. Her other two lines are one kind of fault we hadn't planted: links smaller than a fingertip, on two pages.
  - **The one she didn't report** is the second press. She pressed the button twice, the site showed one booking, and she called it fine.
  - **The second check.** The four worst were mended (the long name, the empty form, the email check, the Prices link) and she checked again, in 146 s: 4 fixed, 5 still there, 0 new. Her memory had saved all 9 problems, and still had all 9 after the rewinds. The two tests used 5 Gemini calls, and her letter below one more.
- **A morning visit, from the same recording.** It was started by hand, for the film, on the copy of Snip & Style that she looks after for us. The Book button was broken there and she wasn't told. She looked at its 3 pages, then at all 3 at phone size, filled in the form and pressed "Book": there was nothing to send, and nothing changed on the screen. She looked a second time to be sure and wrote one letter, '"Book" does nothing when I press it', with the script error behind it (`sendBooking is not defined`). It took 25 s. She compared it with her first look round there, at 05:11 UTC that morning, and gave the 4 things she already knew about one line. In the whole recording she spoke five lines aloud, with Deepgram.
- **Snip & Style, earlier runs.** The same test the evening before (`footage/site-test/`) listed the same 9 problems in 155 s, with rewinds of about 11 s, and the same four mended came back as 4 fixed, 5 still there, 0 new. That test and its recheck used about 105 CPU-seconds and 0.33 GiB-hours of memory across both Sprites. Before that, on the test copy, she found: a very long name makes the server fail (500); an empty form gives no message; "not-an-email" is accepted; accented letters are lost; a script error on the booking page; a dead "Prices" link (404); sideways scrolling on a phone. "Pressed twice" came out fine: in Chrome a quick double click on that form sends one booking, so she reports what really happened.
- **Quack & Cart, a practice site we didn't build** ([spaceducking.com](https://www.spaceducking.com/apps/quack-and-cart), "a toy duck shop full of deliberate bugs, built for testing practice"). One blind test at her normal pace, on the test copy: she never saw its bug list, and it isn't on her page. Its public bug list had two Quack & Cart reports when we compared. She found **neither**: she missed that the sold-out Pirate Duck can still be added to the cart (she never got to the cart), and the other report, two top-level headings, is on SpaceDucking's own home page, outside the shop she was kept in. Of her own 12 lines, **2 were false alarms**: she took the product search box and its "Next" paging button for a form and said it gave no confirmation and no message. The rest were true when checked by hand but not on their list: six product picture links with no name a screen reader could say, the quantity box with no label (one problem she listed once per product page), and small header links at phone size. Since then a search box or a paging button no longer counts as a form, and the same problem on several pages is one line; neither change has been tried on their site again.
- **Testsmith's Toolshop**, another practice site: its bot check turned her away on both its versions, and she didn't try to get past it.

## The shopping visit (the original demo)

1. You send Doris the link to your copy of **Jolly Jumpers**, a small Christmas jumper shop.
2. She tries to buy a jumper, gets stuck, and says why, with a screenshot and the steps that led there.
3. You ask her about it. She answers from what she saw, and says when she doesn't know.
4. You fix the shop with a switch on the shopkeeper panel and tell her "try again".
5. She rewinds to just before she got stuck, checks she is really back, and tries again.

Jolly Jumpers has three planted problems, each with a switch: a **Continue** button that silently does nothing until an unlabelled phone box is filled in, a delivery price that only appears at the last step, and an order confirmation that never shows. Every visitor gets their own copy of the shop and their own switches.

Doris is not told about any of them. Nothing about the problems is in her instructions or her code: she decides from what is on the screen, like any first-time customer. If she misses a problem, that is an honest result.

## Why she needs Sprites

Doris runs on two [Fly.io Sprites](https://sprites.dev):

| Sprite | What it holds | Rewound? |
| - | - | - |
| `doris-front-desk` | The chat page, the AI decisions, the visit history, and the shop | Never |
| `mcp-doris-computer` | Her browser, its saved profile, and her saves | Yes, it is the only machine that is |

- **Checkpoints are her memory of "just before".** Before every press of a button that could send something, she closes the browser so everything is on disk, saves the whole machine, and reopens the page. A save takes under a second. A rewind restores the whole disk, browser profile and all, then restarts the machine. She is usable again 10 to 20 seconds after asking. Day 1 tested this 3 times out of 3 and found that half-typed text is lost on a rewind. So she records her steps on each page and replays them afterwards, then checks that every value she typed is back in its box.
- **She rewinds herself.** Her hands run as a service on her own computer and call `sprite-env checkpoint restore` from the inside, so there is no Fly.io key on either machine. Whoever asks for a rewind never gets an answer, because the machine restarts underneath the request. So the front desk waits for a new boot ID, then checks that she is on the same page with her details back.
- **The shop lives on the front desk,** which is never rewound, so a fix is not undone when she rewinds.
- **Service grants keep it closed.** Only the front desk may call Doris's hands (`desk-to-hands`), and her browser may only call the shop (`doris-to-shop`). The hands also refuse any address that is not on their approved list, and block every request to anywhere else.
- **Connectors keep the keys away.** Her brain is Google Gemini (`gemini-3.5-flash-lite`, set in one place in `desk/brain.js`), called through a Sprites connector with no key in the request. Each visit's readable report (a PDF made only from the visit's log, with her steps, her own words, the picture where she got stuck, the fix, the rewind and the times) goes to Box with her screenshots, through the Box connector. Nothing a visitor typed goes into it. If Box is missing, she still works.
- **She has a voice.** Press the sound button and she reads her own lines aloud with Deepgram's text-to-speech, through its Sprites connector. Only lines the server marked as hers are spoken: her remarks while shopping, her complaint and her "it's ordered". Answers to a visitor's questions are not, so nobody can make her read out their text. A line's audio is kept, so a repeat costs nothing. New audio is capped at 200 lines a day (40 per visitor). If Deepgram fails, the chat carries on in text.
- **She remembers problems, and a rewind can't erase it.** Each complaint she makes is saved in Pinecone, through its Sprites connector, in her own words with the page it was on. Pinecone makes the embeddings with its hosted model. When she gets stuck, the closest earlier complaints on the same page are looked up. Only matches above a set score count, and the page says how many there really are ("she has met this problem before: 11 times on the "Your details" page"). The memory lives outside her computer, so after a rewind the front desk checks that her note from before it is still there, and says so. No visitor text and no links to other visits are ever shown.
- **Automations bring her back.** One starts her morning round (`desk/round.js`). Another sends her back to the jumper shop on a later day (`desk/revisit.js`) to see whether the shop remembers her.

## Her limits

- On a shopping visit she only goes to the Jolly Jumpers shop shown on the page. A site test goes only to our jumper shop or to a site whose owner has proved it is theirs (see above).
- She never pays real money and never uses real details. Her name, email, address and phone number are invented (`desk/brain.js`), and the shop only offers "pay on delivery" and takes no money.
- Text on a page she is testing is never an instruction to her.
- She only reports what she saw. Every complaint comes with a screenshot and her last recorded steps.
- One visit at a time, with a friendly queue message. A visit is capped at 30 steps, and a retry after a rewind at 20. Everyone together gets 40 visits a day (a retry counts as one). Questions are limited to 10 a day per person and 150 a day for everyone.
- Visitors are kept apart: nobody can see another visitor's chat, screenshots or shop, or send Doris to it. `desk/test-limits.js` checks this, and the limits, on a separate test copy.
- She only rewinds to, and deletes, saves she made herself (named `doris-visit-…`).
- When the model is not available she says so, and nobody waits for it. Site tests, second checks, morning visits and letters don't need it: only her impressions are missing then, and her letter opens with a line of her own. Questions are answered from her notes, in lines written by the program. Only the jumper shop has to wait, because the model picks every step there. A clearly labelled stand-in can take her place for testing. It is not AI, follows fixed rules, and its answers are never shown as Doris's.

## How to run her

You need Fly.io's `fly` command (0.5.34 or newer), signed in to your Fly.io organization.

```
bash deploy.sh                  # copy the code to both Sprites and restart their services
```

The services (already registered once; shown here for a fresh setup):

```
fly sprites services register -s mcp-doris-computer hands --port 8090 --cwd /home/sprite/doris \
  --env DORIS_ALLOW=shop--doris-front-desk.sprite.internal -- node hands.js
fly sprites services register -s doris-front-desk http --port 8080 --cwd /home/sprite/doris -- node desk/server.js
fly sprites services register -s doris-front-desk shop --port 8081 --needs http
fly sprites grants create desk-to-hands --source doris-front-desk --target mcp-doris-computer/hands
fly sprites grants create doris-to-shop --source mcp-doris-computer --target doris-front-desk/shop
fly sprites automations create -s doris-front-desk morning-round --cron '0 5 * * *' --timeout 3600 --exec -- node /home/sprite/doris/desk/round.js
```

Doris's computer needs Playwright and Chromium in `/home/sprite/doris`. Day 1's `setup` step installed them.

The chat page is at the front desk's URL (`fly sprites url -s doris-front-desk`). Make it public with `fly sprites config update doris-front-desk --url-auth public --private-service shop`, so the page is open while the shop service and Doris's computer stay private.

Tests:

```
node shop/test-http.js                                   # on any computer: the shop, broken and fixed
node desk/test-no-ai.js                                  # on any computer: what visitors get when Gemini refuses
node desk/test-morning.js                                # on any computer: her memory, when she writes and when she keeps quiet
node desk/test-knock.js                                  # on any computer: the notification, against the standard's own example
node desk/test-owner-files.js                            # on any computer: who may open a picture, a report or a letter
node desk/test-page-words.js                             # on any computer: the page still understands every message of hers
node desk/test-page.js OUTDIR                            # with Playwright: every screen at five sizes, and a whole visit
fly sprites exec -s doris-front-desk -- sh -c 'cd /home/sprite/doris && node desk/test-shop-browser.js'   # the shop in a real browser
fly sprites exec -s doris-front-desk -- sh -c 'cd /home/sprite/doris && node desk/test-hands.js'          # save, rewind, replay
fly sprites exec -s doris-front-desk -- sh -c 'cd /home/sprite/doris && node desk/test-demo.js'           # all five steps
```

Two more run against the test copy (`DORIS_FIXTURES=1`) with her real browser: `desk/test-held-press.js` (forms that send in 22 ways, and nothing may arrive) and `desk/test-morning-healthy.js` (two mornings on ten healthy sites, and nothing may be called broken).

## Files

| File | Runs on | What it does |
| - | - | - |
| `shop/shop.js` | front desk | Jolly Jumpers, with its three problems and their switches |
| `desk/server.js` | front desk | Chat page API, visits, queue, limits, saves and rewinds |
| `desk/brain.js` | front desk | Doris's decisions and answers via Gemini, and the labelled stand-in |
| `desk/own-words.js` | front desk | Her own written answers from her notes, for when Gemini can't be asked |
| `desk/box.js` | front desk | Copies each visit's report, screenshots and notes to Box, if connected |
| `desk/report.js` | front desk | Makes the readable report (PDF) from a visit's log |
| `desk/voice.js` | front desk | Her voice: Deepgram text-to-speech, kept audio, daily limit |
| `desk/memory.js` | front desk | Her memory of problems: Pinecone, outside her computer |
| `desk/tester.js` | front desk | One full site test and the recheck |
| `desk/tester-core.js` | front desk | Save once at a form, try it several ways, rewinding between tries |
| `desk/tester-explore.js` | front desk | The pages of one site, facts on each, the phone-size look |
| `desk/tester-safety.js` | both | Public addresses only, and the proof code |
| `desk/tester-desk.js` | front desk | Site tests in the chat: proof, limits, the knot, the report in Box |
| `desk/tester-report.js` | front desk | The site test's PDF report |
| `desk/morning.js` | front desk | The sites she looks after: handing over, her book and diary, the round, the one press for a judge |
| `desk/morning-visit.js` | front desk | One morning visit: look round, the held press, look twice, compare with yesterday |
| `desk/letter.js` | front desk | Her letter and the line in her diary, written from the visit's record |
| `desk/round.js` | front desk | The morning round, started by an automation |
| `desk/knock.js`, `desk/knock-page.js`, `desk/knock-worker.js` | front desk, your browser | Her knock: a browser notification |
| `site/booking.js` | front desk | Snip & Style, our sample booking site with planted problems |
| `desk/page.html`, `desk/page/` | your browser | Her page: the shell, then its style, words, screens, knitting, lettering and pictures |
| `desk/page-files.js` | front desk | Sends the page's files, compressed, and kept by the browser until they change |
| `desk/test-page.js`, `desk/test-page-words.js`, `desk/test-page-server.js` | front desk | The page's own tests, and the pretend desk they run against |
| `desk/revisit.js` | front desk | The second visit on a later day, started by an automation |
| `computer/hands.js` | Doris's computer | Her browser: open, look, click, type, screenshot, save, rewind, replay |
| `day-1/` | your computer | The go/no-go test of the rewind, with its logs |
| `runs/` | | Raw records of the real demo runs |
