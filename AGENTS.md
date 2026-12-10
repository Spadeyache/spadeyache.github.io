# Kent Nakai Website - Agent Context

## Main objective

Show credible evidence that Kent has strong research and problem-solving skills.

Do this through the robotics work itself: what Kent built, what was difficult, how he investigated it, what he changed, and what evidence showed that the change worked. The site is not a place to brag or make unsupported claims.

Assume a visitor already heard that Kent earned high placements in international competitive robotics. Their question is now: **How does he think and solve problems?**

## Visitor journey

1. Understand what the robot does and the main problem within a few seconds.
2. See real evidence: the robot, field runs, diagrams, tests, and outcomes.
3. Follow the reasoning in order: observation -> ruled-out causes -> comparison -> finding -> change -> validation.
4. Open the robot page when they want more technical depth.

Use progressive disclosure. The home page tells the clearest research story; detail pages support it without overwhelming the first visit.

## Page roles

- `index.html` introduces Kent’s research, shows the What / Why / How story, and links to the finished work. Keep the published typography, bio, empty portrait background, robot photograph and expandable timeline. In the two-column layout, the portrait and profile links stay at their initial viewport position throughout scrolling. The FATEN integration changes the three How cards.
- `faten/index.html` presents the 2026 robot. A short intro (what it does, Kent's role, results, field photos with run clips) leads to the robot photo with four keys around it: on-chip detection, consistent driving, control software and custom hardware. Each key opens a section of short cards (title, one image or simulation, one or two lines, a result). Simulation controls sit behind "Try it". Keep demo and map behavior in `faten/parts.js` and scoped styles in `faten/parts.css`.
- `faten/slope/` pairs an eight-step turning-point model with a simulated run. Only this page loads the local Three.js bundle. Label simulated traces and keep the no-WebGL reading path usable.
- `notes.html` lists finished work. Metadata lives in `notes/<slug>/note.md`. `notes/notes.json` controls the public order. Linked entries may point to individual sections of a project.
- `note.html?n=<slug>` renders local notes and forwards linked entries. `robot.html` leads to `/faten/#pcb`. Contact links live in the profile rail.
- `simple.css` holds the shared page tokens and typography. `site.js` handles notes, the landing arrow, email reveal and click-to-play video dialogs.

## Writing

- Write in a clear, human, first-person voice.
- Prefer short sentences, concrete details, and plain words.
- Explain technical terms only when a general technical reader may need them.
- Put evidence before conclusions. Show the test, comparison, or observation behind a claim.
- Describe setbacks and ruled-out ideas when they reveal useful reasoning.
- Never invent a result, number, award, role, or technical contribution.
- Avoid resume language and hype such as "groundbreaking," "world-class," or "exceptional." Let the work demonstrate ability.
- Keep UI labels and agent handoff explanations short and direct.

## Visual direction

Use Figtree at 400, 500 and 600. Keep white pages, olive text (#4f5720), brown secondary text (#6e5232), and warm hairlines (#e6dfcf). The tokens live at the top of `simple.css`.

- Orange (#e2731f) marks adaptability engineered by hand. Green (#4e8a2e) marks adaptability the robot learns. Use these accents for squares, underlines or focus. Use olive or brown for readable text.
- The landing keeps its published name and tagline. The detail pages use Kent Nakai linking home. Use small uppercase section labels and generous whitespace. Let a clear title link carry a reader into the next level of detail.
- Keep stills flat. Give playable clips a small tilt, soft shadow and play dot. Load video on demand. Honor reduced-motion preferences.
- Use external CSS and JavaScript under the existing CSP. Keep the landing page below 300 KB before playback and keep 3D code on the slope page.

## Experience rules

- Design from the visitor's reading order, not from a list of available content.
- Keep one main idea per section and make the next step obvious.
- Make the page understandable without requiring the videos to play.
- Preserve semantic HTML, keyboard access, useful alt text, readable contrast, and mobile layouts.
- Do not add decoration that competes with the research story.

## Before finishing a change

- Can a new visitor quickly say what Kent built and why it was hard?
- Does each important claim have visible evidence or a clear explanation?
- Is the reasoning easy to follow in order?
- Does the robot detail page add depth instead of repeating the home page?
- Is the next action clear on desktop and mobile?
- Did you verify the affected links, media, keyboard behavior, and responsive layout?
