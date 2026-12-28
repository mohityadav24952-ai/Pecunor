# Decisions

Each line has the choice and the reason. Newest at the bottom.

| No | Decision | Reason |
|---|---|---|
| 1 | Predict per transaction, not per account | Matches the dataset paper and gives an investigator an exact payment to check |
| 2 | Remove the days after 10 September from train, validation and headline test. Report them separately | Those days are mostly laundering, so the date gives the answer. The dataset author also advises this |
| 3 | No date, day number or weekday as a feature | In a 10 day file, a weekday is almost a date |
| 4 | Split at whole days, choosing the two boundaries closest to 60/20/20 | Same rule as the paper's code, and a daily alert budget needs whole days. The exact shares depend on daily volume, so they are printed with the results |
| 5 | "Past" means a strictly earlier minute | Timestamps have no seconds, so the order inside one minute is unknown |
| 6 | One Numba program for all history and graph features | One place for the past-only rule. Fast enough for 5M rows without a graph database |
| 7 | Windows of 24 and 72 hours. Two-hop searches read at most 50 recent payments per account, partner counts at most 500 | Hub accounts have very many payments. A limit keeps time and memory under control. Effect: counts above 500 look like 500 |
| 8 | "Tabular" = the payment and plain totals of the account's own statement. "Graph" = anything that needs partners or flow through an account | Gives the tabular model a strong and fair history. Groups are also tested one by one, because this border can be argued |
| 9 | Own neighbour sampler instead of PyG `LinkNeighborLoader` | Edge-level time filters in PyG need an extra compiled package. Our sampler shares the past-only code with the features and has its own leakage test |
| 10 | Two GINE layers per step, one in each direction, with edge updates and marks for the two scored accounts | Directed multigraph: repeated payments stay separate, and money in differs from money out. Similar ideas: Egressy et al., 2024 |
| 11 | The GNN also gets the tabular features of model 3 | Then model 4 against model 5 compares hand-made graph features with learned ones, and nothing else |
| 12 | Random search with the same number of trials for models 3, 4 and 5 | Simple and fair by count. GNN trials use fewer epochs, which is a disadvantage for the GNN. Wall time is logged so readers can judge |
| 13 | GNN trains on all laundering rows and 10% of normal rows, drawn again each epoch | Saves GPU hours. The graph itself is always complete. Validation weights restore the true rate |
| 14 | Weighted loss for imbalance, no oversampling or SMOTE | Fake rows would create fake graph edges |
| 15 | Platt scaling on validation for probabilities | Class weights distort probabilities. Two numbers are enough and keep the ranking |
| 16 | Budget of 500 alerts per day, with a curve from 100 to 2,000 | Fixed before any of our results existed. A round number that a team could review |
| 17 | Bootstrap over laundering schemes and sender accounts | Payments of one scheme are related. Treating them as independent makes intervals too narrow |
| 18 | The app serves the better of the two LightGBM models on validation | Runs on 512 MB without PyTorch. If the GNN is better, the results page still says so |
| 19 | Render for the API, Neon for PostgreSQL, Vercel for the dashboard | Hugging Face Docker Spaces need a paid plan. Render's free database expires after 30 days |
| 20 | Static dashboard with built-in demo cases | Works when the free server sleeps |
| 21 | One investigator account from environment variables | A user system adds risk and no learning value here |
| 22 | DuckDB on the laptop, Spark on Kaggle and in CI | No Java on the laptop. A parity test proves equal rows |
| 23 | torch 2.10, not the newest | torch 2.16 removed `torch.jit.script`, and torch_geometric 2.8.1 then fails to import |
| 24 | Plain CSS and hand-made SVG charts | Few charts, small download, no chart library to learn |
| 25 | MIT licence for the code. The IBM data keeps its own licence | Common choice for a portfolio |
| 26 | Release 2 not started | The rule is that all Release 1 tests must pass first, and A13 to A15 need GitHub and Kaggle |
| 27 | GNN batch size 1024, not 2048. Set before any result existed | Measured on random data: the largest model keeps about 14 KB per edge, so 2048 payments need about 8 GB, and up to about 13 GB if every account is busy. That is too close to the 15 to 16 GB of a free Kaggle T4 |
| 28 | The money trail is the first thing on the dashboard, with a replay | It is what makes this project different from a table of alerts. A visitor understands it in seconds |
| 29 | (A second font was added by 55) Red means flagged money. Hanken Grotesk is the only font, and it is served from our own site | One strong colour with one meaning is easy to read. No request goes to a font server |
| 30 | "Same journey" highlights only payments that can follow each other in time | Money cannot leave an account before it arrives. This is a possible path, not proof |
| 31 | Dark stage at the top of each page, light page below | The money trail stands out on dark. Tables and forms are easier to read on light |
| 32 | Renamed from MuleTrace to Pecunor on 2026-12-24. Case ids changed from `MT-` to `PC-` | Another project named MuleTrace uses the same dataset. The new name comes from "pecunia", Latin for money |
| 33 | The Spark parity test is skipped on Windows, even when Java is installed | Spark needs `winutils.exe` to write files there. The failure also stopped `run.py test` before the web tests. `scripts/check_spark_windows.py` compares the rows in memory instead, and CI and Kaggle run the full test |
| 34 | API and database both in Singapore | Every request reads the database several times, so the two must be close. Singapore is also the nearest of these regions to India |
| 35 | Small result files and plots are copied to `docs/training/` | `outputs/` is not in Git, so a reader could not check the numbers. The copies hold scores and settings only, no IBM rows |
| 36 | Official documents are kept as short notes in our own words, with a link and the exact section number | The FIU-IND reuse terms do not clearly cover this project. One rule for all sources is simpler. The panel says that it shows notes, not the official text |
| 37 | Search combines BM25 with averages of word vectors from a 1.4 MB table | No ML library, model or network is needed on the 512 MB server. The table comes from an open model (MIT) and is made offline. Word averages ignore word order, which is acceptable for short notes |
| 38 | Combined search stays, although it was not better than meaning search alone | On 28 questions: first result right in 19 (combined), 19 (meaning) and 14 (keyword). In the top 3: 25, 26 and 21. A difference of one question says nothing. Combined search still finds exact terms that the word table does not know |
| 39 | Reason sentences are made clearer when they are shown, not in the database | The live database already holds the old sentences. "These two accounts had 0 payments" became "The sender had not paid this receiver", because the feature counts one direction only |
| 40 | Groq with `openai/gpt-oss-120b` writes the drafts, not Gemini | Free without a card, and it can be forced to answer in a fixed JSON form. By default Groq does not keep the inputs, except up to 30 days for errors and abuse. Google may use the content of the free Gemini plan to improve its products |
| 41 | The agent collects all facts first and then calls the model once | A case is small enough to send completely. Letting the model call tools step by step needs more calls, and the free limit is small. The tools stay read-only functions in code |
| 42 | At most 2 model calls, 45 seconds, 3 drafts a minute per user, 20 AI drafts a day, one at a time | The key is free and limited. The daily count is read from the database, so a restart does not reset it. After a limit the template is used |
| 43 | Payments are called P1, P2 and so on, in time order inside a case | Short numbers are easy to cite and to check. Long ids would cost tokens and invite copy errors |
| 44 | Code decides when evidence is weak: fewer than two flagged payments, or two without money passing through an account | A model could talk itself into certainty. A fixed rule can be tested |
| 45 | Every version of a draft is a new row in a new table | The live database is not changed or wiped. Old versions show what was approved. A changed draft always needs approval again |
| 46 | Investigator notes are sent to the model, marked as untrusted | They can hold useful context, but anybody with a login can type instructions there. The rules, the checker and the missing write access protect against that. The page says that data goes to Groq |
| 47 | Pages show the built-in cases first and then change to live data | The free API can sleep. Before, the visitor saw only "Loading case" for some seconds |
| 48 | Visitors without a login see an example draft made by the template | It needs no key and no server, and it is labelled as an example without AI |
| 49 | The tour is a separate page about one real case, PC-0001 | It is easy to skip, to link and to replay. Its amounts are added up from the case data, and a test checks the story against that data |
| 50 | The new website also works with the old API | A merge updates the website by itself, but the API on Render only by hand. In between, visitors see the example drafts |
| 51 | The pipeline waits up to 10 seconds when Windows refuses to rename its output folder | A virus scanner can hold new files for a moment. The slow tests failed because of it several times. The data and the results do not change |
| 52 | A repair may be an empty list | A wrong sentence can simply be left out. The code refused this at first, and 7 good drafts were replaced by the template. The next check still finds missing facts |
| 53 | Repeated sentences are removed by a strict rule in code, not by the AI model | A third model call would cost free quota and could bring new errors. The rule removes a sentence only if another one says all of it, with the same citations, and if the shorter report still passes every check |
| 54 | (Day colours. Night mode was added by 61) Dark is only for the evidence: header, opening, money trail and footer. Lists, tables, charts and reports are on light | An all-dark version with a cyan accent was tried on 2026-12-27 and rejected: it looked like a template, and long tables were hard to read. Decision 31 stays |
| 55 | IBM Plex Mono is the second font, only for account ids, references, and times and amounts in the payment list on the home page | Ids are easy to compare when every character has the same width. It is free (OFL) and served from our own site |
| 56 | No server badge. A short line appears only when the page shows saved demo cases | Working normally is not news. The visitor must know only when the data is not live |
| 57 | No risk levels such as "critical" or "medium", which both design briefs suggest | Nobody measured where such limits should be. The page shows the risk of the model as a number. There is no risk bar, because every case is above 85% and all bars looked full |
| 58 | The opening shows a real case (PC-0003) with its payments, not a picture | It is the product itself: a visitor can replay it, select a payment and open the case. The case has a clear shape, so it can be understood without help |
| 59 | The case list has its own page (`/cases`), with 15 cases per page, filters and a preview | The home page can explain the project, and the list can be a work place. Search and filters always look at all cases |
| 60 | The map, the zoom and all charts are our own SVG, without a graph or chart library | The largest case has only some dozens of payments. No library means less to download, and the drawings use the same colours and text as the page |
| 61 | A day and night button in the header. Day is the start for everybody, also if the device is set to dark. The choice is kept in the browser | Day is the main design, and long tables are easier to read on it. Night is a choice for people who want it. Charts have their own night colours, checked for colour blindness, and a report is always printed on white |
| 62 | The home page tells one real case (PC-0003) in four steps that play once by themselves. It replaces the map with the payment list of decision 58. The payment list was the only place where decision 55 used the second font for times and amounts | A first-time visitor saw account codes and 14 rows of numbers before knowing what they mean. Now words such as "7 senders" stand where codes stood. All numbers are added up from the case, payments that were not flagged are left out and the page says so. The story can be paused, and with reduced motion it does not play |
| 63 | Three cases with different shapes replace the plot of all cases by amount and risk on the home page | The plot needed explanation, and its risk axis hid that all cases are above 85%. A title such as "10 accounts pay into one" says what to expect |
| 64 | The title of a case page is what happened, not the case number. The reasons for a flag stand before the technical details | People ask "what is this and why" first. The number is still above the title and in the address |
| 65 | New colours: near-black green at night, white with a light green by day. Green means an action or a selection, red means flagged money or a wrong alert, amber means caution. Night is now the start for everybody. Replaces the colours of decision 54 and the start mode of decision 61 | The owner chose this look. Some day colours of the design brief (#16A878, #687B70, #D95353, #8BA99A) were too light for text or lines, so darker ones are used |
| 66 | The story on the home page follows the scrolling instead of playing by itself. Replaces the automatic play of decision 62 | The reader sets the speed, and each step has its text beside the picture. One coin still moves, with a pause button. It does not move with reduced motion |
| 67 | On phones the four pages are in a bar at the bottom, and the filters of the case list open with a button | The links are easy to reach with a thumb, and the first cases are visible sooner |
| 68 | The map orders accounts in several rounds and keeps the order with the fewest crossing lines | In the 60 saved cases the count of crossing pairs went from 9 to 5, and no case got worse. No payment is hidden |
| 69 | No side menu and no numbers from the design pictures | The pictures show pages that do not exist and results that nobody measured |
| 70 | By day, buttons and filled areas use the bright green #25D366. Green text and thin outlines use the darker #0a7a43 | The owner asked for this green. On white it has a contrast of about 2:1, so it is too light for text |
