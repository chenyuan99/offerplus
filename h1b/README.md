# H-1B employer summaries

The live explorer and browser extension use `public.h1b_employers`. For the FY2025 Q3 year-to-date disclosure, run the following command from the repository root. Keep the source and generated file outside Git.

```sh
python h1b/summarize_employers.py < /path/to/disclosure.csv > /path/to/employers.csv
```

The script checks the decision window, filters to H-1B and rejects duplicate case numbers. It groups legal names by case and whitespace, preserving corporate suffixes. It reports up to three recurring job titles and a median starting wage only for groups with at least five positive annual wage observations. The CSV contains no filing identifiers or contact fields.

Import the output into an empty employer summary table after applying migrations. Compare employer counts, total filings and each status total with the source before publishing. A refresh should replace the snapshot atomically. Do not append a cumulative disclosure to an earlier one.

## Legacy individual filing tools

The following tools concern the legacy table. Do not use them to populate the company explorer.

This directory contains scripts to process H1B visa application data and upload it to your Supabase database for use with the H1B Data Viewer.

See [explorer guides and SQL references](../docs/h1b/README.md). Run the commands below from `h1b/` so that the parser and upload script can find `data/`.

## Prerequisites

- Python compatible with [requirements.txt](requirements.txt)
- Supabase account and project
- H1B data file (Excel format)

## Setup

### 1. Install Dependencies

```bash
python -m pip install -r requirements.txt
```

### 2. Environment Configuration

Create a `.env` file in your project root with your Supabase credentials:

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
VITE_SUPABASE_ANON_KEY=your_anon_key
```

You can find these values in your Supabase project dashboard under Settings > API.

### 3. Prepare Data

Place your H1B data Excel file in the `data/raw/` directory and update the filename in `parser.py`:

```python
filename = "LCA_Disclosure_Data_FY2025_Q3"  # Update this to your file name
```

## Usage

Run `python parser.py` to write the Excel records to `data/output/`. The uploader looks for `LCA_Disclosure_Data_FY2025_Q3.json`, then falls back to `sample.json`. If you change the dataset name, update the file selection in the [uploader](../supabase/scripts/upload_to_supabase.py) before uploading.

After reviewing the destination project and input file, run:

```sh
python ../supabase/scripts/upload_to_supabase.py
```

Alternatively, run `python setup_and_upload.py` to install dependencies, check for configuration and prepared data, and run the same uploader. Open `/h1b` in the [web app](../README.md#development) to view the results.

## Database Schema

The script creates a table called `h1b_applications` with the following key fields:

- `case_number` - Unique case identifier
- `employer_name` - Company name
- `job_title` - Position title
- `case_status` - Application status (Certified, Denied, etc.)
- `wage_rate_of_pay_from` - Salary amount
- `worksite_city` - Work location city
- `worksite_state` - Work location state
- `decision_date` - Date of decision
- And many more fields from the H1B data

## Features

### Data Processing
- Handles large datasets efficiently with batch uploads
- Validates data integrity
- Handles duplicate records gracefully
- Converts data types appropriately

### Performance Optimization
- Creates database indexes on commonly queried fields
- Implements batch processing for large datasets
- Optimizes for filtering and sorting operations

### Security
- Uses Row Level Security (RLS) for data protection
- Supports both service role and anonymous key authentication
- Provides public read access while protecting write operations

## Troubleshooting

### Common Issues

1. **Missing Environment Variables**
   - Ensure your `.env` file is in the project root
   - Check that all required variables are set

2. **Permission Errors**
   - Make sure you're using the service role key for uploads
   - Check your Supabase project permissions

3. **Data File Not Found**
   - Verify the Excel file is in `data/raw/`
   - Update the filename in `parser.py`

4. **Upload Failures**
   - Check your internet connection
   - Verify Supabase project is active
   - Review error messages for specific issues

### Verification

After upload, you can verify the data in several ways:

1. **Supabase Dashboard**
   - Go to your project dashboard
   - Navigate to Table Editor
   - Check the `h1b_applications` table

2. **Script Verification**
   - The upload script automatically runs verification
   - Check the console output for statistics

## Data Sources

This tool is designed to work with H1B LCA (Labor Condition Application) disclosure data from the U.S. Department of Labor, available at:
https://www.dol.gov/agencies/eta/foreign-labor/performance

## Support

If you encounter issues:

1. Check the console output for detailed error messages
2. Verify your Supabase configuration
3. Ensure all dependencies are installed
4. Check that your data file is in the correct format

## Security Notes

- The service role key has full database access - keep it secure
- The anonymous key is used for read-only access in the viewer
- RLS policies ensure data security while allowing public read access
- Consider implementing additional security measures for production use
