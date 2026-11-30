# Time Trouble

**Team:** Gabriel Timoteo, David Ha, and Jesh Sherpa  
**Course:** CS1710, Harvard University  
**Public website:** <https://drushot05.github.io/time-trouble/>

Time Trouble is an interactive data story about how clock pressure changes the relationship between chess skill and mistakes. It analyzes 49,959 rated Lichess games and 3,124,204 evaluated moves by players rated 800-1799.

The central finding is that rating helps, but time trouble sharply narrows that advantage. In this sample, a 1600-1799 player with at most 10% of the starting clock remaining blundered on 26.7% of evaluated moves, compared with 24.1% for an 800-999 player with more than half of the starting clock remaining.

## Public data story

The website is a static HTML/CSS/JavaScript project with no build step. It is organized into three chapters:

1. **The Opening** establishes that stronger players normally make fewer errors.
2. **The Middlegame** investigates how clock pressure, board location, opening choice, and error severity interact.
3. **The Endgame** shows when the rating advantage narrows and gives practical takeaways.

The story includes linked filtering, a draggable D3 brush, hover details, band and phase controls, a board-heatmap guessing interaction, an opening-selection interaction, a prediction prompt, and a threshold slider.

## Run the website locally

Python 3 is sufficient:

```bash
cd site
python -m http.server 8000
```

Open <http://localhost:8000>. Do not open `index.html` directly from the filesystem because browsers may block the CSV and JSON requests.

## Libraries and tools

### Website

- HTML5 and CSS3
- JavaScript
- D3.js 7.8.5, loaded from jsDelivr
- Google Fonts: Source Serif 4, Inter, and JetBrains Mono

### Data pipeline

- Python 3
- pandas 2.0 or later
- NumPy 1.24 or later
- PyArrow 14.0 or later

Install the pipeline dependencies with:

```bash
cd pipeline
python -m pip install -r requirements.txt
```

## Rebuild the processed data

The submitted project package includes `data/games.csv` and `data/moves.csv`. From the project root, run:

```bash
cd pipeline
python 01_clean.py
python 02_aggregate.py
python 03_validate.py
```

The scripts clean and join the raw files, write the intermediate data under `pipeline/intermediate/`, regenerate the eight small files loaded by the website under `site/data/`, and update `pipeline/validation.md`.

## Project structure

```text
time-trouble-final/
  index.html                 GitHub Pages entry point; redirects to site/
  README.md                  project overview and run instructions
  DATA_DICTIONARY.md         description of raw, derived, and website fields
  DECISIONS.md               analysis and implementation decisions
  data/                      submitted raw game- and move-level data
  pipeline/                  cleaning, aggregation, and validation code
  process_book/              editable process-book files
  process_book_assets/       screenshots and visualization drafts
  site/                      public interactive data story
    css/style.css
    data/                    small aggregates loaded in the browser
    js/                      one module per chart plus shared orchestration
```

## Data

The source data comes from the Lichess open database. The raw files contain 50,000 games and 3,147,794 move rows. The pipeline excludes 41 correspondence games without a fixed clock, moves made by players outside the selected 800-1799 rating range, and moves without an engine evaluation. The final analytical sample contains 49,959 games and 3,124,204 evaluated moves.

See `DATA_DICTIONARY.md` for field definitions and `pipeline/validation.md` for comparisons between the published milestone values and the reproducible pipeline output.

## Definitions

- **Rating band:** the moving player's own rating, grouped into five 200-point bands from 800-999 through 1600-1799.
- **Blunder:** centipawn loss of at least 100.
- **Severe error:** centipawn loss of at least 300.
- **Clock share:** seconds remaining after a move divided by the game's starting base seconds.
- **Game phase:** opening moves 1-12, middlegame moves 13-35, and endgame moves 36 or later.

## Limitations

The visualizations describe associations in this sample and do not establish that clock pressure caused a particular mistake. The data also lack persistent player identifiers and rating histories, so the project cannot measure individual tilt across games or long-term rating plateaus.

## GitHub Pages deployment

The repository is ready to publish from the `main` branch and repository root. The root `index.html` redirects visitors to the complete story in `site/`.

1. Create an empty GitHub repository.
2. Copy this project's files into the repository.
3. Do not commit the large raw or intermediate data files; the included `.gitignore` excludes them.
4. Push the repository to GitHub.
5. In **Settings -> Pages**, choose **Deploy from a branch**, select `main`, choose `/(root)`, and save.
6. Add the resulting public URL to this README and to the process book.

The complete raw data remain part of the Canvas submission ZIP even though they are excluded from the public GitHub repository.
