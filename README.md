# EEDA — Easy Exploratory Data Analysis

EEDA is an open-source, browser-based Exploratory Data Analysis (EDA) tool designed to help students explore, understand, and prepare datasets without writing repetitive Python or statistical code.

Upload CSV, Excel (XLS/XLSX), TXT, JSON, TSV, or Parquet data, inspect its structure, explore statistical summaries, create visualizations, handle missing values and outliers, and download your modified dataset—all through an interactive interface.

The goal is simple: spend less time writing analysis code and more time understanding the mathematics, asking meaningful questions, and interpreting what the data reveals.

**Project Status:** Core features implemented · Improvements ongoing and documentation are continuously evolving.

**Live Application:** [https://eeda-ecwn.onrender.com](https://eeda-ecwn.onrender.com)

---

## Application Preview

EEDA turns an uploaded dataset into a guided workflow: understand the data, clean and prepare it, then communicate insights through visualizations and reports.

| Dataset overview | Interactive data preview |
| --- | --- |
| ![Dataset overview showing row and column counts, missing values, data quality, and column types](assets/data_overview.png) | ![Data preview displaying paginated rows and column statistics](assets/data_preview.png) |

| Missing-value and category preparation | Outlier and column-type analysis |
| --- | --- |
| ![Data cleaning tools for missing values, encoding, and duplicate rows](assets/data_cleaning1.png) | ![Outlier detection and numeric, categorical, and identifier column classification](assets/data_cleaning2.png) |

### Interactive visualization

Create histograms, KDE plots, box plots, scatter plots, count plots, bar charts, and correlation heatmaps directly from the dataset.

![Histogram and KDE visualization created in EEDA](assets/data_visualization.png)

---

## Features

- **Dataset loading:** Upload CSV, Excel (`.xlsx`/`.xls`), TXT, JSON, TSV, or Parquet datasets up to 16 MB.
- **Data inspection:** View shape, column names, types, missing values, duplicate rows, and summary statistics.
- **Column classification:** Detect identifier-like, continuous, discrete, and categorical fields.
- **Data preparation:** Filter columns, handle missing values, convert columns to nullable integer/float, string, boolean, datetime, or category types, and apply encoding options. Invalid conversions are rejected, and successful conversions can be undone.
- **Feature engineering:** Create numeric features using arithmetic operations, powers, logarithms, square roots, absolute values, or rounding, and create string features using case, trimming, replacement, prefix/suffix, concatenation, substring extraction, or length operations. New features can be undone with the normal action-history workflow.
- **Action tracking:** Undo edits, compare states, and reset the working dataset.
- **Visualization tools:** Generate histograms, KDE plots, violin plots, box plots, count plots, scatter plots, stacked and grouped bar plots, strip plots, bar plots, line charts, and correlation heatmaps.
- **Outlier handling:** Detect and treat outliers using common statistical methods.
- **Export:** Download the processed dataset as a CSV file or generate a PDF EDA report with dataset statistics, cleaning history, and selected charts.

### Typical workflow

1. Start with a question about the dataset.
2. Upload a dataset and review the overview.
3. Inspect column types and summary statistics.
4. Clean and prepare the data as needed.
5. Create numeric or string features when useful.
6. Explore relationships and distributions with charts.
7. Generate an EDA report with your objective, chart interpretations, and recommendations.
8. Interpret the results and export the cleaned dataset.

---

## Getting Started

### Requirements

- Python 3
- Git
- A modern web browser

### Installation

1. Clone the repository:

```bash
git clone <repository-url>
```

2. Change into the project directory:

```bash
cd EEDA
```

3. Create and activate a virtual environment:

Windows PowerShell:

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
```

macOS / Linux:

```bash
python3 -m venv .venv
source .venv/bin/activate
```

4. Install dependencies:

```bash
python -m pip install -r requirements.txt
```

5. Run the application:

```bash
python app.py
```

6. Open the app in your browser:

```text
http://127.0.0.1:5000
```

To stop the app, press `Ctrl + C` in the terminal.

---

## Render Deployment

The repository includes a `render.yaml` Blueprint. In Render, choose **New > Blueprint**, connect this repository, and deploy the `eeda` web service.

Render will run:

```text
gunicorn app:app
```

The application keeps uploaded datasets and edit history in memory. Restarting or replacing the Render instance will clear all uploaded data. Use one web process for consistent session data, and do not rely on this setup for sensitive or production datasets.

---

## Project Structure

```text
EEDA/
├── app.py                  # Development and WSGI entry point
├── eeda_app/
│   ├── __init__.py         # Flask app factory and blueprint registration
│   ├── core.py             # Dataset state and dataframe helpers
│   ├── datasets.py         # Upload, download, and data retrieval
│   ├── edits.py            # Data edits and undo
│   ├── feature_engineering.py  # Numeric and string feature creation
│   ├── analysis.py         # Outlier operations and cross-tabulation
│   ├── charts.py           # Chart generation
│   ├── planning.py         # EDA planning endpoints
│   └── reports.py          # PDF report generation
├── requirements.txt        # Python dependencies
├── templates/
│   └── index.html          # Main application interface
├── static/
│   ├── app.js              # Frontend interactions
│   └── style.css           # Application styling
├── tests/
│   ├── test_charts.py
│   ├── test_dtype_conversion.py
│   └── test_reports.py
├── assets/
│   ├── data_overview.png
│   ├── data_preview.png
│   ├── data_cleaning1.png
│   ├── data_cleaning2.png
│   └── data_visualization.png
├── examples/
│   └── Telco-Customer-Churn_EDA_Report.pdf
├── render.yaml             # Render deployment configuration
└── README.md               # Project documentation
```

---

## Example EDA Report

A generated EDA report for the Telco Customer Churn dataset is available in the repository:

- [Telco Customer Churn EDA Report](examples/Telco-Customer-Churn_EDA_Report.pdf)

The PDF demonstrates EEDA's report output, including dataset statistics, cleaning history, chart interpretations, conclusions, and recommendations.

---

## Available Visualizations

| Visualization       | Purpose                                                 |
| ------------------- | ------------------------------------------------------- |
| Histogram + KDE     | Explore the distribution and shape of numerical data    |
| Violin Plot         | Understand distribution shape and density               |
| Box Plot            | Summarize distributions and identify potential outliers |
| Count Plot          | Compare category frequencies                            |
| Scatter Plot        | Explore relationships between two numerical variables   |
| Relationship Chart  | Investigate how two variables change together           |
| Line Graph          | Examine changes in numerical variables over time        |
| Correlation Heatmap | Compare pairwise correlations between numerical columns |
| Stacked Bar Plot   | Compare counts for two categorical columns with groups stacked |
| Grouped Bar Plot   | Compare counts for two categorical columns with side-by-side groups |
| Strip Plot         | Show individual numeric observations across categories |
| Bar Plot           | Compare the mean numeric value across categories |

Charts are exploratory aids. Correlation does not imply causation, and visual patterns should always be interpreted in context.

---

## File Handling and Session Behavior

- Supported uploads are CSV, Excel (`.xlsx`/`.xls`), TXT, JSON, TSV, and Parquet. Delimited text files should contain column names in the first row.
- Files larger than 16 MB are not accepted.
- Uploaded data is kept in memory for the active session only.
- Data and changes are lost when the application stops.
- Downloading exports the current working dataset as UTF-8 CSV.
- The original file on your computer is never modified.
- Column classifications are heuristic-based and should be reviewed before analysis.

---

## Contributing

Contributions from developers, students, and data enthusiasts are welcome!

EEDA is an evolving project, and there is plenty of room for improvements, new visualizations, statistical methods, data-cleaning techniques, and interface enhancements.

If you want to contribute, follow these steps:

### 1. Fork the repository

Fork the EEDA repository to your GitHub account.

### 2. Clone your fork

```bash
git clone https://github.com/<your-username>/EEDA.git
cd EEDA
```

### 3. Create a new branch

Create a separate branch for your contribution.

```bash
git checkout -b feature/your-feature-name
```

For bug fixes:

```bash
git checkout -b fix/your-fix-name
```

### 4. Set up the development environment

Follow the installation instructions in the Getting Started section.

### 5. Make your changes

You can contribute by:

- Adding new statistical analysis methods.
- Implementing additional visualization techniques.
- Improving missing-value and outlier handling.
- Optimizing existing Python or JavaScript code.
- Improving the user interface and experience.
- Fixing bugs and improving error handling.
- Improving documentation.

Please keep your changes focused and avoid modifying unrelated parts of the application.

### 6. Commit your changes

Use clear and descriptive commit messages.

```bash
git add .
git commit -m "Add new visualization feature"
```

### 7. Push your branch

```bash
git push origin feature/your-feature-name
```

### 8. Open a Pull Request

Go to your fork on GitHub and create a Pull Request against the original EEDA repository.

In your Pull Request, briefly explain:

- What you changed.
- Why the change is useful.
- How the feature or fix works.
- Any relevant screenshots, if applicable.

Please make sure your changes work locally before submitting a Pull Request.

### Reporting Bugs

If you encounter a bug, open a GitHub Issue and include:

- A clear description of the problem.
- Steps to reproduce it.
- Expected behavior.
- Actual behavior.
- Relevant error messages or screenshots.

---
