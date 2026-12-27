# AI usage log

The brief allows any AI tool. This log records what AI did, what was reviewed, and what was changed by hand, so
every line shipped is understood.

| Date | Tool | What it did | Reviewed / changed by me |
|---|---|---|---|
| 21 Dec | Claude (chat) | Reviewed the brief and dataset; proposed stack and design; wrote the initial docs (README, ARCHITECTURE, DECISIONS, GUARDRAILS, DATASET, EVALS, PROGRESS, CLAUDE.md) | Chose the stack, hours rule and "make it two" semantics; reviewed all docs |
| 21 Dec | Claude Code | Questioned the open details of Milestone 1 (tool errors, cart, confirmation, sanitiser, auth); checked them against the dataset and the MCP SDK source; wrote D18–D33 | Accepted the recommendations; revised D8 so `is_open` alone decides orderability; sent `exclude_allergens` through the synonym table; added eval-user cleanup, Genie's allergy carry-over, attribute-word search and the append-only error codes |
| 21 Dec | Claude Code | Built issues 2 and 3, tests first: scaffold, CI, database, seed, test tokens, `/mcp` with `get_menu` | _To be filled in by me after review_ |
| 21 Dec | Claude Code | Built issues 5 and 6: setup on boot, smoke test and live links; dish safety, delivery times and profile words | _To be filled in by me after review_ |
| 21 Dec | Claude Code | Built issues 7 and 8: description sanitiser, seed skip, search | _To be filled in by me after review_ |
| 21 Dec | Claude Code | Built issues 9 and 10: the cart, and allergies said in chat | _To be filled in by me after review_ |
| 22 Dec | Claude Code | Built issue 11, tests first: preview and place, with confirmations and acknowledgements | _To be filled in by me after review_ |
| 22 Dec | Claude Code | Built issue 12, tests first: tracking, cancelling and the order simulator | _To be filled in by me after review_ |
| 22 Dec | Claude Code | Built issue 13, tests first: accounts, sessions, profiles, tokens and demo users | _To be filled in by me after review_ |
| 22 Dec | Claude Code | Built issue 14, tests first: REST shopping routes and API docs | _To be filled in by me after review_ |
| 22 Dec | Claude Code | Built issue 15, tests first: rate limits and cleanup of test users | _To be filled in by me after review_ |
| 22 Dec | Claude Code | Questioned the open details of Genie (D49 to D59), then built issues 18 to 21: streaming and model-switching checks, Next.js, late allergies | _To be filled in by me after review_ |
| 22 Dec | Claude Code | Built issue 22: log in, one-click demo users and sign up, with mistakes shown by their field | _To be filled in by me after review_ |
| 23 Dec | Claude Code | Questioned the design of the shop and live tracking (D70 to D85), then drafted the spec and tickets for Milestone 3 | _To be filled in by me after review_ |
| 23 Dec | Claude Code | Built issue 23, tests first: sign-up with every mistake at once, the chat endpoint, tool cards | _To be filled in by me after review_ |
| 23 Dec | Claude Code | Fixed six failures the owner found in a long chat with Genie (D67, G-CART), then built issue 24, tests first: orders after a yes, preview card, cart panel | _To be filled in by me after review_ |
| 23 Dec | Claude Code | Built issue 32, tests first: message limits per visitor, request spacing for local evals (D68) | _To be filled in by me after review_ |
| 23 Dec | Claude Code | Built issue 30, tests first: switching models after a failure, Retry, a report per turn (D69) | _To be filled in by me after review_ |
| 23 Dec | Claude Code | Built issue 26, tests first: `ask_user`, tracking and cancelling in the chat, real reasons when search finds nothing (D87, G-CANCEL) | _To be filled in by me after review_ |
| 23 Dec | Claude Code | Gave the last model longer to start, then built issue 31, tests first: chats reopen after a reload or a dropped connection, one turn at a time (D69, D88) | _To be filled in by me after review_ |
| 23 Dec | Claude Code | Built issue 27, tests first: allergies said in chat are applied by code, and claims of safety for one we can't check are held back (D89) | _To be filled in by me after review_ |
| 23 Dec | Claude Code | "No paneer" narrowed to dishes with that name, after my review of issue 27 (D90) | _To be filled in by me after review_ |
| 23 Dec | Claude Code | Built issue 25, tests first: a budget said in chat is read by code and passed to every preview (D91) | _To be filled in by me after review_ |
| 23 Dec | Claude Code | Genie goes over to its second model before the first reaches its limit; cut an order from 4 requests to 3, tests first (D92) | _To be filled in by me after review_ |
| 23 Dec | Claude Code | Built issue 29, tests first: the dish in focus, milder dishes and swaps that keep the exclusions (D94) | _To be filled in by me after review_ |
| 23 Dec | Claude Code | Built issue 28, the server part tests first: a card that saves an allergy to the profile, checked in the browser with a scripted model (D95) | _To be filled in by me after review_ |
| 23 Dec | Claude Code | Issue 33: checked Genie on the live site, found a swap that kept both dishes, then built `swap_dish` and the lock on demo profiles as I asked, tests first; a Genie order in the smoke test (D96, D97) | _To be filled in by me after review_ |
| 23 Dec | Claude Code | Demo carts and their chat allergies are emptied daily and after an idle hour, as I asked, tests first (D98) | _To be filled in by me after review_ |
| 24 Dec | Claude Code | Built issue 35: colours, logo, header, landing page; checked in Chrome at 375 and 1280 px (D99, D100) | _To be filled in by me after review_ |
| 24 Dec | Claude Code | Built issue 44, tests first: past orders for the demo users, visitors' orders cleared daily (D101) | _To be filled in by me after review_ |
| 24 Dec | Claude Code | Redesigned the landing, login, sign-up and chat pages with three design skills, after I asked for more taste and other colours (D102, D103) | _To be filled in by me after review_ |
| 24 Dec | Claude Code | Built issue 38, tests first: city and address in one form, and a new address clears the old map pin (D73) | _To be filled in by me after review_ |
| 24 Dec | Claude Code | Built issue 36, API tests first: the home page, on its own route through the same core search (D74) | _To be filled in by me after review_ |
| 24 Dec | Claude Code | Built issue 37: the menu page, with the cart shared by all pages (D75, D104) | _To be filled in by me after review_ |
| 24 Dec | Claude Code | Built issue 39: the cart drawer, sharing its parts with the chat | _To be filled in by me after review_ |
| 24 Dec | Claude Code | Built issue 40: the page of an order | _To be filled in by me after review_ |
| 24 Dec | Claude Code | Built issue 41, tests first: the live stream of orders and the page that follows it (D78) | _To be filled in by me after review_ |
| 24 Dec | Claude Code | Built issue 42: checkout, tried in a browser with a changed cart, an expired preview, a lost answer and no address | _To be filled in by me after review_ |
| 24 Dec | Claude Code | Built issue 43: the order card and status lines in the chat, with a test that they never count as Genie's question (G-CONSENT) | _To be filled in by me after review_ |
| 24 Dec | Claude Code | Built issue 45, tests first: the usual order, and its card on the home page (D81) | _To be filled in by me after review_ |
| 24 Dec | Claude Code | Built issue 46: Genie knows the usual. Tested with a scripted model only, to spare the live quota | _To be filled in by me after review_ |
| 24 Dec | Claude Code | Built issue 47: the list of orders, with "Order again" | _To be filled in by me after review_ |
| 24 Dec | Claude Code | Built issue 48: the profile page, checked in a browser case by case | _To be filled in by me after review_ |
| 24 Dec | Claude Code | Built issue 49: tokens for assistants, checked with MCP Inspector | _To be filled in by me after review_ |
| 24 Dec | Claude Code | Built issue 51: the rider map, checked in a browser from restaurant to home | _To be filled in by me after review_ |
| 24 Dec | Claude Code | Built issue 52: the pin picker, checked by tap and keyboard | _To be filled in by me after review_ |
| 24 Dec | Claude Code | Issue 53: checked the shop on the live site, by phone size and keyboard, and brought the documents up to date. Searched for dish photos, for me to approve | _To be filled in by me after review_ |
| 24 Dec | Claude Code | Built issues 55 to 58, tests first: the eval runner, its checks, 15 longer chats and the report (D114, D115). I chose the metrics and ruled out an LLM judge | _To be filled in by me after review_ |
| 24 Dec | Claude Code | Built issue 59: development runs on Gemma, and a scripted ideal Genie that plays all 55 cases. Reading the chats showed a wrong quantity that no check caught, so there is a check now | _To be filled in by me after review_ |
| 25 Dec | Claude Code | Ran Milestone 4 unattended on my instructions: the first full eval run, every chat of it read, and issues 60 to 63 fixed, tests first | _To be filled in by me after review_ |
| 25 Dec | Claude Code | The second full eval run, on my instructions: ran it, read all 55 chats, compared them with run 1 and wrote up the results | _To be filled in by me after review_ |
| 25 Dec | Claude Code | Fixed issue 64, tests first: Genie no longer stops after naming the closest dish (D118). I asked for the fix after reading run 2's results | _To be filled in by me after review_ |
| 27 Dec | Claude Code | Built voice in and out unattended on my instructions, the rules for Devanagari tests first (D119), and checked it in Chrome with a stand-in for the microphone | _To be filled in by me after review_ |
| 27 Dec | Claude Code | Built the time-of-day and weather suggestions unattended on my instructions (D120), with tests that check every city for unsafe dishes, and looked at them in Chrome | _To be filled in by me after review_ |
| 27 Dec | Claude Code | Built group orders unattended on my instructions, the safety and consent tests first (D121), and placed one with a second person in Chrome | _To be filled in by me after review_ |
| 27 Dec | Claude Code | Built the OAuth connector unattended on my instructions, tests first (D122), and connected MCP Inspector by URL alone on a local copy | _To be filled in by me after review_ |
| 27 Dec | Claude Code | Released the day's work on my yes, reverted it when the smoke test failed on its own outdated check, and released it again with D123. Then the final eval run: read all 55 chats and fixed one wrong sentence, tests first | _To be filled in by me after review_ |
| 27 Dec | Claude Code | Made deliveries fast enough to watch, tests first (D124), and redesigned the whole web app unattended on my detailed brief (D125, D126): looked at each page at three widths in both themes, scanned them with axe and Lighthouse, and walked through the preview with a script | _To be filled in by me after review_ |
| 27 Dec | Claude Code | Worked through my list of 23 bugs and design changes (D127 to D133) and two more fixes (D134), with tests for the changed logic, and looked at each page in both themes with a script | _To be filled in by me after review_ |
| 27 Dec | Claude Code | Fixed six of the seven things I found when I tried the live site as a guest (D135), tests first for Genie's part, and found and checked four more dish photos on Wikimedia Commons | _To be filled in by me after review_ |
