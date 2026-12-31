# taskademic.

Taskademic is a study site that turns your notes into short lessons and practice tests. It also has study timers, a website blocker, a calendar and a streak to keep you going.

**[Open Taskademic](https://taskademic-olive.vercel.app/)**. There is nothing to install and no account to make.

## Start here

1. Click the tab on the **left** edge of the page to open **your files**.
2. Drop in your notes, or click **upload files**.
3. Get your lessons:
   - **Text, Word, PowerPoint and Excel files:** lessons are made for you automatically.
   - **PDFs and images:** open the **assistant** tab on the right and click **make lessons**.
4. Find your lessons on the **right**, under **made for you**. Click one to read it.

Each lesson has a simple explanation, an example and a few practice questions.

## What you can do

The buttons at the top right open the tools.

| Tool | What it does |
| --- | --- |
| **Assistant** (right panel) | Answers questions about the file you have open. You can ask follow-up questions. |
| **Test mode** | Makes a test of 3, 5 or 8 questions from your notes: multiple choice, short answer or long answer. Written answers get a score and feedback. |
| **Timers** | Pomodoro timers (25/5, 50/10 or 15/3), a custom timer and a stopwatch. |
| **Focus mode** | A countdown of 1 to 240 minutes that can block distracting websites. |
| **Schedule** | A calendar for assignments and study sessions, with reminders. Sessions can repeat daily, on weekdays or weekly. |
| **Light / dark mode** | Changes the look of the site. |

### Your streak

The dots at the top of the page show this week, Sunday to Saturday. Finish a focus session or a timer, or press **Stop & Save** on the stopwatch, and today's dot lights up.

## Files you can use

| File type | Lessons, tests and assistant |
| --- | --- |
| Text and Markdown (`.txt`, `.md`, `.csv`) | Yes |
| PDF | Yes |
| Word, PowerPoint, Excel (`.docx`, `.pptx`, `.xlsx`) | Yes |
| Images (`.png`, `.jpg`, `.webp`, `.gif`) | Yes |
| Audio and video | No, you can only play them |

- Keep each file **under 4.5 MB**.
- If you have an older `.doc`, `.ppt` or `.xls` file, save it as `.docx`, `.pptx`, `.xlsx` or PDF first.

## Block distracting websites

Blocking needs our small Chrome extension, on a computer. Everything else on the site works without it.

**Install it once:**

1. [Download the project as a ZIP](https://github.com/mnemophage-dev/taskademic/archive/refs/heads/main.zip) and unzip it. Keep the folder, because Chrome needs it to stay where it is.
2. In Chrome, go to `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose the `extension` folder inside the folder you unzipped.
5. Refresh Taskademic.

Chrome will say the extension can read your data on all websites. It needs this to see when a tab opens a site on your block list.

**Use it:**

1. Open **Focus mode** and add the sites you want to block, such as `instagram.com`.
2. Choose your minutes and click **start focus**.

Your block list also works while a timer or the stopwatch is running.

**Good to know:**

- Focus mode has no stop button, so pick a time you can finish.
- If you need a site back early, refresh Taskademic, open Focus mode and remove the site from the list. That session won't count toward your streak.
- When you use a timer or the stopwatch, press **Reset** before you close its window. If you don't, your sites can stay blocked.

## Your data

- **Saved in your browser:** your lessons, text files, schedule, streak and block list. They won't appear on your other devices, and clearing your browser data deletes them.
- **Not saved after a refresh:** PDFs, images, Word, PowerPoint and Excel files, your chat with the assistant, and any test you have open.
- **Sent to other services:** your notes, questions and test answers go to Google's Gemini AI to make lessons, tests and replies. PowerPoint files may also go to CloudConvert so they can be shown on the page. Please don't upload anything private.

## Something not working?

| Problem | Try this |
| --- | --- |
| "file is over 4.5 MB" | Compress the file, or split it into smaller ones. |
| Focus mode says "Install the extension first" | Follow the install steps above, then refresh the page. |
| No reminders | Keep Taskademic open in a tab, because reminders only work while it is open. In **Schedule**, click **allow chrome alerts**, then **test alert**. |
| The assistant is using the wrong file | Open the file you want first. The file name shows at the top of the assistant tab. |
| Lessons or a test didn't load | Wait a moment and try again. |

The AI can make mistakes, so check important facts against your own notes or textbook.

Found a bug? [Tell us on GitHub](https://github.com/mnemophage-dev/taskademic/issues).
