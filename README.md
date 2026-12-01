# SystemDesignBeforeMinutes
**Live:** https://systemdesignbeforeminutes.duckdns.org

A complete system design course written in plain language: fundamentals, databases, caching, CDNs, networking, API design, distributed systems, trade-offs, HLD and LLD case studies, design patterns and rapid revision.

Most lessons open with a step-by-step animated walkthrough. You press Next and watch requests move between servers, caches and databases while a side panel explains each step.

## Features

- 146 interactive walkthroughs with animated request packets, live metrics, failures and a step timeline (`←` `→` to step, `R` replay, `Space` pause)
- Every Mermaid diagram has a "Step through" mode that reveals it one arrow or message at a time
- Real-life examples in every lesson, interview angles, quizzes, flashcards and collapsible Q&A
- Search palette across every lesson (`Ctrl K` or `/`)
- Display menu: Mono or Sans font, light or dark theme, and four text sizes (Small, Default, Large, X-Large). Sizes scale the root font, so every font-size in `css/styles.css` must be in rem; `tools/check.js` fails on px.
- Course sidebar with per-lesson progress saved in your browser, plus an "In this lesson" list that ticks off sections as you read
- Works on phones

## Run locally

No build step. Serve the folder with any static server:

```bash
python -m http.server 8741
```

Lessons are Markdown files in `content/<chapter>/<lesson>.md`; the syllabus is `js/course.js`. Run `node tools/check.js` to validate quizzes, flashcards and walkthroughs, and to see which lessons are still to be written.

## Writing a walkthrough

Put a `flow` code block in a lesson; the first one becomes the lesson's centrepiece. The format is documented at the top of `js/flow.js`:

```json
{"title": "Spreading the lunch rush",
 "nodes": {"u": "👩 User@0,50", "lb": "⚖️ Load balancer@45,50", "a": "🖥️ Server A@95,20"},
 "steps": [
  {"t": "Route", "s": "The balancer picks a server.", "go": ["u>lb: GET /", "lb>a"], "m": {"Latency": "30 ms"}}
 ]}
```

Node positions are 0–100 inside the stage. `go` items run one after another (an inner array runs together, `a>b!` is a failure); `add`, `hide`, `down`, `up`, `cut`, `hot`, `note` and `m` change what the stage shows.
