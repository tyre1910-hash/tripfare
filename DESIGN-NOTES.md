# Tripfare: UI/UX design notes

Talking points for the final presentation. The instructor's feedback was to focus on UI/UX, so the time after the features were finished went into the design.

## How the feedback was used

> "Focus on UI/UX more would be my suggestion."

The APIs were already built and working when the feedback came in, so I kept them. All remaining time went into a design pass across every page: layout, consistency, states, accessibility and both color themes.

## Design system

- **Color:** Warm sand background with a burnt-orange accent in light mode, and a deep slate background with a brighter orange in dark mode. Each color is a CSS variable (`--bg`, `--surface`, `--accent`…), so the whole site switches themes by changing one attribute.
- **Meaning stays fixed:** orange means action, teal means good or "owed money", red means danger or "owes money", gold means a weather warning. These meanings are the same on every page.
- **Type:** Space Grotesk for headings and Inter for body text. Numbers use tabular figures so dollar amounts line up in columns.
- **Shape:** One corner radius scale (10px inputs, 14px cards, 20px feature panels) and one soft shadow, so every card belongs to the same family.
- **Icons:** One icon set (Lucide), drawn with one stroke weight. There's no mix of emoji and icons.

## Polish pass (after feedback)

| Problem | Fix |
|---|---|
| A small pill label sat above every page title, saying the same thing as the title | Removed it so each title stands alone |
| Home features sat in a 4 + 2 grid that left a gap | Changed to an even 3 × 2 grid, 2 columns on tablets, 1 on phones |
| Feature cards used the stock "icon box above heading" template | The icon now sits beside the text, which also takes less height |
| The final call-to-action was a bright white block in dark mode | Changed to a warm orange-tinted panel that fits both themes |
| The "Food / person / day" label wrapped and pushed its box out of line | Boxes in that row now align on the bottom edge |
| Traveler chips were indented by default list padding | Reset the list so chips line up with the card edge |
| On phones, the fuel badge covered the "Chicago" label in the hero map | Moved the badge to the top edge on small screens |
| While a trip was calculating, the results still said "Your trip will appear here" | Added a shimmering placeholder in the shape of the results. Re-planning dims the old results instead |
| Browser defaults (text highlight, cursor color, scrollbar, link underline) didn't match the theme | Themed them all from the palette |

## UX decisions worth explaining

- **No sign-up:** Trips save in the browser, so there's nothing to fill out before the first plan.
- **"Fill in an example":** A one-click demo route lets someone see a full result in seconds.
- **Empty states teach the next step:** Every empty page says what to do and gives a button to do it.
- **Forgiving inputs:** Units are shown inside the fields (MPG, $/gal, gal), vehicle presets fill in the fuel economy, and errors appear next to the field that needs fixing.
- **Mobile first:** Every page was checked at phone width (390px). The planner stacks form → map → results so the inputs come first.

## Accessibility

- 0 violations in an automated axe-core scan across all 5 pages, in light and dark mode.
- Color contrast meets WCAG AA, including small orange text, which uses a darker shade in light mode.
- A skip link, visible focus rings, labels on every input, and a keyboard-friendly place search.
- Live regions announce results and toasts to screen readers.
- Motion is turned off for people who set "reduce motion".

## Demo order (suggested)

1. Home page in dark mode, then switch to light mode with the sun button.
2. Plan a trip, then press **Fill in an example** and point out the loading placeholder and the results.
3. Save the trip, then show **My trips** and compare two trips.
4. **Split costs**: import the saved trip and show the settle-up.
5. Resize to phone width to show the responsive layout.
