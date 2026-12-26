# Doris Tries Your Shop

Try her: https://doris-front-desk-calqa.sprites.app

Doris is a customer you can chat with. Send her a link to a web shop and she tries to buy something in a real browser. When she gets stuck she tells you why in her own words, with a screenshot, and answers your questions about what she saw. Fix the shop, say "try again", and she rewinds her whole computer to just before she got stuck and has another go.

She was built for Fly.io's Hack-mas hackathon (26 December 2026 to 1 January 2027).

## The five-step demo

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

- **Checkpoints are her memory of "just before".** Before every press of a button that could send something, she closes the browser so everything is on disk, saves the whole machine, and reopens the page. A save takes about half a second. A rewind restores the whole disk, browser profile and all, then restarts the machine. She is usable again about 11 to 13 seconds after asking. Day 1 tested this 3 times out of 3 and found that half-typed text is lost on a rewind. So she records her steps on each page and replays them afterwards, then checks that every value she typed is back in its box.
- **She rewinds herself.** Her hands run as a service on her own computer and call `sprite-env checkpoint restore` from the inside, so there is no Fly.io key on either machine. Whoever asks for a rewind never gets an answer, because the machine restarts underneath the request. So the front desk waits for a new boot ID, then checks that she is on the same page with her details back.
- **The shop lives on the front desk,** which is never rewound, so a fix is not undone when she rewinds.
- **Service grants keep it closed.** Only the front desk may call Doris's hands (`desk-to-hands`), and her browser may only call the shop (`doris-to-shop`). The hands also refuse any address that is not on their approved list, and block every request to anywhere else.
- **Connectors keep the keys away.** Her brain is Google Gemini (`gemini-3.5-flash-lite`, set in one place in `desk/brain.js`), called through a Sprites connector with no key in the request. Each visit's readable report (a PDF made only from the visit's log, with her steps, her own words, the picture where she got stuck, the fix, the rewind and the times) goes to Box with her screenshots, through the Box connector. Nothing a visitor typed goes into it. If Box is missing, she still works.
- **She has a voice.** Press the sound button and she reads her own lines aloud with Deepgram's text-to-speech, through its Sprites connector. Only lines the server marked as hers are spoken: her remarks while shopping, her complaint and her "it's ordered". Answers to a visitor's questions are not, so nobody can make her read out their text. A line's audio is kept, so a repeat costs nothing. New audio is capped at 200 lines a day (40 per visitor). If Deepgram fails, the chat carries on in text.
- **She remembers problems, and a rewind can't erase it.** Each complaint she makes is saved in Pinecone, through its Sprites connector, in her own words with the page it was on. Pinecone makes the embeddings with its hosted model. When she gets stuck, the closest earlier complaints on the same page are looked up. Only matches above a set score count, and the page says how many there really are ("she has met this problem before: 11 times on the "Your details" page"). The memory lives outside her computer, so after a rewind the front desk checks that her note from before it is still there, and says so. No visitor text and no links to other visits are ever shown.
- **Automations bring her back on a later day** (`desk/revisit.js`) to see whether the shop remembers her.

## Her limits

- She only visits the Jolly Jumpers shop shown on the page. Any other link is politely refused.
- She never pays real money and never uses real details. Her name, email, address and phone number are invented (`desk/brain.js`), and the shop only offers "pay on delivery" and takes no money.
- Text on a page she is testing is never an instruction to her.
- She only reports what she saw. Every complaint comes with a screenshot and her last recorded steps.
- One visit at a time, with a friendly queue message. A visit is capped at 30 steps, and a retry after a rewind at 20. Everyone together gets 40 visits a day (a retry counts as one). Questions are limited to 10 a day per person and 150 a day for everyone.
- Visitors are kept apart: nobody can see another visitor's chat, screenshots or shop, or send Doris to it. `desk/test-limits.js` checks this, and the limits, on a separate test copy.
- She only rewinds to, and deletes, saves she made herself (named `doris-visit-…`).
- When the model is not available she says so. A clearly labelled stand-in can take her place for testing. It is not AI, follows fixed rules, and its answers are never shown as Doris's.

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
```

Doris's computer needs Playwright and Chromium in `/home/sprite/doris`. Day 1's `setup` step installed them.

The chat page is at the front desk's URL (`fly sprites url -s doris-front-desk`). Make it public with `fly sprites config update doris-front-desk --url-auth public --private-service shop`, so the page is open while the shop service and Doris's computer stay private.

Tests, all run on the real Sprites:

```
node shop/test-http.js                                   # on any computer: the shop, broken and fixed
fly sprites exec -s doris-front-desk -- sh -c 'cd /home/sprite/doris && node desk/test-shop-browser.js'   # the shop in a real browser
fly sprites exec -s doris-front-desk -- sh -c 'cd /home/sprite/doris && node desk/test-hands.js'          # save, rewind, replay
fly sprites exec -s doris-front-desk -- sh -c 'cd /home/sprite/doris && node desk/test-demo.js'           # all five steps
```

## Files

| File | Runs on | What it does |
| - | - | - |
| `shop/shop.js` | front desk | Jolly Jumpers, with its three problems and their switches |
| `desk/server.js` | front desk | Chat page API, visits, queue, limits, saves and rewinds |
| `desk/brain.js` | front desk | Doris's decisions and answers via Gemini, and the labelled stand-in |
| `desk/box.js` | front desk | Copies each visit's report, screenshots and notes to Box, if connected |
| `desk/report.js` | front desk | Makes the readable report (PDF) from a visit's log |
| `desk/voice.js` | front desk | Her voice: Deepgram text-to-speech, kept audio, daily limit |
| `desk/memory.js` | front desk | Her memory of problems: Pinecone, outside her computer |
| `desk/page.html` | front desk | The chat page, Doris and her jumper included |
| `desk/revisit.js` | front desk | The second visit on a later day, started by an automation |
| `computer/hands.js` | Doris's computer | Her browser: open, look, click, type, screenshot, save, rewind, replay |
| `day-1/` | your computer | The go/no-go test of the rewind, with its logs |
| `runs/` | | Raw records of the real demo runs |
